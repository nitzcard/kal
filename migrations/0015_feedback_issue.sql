-- The GitHub issue each feedback message became (scripts/feedback.ts, .github/workflows/feedback.yml); NULL = not filed yet.

ALTER TABLE feedback ADD COLUMN issue INTEGER;
