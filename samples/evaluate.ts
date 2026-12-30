import { mkdir, readdir, writeFile } from 'node:fs/promises'
import { pages } from '../src/agents/files.ts'
import { prepare } from '../src/prepare.ts'
import { standIn } from '../src/policy.ts'
import { guide } from '../src/rules/guide.ts'
import { cases } from './cases.ts'

/** Runs the agents on every sample and compares them with the answer key. */
const only = process.argv.slice(2)
await mkdir(new URL('./results/', import.meta.url), { recursive: true })
let [right, wrong, input, output] = [0, 0, 0, 0]
const lines = await Promise.all(cases.filter((c) => !only.length || only.includes(c.id)).map(async (c) => {
  const dir = new URL(`./files/${c.id}/`, import.meta.url)
  const all = (await Promise.all((await readdir(dir)).sort().map(async (file) => pages(file, await Bun.file(new URL(file, dir)).bytes())))).flat()
  const started = Date.now()
  try {
    const result = await prepare(c.id, c.broker, all, guide, standIn, '2026-12-30')
    const seconds = Math.round((Date.now() - started) / 1000)
    await writeFile(new URL(`./results/${c.id}.json`, import.meta.url), JSON.stringify({ ...result, seconds }, null, 2))
    const got = result.reading.submission
    const pairs: [string, unknown, unknown][] = [
      ['insured', got.insured.value, c.insured], ['industry', got.industry.value, c.industry], ['start', got.startDate.value, c.start], ['total', got.statedTotal.value, c.statedTotal],
      ['claimsFrom', got.claimsFrom.value, c.claims?.from ?? null], ['claimsIssued', got.claimsIssued.value, c.claims?.issued ?? null], ['locations', got.locations.length, c.places.length],
      ...c.places.flatMap((p, i): [string, unknown, unknown][] => {
        const l = got.locations[i]
        return [[`${i}.address`, l?.address.value, p.address], [`${i}.state`, l?.state.value, p.state], [`${i}.building`, l?.building.value, p.building], [`${i}.year`, l?.yearBuilt.value, p.year], [`${i}.value`, l?.insuredValue.value, p.value]]
      }),
    ]
    const bad = pairs.filter(([, a, b]) => a !== b)
    right += pairs.length - bad.length
    wrong += bad.length
    for (const u of [result.reading.usage, result.checking.usage, result.draft.usage]) { input += u.input; output += u.output }
    const found = result.checked.findings.map((f) => `${f.kind}:${f.about}`)
    const same = JSON.stringify(found) === JSON.stringify(c.expect.findings) && result.checked.signer === c.expect.signer
    return [`${same && !bad.length ? 'ok  ' : 'FAIL'} ${c.id} ${seconds}s ${result.draft.queue} -> ${result.draft.recommendation} (${result.checked.signer})`,
      ...bad.map(([k, a, b]) => `     read ${k}: ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`), ...(same ? [] : [`     found ${found}, expected ${c.expect.findings}`]),
      ...result.reading.unsupported.map((u) => `     no support for ${u}`), ...result.checking.notes.map((n) => `     note ${n.kind} ${n.record ?? ''}: ${n.detail}`)].join('\n')
  } catch (error) { return `ERROR ${c.id}: ${error instanceof Error ? error.message : error}` }
}))
console.log(lines.join('\n'))
console.log(`\nfields right ${right} of ${right + wrong}; tokens in ${input}, out ${output}; about $${((input * 4 + output * 20) / 1e6).toFixed(2)}`)
