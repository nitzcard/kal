-- Accounts are identified by a username, not an email (the app never sends email).

ALTER TABLE users RENAME COLUMN email TO username;
ALTER TABLE sessions RENAME COLUMN email TO username;
ALTER TABLE login_failures RENAME COLUMN email TO username;

DROP INDEX sessions_by_email;
CREATE INDEX sessions_by_username ON sessions (username);
DROP INDEX login_failures_by_email;
CREATE INDEX login_failures_by_username ON login_failures (username, at);
