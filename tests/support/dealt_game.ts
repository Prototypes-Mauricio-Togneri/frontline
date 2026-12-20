import {cardId, createFullDeck, parseCardId} from '@/game/cards'
import type {Card} from '@/game/cards'
import {createGame, OBJECTIVE_COUNT} from '@/game/rules'
import type {GameState, ObjectiveState, PlayerSeat} from '@/game/types'
import {toStoredGame} from '@/match/match_state'
import type {StoredGame} from '@/match/match_state'

/**
 * Returns a repeatable number source (a linear congruential generator).
 * @param seed - Starting value; the same seed gives the same numbers
 * @returns A replacement for `Math.random`
 */
function seeded(seed: number): () => number {
  let state = seed

  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296

    return state / 4294967296
  }
}

/**
 * Deals the same fresh game every time: 7 cards to each seat, 46 in the deck, an empty board.
 * @returns The dealt game
 */
export function dealtGame(): GameState {
  return createGame(seeded(7))
}

/**
 * Deals the same fresh game every time, in the shape a match document stores it.
 * @returns The stored deck, hands, objectives and last move
 */
export function storedDeal(): StoredGame {
  return toStoredGame(dealtGame())
}

/** What to put on one objective of an arranged game. */
export interface ObjectiveSetup {
  seat0?: string[] // Card ids on seat 0's side
  seat1?: string[] // Card ids on seat 1's side
  claimedBy?: PlayerSeat
  firstComplete?: PlayerSeat
}

/** What to put in an arranged game; every card not named goes to the deck. */
export interface GameSetup {
  hand0?: string[] // Card ids in seat 0's hand
  hand1?: string[] // Card ids in seat 1's hand
  objectives?: Record<number, ObjectiveSetup> // What to put on some objectives, by index
}

/**
 * Builds cards from their ids.
 * @param ids - Card ids such as `"USA-4"`
 * @returns The cards, in the given order
 */
function cards(ids: string[] = []): Card[] {
  return ids.map((id) => {
    const card = parseCardId(id)

    if (card === null) {
      throw new Error(`Not a card: ${id}`)
    }

    return card
  })
}

/**
 * Builds a game of all 60 cards from card ids: the hands and objectives as given, every other card in the deck.
 * @param setup - The hands and objectives to set
 * @returns The game, with no last move
 */
export function arrangedGame(setup: GameSetup): GameState {
  const objectives: ObjectiveState[] = Array.from({
    length: OBJECTIVE_COUNT,
  }, (_, index) => {
    const objective = setup.objectives?.[index]

    return {
      sides: [
        cards(objective?.seat0),
        cards(objective?.seat1),
      ],
      claimedBy: objective?.claimedBy ?? null,
      firstComplete: objective?.firstComplete ?? null,
    }
  })
  const hands: [Card[], Card[]] = [
    cards(setup.hand0),
    cards(setup.hand1),
  ]
  const placed = new Set([
    ...hands[0],
    ...hands[1],
    ...objectives.flatMap((objective) => [
      ...objective.sides[0],
      ...objective.sides[1],
    ]),
  ].map(cardId))

  return {
    hands: hands,
    deck: createFullDeck().filter((card) => !placed.has(cardId(card))),
    objectives: objectives,
    lastMove: null,
  }
}
