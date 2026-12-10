-- Read-only access for AI apps over MCP (worker/mcp.ts): one connection address per user, made in Settings.
-- Only a SHA-256 of the token is stored, like sessions.

CREATE TABLE mcp_tokens (
  token_hash TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);
