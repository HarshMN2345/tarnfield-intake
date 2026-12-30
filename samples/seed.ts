import { readdir } from 'node:fs/promises'
import { logPrepared } from '../src/actions.ts'
import * as store from '../src/store.ts'
import { cases } from './cases.ts'

/** Fills an empty database with the samples and what the agents really produced for them (samples/results). */
if (store.list().length) { console.log('Already filled.'); process.exit(0) }
const now = Date.now()
for (const [i, c] of cases.entries()) {
  const at = new Date(now - (cases.length - i) * 47 * 60_000).toISOString()
  const dir = new URL(`./files/${c.id}/`, import.meta.url)
  store.create(c.broker, c.id, at)
  const added = []
  for (const name of (await readdir(dir)).sort()) added.push(store.addFile(c.id, name, await Bun.file(new URL(name, dir)).bytes()))
  store.log(c.id, 'Inbox', 'received the submission', { broker: c.broker, files: added }, at)
  const { seconds, ...result } = await Bun.file(new URL(`./results/${c.id}.json`, import.meta.url)).json()
  store.save(c.id, 'open', result)
  logPrepared(c.id, result, new Date(Date.parse(at) + seconds * 1000).toISOString())
}
console.log(`${cases.length} submissions added.`)
