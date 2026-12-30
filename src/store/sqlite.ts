import { Database } from 'bun:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { starts, type Backend, type Event, type Row, type Stored } from './backend.ts'

const path = process.env.DATABASE ?? 'data/tarnfield.sqlite'
if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
export const db = new Database(path)
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS submissions (id TEXT PRIMARY KEY, broker TEXT NOT NULL, received TEXT NOT NULL, updated TEXT NOT NULL, status TEXT NOT NULL, prepared TEXT, decision TEXT);
  CREATE TABLE IF NOT EXISTS decisions (id TEXT PRIMARY KEY, decision TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS files (submission TEXT NOT NULL, name TEXT NOT NULL, sha256 TEXT NOT NULL, bytes BLOB NOT NULL, PRIMARY KEY (submission, name));
  CREATE TABLE IF NOT EXISTS events (submission TEXT NOT NULL, seq INTEGER NOT NULL, at TEXT NOT NULL, who TEXT NOT NULL, what TEXT NOT NULL, detail TEXT NOT NULL, previous TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY (submission, seq));
  CREATE TRIGGER IF NOT EXISTS events_no_update BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT, 'The record cannot be changed'); END;
  CREATE TRIGGER IF NOT EXISTS events_no_delete BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT, 'The record cannot be deleted'); END;
`)
const row = (r: any): Row => ({ ...r, prepared: r.prepared ? JSON.parse(r.prepared) : null })

export const sqlite: Backend = {
  list: async () => (db.query('SELECT * FROM submissions ORDER BY received').all() as any[]).map(row),
  get: async (id) => { const r = db.query('SELECT * FROM submissions WHERE id = ?').get(id); return r ? row(r) : null },
  insert: async (r) => { db.query('INSERT INTO submissions (id, broker, received, updated, status, prepared, decision) VALUES (?, ?, ?, ?, ?, ?, ?)').run(r.id, r.broker, r.received, r.updated, r.status, r.prepared && JSON.stringify(r.prepared), r.decision) },
  update: async (id, change) => {
    for (const [key, value] of Object.entries(change)) db.query(`UPDATE submissions SET ${key} = ? WHERE id = ?`).run(key === 'prepared' && value ? JSON.stringify(value) : (value as string | null), id)
  },
  claim: async (id, decision) => db.query('INSERT OR IGNORE INTO decisions (id, decision) VALUES (?, ?)').run(id, decision).changes === 1,
  files: async (id) => db.query('SELECT name, sha256, bytes FROM files WHERE submission = ? ORDER BY rowid').all(id) as Stored[],
  addFile: async (id, f) => { db.query('INSERT INTO files (submission, name, sha256, bytes) VALUES (?, ?, ?, ?)').run(id, f.name, f.sha256, f.bytes) },
  events: async (id) => (db.query('SELECT * FROM events WHERE submission = ? ORDER BY seq').all(id) as any[]).map((e): Event => ({ ...e, detail: JSON.parse(e.detail) })),
  append: async (e) => db.query('INSERT OR IGNORE INTO events (submission, seq, at, who, what, detail, previous, hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(e.submission, e.seq, e.at, e.who, e.what, JSON.stringify(e.detail), e.previous, e.hash).changes === 1,
  runsSince: async (at) => (db.query(`SELECT count(*) AS n FROM events WHERE what IN (${starts.map(() => '?').join(',')}) AND who <> 'Inbox' AND at > ?`).get(...starts, at) as { n: number }).n,
}
