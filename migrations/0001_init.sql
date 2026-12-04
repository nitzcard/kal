-- The diary lives only here: the app keeps no copy. Every row belongs to one user, the email Cloudflare Access
-- verified. Entries and profiles are stored as the JSON the app validated (src/schema.ts), so adding an optional
-- field to them needs no migration.

CREATE TABLE entries (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  date TEXT NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX entries_by_date ON entries (user_id, date);

CREATE TABLE weights (
  user_id TEXT NOT NULL,
  date TEXT NOT NULL,
  kg REAL NOT NULL,
  PRIMARY KEY (user_id, date)
);

CREATE TABLE profiles (
  user_id TEXT PRIMARY KEY,
  data TEXT NOT NULL
);
