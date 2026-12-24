import { readFileSync } from "node:fs"
import { DatabaseSync } from "node:sqlite"

const schema = readFileSync(new URL("./schema.sql", import.meta.url), "utf8")

export function openDb() {
  const db = new DatabaseSync(":memory:")
  db.exec("PRAGMA foreign_keys = ON")
  db.exec(schema)
  return db
}
