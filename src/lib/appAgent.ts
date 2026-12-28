/**
 * The in-app chat's tools, run on this browser's diary: reads see the store as it is, changes go through the store's own
 * actions (so they sync like anything typed by hand). The same tools, with the same checks, serve MCP (worker/mcp.ts).
 */
import { useStore } from '../store'
import type { Agent } from './ai/chat'
import { api, fetchResearch } from './api'
import { todayKey } from './date'
import { ALL_TOOLS, type Ops } from './tools'

const ops: Ops = {
  putEntry: (e) => {
    const { entries, addEntries, updateEntry } = useStore.getState()
    if (entries.some((x) => x.id === e.id)) updateEntry(e.id, e)
    else addEntries([e])
  },
  deleteEntry: (id) => useStore.getState().deleteEntry(id),
  putWeight: (date, kg) => useStore.getState().setWeight(date, kg),
  deleteWeight: (date) => useStore.getState().deleteWeight(date),
  putProfile: (p) => useStore.getState().setProfile(p),
  feedback: async (message) => {
    const response = await api('POST', '/api/feedback', { message, page: 'chat' })
    const result: { issue: number } = await response.json()
    return result.issue
  },
  putNote: (date, text) => useStore.getState().setNote(date, text),
}

export const appAgent: Pick<Agent, 'tools' | 'run'> = {
  tools: ALL_TOOLS,
  run: async (name, args) => {
    const tool = ALL_TOOLS.find((x) => x.name === name)
    if (!tool) return { text: `Unknown tool: ${name}`, isError: true }
    const { entries, weights, profile, notes } = useStore.getState()
    const r = await tool.call(
      {
        diary: { entries, weights, profile, notes },
        ops,
        today: todayKey(),
        research: async () => (await fetchResearch()).papers,
      },
      args,
    )
    return r.ok ? { text: JSON.stringify(r.data), isError: false } : { text: r.error, isError: true }
  },
}
