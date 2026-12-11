/**
 * The agent's tools: read slices of the diary and change what the app lets a person edit. One definition serves both
 * the MCP server (worker/mcp.ts, running on the database) and the in-app chat (src/pages/Ask.tsx, running
 * on the browser's store); each supplies its own `Ops`, the only part that differs. Every tool validates its arguments
 * and the rows it writes with the app's own schemas, and returns plain data the model reads.
 */
import type { Tool } from './core'
import { READ_TOOLS } from './read'
import { RESEARCH_TOOLS } from './research'
import { WRITE_TOOLS } from './write'

export type { Diary, Ops } from './core'

/** Diary reads, then the research reads. */
export const READ_ONLY_TOOLS: readonly Tool[] = [...READ_TOOLS, ...RESEARCH_TOOLS]
/** Read tools, then the ones that change the diary. */
export const ALL_TOOLS: readonly Tool[] = [...READ_ONLY_TOOLS, ...WRITE_TOOLS]
export const toolsFor = (write: boolean) => (write ? ALL_TOOLS : READ_ONLY_TOOLS)
