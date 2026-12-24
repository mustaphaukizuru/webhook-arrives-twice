// Which customers get a follow-up email: paid, and no refund open or completed.
const query = (refundColumn) => `
  SELECT o.id, o.customer_email
    FROM orders o
   WHERE o.payment_status = 'approved'
     AND NOT EXISTS (
       SELECT 1 FROM refund r
        WHERE r.order_id = o.id AND r.${refundColumn} IN ('pending', 'succeeded')
     )`

// The defect: the refund table has no column called "status".
export const brokenQuery = query("status")
export const fixedQuery = query("refund_status")

export const customersToFollowUp = (db, sql = fixedQuery) => db.prepare(sql).all()
