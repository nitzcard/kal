/** Pure parts of scripts/feedback.ts: how one feedback message reads as a GitHub issue. */

export interface FeedbackRow {
  id: number
  user_id: string
  message: string
  created_at: string
}

/** Longest issue title; the whole message is in the body. */
const TITLE_MAX = 70

/** The issue title: the message's first line, cut at a word with … when it is long. */
export function issueTitle(message: string): string {
  const line = (message.trim().split('\n')[0] ?? '').trim().replace(/\s+/g, ' ')
  if (line.length <= TITLE_MAX) return line
  const cut = line.slice(0, TITLE_MAX - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > TITLE_MAX / 2 ? cut.slice(0, space) : cut).trimEnd()}…`
}

/** The issue body: the message as written, then who sent it and when. */
export function issueBody(row: FeedbackRow): string {
  return `${row.message.trim()}\n\n---\n_Sent from Kal → Settings → Send feedback by **${row.user_id}**, ${row.created_at.slice(0, 16).replace('T', ' ')} UTC (feedback #${row.id})._`
}
