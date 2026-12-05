-- One row: when the research job last finished (even with nothing new) and when someone last asked the app to start it.
-- Both are ISO timestamps. Written by scripts/research.ts and POST /api/research/refresh.

CREATE TABLE research_run (
  id INTEGER NOT NULL PRIMARY KEY CHECK (id = 1),
  fetched_at TEXT,
  requested_at TEXT
);
