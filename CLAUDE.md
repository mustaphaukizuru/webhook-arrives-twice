# Rules for agents in this repository

- Read `src/schema.sql` before you write a query. Do not guess a column name.
- A test that mocks the database proves nothing about a query. Run queries against the real schema.
- A bug fix starts with a test that fails on the old code. Show that it fails, then fix it.
- Payment events: one event, one effect. Key on the event, never on the delivery.
- If a side effect fails, the event must stay retryable.
- No new dependencies without asking.
- Say what you did not check.
