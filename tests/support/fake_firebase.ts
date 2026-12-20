/**
 * In-memory stand-in for the parts of the Firebase SDK the app uses.
 *
 * `tests/support/setup.ts` installs it in place of `firebase/app`, `firebase/auth` and
 * `firebase/firestore`, so the real match code runs against it without a network.
 * Transactions retry when a document they read changed before they commit, and every
 * commit reaches the listeners as a server-confirmed snapshot before the transaction
 * resolves, as Firestore's own listeners usually see a write before its acknowledgement.
 */

type DocumentData = Record<string, unknown>

interface FakeReference {
  path: string
  id: string
}

interface FakeSnapshot {
  id: string
  metadata: {fromCache: boolean}
  exists: () => boolean
  data: () => DocumentData | undefined
}

interface FakeTransaction {
  get: (reference: FakeReference) => Promise<FakeSnapshot>
  set: (reference: FakeReference, data: DocumentData) => FakeTransaction
  update: (reference: FakeReference, data: DocumentData) => FakeTransaction
}

interface FakeUser {
  uid: string
}

interface StoredDocument {
  data: DocumentData
  version: number
}

interface DocumentListener {
  path: string
  onNext: (snapshot: FakeSnapshot) => void
  onError: (error: unknown) => void
}

interface PendingWrite {
  path: string
  next: (current: DocumentData | undefined) => DocumentData
}

const TRANSACTION_ATTEMPTS = 5

// Returned by serverTimestamp() and swapped for the commit time when written
const SERVER_TIMESTAMP = Object.freeze({
  serverTimestamp: true,
})

const documents = new Map<string, StoredDocument>()
let documentListeners: DocumentListener[] = []
let authListeners: ((user: FakeUser | null) => void)[] = []
let currentUser: FakeUser | null = null // The signed-in player, or null before sign-in
let anonymousCount = 0 // Anonymous sign-ins so far, to number their UIDs
let lastVersion = 0 // Version stamped on the latest commit
let transactionFailure: Error | null = null // Error every transaction rejects with, if set
let heldAcknowledgements: (() => void)[] | null = null // Pending commit acknowledgements while held

/**
 * Builds a snapshot of a document as the SDK would hand it to the app.
 * @param path - Document path
 * @param data - Stored data, or undefined when the document does not exist
 * @param fromCache - Whether the snapshot claims to come from the local cache
 * @returns Snapshot whose data is a copy the app cannot mutate the store through
 */
function snapshotOf(path: string, data: DocumentData | undefined, fromCache: boolean): FakeSnapshot {
  const copy = data === undefined ? undefined : structuredClone(data)

  return {
    id: path.split('/').pop() ?? '',
    metadata: {
      fromCache: fromCache,
    },
    exists: () => copy !== undefined,
    data: () => copy,
  }
}

/**
 * Replaces server timestamp placeholders with the commit time.
 * @param data - Fields as the app wrote them
 * @returns Fields ready to store
 */
function resolveFields(data: DocumentData): DocumentData {
  const resolved: DocumentData = {}

  for (const [
    key,
    value,
  ] of Object.entries(data)) {
    resolved[key] = value === SERVER_TIMESTAMP ? new Date() : value
  }

  return structuredClone(resolved)
}

/**
 * Hands a snapshot to every listener on a path.
 * @param path - Document path
 * @param snapshot - Snapshot to deliver
 */
function notify(path: string, snapshot: FakeSnapshot): void {
  for (const listener of documentListeners.filter((candidate) => candidate.path === path)) {
    listener.onNext(snapshot)
  }
}

/**
 * Stores a document and tells its listeners, as a server-confirmed change.
 * @param path - Document path
 * @param data - Complete document data
 */
function commit(path: string, data: DocumentData): void {
  lastVersion++
  documents.set(path, {
    data: structuredClone(data),
    version: lastVersion,
  })
  notify(path, snapshotOf(path, data, false))
}

/**
 * Waits for the server to acknowledge a commit: at once, unless acknowledgements are held.
 * @returns Promise resolving once acknowledged
 */
function acknowledgement(): Promise<void> {
  const held = heldAcknowledgements

  if (held === null) {
    return Promise.resolve()
  }

  return new Promise((resolve) => {
    held.push(resolve)
  })
}

/**
 * Runs a transaction against the store, retrying while a document it read changes first.
 * @param _firestore - Firestore instance (unused)
 * @param update - The app's transaction body
 * @returns What the transaction body returned
 */
async function runTransaction<T>(
  _firestore: unknown,
  update: (transaction: FakeTransaction) => Promise<T>,
): Promise<T> {
  if (transactionFailure !== null) {
    throw transactionFailure
  }

  for (let attempt = 0; attempt < TRANSACTION_ATTEMPTS; attempt++) {
    const readVersions = new Map<string, number>()
    const writes: PendingWrite[] = []

    const transaction: FakeTransaction = {
      get: async (reference) => {
        // Yield first, so concurrent transactions can interleave as they do over the network
        await Promise.resolve()

        const stored = documents.get(reference.path)

        readVersions.set(reference.path, stored?.version ?? 0)

        return snapshotOf(reference.path, stored?.data, false)
      },
      set: (reference, data) => {
        writes.push({
          path: reference.path,
          next: () => resolveFields(data),
        })

        return transaction
      },
      update: (reference, data) => {
        writes.push({
          path: reference.path,
          next: (current) => {
            if (current === undefined) {
              throw new Error(`No document to update at ${reference.path}.`)
            }

            return {
              ...current,
              ...resolveFields(data),
            }
          },
        })

        return transaction
      },
    }

    const result = await update(transaction)

    const stale = [...readVersions].some(([
      path,
      version,
    ]) => (documents.get(path)?.version ?? 0) !== version)

    if (stale) {
      continue
    }

    for (const write of writes) {
      commit(write.path, write.next(documents.get(write.path)?.data))
    }

    await acknowledgement()

    return result
  }

  throw new Error('Transaction failed: documents kept changing.')
}

