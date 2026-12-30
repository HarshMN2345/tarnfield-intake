# Plan

Due Saturday 2 January 2027, 1:46 PM IST. One submission only. Live link and test account must work for 14 days after.

## The idea
A broker sends the same business to several insurers, and Tarnfield takes three working days to answer. So the product is judged on one thing: how soon a broker gets a useful first answer that a person has approved.

Three queues, by what the file needs next:
1. **Ask the broker**: something is missing. The email is drafted, an assistant approves it.
2. **Outside the guide**: shown with the rule it breaks, so a person can decline or refer in a minute instead of after 45 minutes of keying.
3. **Ready to decide**: complete, checked, and with the right underwriter for its size.

## What the agents do
- **Reader**: opens each file, finds each detail and points to the page and words it came from. It says "not found" instead of guessing.
- **Checker**: compares the files with each other and with the policy system, and looks up anything that does not agree.
- **Writer**: drafts the broker email and a short case for the underwriter, using only facts that have a source.

## What the agents never do
- Quote, decline or refer. They recommend, a person decides.
- Send anything to a broker.
- Decide who may sign or whether a rule is broken. That is plain code in `src/rules`, so the same file always gets the same answer.

## The record
Each step is added and never edited: files received, facts with sources, guide version, model, recommendation, corrections, who decided and why. One page per submission, ready to export for an auditor.

## Assumptions
- Our own lists of industries, building types and states. The client asked us to write them.
- An exception on a file under $10m goes to a senior underwriter.
- If two totals disagree, the higher one decides who signs.
- The policy system is a stand-in with create and read only.
- No figure for the three days exists, so savings are shown from the client's numbers and labelled as estimates.

## Value, from the client's numbers
- 1,200 x 45 minutes = 900 hours of keying a month.
- 360 of those files (270 hours) are outside the guide.
- 480 files (40%) wait on something missing.
- 100 won from 400 quoted is 25%. How much a faster answer lifts that is unknown, so we show a range and never a promise.

## Days
1. Sample files, the three agents, the record.
2. The screens for assistants and underwriters, sign-in, deploy.
3. Measure the agents on files they have not seen, fix, record the video, submit with hours to spare.
