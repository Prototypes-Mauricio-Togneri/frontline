import {cardId, createFullDeck, parseCardId} from '@/game/cards'
import type {Card} from '@/game/cards'
import {HAND_SIZE, OBJECTIVE_COUNT, SLOTS_PER_SIDE} from '@/game/rules'
import type {GameState, LastMove, ObjectiveState, PlayerSeat, SessionPhase} from '@/game/types'

/** Cards in a game: every card is in a hand, the deck or on an objective. */
const CARD_TOTAL = createFullDeck().length

/** Most cards the deck can hold: all of them but the two dealt hands. */
const DECK_LIMIT = CARD_TOTAL - 2 * HAND_SIZE

/**
 * Shape of a match player seat in Firestore.
 */
export interface MatchPlayer {
  uid: string
  name: string
  bot: boolean
}

/**
 * Shape of the authoritative match document stored under matches/{code}.
 */
export interface MatchState {
  code: string
  phase: SessionPhase
  players: MatchPlayer[]
  turnIndex: PlayerSeat
  turnCount: number
  winner: string | null
  game: GameState
}

/**
 * Shape of one objective in Firestore: each seat's side as card ids.
 */
export interface StoredObjective {
  seat0: string[]
  seat1: string[]
  claimedBy: PlayerSeat | null
  firstComplete: PlayerSeat | null
}

/**
 * Shape of the last move in Firestore, with the card as its id.
 */
export interface StoredLastMove {
  seat: PlayerSeat
  card: string | null
  objective: number | null
  claimed: number[]
  passed: boolean
}

/**
 * Shape of a game's fields in Firestore. Cards are stored as ids (`"GBR-6"`), and lists sit only inside maps
 * because Firestore refuses an array directly inside an array.
 */
export interface StoredGame {
  deck: string[]
  hands: {
    seat0: string[]
    seat1: string[]
  }
  objectives: StoredObjective[]
  lastMove: StoredLastMove | null
}

/**
 * Writes a game in its stored shape, the fields a match document holds beside its players and turn.
 * @param game - The game
 * @returns The deck, hands, objectives and last move, with cards as ids
 */
export function toStoredGame(game: GameState): StoredGame {
  return {
    deck: game.deck.map(cardId),
    hands: {
      seat0: game.hands[0].map(cardId),
      seat1: game.hands[1].map(cardId),
    },
    objectives: game.objectives.map((objective): StoredObjective => ({
      seat0: objective.sides[0].map(cardId),
      seat1: objective.sides[1].map(cardId),
      claimedBy: objective.claimedBy,
      firstComplete: objective.firstComplete,
    })),
    lastMove: game.lastMove === null
      ? null
      : {
        seat: game.lastMove.seat,
        card: game.lastMove.card === null ? null : cardId(game.lastMove.card),
        objective: game.lastMove.objective,
        claimed: [...game.lastMove.claimed],
        passed: game.lastMove.passed,
      },
  }
}

/**
 * Reads a stored seat number.
 * @param raw - Candidate seat
 * @returns The seat, or undefined when it is not 0 or 1
 */
function parseSeat(raw: unknown): PlayerSeat | undefined {
  return raw === 0 || raw === 1 ? raw : undefined
}

/**
 * Reads a stored seat number that may be empty.
 * @param raw - Candidate seat or null
 * @returns The seat or null, or undefined when it is neither
 */
function parseOptionalSeat(raw: unknown): PlayerSeat | null | undefined {
  return raw === null ? null : parseSeat(raw)
}

/**
 * Tells whether a value is the index of an objective.
 * @param raw - Candidate index
 * @returns Whether it is an integer from 0 to 8
 */
function isObjectiveIndex(raw: unknown): raw is number {
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw < OBJECTIVE_COUNT
}

/**
 * Reads a stored list of card ids.
 * @param raw - Candidate list
 * @param limit - Most cards the list may hold
 * @returns The cards, or null when it is not a list, is too long, or holds an unknown id
 */
function parseCards(raw: unknown, limit: number): Card[] | null {
  if (!Array.isArray(raw) || raw.length > limit) {
    return null
  }

  const cards: Card[] = []

  for (const entry of raw) {
    const card = typeof entry === 'string' ? parseCardId(entry) : null

    if (card === null) {
      return null
    }

    cards.push(card)
  }

  return cards
}

/**
 * Reads one stored objective.
 * @param raw - Candidate objective
 * @returns The objective, or null when malformed
 */
function parseObjective(raw: unknown): ObjectiveState | null {
  if (typeof raw !== 'object' || raw === null) {
    return null
  }

  const candidate = raw as Record<string, unknown>
  const seat0 = parseCards(candidate.seat0, SLOTS_PER_SIDE)
  const seat1 = parseCards(candidate.seat1, SLOTS_PER_SIDE)
  const claimedBy = parseOptionalSeat(candidate.claimedBy)
  const firstComplete = parseOptionalSeat(candidate.firstComplete)

  if (seat0 === null || seat1 === null || claimedBy === undefined || firstComplete === undefined) {
    return null
  }

  return {
    sides: [
      seat0,
      seat1,
    ],
    claimedBy: claimedBy,
    firstComplete: firstComplete,
  }
}

