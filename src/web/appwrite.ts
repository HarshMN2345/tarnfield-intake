import { run } from '../actions.ts'
import { verified } from '../jobs.ts'
import { connect } from '../store/appwrite.ts'
import { app } from './server.tsx'

type Context = { req: { method: string; url: string; path: string; headers: Record<string, string>; bodyBinary: Uint8Array; bodyText: string }; error(message: string): void }

/** Entry point as an Appwrite Function: web pages, and the agents' own background runs. */
export default async ({ req }: Context): Promise<Response> => {
  connect(process.env.APPWRITE_FUNCTION_API_ENDPOINT!, process.env.APPWRITE_FUNCTION_PROJECT_ID!, req.headers['x-appwrite-key'] ?? '')
  if (req.path === '/job') {
    const job = req.method === 'POST' ? verified(req.bodyText, req.headers['x-signature'] ?? '') : null
    if (!job) return new Response('Not found', { status: 404 })
    await run(job)
    return new Response('Done')
  }
  // Copied, because a Buffer can share its memory with other requests.
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : new Uint8Array(req.bodyBinary)
  return app.fetch(new Request(req.url, { method: req.method, headers: req.headers, body }))
}
