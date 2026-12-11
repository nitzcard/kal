import { describe, expect, it } from 'vite-plus/test'
import readme from '../../README.md?raw'
import { claudeCodeCommand } from './mcpSetup'

describe('MCP setup copy', () => {
  it('is the same command in the app and in the README', () => {
    expect(readme).toContain(claudeCodeCommand('PASTE_ADDRESS_HERE'))
  })
})
