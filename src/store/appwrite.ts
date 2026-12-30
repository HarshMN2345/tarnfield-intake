import { AppwriteException, Client, Functions, ID, Query, Storage, TablesDB } from 'node-appwrite'
import { InputFile } from 'node-appwrite/file'
import { starts, type Backend, type Event, type Row } from './backend.ts'

export const databaseId = 'tarnfield'
export const bucketId = 'submissions'
export const functionId = 'tarnfield'
export const client = new Client()
const tables = new TablesDB(client)
const storage = new Storage(client)
export const functions = new Functions(client)

/** Each request to the function brings its own short-lived key. */
export const connect = (endpoint: string, project: string, key: string) => { client.setEndpoint(endpoint).setProject(project).setKey(key) }

const at = (tableId: string) => ({ databaseId, tableId })
const row = (r: any): Row => ({ id: r.$id, broker: r.broker, received: r.received, updated: r.updated, status: r.status, prepared: r.prepared ? JSON.parse(r.prepared) : null, decision: r.decision ?? null })
const fields = ({ prepared, ...rest }: Partial<Omit<Row, 'id'>>) => ({ ...rest, ...(prepared === undefined ? {} : { prepared: prepared && JSON.stringify(prepared) }) })
const code = (error: unknown) => (error instanceof AppwriteException ? error.code : 0)
/** Creates a row with a fixed id. Appwrite refuses a second one with the same id. */
const once = (tableId: string, rowId: string, data: object) => tables.createRow({ ...at(tableId), rowId, data }).then(() => true, (error) => { if (code(error) === 409) return false; throw error })

export const appwrite: Backend = {
  list: async () => (await tables.listRows({ ...at('submissions'), queries: [Query.orderAsc('received'), Query.limit(200)] })).rows.map(row),
  get: (id) => tables.getRow({ ...at('submissions'), rowId: id }).then(row, (error) => { if (code(error) === 404 || code(error) === 400) return null; throw error }),
  insert: async ({ id, ...rest }) => { await tables.createRow({ ...at('submissions'), rowId: id, data: fields(rest) }) },
  update: async (id, change) => { await tables.updateRow({ ...at('submissions'), rowId: id, data: fields(change) }) },
  claim: (id, decision) => once('decisions', id, { decision }),
  files: async (id) => {
    const { rows } = await tables.listRows({ ...at('files'), queries: [Query.equal('submission', id), Query.orderAsc('$sequence'), Query.limit(100)] })
    return Promise.all(rows.map(async (r: any) => ({ name: r.name, sha256: r.sha256, bytes: new Uint8Array(await storage.getFileDownload({ bucketId, fileId: r.fileId })) })))
  },
  addFile: async (id, f) => {
    const file = await storage.createFile({ bucketId, fileId: ID.unique(), file: InputFile.fromBuffer(Buffer.from(f.bytes), f.name) })
    await tables.createRow({ ...at('files'), rowId: ID.unique(), data: { submission: id, name: f.name, sha256: f.sha256, fileId: file.$id } })
  },
  events: async (id) => (await tables.listRows({ ...at('events'), queries: [Query.equal('submission', id), Query.orderAsc('seq'), Query.limit(500)] })).rows.map((r: any): Event => ({ submission: r.submission, seq: r.seq, at: r.at, who: r.who, what: r.what, detail: JSON.parse(r.detail), previous: r.previous, hash: r.hash })),
  append: ({ detail, ...e }) => once('events', `${e.submission}-${e.seq}`, { ...e, detail: JSON.stringify(detail) }),
  runsSince: async (since) => (await tables.listRows({ ...at('events'), queries: [Query.equal('what', starts), Query.notEqual('who', 'Inbox'), Query.greaterThan('at', since), Query.limit(1)] })).total,
}
