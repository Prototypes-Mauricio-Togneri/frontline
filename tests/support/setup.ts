import {afterEach, beforeEach, vi} from 'vitest'
import {resetFakeFirebase} from '@tests/support/fake_firebase'

// Every test file runs against the in-memory Firebase fake, never the network
vi.mock('firebase/app', async () => (await import('@tests/support/fake_firebase')).fakeAppModule)
vi.mock('firebase/auth', async () => (await import('@tests/support/fake_firebase')).fakeAuthModule)
vi.mock('firebase/firestore', async () => (await import('@tests/support/fake_firebase')).fakeFirestoreModule)

beforeEach(() => {
  resetFakeFirebase()
  localStorage.clear()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})
