# A payment webhook that arrives twice

A small, runnable example of how I build with AI agents, taken from two defects I had in production code.

```bash
npm test   # Node 24, no dependencies, no network
```

I am Mustapha Ukizuru, a software engineer near Mexico City. I built and run [mustaphaukizuru.com](https://mustaphaukizuru.com), a store with three payment gateways. That code is private, so this repository rebuilds the interesting parts at a size you can read in ten minutes.

## Case 1: the key named the delivery, not the event

My store checked for repeated webhooks with the request id. It looked right. But one gateway sends a **new** request id every time it tries again, so the check could never match and each retry wrote another row.

The fix names the event: which payment, and which state it reached. A unique index then refuses the second row.

- The defect: `keyByRequestId` in [`src/webhook.js`](src/webhook.js), and the test that shows it
- The fix: `keyByEvent`, tested for a repeat, two deliveries at once, a new state, a failed receipt, a missing order, a gateway that is down and a forged delivery

A code review found this, not a customer. In my store, other guards already stopped a second receipt. I left them out here so the defect is visible.

## Case 2: the green test that measured nothing

An agent wrote a job that emails buyers some days after a purchase, and a test for it. The test passed. The query used a column that does not exist, so the job failed on every run and sent nothing for the two weeks it was live. The test used a mocked database, and a mock accepts any column.

[`test/mock-that-lies.test.js`](test/mock-that-lies.test.js) shows both sides: the broken query passes with a mock and is refused by the real schema.

## How I work with agents

1. **Decide first.** I write down the behavior and the limits. In my store that means 34 decision records and a file of rules that every agent reads.
2. **Give each agent its own space.** Every task has its own branch and working copy, so several agents can build at once without overwriting each other. Claude Code writes most of the code: leaving out merges, it is a co-author on 96% of the commits in my store.
3. **Review with a different agent.** The reviewer gets the code and the goal, not the author's explanation, and is asked to prove it wrong. On this example it found two bugs: a repeat that was told "done" while the first attempt was still running, and a receipt for an order that did not exist.
4. **Let the checks decide.** Since early November, every code change has passed the tests before it was merged into my store. On December 24, 2026 that was 5,237 backend and 2,057 front-end tests in one run.
5. **Turn each failure into a rule.** The short [`CLAUDE.md`](CLAUDE.md) here is made of rules like that.

I built this example with Claude Code too.

## What this example leaves out

- If the process stops between claiming an event and finishing it, the event stays claimed and every repeat is answered 500. My store has a job that looks for paid orders left undelivered. This example does not.
- States are written as they arrive. An old answer that lands late can put an order back, and a payment that returns to an earlier state counts as a repeat. A real system needs a list of allowed changes.
- If the mail server accepts the receipt and the call then fails, the retry sends it again. I prefer two receipts to none.
- The tests run in one process, so they do not show two servers competing for the same event. There, the unique index is what decides.
- The signature check is a generic HMAC. Real gateways each have their own format, usually with a timestamp.
- SQLite in memory keeps it easy to run. My store uses MySQL, and most of its backend tests still use a mock. The check from case 2 covers that query, not every query.
