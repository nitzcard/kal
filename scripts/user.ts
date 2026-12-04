/**
 * Manage who can sign in. There is no sign-up in the app: the owner adds each person here and tells them their
 * password. The password is hashed on this machine; only the hash goes to the database.
 *
 *   npm run user -- add someone@example.com           # asks for the password (twice); also resets a password
 *   npm run user -- remove someone@example.com        # deletes the account and signs it out (keeps the diary)
 *   npm run user -- list
 *
 * Add --local to work on the local development database instead of the deployed one.
 */
import { execFileSync } from 'node:child_process'
import { stdin, stdout } from 'node:process'
import { createInterface } from 'node:readline/promises'
import { hashPassword, MIN_PASSWORD_LENGTH } from '../worker/password.ts'

const args = process.argv.slice(2)
const target = args.includes('--local') ? '--local' : '--remote'
const [command, emailArg] = args.filter((a) => !a.startsWith('--'))

function d1(sql: string) {
  execFileSync('npx', ['wrangler', 'd1', 'execute', 'kal', target, '--command', sql], { stdio: 'inherit' })
}

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

/** Read a line without echoing it when typed at a terminal; piped input is read as is. */
async function askHidden(prompt: string): Promise<string> {
  if (!stdin.isTTY) {
    const rl = createInterface({ input: stdin })
    for await (const line of rl) {
      rl.close()
      return line
    }
    return ''
  }
  stdout.write(prompt)
  stdin.setRawMode(true)
  stdin.resume()
  stdin.setEncoding('utf8')
  return new Promise((resolve) => {
    let value = ''
    const onData = (ch: string) => {
      if (ch === '\r' || ch === '\n') {
        stdin.setRawMode(false)
        stdin.pause()
        stdin.off('data', onData)
        stdout.write('\n')
        resolve(value)
      } else if (ch === '\u0003') {
        process.exit(130)
      } else if (ch === '\u007f') {
        value = value.slice(0, -1)
      } else {
        value += ch
      }
    }
    stdin.on('data', onData)
  })
}

// Emails go into SQL text, so allow only plain addresses: no quotes, spaces or other specials.
const email = emailArg?.trim().toLowerCase()
const validEmail = (e: string | undefined): e is string => !!e && /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(e)

if (command === 'add') {
  if (!validEmail(email)) fail('Usage: npm run user -- add <email> [--local]')
  const password = await askHidden(`Password for ${email}: `)
  if (password.length < MIN_PASSWORD_LENGTH) fail(`Use at least ${MIN_PASSWORD_LENGTH} characters.`)
  if (stdin.isTTY && (await askHidden('Again: ')) !== password) fail('The passwords did not match.')
  const hash = await hashPassword(password)
  // Adding an existing email resets its password and signs out its devices.
  d1(
    `INSERT INTO users (email, password_hash, created_at) VALUES ('${email}', '${hash}', ${Date.now()}) ` +
      `ON CONFLICT (email) DO UPDATE SET password_hash = excluded.password_hash; ` +
      `DELETE FROM sessions WHERE email = '${email}'; DELETE FROM login_failures WHERE email = '${email}';`,
  )
  stdout.write(`${email} can sign in.\n`)
} else if (command === 'remove') {
  if (!validEmail(email)) fail('Usage: npm run user -- remove <email> [--local]')
  d1(`DELETE FROM users WHERE email = '${email}'; DELETE FROM sessions WHERE email = '${email}';`)
  stdout.write(`${email} removed. Their diary is kept; adding the email again restores access to it.\n`)
} else if (command === 'list') {
  d1("SELECT email, datetime(created_at / 1000, 'unixepoch') AS added FROM users ORDER BY email")
} else {
  fail('Usage: npm run user -- add|remove <email> [--local]  |  npm run user -- list [--local]')
}
