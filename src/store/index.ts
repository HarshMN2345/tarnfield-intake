import { createHash, randomUUID } from 'node:crypto'
import type { Backend, Event, Prepared, Status } from './backend.ts'

export type { Event, Prepared, Row, Status } from './backend.ts'
export const online = process.env.APPWRITE_FUNCTION_PROJECT_ID !== undefined || process.env.STORE === 'appwrite'
const backend: Backend = online ? (await import('./appwrite.ts')).appwrite : (await import('./sqlite.ts')).sqlite

const sha = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex')
const fingerprint = (e: Omit<Event, 'hash'>) => sha([e.previous, e.submission, e.seq, e.at, e.who, e.what, JSON.stringify(e.detail)].join('\n'))
const now = () => new Date().toISOString()

export const { list, get, files, events, runsSince } = backend

/** Adds to the record. Each entry carries the hash of the one before, so a gap or an edit shows. */
export async function log(submission: string, who: string, what: string, detail: unknown = {}, at = now()) {
  for (let tries = 0; tries < 5; tries++) {
    const last = (await events(submission)).at(-1)
    const event = { submission, seq: (last?.seq ?? 0) + 1, at, who, what, detail, previous: last?.hash ?? '' }
    if (await backend.append({ ...event, hash: fingerprint(event) })) return
  }
  throw new Error('The record is busy. Try again.')
}

export function intact(all: Event[]) {
  return all.every((e, i) => e.seq === i + 1 && e.previous === (all[i - 1]?.hash ?? '') && e.hash === fingerprint(e))
}

export async function create(broker: string, id = randomUUID().slice(0, 8), received = now()) {
  await backend.insert({ id, broker, received, updated: now(), status: 'preparing', prepared: null, decision: null })
  return id
}

export async function addFile(id: string, name: string, bytes: Uint8Array) {
  const taken = new Set((await files(id)).map((f) => f.name))
  const dot = name.lastIndexOf('.')
  let free = name
  for (let n = 2; taken.has(free); n++) free = `${name.slice(0, dot)}-${n}${name.slice(dot)}`
  const file = { name: free, sha256: sha(bytes) }
  await backend.addFile(id, { ...file, bytes })
  return file
}

export const save = (id: string, status: Status, prepared: Prepared) => backend.update(id, { status, prepared, updated: now() })
export const setStatus = (id: string, status: Status) => backend.update(id, { status, updated: now() })
export async function decide(id: string, decision: string) {
  if (!(await backend.claim(id, decision))) return false
  await backend.update(id, { status: 'decided', decision, updated: now() })
  return true
}
