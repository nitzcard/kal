-- An MCP connection may be allowed to log food and weight (worker/mcp.ts). Off unless the person turns it on in Settings.

ALTER TABLE mcp_tokens ADD COLUMN can_write INTEGER NOT NULL DEFAULT 0;
