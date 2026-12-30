import { beforeAll, expect, test } from 'bun:test'

process.env.DATABASE = ':memory:'
const store = await import('../src/store.ts')
const { decide, approveEmail } = await import('../src/actions.ts')
const { people } = await import('../src/people.ts')
const [priya, tom, helen, grace, omar] = people as [any, any, any, any, any]
beforeAll(async () => { await import('../samples/seed.ts') })

test('the record cannot be edited or deleted', () => {
  expect(() => store.db.exec("UPDATE events SET who = 'x'")).toThrow('cannot be changed')
  expect(() => store.db.exec('DELETE FROM events')).toThrow('cannot be deleted')
  expect(store.intact('delmar')).toBe(true)
})
test('only an underwriter decides, and always with a reason', () => {
  expect(() => decide(priya, 'kessler', 'quote', 'Clean account, single site.')).toThrow('Only an underwriter')
  expect(() => decide(omar, 'kessler', 'decline', 'Not for us at all.')).toThrow('Only an underwriter')
  expect(() => decide(tom, 'kessler', 'quote', 'ok')).toThrow('why')
})
test('an incomplete file cannot be quoted, even by the chief', () => {
  expect(() => decide(grace, 'delmar', 'quote', 'Good account, take it.')).toThrow('missing or unclear')
})
test('an exception needs a senior even under $10m', () => {
  expect(() => decide(tom, 'benning', 'quote', 'Florida site is fine by me.')).toThrow('senior underwriter')
  decide(helen, 'benning', 'quote', 'One Florida site, built to code in 2001.')
  expect(store.get('benning')).toMatchObject({ status: 'decided', decision: 'quote' })
})
test('a file is decided once', () => {
  decide(tom, 'kessler', 'quote', 'Clean account, single site.')
  expect(() => decide(helen, 'kessler', 'decline', 'Changed our mind here.')).toThrow('already decided')
})
test('compliance cannot approve an email', () => {
  expect(() => approveEmail(omar, 'delmar', 'Hi', 'Hello')).toThrow('Compliance')
})
