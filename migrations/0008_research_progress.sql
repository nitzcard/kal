-- Progress of a running research job, for the bar on the Research page: stage ('queued', 'find', 'write', 'done'),
-- percent 0-100 and when it was last updated (ISO). The studies stored so far had the old format, so they go; the next
-- fetch refills the page with the new cards.

ALTER TABLE research_run ADD COLUMN stage TEXT;
ALTER TABLE research_run ADD COLUMN percent INTEGER;
ALTER TABLE research_run ADD COLUMN progress_at TEXT;

DELETE FROM research;
UPDATE research_run SET fetched_at = NULL, requested_at = NULL;
