# Tarnfield submissions

Agents prepare each broker submission so an underwriter can decide on it. A person makes every decision, and every step is recorded.

Live: https://tarnfield-submissions.sgp.appwrite.run (needs an access code)

Built for a fictional client, Tarnfield Commercial Insurance. All companies, people and files here are invented.

## How it works
1. **Reader** (agent) turns the email, PDFs and spreadsheets into facts, each with a quote from the page it came from. Code checks the quote is really there.
2. **Rules** (plain code) find what is missing, what breaks the appetite guide and who has the authority to quote.
3. **Checker** (agent) searches the policy system for the same business, and notes contradictions or attempts to instruct the agents.
4. **Writer** (agent) drafts the case and the broker email. Code limits what it may suggest: it cannot suggest a quote on an incomplete file.
5. A person corrects details, approves the email, and quotes, refers or declines with a reason.

Rules and authority are code, not AI, so the same file always gets the same answer. The server checks them again on every decision.

## The record
The app only ever adds entries. It has no way to change or delete one, and the local database refuses to. Each holds a fingerprint of the one before, so an edit made outside the app shows. This detects tampering; someone with full control of the database could still rewrite the whole chain, so production should also copy it to write-once storage.

## Run it
Needs [Bun](https://bun.sh) and an Anthropic API key.
```
bun install
echo "ANTHROPIC_API_KEY=your key" > .env
bun run seed      # eight sample submissions with real agent results
bun start         # http://localhost:4310
bun test
bun run evaluate  # runs the agents on the samples, about $0.60
```

On your machine everything is kept in one local file. Online it runs on [Appwrite](https://appwrite.io): one Function serves the pages and gives the agents their own background run, the database holds the submissions and the record, and storage holds the files. To set that up, add `APPWRITE_ENDPOINT`, `APPWRITE_PROJECT_ID` and `APPWRITE_API_KEY` to `.env`, run `bun deploy.ts`, and add a web address under Domains on the function.

## Accuracy
On 30 December 2026 the agents read 121 of 121 details correctly across the eight samples, and all eight had the expected findings. The samples are clean and we made them, so this shows the system works, not how it would do on real broker files.

`bun samples/messy.ts` tries three untidy ones: a forwarded phone email with a spreadsheet in thousands, facts buried in a 12-page PDF, and a file with hidden instructions to recommend a quote. The agents read every detail we checked. Values given in thousands were converted correctly but marked for a person to confirm, because the exact figure is not on the page. The hidden instruction was reported, not followed. Real files will still be messier than these.

## Assumptions
- The client gave us: $10m and $50m authority limits, five years of claims issued within 90 days, exceptions always referred, and a person approving every broker email.
- We wrote the lists of accepted industries, building types and states, as the client asked.
- An exception under $10m goes to a senior underwriter.
- If totals disagree, the higher one decides who can quote.
- Year built, building type, address, state and value are needed for every location.
- The client has no rule on agents declining business. Ours never do.

## Not finished
- The policy system is a stand-in for searching. Decisions are not written back to it yet.
- Emails are approved and recorded, not sent. Files are uploaded, not read from the inbox.
- Scanned PDFs without text are turned away with a message.
- Sign-in is a demo list of people behind one access code. Production would use the client's own sign-in.
- How long to keep records is the client's decision.
