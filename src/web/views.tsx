/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */
import { raw } from 'hono/html'
import type { Child } from 'hono/jsx'
import type { Page } from '../agents/files.ts'
import { queue } from '../agents/writer.ts'
import { decides, people, type Person } from '../people.ts'
import type { Fact } from '../rules/rules.ts'
import type { Event, Row } from '../store/index.ts'
import css from './style.css' with { type: 'text' }

const money = (n: number) => `$${n.toLocaleString('en-US')}`
const time = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' })
const signers = { underwriter: 'Underwriter', senior: 'Senior underwriter', chief: 'Chief Underwriting Officer' }
const advice = { quote: 'Quote', refer: 'Refer', decline: 'Decline', ask_broker: 'Ask the broker first' }
const names: Record<string, string> = { insured: 'Insured', industry: 'Industry', startDate: 'Start date', statedTotal: 'Stated total', claimsFrom: 'Claims covered from', claimsIssued: 'Claims report issued', address: 'Address', state: 'State', building: 'Building type', yearBuilt: 'Year built', insuredValue: 'Insured value' }
const show = (key: string, value: string | number) => (key === 'statedTotal' || key === 'insuredValue') ? money(value as number) : String(value)

export function Layout({ title, person, error, refresh, children }: { title: string; person?: Person | null; error?: string; refresh?: boolean; children?: Child }) {
  return <>{raw('<!doctype html>')}<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />{refresh && <meta http-equiv="refresh" content="3" />}<title>{`${title} · Tarnfield`}</title><style>{raw(css as unknown as string)}</style></head>
    <body>{person && <header><a href="/"><strong>Tarnfield submissions</strong></a><a href="/new">Add a submission</a><form method="post" action="/leave"><span>{person.name}, {person.title}</span><button>Switch</button></form></header>}
      <main>{error && <p class="error" role="alert">{error}</p>}{children}</main></body></html></>
}

export const SignIn = ({ error, coded }: { error?: string; coded: boolean }) => <Layout title="Sign in" error={error}>
  <div class="top"><div><h1>Tarnfield submissions</h1><p class="soft">Choose who you are for this demo. Each person can do different things.</p></div></div>
  <form method="post" action="/enter" class="people">{coded && <label>Access code<input name="code" type="password" required autocomplete="off" /></label>}
    {people.map((p) => <button name="person" value={p.id}><strong>{p.name}</strong><br /><span class="soft">{p.title}</span></button>)}</form></Layout>

const groups = [
  { at: 'ready', title: 'Ready to decide', help: 'Complete and inside the guide.' },
  { at: 'ask', title: 'Ask the broker', help: 'Something is missing or does not agree. The email is drafted.' },
  { at: 'outside', title: 'Outside the guide', help: 'Breaks a rule in the appetite guide, so it is referred or declined.' },
] as const

export function Inbox({ person, rows }: { person: Person; rows: Row[] }) {
  const live = rows.filter((r) => r.status === 'open' && r.prepared)
  const next = (r: Row) => r.prepared!.checked.findings.map((f) => f.detail).concat(r.prepared!.checking.notes.flatMap((n) => n.kind === 'same_business' ? ['Another broker sent the same business.'] : n.kind === 'instruction' ? ['A file tries to instruct the agents.'] : []))
  const other = rows.filter((r) => r.status !== 'open' || !r.prepared)
  const state = { preparing: 'Being prepared', waiting: 'Waiting for the broker', failed: 'Needs to be handled by hand', decided: '', open: '' }
  return <Layout title="Submissions" person={person} refresh={rows.some((r) => r.status === 'preparing')}>
    <div class="top"><h1>{live.length} submissions need a person</h1></div>
    {groups.map((g) => { const items = live.filter((r) => queue(r.prepared!.checked, r.prepared!.reading.unsupported) === g.at); return <section class="wide"><h2>{g.title} ({items.length})</h2><p class="soft">{g.help}</p>
      {items.length > 0 && <table><tr><th>Insured</th><th>Broker</th><th class="right">Insured value</th><th>Who can quote</th><th>What to know</th><th>Received</th></tr>
        {items.map((r) => <tr><td><a href={`/s/${r.id}`}>{r.prepared!.reading.submission.insured.value ?? 'Name missing'}</a></td><td>{r.broker}</td><td class="right">{money(r.prepared!.checked.total)}</td><td>{signers[r.prepared!.checked.signer]}</td><td>{next(r).join(' ') || 'Nothing outstanding.'}</td><td>{time(r.received)}</td></tr>)}</table>}</section> })}
    {other.length > 0 && <section class="wide"><h2>Everything else ({other.length})</h2><table>{other.map((r) => <tr><td><a href={`/s/${r.id}`}>{r.prepared?.reading.submission.insured.value ?? `From ${r.broker}`}</a></td><td>{r.broker}</td><td>{r.status === 'decided' ? (r.decision === 'quote' ? 'Quoted' : 'Declined') : state[r.status]}</td><td>{time(r.received)}</td></tr>)}</table></section>}
  </Layout>
}

