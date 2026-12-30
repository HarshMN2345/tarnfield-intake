import { randomBytes } from 'node:crypto'
import { appendFile } from 'node:fs/promises'
import { AppwriteException, Functions, ProjectKeyScopes, Proxy, Query, Runtime, Storage, TablesDB, TablesDBIndexType } from 'node-appwrite'
import { InputFile } from 'node-appwrite/file'
import { bucketId, client, connect, databaseId, functionId } from './src/store/appwrite.ts'

/** Sets up everything in an Appwrite project and deploys the app. Safe to run again. */
process.env.STORE = 'appwrite'
/** Asks for a missing setting and keeps it in .env, which git ignores. Keys are not shown while pasting. */
const need = async (name: string, question: string, starts = '') => {
  if (process.env[name]) return process.env[name]
  const hidden = name.endsWith('KEY')
  if (hidden) Bun.spawnSync(['stty', '-echo'], { stdin: 'inherit' })
  const value = (prompt(`${question}:`) ?? '').trim()
  if (hidden) { Bun.spawnSync(['stty', 'echo'], { stdin: 'inherit' }); console.log() }
  if (!value || value.includes(' ') || !value.startsWith(starts)) throw new Error(`That does not look like the ${question}. Nothing was saved. Run this again.`)
  await appendFile('.env', `\n${name}=${value}\n`)
  return value
}
const kept = async (name: string, bytes: number) => {
  if (process.env[name]) return process.env[name]
  const value = randomBytes(bytes).toString('hex')
  await appendFile('.env', `\n${name}=${value}\n`)
  return value
}
const existing = <T>(work: Promise<T>) => work.catch((error) => { if (error instanceof AppwriteException && error.code === 409) return null; throw error })
connect(await need('APPWRITE_ENDPOINT', 'API endpoint', 'https://'), await need('APPWRITE_PROJECT_ID', 'Project ID'), await need('APPWRITE_API_KEY', 'Appwrite API key'))
const [tables, storage, functions, proxy] = [new TablesDB(client), new Storage(client), new Functions(client), new Proxy(client)]

const word = (key: string, required = true, size = 255) => ({ key, type: 'varchar', size, required })
const long = (key: string, required = true) => ({ key, type: 'longtext', required })
await existing(tables.create({ databaseId, name: 'Tarnfield' }))
const table = (tableId: string, columns: object[], index?: string[]) => existing(tables.createTable({ databaseId, tableId, name: tableId, columns, indexes: index ? [{ key: 'lookup', type: TablesDBIndexType.Key, attributes: index }] : [] }))
await table('submissions', [word('broker'), word('received', true, 40), word('updated', true, 40), word('status', true, 20), long('prepared', false), word('decision', false, 20)], ['received'])
await table('decisions', [word('decision', true, 20)])
await table('files', [word('submission', true, 36), word('name'), word('sha256', true, 64), word('fileId', true, 36)], ['submission'])
await table('events', [word('submission', true, 36), { key: 'seq', type: 'integer', required: true }, word('at', true, 40), word('who', true, 80), word('what', true, 80), long('detail'), word('previous', false, 64), word('hash', true, 64)], ['submission', 'seq'])
await existing(storage.createBucket({ bucketId, name: 'Submission files', maximumFileSize: 5_000_000, allowedFileExtensions: ['pdf', 'xlsx', 'txt'] }))
console.log('Database and storage are ready.')

const scopes = [ProjectKeyScopes.RowsRead, ProjectKeyScopes.RowsWrite, ProjectKeyScopes.FilesRead, ProjectKeyScopes.FilesWrite, ProjectKeyScopes.ExecutionsWrite]
// Opening a PDF takes about 600 MB.
const settings = { functionId, runtimeSpecification: 's-2vcpu-2gb', name: 'Tarnfield submissions', runtime: Runtime.Bun13, execute: ['any'], timeout: 300, logging: true, entrypoint: 'src/web/appwrite.ts', commands: 'bun install --production', scopes }
if (!(await existing(functions.create(settings)))) await functions.update(settings)
for (const [key, value] of Object.entries({ NODE_ENV: 'production', ANTHROPIC_API_KEY: await need('ANTHROPIC_API_KEY', 'Anthropic API key', 'sk-ant-'), ACCESS_CODE: await kept('ACCESS_CODE', 5), SESSION_SECRET: await kept('SESSION_SECRET', 32) })) {
  const variableId = key.toLowerCase()
  if (!(await existing(functions.createVariable({ functionId, variableId, key, value, secret: true })))) await functions.updateVariable({ functionId, variableId, key, value })
}

const listed = Bun.spawnSync(['git', 'ls-files', '--cached', '--others', '--exclude-standard', 'package.json', 'bun.lock', 'tsconfig.json', 'src'])
const names = listed.stdout.toString().trim().split('\n').filter((name) => !name.includes('.env'))
const tar = Bun.spawnSync(['tar', '-czf', '-', ...names])
if (!tar.success) throw new Error(tar.stderr.toString())
const { $id: deploymentId } = await functions.createDeployment({ functionId, activate: true, code: InputFile.fromBuffer(Buffer.from(tar.stdout), 'code.tar.gz') })
let status = ''
for (let i = 0; i < 90 && !['ready', 'failed'].includes(status); i++) { await Bun.sleep(2000); status = (await functions.getDeployment({ functionId, deploymentId })).status }
if (status !== 'ready') throw new Error(`The build ended as "${status}". See its log in the Appwrite Console.`)
console.log('The app is built.')

await import('./samples/seed.ts').catch((error) => { if (error.message !== 'Already filled.') throw error })
const { rules } = await proxy.listRules({ queries: [Query.limit(100)] })
console.log(`Online at: ${rules.filter((r) => r.deploymentResourceId === functionId).map((r) => `https://${r.domain}`).join(', ') || 'add a web address under Domains on the function in the Console'}`)
console.log('The access code is in .env, next to ACCESS_CODE.')
process.exit(0)
