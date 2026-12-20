/**
 * Claiming objectives and winning the game.
 *
 * Claim proofs use public information only: the cards on the table and whether the opponent is out of cards,
 * never the hidden hands or the deck order.
 */

import {cardId, createFullDeck} from '@/game/cards'
import type {Card} from '@/game/cards'
import {bestCompletion, compareFormations, evaluateFormation, FORMATION_SIZE} from '@/game/formations'
import type {ObjectiveState, PlayerSeat, Victory} from '@/game/types'

/** Adjacent objectives a breakthrough needs. */
const BREAKTHROUGH_LENGTH = 3

/** Objectives an envelopment needs. */
const ENVELOPMENT_COUNT = 5

/**
 * Lists the cards not on the table, which either seat might still play.
 * @param objectives - The objectives
 * @returns All 60 cards minus those on any side, so both hands and the deck
 */
export function cardsOffTable(objectives: readonly ObjectiveState[]): Card[] {
  const onTable = new Set(objectives.flatMap((objective) => [
    ...objective.sides[0],
    ...objective.sides[1],
  ]).map(cardId))

  return createFullDeck().filter((card) => !onTable.has(cardId(card)))
}

/**
 * Tells whether a seat can never play another card.
 * @param handSize - Cards in the seat's hand
 * @param deckSize - Cards left in the deck
 * @returns Whether both the hand and the deck are empty
 */
export function isOutOfCards(handSize: number, deckSize: number): boolean {
  return handSize === 0 && deckSize === 0
}

/**
 * Tells whether a seat has proven it won an objective.
 * @param objectives - The objectives
 * @param index - Index of the objective to claim
 * @param seat - The seat claiming it
 * @param opponentOutOfCards - Whether the opponent has no cards in hand and the deck is empty
 * @returns Whether the claim holds
 */
export function canClaim(objectives: readonly ObjectiveState[], index: number, seat: PlayerSeat, opponentOutOfCards: boolean): boolean {
  const objective = objectives[index]

  if (objective === undefined || objective.claimedBy !== null) {
    return false
  }

  const ownSide = objective.sides[seat]
  const opponentSide = objective.sides[seat === 0 ? 1 : 0]

  if (ownSide.length < FORMATION_SIZE) {
    return false
  }

  const own = evaluateFormation(ownSide)

  if (opponentSide.length >= FORMATION_SIZE) {
    const comparison = compareFormations(own, evaluateFormation(opponentSide))

    return comparison > 0 || (comparison === 0 && objective.firstComplete === seat)
  }

  // An opponent who can never play again cannot complete their side
  if (opponentOutOfCards) {
    return true
  }

  // The opponent would complete last, so their best completion may at most tie
  const best = bestCompletion(opponentSide, cardsOffTable(objectives))

  return best === null || compareFormations(own, best) >= 0
}

/**
 * Tells whether a seat has won the game.
 * @param objectives - The objectives
 * @param seat - The seat to check
 * @returns The breakthrough (the first 3 adjacent objectives held), else the envelopment (every objective held, when 5 or more), else `null`
 */
export function findVictory(objectives: readonly ObjectiveState[], seat: PlayerSeat): Victory | null {
  const held = objectives.map((objective) => objective.claimedBy === seat)

  for (let start = 0; start + BREAKTHROUGH_LENGTH <= held.length; start++) {
    const run = Array.from({
      length: BREAKTHROUGH_LENGTH,
    }, (_, offset) => start + offset)

    if (run.every((index) => held[index] === true)) {
      return {
        kind: 'breakthrough',
        objectives: run,
      }
    }
  }

  const heldIndexes = held.flatMap((isHeld, index) => (isHeld ? [index] : []))

  if (heldIndexes.length >= ENVELOPMENT_COUNT) {
    return {
      kind: 'envelopment',
      objectives: heldIndexes,
    }
  }

  return null
}
