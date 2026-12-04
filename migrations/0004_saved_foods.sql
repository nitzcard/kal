-- Foods a person saved to reuse ("My foods"), one JSON document per row like entries.

CREATE TABLE foods (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
);
