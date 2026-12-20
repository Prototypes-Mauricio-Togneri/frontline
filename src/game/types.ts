/**
 * Core domain types for the 2-player card game.
 *
 * Kept strictly pure with no dependencies on Firestore, Vue, or the network.
 */

import type {Card} from '@/game/cards'

/** Player seat index in a 2-player match: 0 (Seat 1) or 1 (Seat 2). */
export type PlayerSeat = 0 | 1

/** The lifecycle phase of the game session. */
export type SessionPhase = 'lobby' | 'playing' | 'finished'

/** Minimal game domain state for turn-based tracking. */
export interface GameSessionState {
  turnIndex: PlayerSeat
  turnCount: number
  phase: SessionPhase
  winner: string | null
}

/** One objective: the cards on each seat's side, and who has claimed it. */
export interface ObjectiveState {
  sides: [Card[], Card[]] // Cards on each seat's side, in the order played
  claimedBy: PlayerSeat | null // Seat that claimed the objective, if any
  firstComplete: PlayerSeat | null // Seat that completed its formation first, which decides ties
}

/** What the last turn did, so screens can describe it. */
export interface LastMove {
  seat: PlayerSeat // Seat that took the turn
  card: Card | null // Card played, or null after a pass
  objective: number | null // Index of the objective played on, or null after a pass
  claimed: number[] // Indexes of the objectives claimed during the turn
  passed: boolean // Whether the turn was a pass
}

/** The cards of one game: both hands, the deck and the objectives. */
export interface GameState {
  hands: [Card[], Card[]] // Each seat's hand, kept sorted
  deck: Card[] // Face-down deck; its first element is the top card
  objectives: ObjectiveState[] // The objectives, A to I
  lastMove: LastMove | null // The previous turn, or null before the first one
}

/** Playing a card from the hand on an objective. */
export interface PlayMove {
  kind: 'play'
  card: Card
  objective: number // Index of the objective, 0 for A
}

/** Passing, when no card can be played. */
export interface PassMove {
  kind: 'pass'
}

/** A move a player makes on their turn. */
export type Move = PlayMove | PassMove

/** How a game was won: 3 adjacent objectives, or any 5. */
export type VictoryKind = 'breakthrough' | 'envelopment'

/** A won game: how it was won and the objectives that won it. */
export interface Victory {
  kind: VictoryKind
  objectives: number[] // Indexes of the winning objectives, in order
}

/** The outcome of one turn. */
export interface TurnResult {
  game: GameState // The game after the turn
  claimed: number[] // Indexes of the objectives claimed during the turn
  victory: Victory | null // The win the turn brought, if any
}
