import assert from "node:assert/strict"
import { beforeEach, describe, test } from "node:test"
import { openDb } from "../src/db.js"
import { handleWebhook, keyByRequestId, sign } from "../src/webhook.js"

const secret = "test-secret"
let db, receipts, payment, deps

const delivery = (requestId, paymentId = "pay_1") => {
  const d = { topic: "payment", requestId, paymentId }
  return { ...d, signature: sign(secret, d) }
}
const rows = () => db.prepare("SELECT count(*) AS n FROM webhook_event").get().n
const orderStatus = () => db.prepare("SELECT payment_status AS s FROM orders").get().s

beforeEach(() => {
  db = openDb()
  db.prepare("INSERT INTO orders (payment_id, payment_status, customer_email) VALUES (?, ?, ?)").run(
    "pay_1", "pending", "customer@example.com",
  )
  receipts = []
  payment = { id: "pay_1", status: "approved" }
  deps = {
    db,
    secret,
    gateway: { getPayment: async () => ({ ...payment }) },
    sendReceipt: async (id) => receipts.push(id),
  }
})

describe("the defect: the key is the delivery attempt", () => {
  test("the same event, sent again with a new request id, is processed twice", async () => {
    await handleWebhook(delivery("req-1"), { ...deps, keyOf: keyByRequestId })
    await handleWebhook(delivery("req-2"), { ...deps, keyOf: keyByRequestId })
    assert.equal(rows(), 2)
    assert.equal(receipts.length, 2)
  })
})

describe("the fix: the key is the event", () => {
  test("a repeat with a new request id is answered 200 and changes nothing", async () => {
    assert.deepEqual(await handleWebhook(delivery("req-1"), deps), { http: 200, result: "processed" })
    assert.deepEqual(await handleWebhook(delivery("req-2"), deps), { http: 200, result: "duplicate" })
    assert.equal(rows(), 1)
    assert.deepEqual(receipts, ["pay_1"])
  })

  test("two deliveries at the same time send one receipt", async () => {
    const answers = await Promise.all([handleWebhook(delivery("req-1"), deps), handleWebhook(delivery("req-2"), deps)])
    assert.deepEqual(answers.map((a) => a.result).sort(), ["in progress", "processed"])
    assert.equal(receipts.length, 1)
  })

  test("a new state of the same payment is a new event", async () => {
    payment.status = "in_process"
    await handleWebhook(delivery("req-1"), deps)
    payment.status = "approved"
    assert.equal((await handleWebhook(delivery("req-2"), deps)).result, "processed")
    assert.equal(orderStatus(), "approved")
    assert.equal(rows(), 2)
    assert.deepEqual(receipts, ["pay_1"])
  })

  test("if the receipt fails, the gateway is asked to try again and the retry works", async () => {
    let attempts = 0
    const flaky = {
      ...deps,
      sendReceipt: async (id) => {
        if (++attempts === 1) throw new Error("mail server is down")
        receipts.push(id)
      },
    }
    // The second one arrives while the first is still running. A 200 here would lose the receipt.
    const answers = await Promise.all([handleWebhook(delivery("req-1"), flaky), handleWebhook(delivery("req-2"), flaky)])
    assert.deepEqual(answers.map((a) => [a.http, a.result]), [[500, "try again"], [500, "in progress"]])
    assert.equal((await handleWebhook(delivery("req-3"), flaky)).result, "processed")
    assert.deepEqual(receipts, ["pay_1"])
  })

  test("a payment with no order gets no receipt and stays retryable", async () => {
    payment.id = "pay_2"
    assert.equal((await handleWebhook(delivery("req-1", "pay_2"), deps)).http, 500)
    assert.deepEqual(receipts, [])
    assert.equal(rows(), 0)
    assert.equal(orderStatus(), "pending")
  })

  test("if the gateway cannot be read, the answer is 500 and nothing is claimed", async () => {
    const gateway = { getPayment: async () => { throw new Error("gateway is down") } }
    assert.equal((await handleWebhook(delivery("req-1"), { ...deps, gateway })).http, 500)
    assert.equal(rows(), 0)
  })

  test("a forged or altered delivery is refused before anything is read or written", async () => {
    let reads = 0
    const gateway = { getPayment: async () => (reads++, payment) }
    const good = delivery("req-1")
    const forgeries = [
      { ...good, signature: undefined },
      { ...good, signature: sign("another-secret", good) },
      { ...good, paymentId: "pay_2" },
      { ...good, topic: "refund" },
    ]
    for (const forged of forgeries) {
      assert.equal((await handleWebhook(forged, { ...deps, gateway })).http, 401)
    }
    assert.equal(reads, 0)
    assert.equal(rows(), 0)
    assert.equal(orderStatus(), "pending")
  })
})
