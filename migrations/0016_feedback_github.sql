-- Feedback now opens a GitHub issue straight away (worker/feedback.ts); its text is no longer kept here. Every row
-- stored before was already filed (issues #4–#6). Only a screenshot is kept, because GitHub's API can't host one.

DROP TABLE feedback;

CREATE TABLE feedback_shots (
  key TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at TEXT NOT NULL
);
