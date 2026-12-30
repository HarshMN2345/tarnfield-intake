export type Guide = {
  version: string
  industries: string[]
  buildings: string[]
  states: string[]
  limits: { underwriter: number; senior: number }
  claims: { years: number; maxAgeDays: number }
}

/** Limits and claims rules are the client's. The three lists are ours, written for the demo. */
export const guide: Guide = {
  version: '2027-Q1',
  industries: ['Commercial printing', 'Machine shop', 'Food processing', 'Furniture manufacturing', 'Wholesale distribution', 'Office', 'Retail', 'Hotel'],
  buildings: ['Fire resistive', 'Masonry non-combustible', 'Non-combustible', 'Joisted masonry'],
  states: ['OH', 'IN', 'MI', 'PA', 'IL', 'WI', 'KY', 'TN', 'NC', 'VA'],
  limits: { underwriter: 10_000_000, senior: 50_000_000 },
  claims: { years: 5, maxAgeDays: 90 },
}
