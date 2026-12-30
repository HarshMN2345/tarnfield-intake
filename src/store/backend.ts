import type { prepare } from '../prepare.ts'

export type Prepared = Awaited<ReturnType<typeof prepare>>
export type Status = 'preparing' | 'open' | 'waiting' | 'decided' | 'failed'
export type Row = { id: string; broker: string; received: string; updated: string; status: Status; prepared: Prepared | null; decision: string | null }
export type Event = { submission: string; seq: number; at: string; who: string; what: string; detail: unknown; previous: string; hash: string }
export type Stored = { name: string; sha256: string; bytes: Uint8Array }

/** Where submissions live: a local file on a developer's machine, Appwrite online. */
export type Backend = {
  list(): Promise<Row[]>
  get(id: string): Promise<Row | null>
  insert(row: Row): Promise<void>
  update(id: string, change: Partial<Omit<Row, 'id'>>): Promise<void>
  /** True for the first caller only, so two people cannot both decide. */
  claim(id: string, decision: string): Promise<boolean>
  files(id: string): Promise<Stored[]>
  addFile(id: string, file: Stored): Promise<void>
  events(id: string): Promise<Event[]>
  /** False when that place in the record is already taken. */
  append(event: Event): Promise<boolean>
  runsSince(at: string): Promise<number>
}
export const starts = ['received the submission', 'added files from the broker', 'corrected a detail']
