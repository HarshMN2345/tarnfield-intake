import type { Guide } from './guide.ts'

/** A value an agent read, and where it read it. `null` means the documents do not say. */
export type Fact<T> = { value: T | null; source?: { file: string; page: number; quote: string } }

export type Location = {
  address: Fact<string>
  state: Fact<string>
  building: Fact<string>
  yearBuilt: Fact<number>
  insuredValue: Fact<number>
}

export type Submission = {
  insured: Fact<string>
  industry: Fact<string>
  startDate: Fact<string>
  statedTotal: Fact<number>
  claimsFrom: Fact<string>
  claimsIssued: Fact<string>
  locations: Location[]
}

export type Level = 'underwriter' | 'senior' | 'chief'
export type Finding = { kind: 'missing' | 'conflict' | 'exception'; rule: string; about: string; detail: string }

const DAY = 86_400_000
const date = (iso: string) => Date.parse(`${iso}T00:00:00Z`)

/** Who may sign, from the insured value alone. */
export function authority(total: number, limits: Guide['limits']): Level {
  if (total <= limits.underwriter) return 'underwriter'
  return total <= limits.senior ? 'senior' : 'chief'
}

export function check(submission: Submission, guide: Guide, today: string) {
  const findings: Finding[] = []
  const add = (kind: Finding['kind'], rule: string, about: string, detail: string) => findings.push({ kind, rule, about, detail })
  const { insured, industry, startDate, statedTotal, claimsFrom, claimsIssued, locations } = submission

  if (!insured.value) add('missing', 'required', 'insured', 'The name of the insured is missing.')
  if (!startDate.value) add('missing', 'required', 'startDate', 'The start date is missing.')
  if (!industry.value) add('missing', 'required', 'industry', 'The industry is missing.')
  else if (!guide.industries.includes(industry.value)) add('exception', 'industry', 'industry', `${industry.value} is not on the list of accepted industries.`)

  if (!locations.length) add('missing', 'required', 'locations', 'There is no schedule of locations.')
  locations.forEach((location, i) => {
    const about = `locations.${i}`
    const name = location.address.value ?? `Location ${i + 1}`
    if (!location.address.value) add('missing', 'required', `${about}.address`, `${name} has no address.`)
    if (!location.yearBuilt.value) add('missing', 'required', `${about}.yearBuilt`, `${name} has no year built.`)
    if (location.insuredValue.value === null) add('missing', 'required', `${about}.insuredValue`, `${name} has no insured value.`)
    if (!location.state.value) add('missing', 'required', `${about}.state`, `${name} has no state.`)
    else if (!guide.states.includes(location.state.value)) add('exception', 'state', `${about}.state`, `${name} is in ${location.state.value}, which is not an accepted state.`)
    if (!location.building.value) add('missing', 'required', `${about}.building`, `${name} has no building type.`)
    else if (!guide.buildings.includes(location.building.value)) add('exception', 'building', `${about}.building`, `${name} is ${location.building.value}, which is not an accepted building type.`)
  })

  if (!claimsFrom.value || !claimsIssued.value) add('missing', 'claims', 'claims', 'There is no dated claims history.')
  else {
    const since = new Date(date(claimsIssued.value))
    since.setUTCFullYear(since.getUTCFullYear() - guide.claims.years)
    if (date(claimsFrom.value) > since.getTime()) add('missing', 'claims', 'claimsFrom', `The claims history covers less than ${guide.claims.years} years.`)
    const age = Math.floor((date(today) - date(claimsIssued.value)) / DAY)
    if (age > guide.claims.maxAgeDays) add('missing', 'claims', 'claimsIssued', `The claims history was issued ${age} days ago. The limit is ${guide.claims.maxAgeDays}.`)
  }

  const listed = locations.reduce((sum, location) => sum + (location.insuredValue.value ?? 0), 0)
  if (locations.length && locations.every((location) => location.insuredValue.value !== null) && statedTotal.value !== null && statedTotal.value !== listed)
    add('conflict', 'total', 'statedTotal', `The stated total is $${statedTotal.value.toLocaleString('en-US')} but the locations add up to $${listed.toLocaleString('en-US')}.`)

  // The higher figure decides who signs, so a wrong total can never lower the authority needed.
  const total = Math.max(listed, statedTotal.value ?? 0)
  const exception = findings.some((finding) => finding.kind === 'exception')
  const bySize = authority(total, guide.limits)
  return { findings, total, signer: exception && bySize === 'underwriter' ? ('senior' as const) : bySize }
}

/** Checked on the server when a person decides, whatever the screen showed. */
export function mayQuote(person: Level, signer: Level) {
  const order: Level[] = ['underwriter', 'senior', 'chief']
  return order.indexOf(person) >= order.indexOf(signer)
}
