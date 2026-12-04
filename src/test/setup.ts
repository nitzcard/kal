import { beforeEach } from 'vite-plus/test'
import { fakeServer } from './fakeServer'

// No test talks to a real server: each starts with an empty fake diary API.
beforeEach(() => {
  fakeServer()
})
