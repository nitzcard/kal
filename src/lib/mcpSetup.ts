/**
 * The copy-paste that adds Kal's MCP address to Claude Code (or another terminal harness). Settings → MCP server shows
 * exactly this, with the real address; README.md shows it with `PASTE_ADDRESS_HERE` (mcpSetup.test.ts keeps them equal).
 */
export const claudeCodeCommand = (address: string) => `claude mcp add --transport http kal ${address}`
