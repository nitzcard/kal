-- Thoughts for the day: free text about one day (hunger, how it went), at most one per date. An empty note is deleted.

CREATE TABLE notes (
  user_id TEXT NOT NULL,
  date TEXT NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (user_id, date)
);
