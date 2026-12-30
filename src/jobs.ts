import { createHmac, timingSafeEqual } from 'node:crypto'
import { online } from './store/index.ts'

export type Job = { id: string; work: 'prepare' | 'rewrite'; at: number }
const sign = (body: string) => createHmac('sha256', process.env.SESSION_SECRET ?? '').update(body).digest('hex')

/** Agents take longer than a web page should. Online they get their own run of the function. */
export async function start(id: string, work: Job['work'], here: (job: Job) => Promise<void>) {
  const job: Job = { id, work, at: Date.now() }
  if (!online) return void here(job)
  const { functions, functionId } = await import('./store/appwrite.ts')
  const body = JSON.stringify(job)
  await functions.createExecution({ functionId, async: true, xpath: '/job', body, headers: { 'x-signature': sign(body) } })
}

/** The function's address is public, so a job counts only if we signed it in the last few minutes. */
export function verified(body: string, signature: string): Job | null {
  const [given, wanted] = [Buffer.from(signature), Buffer.from(sign(body))]
  if (!process.env.SESSION_SECRET || given.length !== wanted.length || !timingSafeEqual(given, wanted)) return null
  const job = JSON.parse(body) as Job
  return Date.now() - job.at < 10 * 60_000 ? job : null
}
