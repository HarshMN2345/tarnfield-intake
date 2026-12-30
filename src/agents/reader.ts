import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'
import type { Guide } from '../rules/guide.ts'
import type { Fact, Submission } from '../rules/rules.ts'
import { client, fallback, model, untrusted, type Usage } from './client.ts'
import { supported, type Page } from './files.ts'

const fact = <T extends z.ZodType>(value: T) => z.object({ value: value.nullable(), file: z.string(), page: z.number().int(), quote: z.string() })
const text = fact(z.string())
const number = fact(z.number())
const schema = z.object({
  insured: text, industry: text, startDate: text, statedTotal: number, claimsFrom: text, claimsIssued: text,
  locations: z.array(z.object({ address: text, state: text, building: text, yearBuilt: number, insuredValue: number })),
})

/** Reads the files into facts. A fact whose quote is not on the page it names is listed in `unsupported`. */
export async function read(all: Page[], guide: Guide) {
  const message = await client.beta.messages.parse({
    ...fallback,
    model,
    max_tokens: 16_000,
    output_config: { effort: 'medium', format: betaZodOutputFormat(schema) },
    system: `You read commercial insurance submissions for Tarnfield, so an underwriter can rely on every detail.
For each field give the value and where it is: the file, the page, and a short quote copied exactly from that page. For a spreadsheet, quote the part of the row that holds the value.
If the files do not state a value, return null with an empty quote and page 0. Never work out or guess a value.
- statedTotal is the total insured value the application states, not your own sum.
- claimsFrom and claimsIssued are the first day the loss run covers and the day it was issued.
- Dates are YYYY-MM-DD. States are two letters.
- industry: if it plainly matches one of these, use that name, otherwise use the document's words: ${guide.industries.join(', ')}.
- building: likewise for: ${guide.buildings.join(', ')}.
${untrusted}`,
    messages: [{ role: 'user', content: all.map((p) => `<page file="${p.file}" page="${p.page}">\n${p.text}\n</page>`).join('\n\n') }],
  })
  const out = message.parsed_output
  if (!out) throw new Error(`The reader stopped without an answer: ${message.stop_reason}`)

  const unsupported: string[] = []
  const keep = <T extends string | number>(about: string, f: { value: T | null; file: string; page: number; quote: string }): Fact<T> => {
    if (f.value === null) return { value: null }
    const source = { file: f.file, page: f.page, quote: f.quote }
    if (!supported(f.value, source, all)) unsupported.push(about)
    return { value: f.value, source }
  }
  const submission: Submission = {
    insured: keep('insured', out.insured), industry: keep('industry', out.industry), startDate: keep('startDate', out.startDate),
    statedTotal: keep('statedTotal', out.statedTotal), claimsFrom: keep('claimsFrom', out.claimsFrom), claimsIssued: keep('claimsIssued', out.claimsIssued),
    locations: out.locations.map((l, i) => ({
      address: keep(`locations.${i}.address`, l.address), state: keep(`locations.${i}.state`, l.state), building: keep(`locations.${i}.building`, l.building),
      yearBuilt: keep(`locations.${i}.yearBuilt`, l.yearBuilt), insuredValue: keep(`locations.${i}.insuredValue`, l.insuredValue),
    })),
  }
  const usage: Usage = { model: message.model, input: message.usage.input_tokens, output: message.usage.output_tokens }
  return { submission, unsupported, usage }
}
