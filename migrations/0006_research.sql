-- Studies found by the daily research job (scripts/research.ts, .github/workflows/research.yml). Shared by every
-- account: it is public literature, not anyone's diary. `added` is the day the job stored the study (YYYY-MM-DD).

CREATE TABLE research (
  pmid TEXT NOT NULL PRIMARY KEY,
  added TEXT NOT NULL,
  data TEXT NOT NULL
);

CREATE INDEX research_added ON research (added);