/**
 * Subscribes to a document; the current state arrives asynchronously, server-confirmed.
 * @param reference - Document reference
 * @param onNext - Receives each snapshot
 * @param onError - Receives a listener failure
 * @returns Unsubscribe function
 */
function onSnapshot(
  reference: FakeReference,
  onNext: (snapshot: FakeSnapshot) => void,
  onError: (error: unknown) => void,
): () => void {
  const listener: DocumentListener = {
    path: reference.path,
    onNext: onNext,
    onError: onError,
  }

  documentListeners.push(listener)

  void Promise.resolve().then(() => {
    if (documentListeners.includes(listener)) {
      onNext(snapshotOf(reference.path, documents.get(reference.path)?.data, false))
    }
  })

  return () => {
    documentListeners = documentListeners.filter((candidate) => candidate !== listener)
  }
}

/**
 * Signs in anonymously with a fresh UID.
 * @returns Credential carrying the new user
 */
async function signInAnonymously(): Promise<{user: FakeUser}> {
  await Promise.resolve()

  anonymousCount++

  const user: FakeUser = {
    uid: `anonymous-${anonymousCount}`,
  }

  currentUser = user

  for (const listener of authListeners) {
    listener(user)
  }

  return {
    user: user,
  }
}

const fakeAuth = {
  get currentUser(): FakeUser | null {
    return currentUser
  },
  authStateReady: (): Promise<void> => Promise.resolve(),
}

/** Replacement for `firebase/app`. */
export const fakeAppModule = {
  initializeApp: (): object => ({}),
}

/** Replacement for `firebase/auth`. */
export const fakeAuthModule = {
  getAuth: (): typeof fakeAuth => fakeAuth,
  signInAnonymously: signInAnonymously,
  onAuthStateChanged: (_auth: unknown, onChange: (user: FakeUser | null) => void): () => void => {
    authListeners.push(onChange)
    void Promise.resolve().then(() => {
      onChange(currentUser)
    })

    return () => {
      authListeners = authListeners.filter((candidate) => candidate !== onChange)
    }
  },
}

/** Replacement for `firebase/firestore`. */
export const fakeFirestoreModule = {
  getFirestore: (): object => ({}),
  doc: (_firestore: unknown, collection: string, id: string): FakeReference => ({
    path: `${collection}/${id}`,
    id: id,
  }),
  onSnapshot: onSnapshot,
  runTransaction: runTransaction,
  serverTimestamp: (): object => SERVER_TIMESTAMP,
}

/** Empties the store and signs out, so each test starts from nothing. */
export function resetFakeFirebase(): void {
  documents.clear()
  documentListeners = []
  authListeners = []
  currentUser = null
  anonymousCount = 0
  lastVersion = 0
  transactionFailure = null
  heldAcknowledgements = null
}

/**
 * Makes the given UID the signed-in player, or signs out with null.
 * @param uid - Player UID, or null
 */
export function signInAs(uid: string | null): void {
  currentUser = uid === null ? null : {
    uid: uid,
  }
}

/**
 * Reads a stored document.
 * @param path - Document path, such as `matches/AAAA`
 * @returns A copy of its data, or undefined when it does not exist
 */
export function readDocument(path: string): DocumentData | undefined {
  const stored = documents.get(path)

  return stored === undefined ? undefined : structuredClone(stored.data)
}

/**
 * Writes a document directly, as another client would, and notifies its listeners.
 * @param path - Document path
 * @param data - Complete document data
 */
export function writeDocument(path: string, data: DocumentData): void {
  commit(path, data)
}

/**
 * Delivers a snapshot claiming to come from the local cache, without changing the store.
 * @param path - Document path
 * @param data - Data the cache holds, or undefined for a cache miss
 */
export function emitFromCache(path: string, data: DocumentData | undefined): void {
  notify(path, snapshotOf(path, data, true))
}

/**
 * Fails every listener on a path with the given error.
 * @param path - Document path
 * @param error - Error the listeners receive
 */
export function failListeners(path: string, error: Error): void {
  for (const listener of documentListeners.filter((candidate) => candidate.path === path)) {
    listener.onError(error)
  }
}

/**
 * Makes every transaction reject with the given error, or work again with null.
 * @param error - Error to reject with, or null
 */
export function failTransactions(error: Error | null): void {
  transactionFailure = error
}

/** Holds back commit acknowledgements: commits still land and notify, but transactions stay pending. */
export function holdAcknowledgements(): void {
  heldAcknowledgements = []
}

/** Acknowledges every held commit and stops holding. */
export function releaseAcknowledgements(): void {
  const held = heldAcknowledgements ?? []

  heldAcknowledgements = null

  for (const resolve of held) {
    resolve()
  }
}

/**
 * Counts the listeners subscribed to a path.
 * @param path - Document path
 * @returns Number of active listeners
 */
export function listenerCount(path: string): number {
  return documentListeners.filter((candidate) => candidate.path === path).length
}
