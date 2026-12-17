import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach } from 'vite-plus/test'
import { historySettled } from '../lib/backClose'
import { fakeServer } from './fakeServer'

// No test talks to a real server: each starts with an empty fake diary API.
beforeEach(() => {
  fakeServer()
})

// A sheet left open closes as the test ends and takes its history entry off (src/lib/backClose.ts): let that finish
// before the next test sets its own address.
afterEach(async () => {
  cleanup()
  await historySettled()
})