/**
 * Reads the stored last move.
 * @param raw - Candidate last move or null
 * @returns The last move or null, or undefined when malformed
 */
function parseLastMove(raw: unknown): LastMove | null | undefined {
  if (raw === null) {
    return null
  }

  if (typeof raw !== 'object') {
    return undefined
  }

  const candidate = raw as Record<string, unknown>
  const seat = parseSeat(candidate.seat)
  const card = typeof candidate.card === 'string' ? parseCardId(candidate.card) : null
  const objective = candidate.objective

  if (seat === undefined || typeof candidate.passed !== 'boolean') {
    return undefined
  }

  if (candidate.card !== null && card === null) {
    return undefined
  }

  if (objective !== null && !isObjectiveIndex(objective)) {
    return undefined
  }

  if (!Array.isArray(candidate.claimed) || !candidate.claimed.every(isObjectiveIndex)) {
    return undefined
  }

  return {
    seat: seat,
    card: card,
    objective: objective,
    claimed: [...candidate.claimed],
    passed: candidate.passed,
  }
}

/**
 * Reads the stored game fields of a match document.
 * @param record - Raw Firestore document data
 * @returns The game, or null when a field is missing or malformed, or the cards are not the 60 cards once each
 */
function parseGame(record: Record<string, unknown>): GameState | null {
  if (typeof record.hands !== 'object' || record.hands === null) {
    return null
  }

  const hands = record.hands as Record<string, unknown>
  const hand0 = parseCards(hands.seat0, HAND_SIZE)
  const hand1 = parseCards(hands.seat1, HAND_SIZE)
  const deck = parseCards(record.deck, DECK_LIMIT)
  const lastMove = parseLastMove(record.lastMove)

  if (hand0 === null || hand1 === null || deck === null || lastMove === undefined) {
    return null
  }

  if (!Array.isArray(record.objectives) || record.objectives.length !== OBJECTIVE_COUNT) {
    return null
  }

  const objectives: ObjectiveState[] = []

  for (const entry of record.objectives) {
    const objective = parseObjective(entry)

    if (objective === null) {
      return null
    }

    objectives.push(objective)
  }

  // Every card must be somewhere, and only once
  const ids = [
    ...hand0,
    ...hand1,
    ...deck,
    ...objectives.flatMap((objective) => [
      ...objective.sides[0],
      ...objective.sides[1],
    ]),
  ].map(cardId)

  if (ids.length !== CARD_TOTAL || new Set(ids).size !== CARD_TOTAL) {
    return null
  }

  return {
    hands: [
      hand0,
      hand1,
    ],
    deck: deck,
    objectives: objectives,
    lastMove: lastMove,
  }
}

/**
 * Validates a single player object read from Firestore.
 * @param raw - Candidate player value
 * @returns Parsed MatchPlayer or null
 */
function parsePlayer(raw: unknown): MatchPlayer | null {
  if (typeof raw !== 'object' || raw === null) {
    return null
  }

  const candidate = raw as Record<string, unknown>

  if (typeof candidate.uid !== 'string' || candidate.uid.trim() === '') {
    return null
  }

  if (typeof candidate.name !== 'string' || candidate.name.trim() === '') {
    return null
  }

  if (typeof candidate.bot !== 'boolean') {
    return null
  }

  return {
    uid: candidate.uid,
    name: candidate.name,
    bot: candidate.bot,
  }
}

/**
 * Parses and validates an unknown Firestore document payload into a typed MatchState.
 * Refuses malformed or partial payloads without throwing.
 * @param code - Match room code
 * @param raw - Raw Firestore document data
 * @returns Parsed MatchState or null if invalid
 */
export function parseMatchState(code: string, raw: unknown): MatchState | null {
  if (typeof raw !== 'object' || raw === null) {
    return null
  }

  const record = raw as Record<string, unknown>

  if (record.phase !== 'lobby' && record.phase !== 'playing' && record.phase !== 'finished') {
    return null
  }

  if (!Array.isArray(record.players)) {
    return null
  }

  const players: MatchPlayer[] = []

  for (const entry of record.players) {
    const player = parsePlayer(entry)

    if (player === null) {
      return null
    }

    players.push(player)
  }

  if (record.phase === 'lobby' && players.length !== 1) {
    return null
  }

  if (record.phase !== 'lobby' && players.length !== 2) {
    return null
  }

  const turnIndex = record.turnIndex === 1 ? 1 : 0
  const turnCount = typeof record.turnCount === 'number' && Number.isInteger(record.turnCount) && record.turnCount >= 1
    ? record.turnCount
    : 1
  const winner = typeof record.winner === 'string' ? record.winner : null
  const game = parseGame(record)

  if (game === null) {
    return null
  }

  return {
    code: code,
    phase: record.phase,
    players: players,
    turnIndex: turnIndex,
    turnCount: turnCount,
    winner: winner,
    game: game,
  }
}
