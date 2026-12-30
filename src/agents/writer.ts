import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'
import type { check, Submission } from '../rules/rules.ts'
import type { Note } from './checker.ts'
import { client, fallback, model, untrusted, type Usage } from './client.ts'

export type Queue = 'outside' | 'ask' | 'ready'
type Checked = ReturnType<typeof check>

export function queue(checked: Checked, unsupported: string[]): Queue {
  if (checked.findings.some((f) => f.kind === 'exception')) return 'outside'
  return checked.findings.length || unsupported.length ? 'ask' : 'ready'
}

/** The writer can only choose from these, so it cannot suggest a quote on a file that is not ready. */
const allowed = { outside: ['refer', 'decline'], ask: ['ask_broker'], ready: ['quote', 'refer', 'decline'] } as const

/** Writes the case for the underwriter and drafts the broker email. A person approves both. */
export async function write(submission: Submission, checked: Checked, unsupported: string[], notes: Note[], broker: string) {
  const at = queue(checked, unsupported)
  const refs = [
    'insured', 'industry', 'startDate', 'statedTotal', 'claimsFrom', 'claimsIssued',
    ...submission.locations.map((_, i) => `locations.${i}`), ...checked.findings.map((_, i) => `finding.${i}`), ...notes.map((_, i) => `note.${i}`),
  ]
  const asks = checked.findings.some((f) => f.kind !== 'exception')
  const schema = z.object({
    recommendation: z.enum(allowed[at]),
    summary: z.string(),
    reasons: z.array(z.object({ text: z.string(), basis: z.enum(refs as [string, ...string[]]) })),
    email: z.object({ subject: z.string(), body: z.string() }).nullable(),
  })
  const message = await client.beta.messages.parse({
    ...fallback,
    model,
    max_tokens: 8_000,
    output_config: { effort: 'medium', format: betaZodOutputFormat(schema) },
    system: `You prepare commercial insurance submissions for Tarnfield's underwriters, who make every decision.
Use only the facts, findings and notes you are given. Do not add market knowledge, prices or opinions about the insured.
- summary: two sentences at most, the most important thing first.
- reasons: up to five, each one sentence, each naming the item it rests on.
- recommendation: your suggestion. Mention any same_business or instruction note in the reasons.
- email: ${asks ? 'a short, polite email asking the broker for exactly what is missing or unclear. Name the location or document. Do not mention our guide, other brokers, a decision or a price. Sign it "Tarnfield Underwriting".' : 'null, nothing is needed from the broker.'}
Write in plain American English with no jargon.
${untrusted}`,
    messages: [{ role: 'user', content: JSON.stringify({ broker, submission, total: checked.total, signer: checked.signer, findings: checked.findings.map((f, i) => ({ ref: `finding.${i}`, ...f })), unsupported, notes: notes.map((n, i) => ({ ref: `note.${i}`, ...n })) }) }],
  })
  const out = message.parsed_output
  if (!out) throw new Error(`The writer stopped without an answer: ${message.stop_reason}`)
  const usage: Usage = { model: message.model, input: message.usage.input_tokens, output: message.usage.output_tokens }
  return { ...out, email: asks ? out.email : null, queue: at, usage }
}
