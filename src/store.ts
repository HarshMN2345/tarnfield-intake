import { Database } from 'bun:sqlite'
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import type { prepare } from './prepare.ts'

export type Prepared = Awaited<ReturnType<typeof prepare>>
export type Status = 'preparing' | 'open' | 'waiting' | 'decided' | 'failed'
export type Row = { id: string; broker: string; received: string; status: Status; prepared: Prepared | null; decision: string | null }
export type Event = { seq: number; submission: string; at: string; who: string; what: string; detail: unknown; previous: string; hash: string }

const path = process.env.DATABASE ?? 'data/tarnfield.sqlite'
if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
export const db = new Database(path)
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS submissions (id TEXT PRIMARY KEY, broker TEXT NOT NULL, received TEXT NOT NULL, status TEXT NOT NULL, prepared TEXT, decision TEXT);
  CREATE TABLE IF NOT EXISTS files (submission TEXT NOT NULL, name TEXT NOT NULL, sha256 TEXT NOT NULL, bytes BLOB NOT NULL, PRIMARY KEY (submission, name));
  CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY AUTOINCREMENT, submission TEXT NOT NULL, at TEXT NOT NULL, who TEXT NOT NULL, what TEXT NOT NULL, detail TEXT NOT NULL, previous TEXT NOT NULL, hash TEXT NOT NULL);
  CREATE TRIGGER IF NOT EXISTS events_no_update BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT, 'The record cannot be changed'); END;
  CREATE TRIGGER IF NOT EXISTS events_no_delete BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT, 'The record cannot be deleted'); END;
`)

const sha = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex')
const row = (r: any): Row => ({ ...r, prepared: r.prepared ? JSON.parse(r.prepared) : null })

export const list = () => (db.query('SELECT * FROM submissions ORDER BY received').all() as any[]).map(row)
export const get = (id: string) => { const r = db.query('SELECT * FROM submissions WHERE id = ?').get(id); return r ? row(r) : null }
export const files = (id: string) => db.query('SELECT name, sha256, bytes FROM files WHERE submission = ? ORDER BY rowid').all(id) as { name: string; sha256: string; bytes: Uint8Array }[]
export const events = (id: string) => (db.query('SELECT * FROM events WHERE submission = ? ORDER BY seq').all(id) as any[]).map((e): Event => ({ ...e, detail: JSON.parse(e.detail) }))

/** Adds to the record. Each entry carries the hash of the one before, so a gap or an edit shows. */
export function log(submission: string, who: string, what: string, detail: unknown = {}, at = new Date().toISOString()) {
  const last = db.query('SELECT hash FROM events WHERE submission = ? ORDER BY seq DESC LIMIT 1').get(submission) as { hash: string } | null
  const previous = last?.hash ?? ''
  const text = JSON.stringify(detail)
  db.query('INSERT INTO events (submission, at, who, what, detail, previous, hash) VALUES (?, ?, ?, ?, ?, ?, ?)').run(submission, at, who, what, text, previous, sha([previous, submission, at, who, what, text].join('\n')))
}

export function intact(id: string) {
  let previous = ''
  return events(id).every((e) => {
    const good = e.previous === previous && e.hash === sha([previous, e.submission, e.at, e.who, e.what, JSON.stringify(e.detail)].join('\n'))
    previous = e.hash
    return good
  })
}

export function create(broker: string, id = randomUUID().slice(0, 8), received = new Date().toISOString()) {
  db.query("INSERT INTO submissions (id, broker, received, status) VALUES (?, ?, ?, 'preparing')").run(id, broker, received)
  return id
}

export function addFile(id: string, name: string, bytes: Uint8Array) {
  const taken = new Set(files(id).map((f) => f.name))
  const dot = name.lastIndexOf('.')
  let free = name
  for (let n = 2; taken.has(free); n++) free = `${name.slice(0, dot)}-${n}${name.slice(dot)}`
  db.query('INSERT INTO files (submission, name, sha256, bytes) VALUES (?, ?, ?, ?)').run(id, free, sha(bytes), bytes)
  return { name: free, sha256: sha(bytes) }
}

export const save = (id: string, status: Status, prepared: Prepared | null) => { db.query('UPDATE submissions SET status = ?, prepared = ? WHERE id = ?').run(status, prepared && JSON.stringify(prepared), id) }
export const setStatus = (id: string, status: Status) => { db.query('UPDATE submissions SET status = ? WHERE id = ?').run(status, id) }
/** Only one decision can land: the second person to press the button is told it is already decided. */
export const decide = (id: string, decision: string) => db.query("UPDATE submissions SET status = 'decided', decision = ? WHERE id = ? AND status IN ('open', 'waiting')").run(decision, id).changes === 1
