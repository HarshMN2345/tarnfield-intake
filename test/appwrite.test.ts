import { expect, test } from 'bun:test'

process.env.DATABASE = ':memory:'
process.env.ACCESS_CODE = 'right'
process.env.SESSION_SECRET = 'secret'
process.env.APPWRITE_FUNCTION_API_ENDPOINT = 'https://appwrite.test/v1'
process.env.APPWRITE_FUNCTION_PROJECT_ID = 'project'
const { default: main } = await import('../src/web/appwrite.ts')
const post = (path: string, body: string, headers = {}) => main({
  req: { method: 'POST', path, url: `https://app.test${path}`, headers: { host: 'app.test', origin: 'https://app.test', 'content-type': 'application/x-www-form-urlencoded', ...headers }, bodyBinary: Buffer.from(body), bodyText: body }, error() {},
})

test('a form arrives whole, so the access code is checked against what was typed', async () => {
  expect((await post('/enter', 'person=helen&code=right')).status).toBe(302)
  expect((await post('/enter', 'person=helen&code=wrong')).status).toBe(401)
})
test('a job nobody signed is turned away', async () => {
  expect((await post('/job', JSON.stringify({ id: 'kessler', work: 'prepare', at: Date.now() }), { 'x-signature': 'forged' })).status).toBe(404)
})
