import {cardId, createFullDeck, sameCard, shuffle, sortHand} from '@/game/cards'
import type {Card} from '@/game/cards'
import {canClaim, findVictory, isOutOfCards} from '@/game/claims'
import {FORMATION_SIZE} from '@/game/formations'
import type {GameSessionState, GameState, Move, ObjectiveState, PlayerSeat, PlayMove, TurnResult} from '@/game/types'

/** Fixed player count for Frontline matches. */
export const REQUIRED_PLAYERS = 2

/** Number of objectives, A to I. */
export const OBJECTIVE_COUNT = 9

/** Card slots on each side of an objective, one per card of a formation. */
export const SLOTS_PER_SIDE = FORMATION_SIZE

/** Cards dealt to each seat. */
export const HAND_SIZE = 7

/** Seat 1 starts by default. */
export const STARTING_SEAT: PlayerSeat = 0

/**
 * Returns the opposing player's seat.
 * @param seat - Current player's seat (0 or 1)
 * @returns Next player's seat
 */
export function nextSeat(seat: PlayerSeat): PlayerSeat {
  return seat === 0 ? 1 : 0
}

/**
 * Creates the initial active game session state when both seats are filled.
 * @returns Fresh playing session state
 */
export function createInitialSessionState(): GameSessionState {
  return {
    turnIndex: STARTING_SEAT,
    turnCount: 1,
    phase: 'playing',
    winner: null,
  }
}

/**
 * Pure transition that advances the active turn to the opponent.
 * @param state - Current game session state
 * @returns Updated session state with incremented turn count and flipped seat
 */
export function advanceTurn(state: GameSessionState): GameSessionState {
  if (state.phase !== 'playing') {
    return state
  }

  return {
    ...state,
    turnIndex: nextSeat(state.turnIndex),
    turnCount: state.turnCount + 1,
  }
}

/**
 * Creates an objective with both sides empty and no claim.
 * @returns A fresh objective
 */
function createObjective(): ObjectiveState {
  return {
    sides: [
      [],
      [],
    ],
    claimedBy: null,
    firstComplete: null,
  }
}

/**
 * Deals a fresh game: shuffles the 60 cards, deals a sorted hand to each seat and leaves the rest as the deck.
 * @param random - A source of numbers in [0, 1), such as `Math.random`
 * @returns The dealt game, with 9 empty objectives and no last move
 */
export function createGame(random: () => number): GameState {
  const cards = shuffle(createFullDeck(), random)

  return {
    hands: [
      sortHand(cards.slice(0, HAND_SIZE)),
      sortHand(cards.slice(HAND_SIZE, 2 * HAND_SIZE)),
    ],
    deck: cards.slice(2 * HAND_SIZE),
    objectives: Array.from({
      length: OBJECTIVE_COUNT,
    }, createObjective),
    lastMove: null,
  }
}

/**
 * Lists every card a seat may play now.
 * @param game - The game
 * @param seat - The seat to play
 * @returns Every card in the seat's hand on every unclaimed objective with an empty slot on the seat's side
 */
export function legalPlays(game: GameState, seat: PlayerSeat): PlayMove[] {
  const open = game.objectives.flatMap((objective, index) => (
    objective.claimedBy === null && objective.sides[seat].length < SLOTS_PER_SIDE ? [index] : []
  ))

  return game.hands[seat].flatMap((card) => open.map((objective): PlayMove => ({
    kind: 'play',
    card: card,
    objective: objective,
  })))
}

/**
 * Copies an objective so a turn can change it without touching the original.
 * @param objective - The objective to copy
 * @returns A copy with its own side arrays
 */
function copyObjective(objective: ObjectiveState): ObjectiveState {
  return {
    sides: [
      [...objective.sides[0]],
      [...objective.sides[1]],
    ],
    claimedBy: objective.claimedBy,
    firstComplete: objective.firstComplete,
  }
}

/**
 * Plays one turn: the move, then every claim the seat can prove, then the win check, then the draw.
 * @param game - The game before the turn; it is not changed
 * @param seat - The seat taking the turn
 * @param move - A card to play on an objective, or a pass
 * @returns The game after the turn, the objectives claimed and the win, if any
 * @throws Error when the move is illegal: a card not in hand, a claimed or full objective, or a pass while a play exists
 */
export function takeTurn(game: GameState, seat: PlayerSeat, move: Move): TurnResult {
  const hands: [Card[], Card[]] = [
    [...game.hands[0]],
    [...game.hands[1]],
  ]
  const objectives = game.objectives.map(copyObjective)
  let deck = [...game.deck]

  if (move.kind === 'pass') {
    if (legalPlays(game, seat).length > 0) {
      throw new Error('A seat that can play a card may not pass')
    }
  } else {
    const objective = objectives[move.objective]
    const position = hands[seat].findIndex((card) => sameCard(card, move.card))

    if (objective === undefined) {
      throw new Error(`There is no objective ${move.objective}`)
    }

    if (objective.claimedBy !== null) {
      throw new Error(`Objective ${move.objective} is already claimed`)
    }

    if (objective.sides[seat].length >= SLOTS_PER_SIDE) {
      throw new Error(`Objective ${move.objective} has no empty slot on this side`)
    }

    if (position < 0) {
      throw new Error(`Card ${cardId(move.card)} is not in the hand`)
    }

    const side = objective.sides[seat]
    const [card] = hands[seat].splice(position, 1)

    if (card !== undefined) {
      side.push(card)
    }

    if (side.length === SLOTS_PER_SIDE && objective.firstComplete === null) {
      objective.firstComplete = seat
    }
  }

  const opponent = nextSeat(seat)
  const opponentOutOfCards = isOutOfCards(hands[opponent].length, deck.length)
  const claimed = objectives.flatMap((_, index) => (canClaim(objectives, index, seat, opponentOutOfCards) ? [index] : []))

  for (const index of claimed) {
    const objective = objectives[index]

    if (objective !== undefined) {
      objective.claimedBy = seat
    }
  }

  const victory = findVictory(objectives, seat)
  const [drawn] = deck

  // A passing seat does not draw, and a won game ends before the draw
  if (victory === null && move.kind === 'play' && drawn !== undefined) {
    hands[seat] = sortHand([
      ...hands[seat],
      drawn,
    ])
    deck = deck.slice(1)
  }

  return {
    game: {
      hands: hands,
      deck: deck,
      objectives: objectives,
      lastMove: {
        seat: seat,
        card: move.kind === 'play' ? move.card : null,
        objective: move.kind === 'play' ? move.objective : null,
        claimed: claimed,
        passed: move.kind === 'pass',
      },
    },
    claimed: claimed,
    victory: victory,
  }
}
