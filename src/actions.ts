import { pages } from './agents/files.ts'
import { queue, write } from './agents/writer.ts'
import { decides, type Person } from './people.ts'
import { standIn } from './policy.ts'
import { prepare } from './prepare.ts'
import { guide } from './rules/guide.ts'
import { check, mayQuote, type Fact, type Submission } from './rules/rules.ts'
import { start, type Job } from './jobs.ts'
import * as store from './store/index.ts'

/** A reason shown to the person who pressed the button. */
export class Refused extends Error {}
const today = () => new Date().toISOString().slice(0, 10)
const open = async (id: string) => {
  const row = await store.get(id)
  if (!row?.prepared) throw new Refused('This submission is still being prepared.')
  if (row.status !== 'open' && row.status !== 'waiting') throw new Refused(row.status === 'decided' ? 'This submission is already decided.' : 'This submission is still being prepared.')
  return { row, prepared: row.prepared }
}
const signs = (person: Person) => { if (person.role === 'compliance') throw new Refused('Compliance can read everything but not change it.') }

export async function logPrepared(id: string, result: store.Prepared, at?: string) {
  await store.log(id, 'Reader', 'read the files', { model: result.reading.usage.model, facts: result.reading.submission, unsupported: result.reading.unsupported }, at)
  await store.log(id, 'Rules', 'checked the guide', { guide: result.guide, ...result.checked }, at)
  await store.log(id, 'Checker', 'searched the policy system', { model: result.checking.usage.model, searches: result.checking.searches, notes: result.checking.notes }, at)
  await store.log(id, 'Writer', 'prepared the case', { model: result.draft.usage.model, recommendation: result.draft.recommendation, summary: result.draft.summary, reasons: result.draft.reasons, email: result.draft.email }, at)
}

/** Runs a job. A failure leaves the submission for a person to handle by hand, never lost. */
export async function run({ id, work }: Job) {
  try {
    if (work === 'rewrite') return await rewrite(id)
    const row = (await store.get(id))!
    const all = (await Promise.all((await store.files(id)).map((f) => pages(f.name, f.bytes)))).flat()
    const result = await prepare(id, row.broker, all, guide, standIn, today())
    await store.save(id, 'open', result)
    await logPrepared(id, result)
  } catch (error) {
    console.error(id, error)
    await store.setStatus(id, 'failed')
    await store.log(id, 'System', 'could not prepare this submission', { error: error instanceof Error ? error.message : String(error) })
  }
}

export async function receive(person: Person, broker: string, uploads: { name: string; bytes: Uint8Array }[], existing?: string) {
  signs(person)
  if (existing && !['open', 'waiting', 'failed'].includes((await store.get(existing))?.status ?? '')) throw new Refused('Files cannot be added to this submission now.')
  const id = existing ?? (await store.create(broker))
  if (existing) await store.setStatus(id, 'preparing')
  const added = []
  for (const u of uploads) added.push(await store.addFile(id, u.name, u.bytes))
  await store.log(id, person.name, existing ? 'added files from the broker' : 'received the submission', { broker, files: added })
  await start(id, 'prepare', run)
  return id
}

/** Work that stopped halfway goes to a person instead of hanging. */
export async function rescue(row: store.Row) {
  if (row.status !== 'preparing' || Date.now() - Date.parse(row.updated) < 5 * 60_000) return row
  await store.setStatus(row.id, 'failed')
  await store.log(row.id, 'System', 'could not prepare this submission', { error: 'It took too long.' })
  return { ...row, status: 'failed' as const }
}

const numbers = ['yearBuilt', 'insuredValue', 'statedTotal']
const dates = ['startDate', 'claimsFrom', 'claimsIssued']

/** Finds one fact by its path, for example `locations.2.yearBuilt`. Only paths that exist can be changed. */
function find(submission: Submission, about: string): Fact<string | number> | null {
  const [head, index, field] = about.split('.')
  const holder: any = head === 'locations' ? submission.locations[Number(index)] : submission
  const key = head === 'locations' ? field : index === undefined ? head : undefined
  const fact = holder && key && Object.hasOwn(holder, key) ? holder[key] : null
  return fact && !Array.isArray(fact) ? fact : null
}

