import {describe, expect, it} from 'vitest'
import {parseCardId} from '@/game/cards'
import type {Card} from '@/game/cards'
import {canClaim, cardsOffTable, findVictory, isOutOfCards} from '@/game/claims'
import type {ObjectiveState, PlayerSeat} from '@/game/types'

/** What to put on one objective in a test board. */
interface ObjectiveSetup {
  seat0?: string[] // Card identifiers on seat 0's side
  seat1?: string[] // Card identifiers on seat 1's side
  claimedBy?: PlayerSeat
  firstComplete?: PlayerSeat
}

/**
 * Builds cards from their identifiers.
 * @param ids - Card identifiers such as `"USA-4"`
 * @returns The cards, in the given order
 */
function cards(...ids: string[]): Card[] {
  return ids.map((id) => {
    const card = parseCardId(id)

    if (card === null) {
      throw new Error(`Not a card: ${id}`)
    }

    return card
  })
}

/**
 * Builds 9 objectives, empty unless a setup is given for their index.
 * @param setups - What to put on some objectives, by index
 * @returns The objectives
 */
function board(setups: Record<number, ObjectiveSetup>): ObjectiveState[] {
  return Array.from({
    length: 9,
  }, (_, index) => {
    const setup = setups[index]

    return {
      sides: [
        cards(...(setup?.seat0 ?? [])),
        cards(...(setup?.seat1 ?? [])),
      ],
      claimedBy: setup?.claimedBy ?? null,
      firstComplete: setup?.firstComplete ?? null,
    }
  })
}

/**
 * Builds 9 objectives with the given ones claimed by a seat.
 * @param seat - The claiming seat
 * @param indexes - Indexes of the objectives it holds
 * @returns The objectives
 */
function held(seat: PlayerSeat, indexes: number[]): ObjectiveState[] {
  return board(Object.fromEntries(indexes.map((index) => [
    index,
    {
      claimedBy: seat,
    },
  ])))
}

