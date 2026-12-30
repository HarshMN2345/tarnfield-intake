import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie'
import { csrf } from 'hono/csrf'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { approveEmail, correct, decide, receive, Refused } from '../actions.ts'
import { pages } from '../agents/files.ts'
import { people, type Person } from '../people.ts'
import * as store from '../store.ts'
import { Case, File as FilePage, Inbox, New, Record, SignIn } from './views.tsx'

const secret = process.env.SESSION_SECRET ?? randomBytes(32).toString('hex')
const code = process.env.ACCESS_CODE ?? ''
const perDay = Number(process.env.RUNS_PER_DAY ?? 60)
const production = process.env.NODE_ENV === 'production'
if (production && !code) throw new Error('Set ACCESS_CODE before going live, so strangers cannot spend the API key.')

const app = new Hono<{ Variables: { person: Person } }>()
app.use(async (c, next) => {
  await next()
  c.header('X-Content-Type-Options', 'nosniff'); c.header('Referrer-Policy', 'same-origin'); c.header('Cache-Control', 'no-store')
  c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'")
})
// The host ends HTTPS before us, so compare the host name and not the whole address.
app.use(csrf({ origin: (origin, c) => URL.canParse(origin) && new URL(origin).host === c.req.header('host') }))
app.use(bodyLimit({ maxSize: 20 * 1024 * 1024 }))
app.get('/health', (c) => c.text('ok'))
app.get('/enter', (c) => c.html(<SignIn coded={!!code} />))

let tries: number[] = []
app.post('/enter', async (c) => {
  const form = await c.req.parseBody()
  const person = people.find((p) => p.id === form.person)
  const [given, wanted] = [Buffer.from(String(form.code ?? '')), Buffer.from(code)]
  tries = tries.filter((t) => t > Date.now() - 60_000)
  if (tries.length >= 30) return c.html(<SignIn coded error="Too many tries. Wait a minute." />, 429)
  if (code && !(given.length === wanted.length && timingSafeEqual(given, wanted))) { tries.push(Date.now()); return c.html(<SignIn coded error="That access code is not right." />, 401) }
  if (!person) return c.html(<SignIn coded={!!code} error="Choose a person." />, 400)
  await setSignedCookie(c, 'person', person.id, secret, { httpOnly: true, sameSite: 'Lax', secure: production, path: '/', maxAge: 60 * 60 * 24 * 14 })
  return c.redirect('/')
})
app.use(async (c, next) => {
  const id = await getSignedCookie(c, secret, 'person')
  const person = people.find((p) => p.id === id)
  if (!person) return c.redirect('/enter')
  c.set('person', person)
  await next()
})
app.post('/leave', (c) => { deleteCookie(c, 'person', { path: '/' }); return c.redirect('/enter') })

const row = (c: Context) => { const r = store.get(c.req.param('id') ?? ''); if (!r) throw new Missing(); return r }
class Missing extends Error {}
const runs = () => (store.db.query("SELECT count(*) AS n FROM events WHERE what IN ('received the submission', 'added files from the broker', 'corrected a detail') AND who <> 'Inbox' AND at > ?").get(new Date(Date.now() - 86_400_000).toISOString()) as { n: number }).n
const budget = () => { if (runs() >= perDay) throw new Refused('The demo has reached its limit for today. Everything already here still works.') }
async function uploads(value: unknown) {
  const list = (Array.isArray(value) ? value : [value]).filter((f): f is File => f instanceof File && f.size > 0)
  if (!list.length || list.length > 10) throw new Refused('Add between 1 and 10 files.')
  const out: { name: string; bytes: Uint8Array }[] = []
  for (const f of list) {
    const bytes = new Uint8Array(await f.arrayBuffer())
    if (!['.pdf', '.xlsx', '.txt'].some((end) => f.name.toLowerCase().endsWith(end))) throw new Refused(`${f.name} is not a PDF, an .xlsx spreadsheet or a text file.`)
    const name = f.name.slice(-80).toLowerCase()
    const read = await pages(name, bytes).catch(() => { throw new Refused(`${f.name} could not be opened.`) })
    if (!read.some((p) => p.text.trim())) throw new Refused(`${f.name} has no text we can read. It may be a scan.`)
    out.push({ name, bytes })
  }
  return out
}

app.get('/', (c) => c.html(<Inbox person={c.get('person')} rows={store.list()} />))
app.get('/new', (c) => c.html(<New person={c.get('person')} />))
app.post('/new', async (c) => {
  try {
    const form = await c.req.parseBody({ all: true })
    if (!String(form.broker ?? '').trim()) throw new Refused('Add the broker.')
    budget()
    return c.redirect(`/s/${receive(c.get('person'), String(form.broker).trim().slice(0, 80), await uploads(form.files))}`)
  } catch (e) { if (e instanceof Refused) return c.html(<New person={c.get('person')} error={e.message} />, 400); throw e }
})
const page = (c: Context, error?: string) => { const r = row(c); return c.html(<Case person={c.get('person')} row={r} events={store.events(r.id)} error={error} />, error ? 400 : 200) }
app.get('/s/:id', (c) => page(c))

/** Every button on a submission: do it, then show the page again, or say why not. */
const act = (path: string, work: (person: Person, id: string, form: { [key: string]: unknown }) => unknown) => app.post(`/s/:id/${path}`, async (c) => {
  const { id } = row(c)
  try { await work(c.get('person'), id, await c.req.parseBody({ all: true })); return c.redirect(`/s/${id}`) } catch (e) { if (e instanceof Refused) return page(c, e.message); throw e }
})
act('correct', (p, id, f) => { budget(); return correct(p, id, String(f.about), String(f.value ?? ''), String(f.why ?? '')) })
act('email', (p, id, f) => approveEmail(p, id, String(f.subject ?? ''), String(f.body ?? '')))
act('decide', (p, id, f) => decide(p, id, String(f.decision ?? ''), String(f.why ?? '')))
act('files', async (p, id, f) => { budget(); receive(p, store.get(id)!.broker, await uploads(f.files), id) })

const file = (c: Context) => { const f = store.files(row(c).id).find((f) => f.name === c.req.query('name')); if (!f) throw new Missing(); return f }
app.get('/s/:id/file', async (c) => { const f = file(c); return c.html(<FilePage person={c.get('person')} id={c.req.param('id')} name={f.name} all={await pages(f.name, f.bytes)} page={Number(c.req.query('page')) || undefined} quote={c.req.query('quote')} />) })
app.get('/s/:id/original', (c) => { const f = file(c); return c.body(f.bytes.slice().buffer as ArrayBuffer, 200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}` }) })
app.get('/s/:id/record', (c) => { const r = row(c); return c.html(<Record person={c.get('person')} row={r} events={store.events(r.id)} intact={store.intact(r.id)} />) })
app.get('/s/:id/record.json', (c) => { const r = row(c); return c.body(JSON.stringify({ submission: r.id, broker: r.broker, status: r.status, decision: r.decision, intact: store.intact(r.id), events: store.events(r.id) }, null, 2), 200, { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="${r.id}-record.json"` }) })
app.onError((e, c) => { if (e instanceof Missing) return c.text('Not found', 404); if ('getResponse' in e) return (e as any).getResponse(); console.error(e); return c.text('Something went wrong. Nothing was changed.', 500) })

// Anything cut off by a restart goes back to a person instead of hanging.
for (const r of store.list()) if (r.status === 'preparing') { store.setStatus(r.id, 'failed'); store.log(r.id, 'System', 'could not prepare this submission', { error: 'The server restarted.' }) }
export default { port: Number(process.env.PORT ?? 4310), fetch: app.fetch }
