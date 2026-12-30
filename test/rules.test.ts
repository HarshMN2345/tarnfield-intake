import { expect, test } from 'bun:test'
import { guide } from '../src/rules/guide.ts'
import { authority, check, mayQuote, type Submission } from '../src/rules/rules.ts'

const fact = <T>(value: T | null) => ({ value })
const place = (address: string, insuredValue: number, yearBuilt: number | null = 1998, state = 'OH', building = 'Joisted masonry') => ({
  address: fact(address), state: fact(state), building: fact(building), yearBuilt: fact(yearBuilt), insuredValue: fact(insuredValue),
})
/** The example drawn in the client's brief: three Ohio sites, $18.4m, one year built missing. */
const delmar = (change: Partial<Submission> = {}): Submission => ({
  insured: fact('Delmar Print Works'), industry: fact('Commercial printing'), startDate: fact('2027-03-01'), statedTotal: fact(18_400_000),
  claimsFrom: fact('2021-12-15'), claimsIssued: fact('2026-12-15'),
  locations: [place('Dayton', 7_200_000), place('Toledo', 6_100_000), place('Akron', 5_100_000, null)], ...change,
})
const run = (submission: Submission, today = '2026-12-30') => check(submission, guide, today)
const kinds = (submission: Submission, today?: string) => run(submission, today).findings.map((f) => `${f.kind}:${f.about}`)

test('finds the missing year built and sends $18.4m to a senior', () => {
  expect(kinds(delmar())).toEqual(['missing:locations.2.yearBuilt'])
  expect(run(delmar())).toMatchObject({ total: 18_400_000, signer: 'senior' })
})

test('limits include the exact amount', () => {
  expect([10_000_000, 10_000_001, 50_000_000, 50_000_001].map((n) => authority(n, guide.limits))).toEqual(['underwriter', 'senior', 'senior', 'chief'])
})

test('an exception is referred whatever its size', () => {
  const small = delmar({ statedTotal: fact(900_000), locations: [place('Miami', 900_000, 2001, 'FL')] })
  expect(kinds(small)).toEqual(['exception:locations.0.state'])
  expect(run(small).signer).toBe('senior')
})

test('claims history must cover five years and be at most 90 days old', () => {
  expect(kinds(delmar({ claimsFrom: fact('2023-01-01') }))).toContain('missing:claimsFrom')
  expect(kinds(delmar(), '2027-03-15')).not.toContain('missing:claimsIssued')
  expect(kinds(delmar(), '2027-03-16')).toContain('missing:claimsIssued')
})

test('a wrong total is flagged and never lowers the signer', () => {
  const low = run(delmar({ statedTotal: fact(8_400_000) }))
  expect(low.findings.map((f) => f.kind)).toContain('conflict')
  expect(low).toMatchObject({ total: 18_400_000, signer: 'senior' })
})

test('only enough authority may quote', () => {
  expect(mayQuote('underwriter', 'senior')).toBe(false)
  expect(mayQuote('chief', 'senior')).toBe(true)
})