export const New = ({ person, error }: { person: Person; error?: string }) => <Layout title="Add a submission" person={person} error={error}><div class="top"><h1>Add a submission</h1></div>
  <section style="max-width:560px"><p>Add the broker's files. The agents read them in under a minute.</p><form method="post" action="/new" enctype="multipart/form-data"><label>Broker<input name="broker" required maxlength={80} /></label><label>Email, PDFs and spreadsheets<input name="files" type="file" multiple required accept=".pdf,.xlsx,.txt" /></label><button>Add submission</button></form></section></Layout>

function Detail({ id, about, name, fact, bad, edit }: { id: string; about: string; name: string; fact: Fact<string | number>; bad: boolean; edit: boolean }) {
  const { value, source } = fact
  return <tr><td class="soft">{names[name]}</td><td>{value === null ? <strong class="red">Not found</strong> : show(name, value)}{bad && <div class="amber small">Could not be matched to the file. Please check.</div>}</td>
    <td class="small">{source && (source.page ? <a href={`/s/${id}/file?name=${encodeURIComponent(source.file)}&page=${source.page}&quote=${encodeURIComponent(source.quote)}`}>{source.file}</a> : <span>{source.file}: {source.quote}</span>)}</td>
    <td class="small">{edit && <details><summary>Correct</summary><form method="post" action={`/s/${id}/correct`}><input type="hidden" name="about" value={about} /><label>{names[name]}<input name="value" required value={value === null ? '' : String(value)} /></label><label>Where this came from<input name="why" required maxlength={300} /></label><button>Save</button></form></details>}</td></tr>
}

export function Case({ person, row, events, error }: { person: Person; row: Row; events: Event[]; error?: string }) {
  const { id, prepared, status } = row
  const files = events.flatMap((e) => (e.detail as { files?: { name: string }[] }).files ?? [])
  const AddFiles = () => person.role === 'compliance' ? null : <details><summary>Add files from the broker</summary><form method="post" action={`/s/${id}/files`} enctype="multipart/form-data"><label>Files<input name="files" type="file" multiple required accept=".pdf,.xlsx,.txt" /></label><button>Add and prepare again</button></form></details>
  if (!prepared || status === 'preparing') return <Layout title="Submission" person={person} error={error} refresh={status === 'preparing'}><div class="top"><h1>From {row.broker}</h1></div><section>{status === 'preparing' ? <p>The agents are reading the files. This page updates by itself.</p> : <><p>The agents could not prepare this one, so it needs to be handled by hand. The files are safe.</p><AddFiles /></>}{files.map((f) => <p><a href={`/s/${id}/file?name=${encodeURIComponent(f.name)}`}>{f.name}</a></p>)}</section></Layout>
  const { reading, checked, checking, draft } = prepared
  const s = reading.submission
  const active = status === 'open' || status === 'waiting'
  const edit = active && person.role !== 'compliance'
  const at = queue(checked, reading.unsupported)
  const facts = (o: object, prefix: string) => Object.entries(o).filter(([, f]) => f && !Array.isArray(f)).map(([name, f]) => <Detail id={id} about={prefix + name} name={name} fact={f} bad={reading.unsupported.includes(prefix + name)} edit={edit} />)
  const last = events.findLast((e) => ['decided to quote', 'declined it'].includes(e.what))
  return <Layout title={s.insured.value ?? 'Submission'} person={person} error={error}>
    <div class="top"><div><h1>{s.insured.value ?? 'Name missing'}</h1><div class="soft">{s.industry.value ?? 'Industry missing'}, from {row.broker}. Received {time(row.received)}.</div></div><div class="right"><strong style="font-size:20px">{money(checked.total)}</strong><div class="soft">{signers[checked.signer]} to quote</div></div></div>
    <div class="columns"><div>
      <section><h2>Suggested: {advice[draft.recommendation]}</h2><p>{draft.summary}</p><ul>{draft.reasons.map((r) => <li>{r.text}</li>)}</ul></section>
      {(checked.findings.length > 0 || checking.notes.length > 0) && <section><h2>To look at</h2><ul>{checked.findings.map((f) => <li><strong class={f.kind === 'exception' ? 'red' : 'amber'}>{{ missing: 'Missing', conflict: 'Does not agree', exception: 'Outside the guide' }[f.kind]}.</strong> {f.detail}</li>)}{checking.notes.map((n) => <li><strong>{{ same_business: 'Sent twice', history: 'Known to us', disagreement: 'Does not agree', instruction: 'Tries to instruct the agents' }[n.kind]}.</strong> {n.detail}</li>)}</ul></section>}
      <section class="wide"><h2>Details and where they came from</h2><table>{facts(s, '')}</table>{s.locations.map((l, i) => <><h2 style="margin-top:20px">Location {i + 1}</h2><table>{facts(l, `locations.${i}.`)}</table></>)}</section>
    </div><div class="side">
      {active ? <section><h2>Decision</h2>{decides(person) ? <form method="post" action={`/s/${id}/decide`}>{at === 'ask' && <p class="amber">Cannot be quoted until the missing details are in.</p>}<div class="choices">{(['quote', 'refer', 'decline'] as const).map((d) => <label><input type="radio" name="decision" value={d} required /> {advice[d]}</label>)}</div><label>Why<textarea name="why" required minlength={10} maxlength={2000} /></label><button>Record decision</button></form> : <p class="soft">An underwriter makes this decision.</p>}</section>
        : <section><h2>{row.decision === 'quote' ? 'Quoted' : 'Declined'}</h2>{last && <><p>{(last.detail as { why: string }).why}</p><p class="soft">{last.who}, {time(last.at)}</p></>}</section>}
      {active && draft.email && <section><h2>{status === 'waiting' ? 'Email approved, waiting for the broker' : `Email to ${row.broker}`}</h2>{status === 'waiting' || !edit ? <><p><strong>{draft.email.subject}</strong></p>{status === 'waiting' ? <p class="soft">The approved wording is in the record.</p> : <pre>{draft.email.body}</pre>}</> : <form method="post" action={`/s/${id}/email`}><label>Subject<input name="subject" required value={draft.email.subject} /></label><label>Message<textarea name="body" required style="min-height:250px">{draft.email.body}</textarea></label><button>Approve and send</button><p class="soft small" style="margin:8px 0 0">Demo: no real email leaves this app.</p></form>}</section>}
      <section><h2>Files</h2>{files.map((f) => <p><a href={`/s/${id}/file?name=${encodeURIComponent(f.name)}`}>{f.name}</a></p>)}{active && <AddFiles />}</section>
      <p><a href={`/s/${id}/record`}>Full record of this submission</a></p>
    </div></div></Layout>
}