describe('claims', () => {
  describe('cardsOffTable', () => {
    it('should list all 60 cards when the table is empty', () => {
      expect(cardsOffTable(board({}))).toHaveLength(60)
    })

    it('should leave out every card on either side of any objective', () => {
      const objectives = board({
        0: {
          seat0: [
            'USA-1',
            'USA-2',
          ],
          seat1: ['RUS-3'],
        },
        8: {
          seat1: ['FRA-10'],
          claimedBy: 1,
        },
      })
      const offTable = cardsOffTable(objectives)

      expect(offTable).toHaveLength(56)
      expect(offTable).not.toContainEqual(cards('USA-1')[0])
      expect(offTable).not.toContainEqual(cards('FRA-10')[0])
      expect(offTable).toContainEqual(cards('USA-3')[0])
    })
  })

  describe('isOutOfCards', () => {
    it('should be true only when both the hand and the deck are empty', () => {
      expect(isOutOfCards(0, 0)).toBe(true)
      expect(isOutOfCards(1, 0)).toBe(false)
      expect(isOutOfCards(0, 1)).toBe(false)
    })
  })

  describe('canClaim', () => {
    it('should let the stronger of two complete formations win', () => {
      const objectives = board({
        2: {
          seat0: [
            'USA-4',
            'USA-5',
            'USA-6',
          ],
          seat1: [
            'RUS-1',
            'RUS-2',
            'RUS-9',
          ],
          firstComplete: 1,
        },
      })

      expect(canClaim(objectives, 2, 0, false)).toBe(true)
      expect(canClaim(objectives, 2, 1, false)).toBe(false)
    })

    it('should let the seat that completed first win a tie', () => {
      const objectives = board({
        4: {
          seat0: [
            'USA-8',
            'USA-9',
            'USA-10',
          ],
          seat1: [
            'RUS-8',
            'RUS-9',
            'RUS-10',
          ],
          firstComplete: 1,
        },
      })

      expect(canClaim(objectives, 4, 1, false)).toBe(true)
      expect(canClaim(objectives, 4, 0, false)).toBe(false)
    })

    it('should refuse a side that is not complete', () => {
      const objectives = board({
        0: {
          seat0: [
            'USA-8',
            'USA-9',
          ],
        },
      })

      expect(canClaim(objectives, 0, 0, true)).toBe(false)
    })

    it('should be blocked by an incomplete opponent who could still win', () => {
      const objectives = board({
        0: {
          seat0: [
            'RUS-5',
            'RUS-6',
            'RUS-7',
          ],
          seat1: [
            'GBR-6',
            'GBR-7',
          ],
          firstComplete: 0,
        },
      })

      // GBR 8 would give the opponent a stronger wedge
      expect(canClaim(objectives, 0, 0, false)).toBe(false)
    })

    it('should not be blocked by an incomplete opponent who could at most tie', () => {
      const objectives = board({
        0: {
          seat0: [
            'RUS-5',
            'RUS-6',
            'RUS-7',
          ],
          seat1: [
            'GBR-5',
            'GBR-6',
          ],
          firstComplete: 0,
        },
      })

      // GBR 7 gives an equal wedge, and GBR 4 a weaker one
      expect(canClaim(objectives, 0, 0, false)).toBe(true)
    })

    it('should count a card the claimer may hold as one the opponent might get', () => {
      const setup: ObjectiveSetup = {
        seat0: [
          'RUS-5',
          'RUS-6',
          'RUS-7',
        ],
        seat1: [
          'GBR-6',
          'GBR-7',
        ],
        firstComplete: 0,
      }

      // GBR 8 is off the table (in a hand or the deck), so it still blocks the claim
      expect(canClaim(board({
        0: setup,
      }), 0, 0, false)).toBe(false)
      // Once GBR 8 is on the table elsewhere, the opponent can at most make a weaker wedge
      expect(canClaim(board({
        0: setup,
        5: {
          seat0: ['GBR-8'],
        },
      }), 0, 0, false)).toBe(true)
    })

    it('should let a USA 8, 9, 10 wedge claim against an empty side', () => {
      const objectives = board({
        3: {
          seat0: [
            'USA-8',
            'USA-9',
            'USA-10',
          ],
          firstComplete: 0,
        },
      })

      // Another 8, 9, 10 wedge would only tie, and the opponent would complete it last
      expect(canClaim(objectives, 3, 0, false)).toBe(true)
    })

    it('should not let a weaker formation claim against an empty side', () => {
      const objectives = board({
        3: {
          seat0: [
            'USA-7',
            'USA-8',
            'USA-9',
          ],
          firstComplete: 0,
        },
      })

      expect(canClaim(objectives, 3, 0, false)).toBe(false)
    })

    it('should let any complete formation beat an opponent out of cards', () => {
      const objectives = board({
        1: {
          seat0: [
            'RUS-10',
            'GBR-2',
            'CHN-7',
          ],
          seat1: [
            'USA-9',
            'USA-10',
          ],
          firstComplete: 0,
        },
        2: {
          seat1: [
            'FRA-1',
            'FRA-2',
            'FRA-3',
          ],
          seat0: [
            'PRK-1',
            'CHN-1',
            'GBR-9',
          ],
          firstComplete: 1,
        },
      })

      expect(canClaim(objectives, 1, 0, true)).toBe(true)
      // A complete opponent side is still compared, out of cards or not
      expect(canClaim(objectives, 2, 0, true)).toBe(false)
    })

    it('should refuse an objective that is already claimed', () => {
      const objectives = board({
        6: {
          seat0: [
            'USA-4',
            'USA-5',
            'USA-6',
          ],
          seat1: [
            'RUS-1',
            'RUS-2',
            'RUS-9',
          ],
          claimedBy: 0,
          firstComplete: 0,
        },
      })

      expect(canClaim(objectives, 6, 0, false)).toBe(false)
      expect(canClaim(objectives, 6, 1, false)).toBe(false)
    })

    it('should refuse an objective that does not exist', () => {
      expect(canClaim(board({}), 9, 0, true)).toBe(false)
    })
  })

  describe('findVictory', () => {
    it('should find a breakthrough on 3 adjacent objectives', () => {
      expect(findVictory(held(0, [
        3,
        4,
        5,
      ]), 0)).toEqual({
        kind: 'breakthrough',
        objectives: [
          3,
          4,
          5,
        ],
      })
    })

    it('should not count A and I as adjacent', () => {
      expect(findVictory(held(1, [
        7,
        8,
        0,
      ]), 1)).toBeNull()
    })

    it('should find an envelopment on any 5 objectives', () => {
      expect(findVictory(held(0, [
        0,
        2,
        4,
        6,
        8,
      ]), 0)).toEqual({
        kind: 'envelopment',
        objectives: [
          0,
          2,
          4,
          6,
          8,
        ],
      })
    })

    it('should name the breakthrough when the seat has both', () => {
      expect(findVictory(held(0, [
        0,
        1,
        2,
        4,
        6,
      ]), 0)).toEqual({
        kind: 'breakthrough',
        objectives: [
          0,
          1,
          2,
        ],
      })
    })

    it('should find no win otherwise', () => {
      expect(findVictory(held(0, [
        0,
        1,
        3,
        4,
      ]), 0)).toBeNull()
    })

    it('should only count the given seat\'s objectives', () => {
      expect(findVictory(held(1, [
        3,
        4,
        5,
      ]), 0)).toBeNull()
    })
  })
})
