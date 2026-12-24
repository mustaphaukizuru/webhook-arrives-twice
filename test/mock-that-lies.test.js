import assert from "node:assert/strict"
import { describe, test } from "node:test"
import { openDb } from "../src/db.js"
import { brokenQuery, customersToFollowUp } from "../src/followUp.js"

describe("a green test that measured nothing", () => {
  test("with a mocked database, the broken query passes", () => {
    const mock = { prepare: () => ({ all: () => [{ id: 1, customer_email: "customer@example.com" }] }) }
    assert.equal(customersToFollowUp(mock, brokenQuery).length, 1)
  })

  test("with the real schema, the same query is refused", () => {
    assert.throws(() => customersToFollowUp(openDb(), brokenQuery), /no such column: r\.status/)
  })

  test("the fixed query leaves out unpaid orders and customers with a refund", () => {
    const db = openDb()
    const order = db.prepare("INSERT INTO orders (payment_id, payment_status, customer_email) VALUES (?, ?, ?)")
    const refund = db.prepare("INSERT INTO refund (order_id, refund_status) VALUES (?, ?)")
    order.run("pay_1", "approved", "kept@example.com")
    order.run("pay_2", "pending", "unpaid@example.com")
    refund.run(order.run("pay_3", "approved", "refunded@example.com").lastInsertRowid, "succeeded")
    refund.run(order.run("pay_4", "approved", "refund-open@example.com").lastInsertRowid, "pending")
    assert.deepEqual(customersToFollowUp(db).map((c) => c.customer_email), ["kept@example.com"])
  })
})