function Marked({ text, quote }: { text: string; quote?: string }) {
  const at = quote ? text.toLowerCase().indexOf(quote.toLowerCase()) : -1
  return at < 0 ? <pre>{text}</pre> : <pre>{text.slice(0, at)}<mark>{text.slice(at, at + quote!.length)}</mark>{text.slice(at + quote!.length)}</pre>
}
export const File = ({ person, id, name, all, page, quote }: { person: Person; id: string; name: string; all: Page[]; page?: number; quote?: string }) => <Layout title={name} person={person}><div class="top"><div><h1>{name}</h1><a href={`/s/${id}`}>Back to the submission</a></div><a class="button plain" href={`/s/${id}/original?name=${encodeURIComponent(name)}`}>Open the original</a></div>
  {all.map((p) => <section><h2>Page {p.page}</h2><Marked text={p.text} quote={!page || p.page === page ? quote : undefined} /></section>)}</Layout>

export const Record = ({ person, row, events, intact }: { person: Person; row: Row; events: Event[]; intact: boolean }) => <Layout title="Record" person={person}><div class="top"><div><h1>Record: {row.prepared?.reading.submission.insured.value ?? row.broker}</h1><p class="soft">{intact ? 'Checked just now: every entry is in place and unchanged.' : <strong class="red">Warning: this record has been altered.</strong>}</p><a class="noprint" href={`/s/${row.id}`}>Back to the submission</a></div><a class="button plain noprint" href={`/s/${row.id}/record.json`}>Download for audit</a></div>
  <section>{events.map((e) => { const d = e.detail as Record<string, any>; return <div style="padding:12px 0;border-bottom:1px solid var(--line)"><div><strong>{e.who}</strong> {e.what} <span class="soft">{time(e.at)} ET{d.model ? `, model ${d.model}` : ''}{d.guide ? `, guide ${d.guide}` : ''}</span></div>
    {d.why && <p style="margin:4px 0">{d.about ? `Changed ${d.about} from ${d.before ?? 'not found'} to ${d.after}. ` : ''}Reason: {d.why}{d.recommended ? ` The suggestion was: ${advice[d.recommended as keyof typeof advice]}.` : ''}</p>}{d.summary && <p style="margin:4px 0">Suggested {advice[d.recommendation as keyof typeof advice].toLowerCase()}. {d.summary}</p>}{d.findings && <p style="margin:4px 0">{d.findings.length ? d.findings.map((f: { detail: string }) => f.detail).join(' ') : 'Nothing found.'}</p>}{d.searches && <p style="margin:4px 0">Searched for: {d.searches.join(', ')}. {d.notes.map((n: { detail: string }) => n.detail).join(' ')}</p>}
    <details class="small noprint"><summary>Everything recorded</summary><pre>{JSON.stringify(e.detail, null, 2)}</pre><p class="soft">Fingerprint {e.hash}</p></details></div> })}</section></Layout>
