import type { Level } from './rules/rules.ts'

export type Person = { id: string; name: string; title: string; role: 'assistant' | 'compliance' | Level }

/** Demo staff. In production this comes from the client's own sign-in. */
export const people: Person[] = [
  { id: 'priya', name: 'Priya Nair', title: 'Underwriting assistant', role: 'assistant' },
  { id: 'tom', name: 'Tom Reyes', title: 'Underwriter, up to $10m', role: 'underwriter' },
  { id: 'helen', name: 'Helen Marsh', title: 'Senior underwriter, up to $50m', role: 'senior' },
  { id: 'grace', name: 'Grace Lindqvist', title: 'Chief Underwriting Officer', role: 'chief' },
  { id: 'omar', name: 'Omar Haddad', title: 'Compliance lead, read only', role: 'compliance' },
]
export const decides = (person: Person) => person.role === 'underwriter' || person.role === 'senior' || person.role === 'chief'
