-- Daily / weekly / monthly closings. Each closing stores a permanent snapshot of the period's figures, so past days stay viewable
-- even after the underlying data is cleared or reset.
CREATE TABLE day_closings (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('DAILY','WEEKLY','MONTHLY')),
  period_start TEXT NOT NULL, period_end TEXT NOT NULL, snapshot TEXT NOT NULL, note TEXT,
  closed_by TEXT, closed_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE (kind, period_start)
);
