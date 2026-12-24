import { createHmac, timingSafeEqual } from "node:crypto"

// The defect. The request id names one delivery attempt. The gateway sends a
// new one every time it tries again, so this key never matches a repeat.
export const keyByRequestId = ({ requestId }) => requestId

// The fix. The key names the event: which payment, and which state it reached.
export const keyByEvent = ({ topic, paymentId, status }) => `${topic}:${paymentId}:${status}`

export function sign(secret, { topic, requestId, paymentId }) {
  return createHmac("sha256", secret).update(`${topic}.${requestId}.${paymentId}`).digest("hex")
}

function signatureIsValid(secret, delivery) {
  const expected = Buffer.from(sign(secret, delivery))
  const received = Buffer.from(String(delivery.signature ?? ""))
  return received.length === expected.length && timingSafeEqual(received, expected)
}

function claim(db, eventKey, paymentId) {
  const { changes } = db
    .prepare(
      `INSERT INTO webhook_event (gateway, event_key, payment_id) VALUES ('demo', ?, ?)
       ON CONFLICT (gateway, event_key) DO NOTHING`,
    )
    .run(eventKey, paymentId)
  return changes === 1
}

/**
 * Returns the HTTP status to answer. 200 tells the gateway to stop sending;
 * 500 asks it to try again later.
 */
export async function handleWebhook(delivery, { db, secret, gateway, sendReceipt, keyOf = keyByEvent }) {
  if (!signatureIsValid(secret, delivery)) return { http: 401, result: "bad signature" }

  // The body only says that something changed. The state comes from the gateway.
  let payment
  try {
    payment = await gateway.getPayment(delivery.paymentId)
  } catch (error) {
    return { http: 500, result: "try again", error }
  }
  const eventKey = keyOf({ ...delivery, status: payment.status })

  // The unique index decides, so two deliveries in the same second cannot both win.
  if (!claim(db, eventKey, payment.id)) {
    // 200 ends the retries, so only a finished event gets it. The first attempt
    // may still be running, and it may still fail.
    const event = db.prepare("SELECT processed_at FROM webhook_event WHERE gateway = 'demo' AND event_key = ?").get(eventKey)
    return event?.processed_at ? { http: 200, result: "duplicate" } : { http: 500, result: "in progress" }
  }

  try {
    const { changes } = db.prepare("UPDATE orders SET payment_status = ? WHERE payment_id = ?").run(payment.status, payment.id)
    // Zero rows is not an SQL error, so check it: no order, no receipt.
    if (changes === 0) throw new Error(`no order for payment ${payment.id}`)
    if (payment.status === "approved") await sendReceipt(payment.id)
    db.prepare("UPDATE webhook_event SET processed_at = datetime('now') WHERE gateway = 'demo' AND event_key = ?").run(eventKey)
    return { http: 200, result: "processed" }
  } catch (error) {
    // Give the claim back. If it stayed, every retry would find the event taken
    // and the customer would never get the receipt.
    db.prepare("DELETE FROM webhook_event WHERE gateway = 'demo' AND event_key = ?").run(eventKey)
    return { http: 500, result: "try again", error }
  }
}
