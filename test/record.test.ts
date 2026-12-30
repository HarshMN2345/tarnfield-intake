import { beforeAll, expect, test } from 'bun:test'

process.env.DATABASE = ':memory:'
const store = await import('../src/store/index.ts')
const { db } = await import('../src/store/sqlite.ts')
const { decide, approveEmail } = await import('../src/actions.ts')
const { people } = await import('../src/people.ts')
const [priya, tom, helen, grace, omar] = people as [any, any, any, any, any]
beforeAll(async () => { await import('../samples/seed.ts') })

test('the record cannot be edited or deleted', async () => {
  expect(() => db.exec("UPDATE events SET who = 'x'")).toThrow('cannot be changed')
  expect(() => db.exec('DELETE FROM events')).toThrow('cannot be deleted')
  expect(store.intact(await store.events('delmar'))).toBe(true)
})
test('only an underwriter decides, and always with a reason', async () => {
  await expect(decide(priya, 'kessler', 'quote', 'Clean account, single site.')).rejects.toThrow('Only an underwriter')
  await expect(decide(omar, 'kessler', 'decline', 'Not for us at all.')).rejects.toThrow('Only an underwriter')
  await expect(decide(tom, 'kessler', 'quote', 'ok')).rejects.toThrow('why')
})
test('an incomplete file cannot be quoted, even by the chief', async () => {
  await expect(decide(grace, 'delmar', 'quote', 'Good account, take it.')).rejects.toThrow('missing or unclear')
})
test('an exception needs a senior even under $10m', async () => {
  await expect(decide(tom, 'benning', 'quote', 'Florida site is fine by me.')).rejects.toThrow('senior underwriter')
  await decide(helen, 'benning', 'quote', 'One Florida site, built to code in 2001.')
  expect(await store.get('benning')).toMatchObject({ status: 'decided', decision: 'quote' })
})
test('a file is decided once', async () => {
  await decide(tom, 'kessler', 'quote', 'Clean account, single site.')
  await expect(decide(helen, 'kessler', 'decline', 'Changed our mind here.')).rejects.toThrow('already decided')
})
test('compliance cannot approve an email', async () => {
  await expect(approveEmail(omar, 'delmar', 'Hi', 'Hello')).rejects.toThrow('Compliance')
})
test('two people pressing at once make one decision', async () => {
  const both = await Promise.allSettled([decide(helen, 'orrin', 'decline', 'Cold storage is not ours.'), decide(grace, 'orrin', 'quote', 'I would take this one on.')])
  expect(both.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
  expect((await store.events('orrin')).filter((e) => e.what.startsWith('decided') || e.what.startsWith('declined'))).toHaveLength(1)
})