export async function correct(person: Person, id: string, about: string, raw: string, why: string) {
  signs(person)
  const { prepared } = await open(id)
  const fact = find(prepared.reading.submission, about)
  const key = about.split('.').at(-1)!
  if (!fact) throw new Refused('That detail does not exist.')
  if (!raw.trim() || !why.trim()) throw new Refused('Give the correct value and where it came from.')
  const value = numbers.includes(key) ? Number(raw.replaceAll(',', '').replaceAll('$', '')) : raw.trim()
  if (typeof value === 'number' && !(value > 0 && Number.isSafeInteger(value))) throw new Refused('Enter a whole number.')
  if (dates.includes(key) && Number.isNaN(Date.parse(`${value}T00:00:00Z`))) throw new Refused('Enter the date as YYYY-MM-DD.')
  const before = fact.value
  fact.value = value
  fact.source = { file: `Corrected by ${person.name}`, page: 0, quote: why.trim() }
  prepared.reading.unsupported = prepared.reading.unsupported.filter((u) => u !== about)
  prepared.checked = check(prepared.reading.submission, guide, today())
  prepared.guide = guide.version
  await store.log(id, person.name, 'corrected a detail', { about, before, after: value, why: why.trim() })
  await store.log(id, 'Rules', 'checked the guide', { guide: guide.version, ...prepared.checked })
  await store.save(id, 'preparing', prepared)
  await start(id, 'rewrite', run)
}

/** After a correction only the writing is redone. The person's facts stay as they left them. */
async function rewrite(id: string) {
  const { broker, prepared } = (await store.get(id))!
  if (!prepared) throw new Error('There is nothing to rewrite.')
  prepared.draft = await write(prepared.reading.submission, prepared.checked, prepared.reading.unsupported, prepared.checking.notes, broker)
  await store.log(id, 'Writer', 'prepared the case', { model: prepared.draft.usage.model, recommendation: prepared.draft.recommendation, summary: prepared.draft.summary, reasons: prepared.draft.reasons, email: prepared.draft.email })
  await store.save(id, 'open', prepared)
}

/** The demo has no mail server. Approval is recorded, and the email is shown as sent. */
export async function approveEmail(person: Person, id: string, subject: string, body: string) {
  signs(person)
  const { row, prepared } = await open(id)
  if (!prepared.draft.email) throw new Refused('There is no email to send.')
  if (!subject.trim() || !body.trim()) throw new Refused('The email needs a subject and a message.')
  await store.log(id, person.name, 'approved the email to the broker', { to: row.broker, subject, body, edited: subject !== prepared.draft.email.subject || body.replaceAll('\r\n', '\n') !== prepared.draft.email.body })
  await store.setStatus(id, 'waiting')
}

export async function decide(person: Person, id: string, decision: string, why: string) {
  const { prepared } = await open(id)
  if (!decides(person)) throw new Refused('Only an underwriter can decide.')
  if (!['quote', 'decline', 'refer'].includes(decision)) throw new Refused('Choose quote, decline or refer.')
  if (why.trim().length < 10) throw new Refused('Write a sentence on why. It goes in the record.')
  const { checked, reading, draft } = prepared
  if (decision === 'quote') {
    if (queue(checked, reading.unsupported) === 'ask') throw new Refused('Something is still missing or unclear, so this cannot be quoted yet.')
    if (!mayQuote(person.role as 'underwriter' | 'senior' | 'chief', checked.signer)) throw new Refused(`This needs a ${checked.signer === 'chief' ? 'Chief Underwriting Officer' : 'senior underwriter'} to quote. You can refer it.`)
  }
  const detail = { decision, why: why.trim(), recommended: draft.recommendation, followed: decision === draft.recommendation, signer: checked.signer, guide: prepared.guide }
  if (decision === 'refer') {
    if (person.role === 'chief') throw new Refused('There is nobody above you to refer this to.')
    const above = person.role === 'underwriter' ? 'senior' : 'chief'
    // From here only the person above can quote, whatever the size.
    if (!mayQuote(checked.signer, above)) checked.signer = above
    await store.log(id, person.name, 'referred it upward', { ...detail, signer: checked.signer })
    await store.save(id, 'open', prepared)
    return
  }
  if (!(await store.decide(id, decision))) throw new Refused('This submission is already decided.')
  await store.log(id, person.name, decision === 'quote' ? 'decided to quote' : 'declined it', detail)
}
