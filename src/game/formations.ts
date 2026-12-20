/**
 * Formations: how three cards on one side of an objective rank, and how two formations compare.
 */

import type {Card} from '@/game/cards'

/** Cards in a complete formation. */
export const FORMATION_SIZE = 3

/** Formation ranks, from strongest to weakest. */
export const FORMATION_RANKS = [
  'wedge',
  'phalanx',
  'battalion',
  'skirmish',
  'host',
] as const

/** A formation's rank: wedge, phalanx, battalion, skirmish or host. */
export type FormationRank = typeof FORMATION_RANKS[number]

/** A complete formation's strength. */
export interface Formation {
  rank: FormationRank
  total: number // Sum of the three card values
}

/**
 * Ranks three cards.
 * @param cards - Exactly 3 cards
 * @returns The formation's rank and total value
 */
export function evaluateFormation(cards: readonly Card[]): Formation {
  const [
    first,
    second,
    third,
  ] = cards

  if (cards.length !== FORMATION_SIZE || first === undefined || second === undefined || third === undefined) {
    throw new Error(`A formation needs exactly ${FORMATION_SIZE} cards, got ${cards.length}`)
  }

  const sameCountry = first.country === second.country && second.country === third.country
  const sameValue = first.value === second.value && second.value === third.value
  const distinctValues = first.value !== second.value && second.value !== third.value && first.value !== third.value
  // Three distinct values spanning exactly 2 are consecutive; values never wrap from 10 to 1
  const span = Math.max(first.value, second.value, third.value) - Math.min(first.value, second.value, third.value)
  const consecutive = distinctValues && span === FORMATION_SIZE - 1

  let rank: FormationRank = 'host'

  if (sameCountry && consecutive) {
    rank = 'wedge'
  } else if (sameValue) {
    rank = 'phalanx'
  } else if (sameCountry) {
    rank = 'battalion'
  } else if (consecutive) {
    rank = 'skirmish'
  }

  return {
    rank: rank,
    total: first.value + second.value + third.value,
  }
}

/**
 * Compares two formations' strength.
 * @param first - One formation
 * @param second - The other formation
 * @returns Positive when `first` is stronger, negative when `second` is, 0 when they tie
 */
export function compareFormations(first: Formation, second: Formation): number {
  // A lower index in FORMATION_RANKS is a stronger rank
  const byRank = FORMATION_RANKS.indexOf(second.rank) - FORMATION_RANKS.indexOf(first.rank)

  return byRank !== 0 ? byRank : first.total - second.total
}

/**
 * Finds the strongest formation a side can still reach.
 * @param sideCards - Cards already on the side, at most 3
 * @param pool - Cards that could still complete the side
 * @returns The strongest formation the side's cards make with `3 − n` cards from the pool, or `null` when the pool holds too few cards
 */
export function bestCompletion(sideCards: readonly Card[], pool: readonly Card[]): Formation | null {
  const missing = FORMATION_SIZE - sideCards.length

  if (missing < 0) {
    throw new Error(`A side holds at most ${FORMATION_SIZE} cards, got ${sideCards.length}`)
  }

  if (pool.length < missing) {
    return null
  }

  let best: Formation | null = null
  const chosen: Card[] = []

  /**
   * Tries every way to add the missing cards, picking pool cards from `start` on.
   * @param start - Index of the first pool card that may still be picked
   */
  const search = (start: number): void => {
    if (chosen.length === missing) {
      const formation = evaluateFormation([
        ...sideCards,
        ...chosen,
      ])

      if (best === null || compareFormations(formation, best) > 0) {
        best = formation
      }

      return
    }

    // Stop early enough that the remaining picks still fit in the pool
    for (let i = start; i <= pool.length - (missing - chosen.length); i++) {
      const card = pool[i]

      if (card !== undefined) {
        chosen.push(card)
        search(i + 1)
        chosen.pop()
      }
    }
  }

  search(0)

  return best
}
