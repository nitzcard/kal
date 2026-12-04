-- Email + password accounts (worker/auth.ts). Users are added by the owner with `npm run user` (scripts/user.ts).

CREATE TABLE users (
  email TEXT PRIMARY KEY,
  -- pbkdf2-sha256$<iterations>$<salt, base64>$<hash, base64>
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- Only a SHA-256 of each session token is stored, so a leaked table can't be used to sign in.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_by_email ON sessions (email);

-- Failed sign-ins, to slow down password guessing.
CREATE TABLE login_failures (
  email TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX login_failures_by_email ON login_failures (email, at);
