import { investigate } from './agents/checker.ts'
import type { Page } from './agents/files.ts'
import { read } from './agents/reader.ts'
import { write } from './agents/writer.ts'
import type { PolicySystem } from './policy.ts'
import type { Guide } from './rules/guide.ts'
import { check } from './rules/rules.ts'

/** Takes a submission from files to a case a person can decide on. */
export async function prepare(id: string, broker: string, all: Page[], guide: Guide, policies: PolicySystem, today: string) {
  const reading = await read(all, guide)
  const checked = check(reading.submission, guide, today)
  const checking = await investigate(id, all, reading.submission, policies)
  const draft = await write(reading.submission, checked, reading.unsupported, checking.notes, broker)
  return { guide: guide.version, reading, checked, checking, draft }
}
