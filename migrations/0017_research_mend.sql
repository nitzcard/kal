-- The Worker's research mend (worker/mend.ts): how often each bare study failed to get a card, so a study the free AI
-- can't answer no longer blocks the others, and what the last mend run did, shown by GET /api/research.

ALTER TABLE research ADD COLUMN mend_tries INTEGER NOT NULL DEFAULT 0;
ALTER TABLE research_run ADD COLUMN mend_at TEXT;
ALTER TABLE research_run ADD COLUMN mend_note TEXT;
