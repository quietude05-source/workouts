CREATE TABLE IF NOT EXISTS devices (
  endpoint TEXT PRIMARY KEY,
  time TEXT NOT NULL,
  zone TEXT NOT NULL,
  skip TEXT NOT NULL,
  next_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS devices_next ON devices (next_at);
