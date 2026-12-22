/**
 * Manage accounts. People create their own on the sign-in screen; use this to reset a forgotten password, add an
 * account for someone, remove one, or list them. The password is hashed on this machine; only the hash goes to the
 * database.
 *
 *   npm run user -- add dana                           # asks for the password (twice); also resets a password
 *   npm run user -- remove dana                        # deletes the account and signs it out (keeps the diary)
 *   npm run user -- list
 *
 * Add --local to work on the local development database instead of the deployed one.
 */
import { execFileSync } from 'node:child_process'
import { stdin, stdout } from 'node:process'
import { createInterface } from 'node:readline/promises'
import { hashPassword, isValidUsername, MIN_PASSWORD_LENGTH } from '../worker/password.ts'

const args = process.argv.slice(2)
const target = args.includes('--local') ? '--local' : '--remote'
const [command, usernameArg] = args.filter((a) => !a.startsWith('--'))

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

// Usernames go into SQL text; isValidUsername allows no quotes, spaces or other specials.
const username = usernameArg?.trim().toLowerCase()
const validUsername = (u: string | undefined): u is string => !!u && isValidUsername(u)

if (command === 'add') {
  if (!validUsername(username))
    fail('Usage: npm run user -- add <username> [--local]   (4-32 characters: a-z, 0-9, . _ -; or an email)')
  const password = await askHidden(`Password for ${username}: `)
  if (password.length < MIN_PASSWORD_LENGTH) fail(`Use at least ${MIN_PASSWORD_LENGTH} characters.`)
  if (stdin.isTTY && (await askHidden('Again: ')) !== password) fail('The passwords did not match.')
  const hash = await hashPassword(password)
  // Adding an existing username resets its password and signs out its devices.
  d1(
    `INSERT INTO users (username, password_hash, created_at) VALUES ('${username}', '${hash}', ${Date.now()}) ` +
      `ON CONFLICT (username) DO UPDATE SET password_hash = excluded.password_hash; ` +
      `DELETE FROM sessions WHERE username = '${username}'; DELETE FROM login_failures WHERE username = '${username}';`,
  )
  stdout.write(`${username} can sign in.\n`)
} else if (command === 'remove') {
  if (!validUsername(username)) fail('Usage: npm run user -- remove <username> [--local]')
  d1(`DELETE FROM users WHERE username = '${username}'; DELETE FROM sessions WHERE username = '${username}';`)
  stdout.write(`${username} removed. Their diary is kept; adding the username again restores access to it.\n`)
} else if (command === 'list') {
  d1("SELECT username, datetime(created_at / 1000, 'unixepoch') AS added FROM users ORDER BY username")
} else {
  fail('Usage: npm run user -- add|remove <username> [--local]  |  npm run user -- list [--local]')
}
