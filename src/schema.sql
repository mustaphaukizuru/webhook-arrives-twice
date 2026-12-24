CREATE TABLE webhook_event (
  id           INTEGER PRIMARY KEY,
  gateway      TEXT NOT NULL,
  event_key    TEXT NOT NULL,
  payment_id   TEXT NOT NULL,
  processed_at TEXT,
  UNIQUE (gateway, event_key)
);

CREATE TABLE orders (
  id             INTEGER PRIMARY KEY,
  payment_id     TEXT NOT NULL UNIQUE,
  payment_status TEXT NOT NULL,
  customer_email TEXT NOT NULL
);

CREATE TABLE refund (
  id            INTEGER PRIMARY KEY,
  order_id      INTEGER NOT NULL REFERENCES orders (id),
  refund_status TEXT NOT NULL
);
