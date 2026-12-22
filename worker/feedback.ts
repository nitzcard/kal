// Settings → Send feedback (and the speech bubble at the top of each page): each message opens a GitHub issue
// (label `feedback`) right away, with the worker's GITHUB_TOKEN. The text is not kept anywhere else. A screenshot is
// kept in D1 (`feedback_shots`), because GitHub's API can't host a picture: the issue shows it from
// /api/feedback-image/<key>, a long random key,
// until the issue is closed (.github/workflows/feedback-cleanup.yml deletes it then).
import { hex } from './auth'

/** Longest issue title; the whole message is in the body. */
const TITLE_MAX = 70
/** Most characters one feedback message may have. */
export const FEEDBACK_MAX = 2000
/** Most characters a screenshot's data: URL may have (src/lib/screenshot.ts keeps under it). */
export const MAX_SCREENSHOT = 600_000
/** A screenshot's key: 32 hex characters, unguessable. */
export const SHOT_KEY = /^[0-9a-f]{32}$/
/** A screenshot as the form sends it: a JPEG or PNG data: URL. */
const SHOT_URL = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/

/** The issue title: the message's first line, cut at a word with … when it is long. */
export function issueTitle(message: string): string {
  const line = (message.trim().split('\n')[0] ?? '').trim().replace(/\s+/g, ' ')
  if (line.length <= TITLE_MAX) return line
  const cut = line.slice(0, TITLE_MAX - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > TITLE_MAX / 2 ? cut.slice(0, space) : cut).trimEnd()}…`
}

export interface Feedback {
  message: string
  user: string
  at: string
  browser?: string
  page?: string
  shotUrl?: string
}

/** The sender as the issue names them. Issues can be public, so an email shows only its first letters: `da…@…`. */
const senderName = (user: string) => (user.includes('@') ? `${user.split('@')[0]!.slice(0, 2)}…@…` : user)

/** The issue body: the message as written, the screenshot, then who sent it, when and from where. */
export function issueBody(f: Feedback): string {
  const shot = f.shotUrl ? `\n\n![screenshot](${f.shotUrl})` : ''
  const where = [f.page && `page \`${f.page}\``, f.browser && `\`${f.browser.replace(/`/g, '')}\``].filter(Boolean)
  return `${f.message.trim()}${shot}\n\n---\n_Sent from Kal by **${senderName(f.user)}**, ${f.at.slice(0, 16).replace('T', ' ')} UTC${where.length ? ` · ${where.join(' · ')}` : ''}._`
}

/** Splits a screenshot data: URL into its type and base64 data; null when it isn't one. */
export function parseShot(url: string): { type: string; data: string } | null {
  const m = SHOT_URL.exec(url)
  return m ? { type: m[1]!, data: m[2]! } : null
}

export const newShotKey = () => hex(crypto.getRandomValues(new Uint8Array(16)))

/** Opens the issue: its number, or why not (GitHub's status; 0 when it couldn't be reached). */
export async function openIssue(
  token: string,
  repo: string,
  title: string,
  body: string,
): Promise<{ number: number } | { status: number }> {
  const res = await fetch(`https://api.github.com/repos/${repo}/issues`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'kal',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: JSON.stringify({ title, body, labels: ['feedback'] }),
  }).catch(() => null)
  if (res?.status !== 201) return { status: res?.status ?? 0 }
  const data: { number?: unknown } = await res.json()
  const { number } = data
  return typeof number === 'number' ? { number } : { status: 502 }
}
