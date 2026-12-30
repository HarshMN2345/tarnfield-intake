import { expect, test } from 'bun:test'
import { cases } from '../samples/cases.ts'
import { guide } from '../src/rules/guide.ts'
import { check } from '../src/rules/rules.ts'

const fact = <T>(value: T | null) => ({ value })

test.each(cases.map((c) => [c.id, c] as const))('%s gives the expected findings when read perfectly', (_, c) => {
  const result = check({
    insured: fact(c.insured), industry: fact(c.industry), startDate: fact(c.start), statedTotal: fact(c.statedTotal),
    claimsFrom: fact(c.claims?.from ?? null), claimsIssued: fact(c.claims?.issued ?? null),
    locations: c.places.map((p) => ({ address: fact(p.address), state: fact(p.state), building: fact(p.building), yearBuilt: fact(p.year), insuredValue: fact(p.value) })),
  }, guide, '2026-12-30')
  expect(result.findings.map((f) => `${f.kind}:${f.about}`)).toEqual(c.expect.findings)
  expect(result.signer).toBe(c.expect.signer)
})
