export type PolicyRecord = { id: string; type: 'policy' | 'submission'; insured: string; addresses: string[]; broker: string; status: string; date: string }

/** What we need from the client's policy system. They confirmed an API that creates and reads records. */
export type PolicySystem = { search(words: string, except: string): Promise<PolicyRecord[]> }

/** Stand-in for the demo. `date` is when the record was opened. */
export const records: PolicyRecord[] = [
  { id: 'SUB-kessler', type: 'submission', insured: 'Kessler Machine Shop', addresses: ['1720 Harding Ave, Fort Wayne'], broker: 'Pike and Lowe', status: 'open', date: '2026-12-22' },
  { id: 'POL-20311', type: 'policy', insured: 'Tolland Furniture', addresses: ['61 Mill Rd, High Point'], broker: 'Halden Brokerage', status: 'expired, not renewed by the insured', date: '2023-02-01' },
  { id: 'POL-20877', type: 'policy', insured: 'Benton Hotel Group', addresses: ['41 River St, Memphis'], broker: 'Orchard Risk', status: 'active', date: '2025-06-01' },
  { id: 'SUB-ridgely', type: 'submission', insured: 'Ridgely Packaging', addresses: ['88 Packers Way, Joliet'], broker: 'Westmere Insurance', status: 'open', date: '2026-12-18' },
]

export const standIn: PolicySystem = {
  search: async (words, except) => {
    const wanted = words.toLowerCase().trim()
    return records.filter((r) => r.id !== `SUB-${except}` && [r.insured, ...r.addresses].some((text) => text.toLowerCase().includes(wanted)))
  },
}
