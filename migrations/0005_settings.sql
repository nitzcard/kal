-- App preferences (language, theme, AI provider and models), one JSON document per user. API keys never go here.

CREATE TABLE settings (
  user_id TEXT NOT NULL PRIMARY KEY,
  data TEXT NOT NULL
);
