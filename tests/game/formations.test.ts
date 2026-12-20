import {describe, expect, it} from 'vitest'
import {parseCardId} from '@/game/cards'
import type {Card} from '@/game/cards'
import {bestCompletion, compareFormations, evaluateFormation} from '@/game/formations'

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

describe('formations', () => {
  describe('evaluateFormation', () => {
    it('should rank USA 4, 5, 6 as a wedge', () => {
      expect(evaluateFormation(cards('USA-4', 'USA-5', 'USA-6'))).toEqual({
        rank: 'wedge',
        total: 15,
      })
    })

    it('should rank three Tanks from different countries as a phalanx', () => {
      expect(evaluateFormation(cards('USA-6', 'RUS-6', 'GBR-6'))).toEqual({
        rank: 'phalanx',
        total: 18,
      })
    })

    it('should rank China 2, 7, 9 as a battalion', () => {
      expect(evaluateFormation(cards('CHN-2', 'CHN-7', 'CHN-9'))).toEqual({
        rank: 'battalion',
        total: 18,
      })
    })

    it('should rank UK 3, France 4, USA 5 as a skirmish', () => {
      expect(evaluateFormation(cards('GBR-3', 'FRA-4', 'USA-5'))).toEqual({
        rank: 'skirmish',
        total: 12,
      })
    })

    it('should rank Russia 10, UK 2, China 7 as a host', () => {
      expect(evaluateFormation(cards('RUS-10', 'GBR-2', 'CHN-7'))).toEqual({
        rank: 'host',
        total: 19,
      })
    })

    it('should not let consecutive values wrap from 10 to 1', () => {
      expect(evaluateFormation(cards('USA-9', 'RUS-10', 'CHN-1')).rank).toBe('host')
      expect(evaluateFormation(cards('USA-9', 'USA-10', 'USA-1')).rank).toBe('battalion')
    })

    it('should not depend on the order of the cards', () => {
      expect(evaluateFormation(cards('USA-6', 'USA-4', 'USA-5')).rank).toBe('wedge')
      expect(evaluateFormation(cards('USA-5', 'GBR-3', 'FRA-4')).rank).toBe('skirmish')
    })

    it('should not count two equal values with a third as a run', () => {
      expect(evaluateFormation(cards('USA-4', 'RUS-4', 'CHN-6')).rank).toBe('host')
    })

    it('should refuse anything but 3 cards', () => {
      expect(() => evaluateFormation(cards('USA-4', 'USA-5'))).toThrow(Error)
      expect(() => evaluateFormation(cards('USA-4', 'USA-5', 'USA-6', 'USA-7'))).toThrow(Error)
    })
  })

  describe('compareFormations', () => {
    it('should let a higher rank beat any lower one, whatever the totals', () => {
      const wedge = evaluateFormation(cards('USA-1', 'USA-2', 'USA-3'))
      const phalanx = evaluateFormation(cards('USA-10', 'RUS-10', 'CHN-10'))

      expect(compareFormations(wedge, phalanx)).toBeGreaterThan(0)
      expect(compareFormations(phalanx, wedge)).toBeLessThan(0)
    })

    it('should rank every formation above the next one down', () => {
      const ranked = [
        evaluateFormation(cards('USA-1', 'USA-2', 'USA-3')),
        evaluateFormation(cards('USA-1', 'RUS-1', 'CHN-1')),
        evaluateFormation(cards('USA-1', 'USA-2', 'USA-4')),
        evaluateFormation(cards('USA-1', 'RUS-2', 'CHN-3')),
        evaluateFormation(cards('USA-1', 'RUS-2', 'CHN-4')),
      ]

      for (let i = 1; i < ranked.length; i++) {
        const stronger = ranked[i - 1]
        const weaker = ranked[i]

        if (stronger === undefined || weaker === undefined) {
          throw new Error('Missing formation')
        }

        expect(compareFormations(stronger, weaker)).toBeGreaterThan(0)
      }
    })

    it('should let the higher total win between equal ranks', () => {
      const high = evaluateFormation(cards('CHN-2', 'CHN-7', 'CHN-9'))
      const low = evaluateFormation(cards('FRA-1', 'FRA-7', 'FRA-9'))

      expect(compareFormations(high, low)).toBeGreaterThan(0)
      expect(compareFormations(low, high)).toBeLessThan(0)
    })

    it('should compare equal rank and total as 0', () => {
      const first = evaluateFormation(cards('USA-8', 'USA-9', 'USA-10'))
      const second = evaluateFormation(cards('RUS-8', 'RUS-9', 'RUS-10'))

      expect(compareFormations(first, second)).toBe(0)
    })
  })

  describe('bestCompletion', () => {
    it('should find the strongest formation for an empty side', () => {
      expect(bestCompletion([], cards('USA-1', 'RUS-5', 'CHN-5', 'GBR-5', 'USA-2', 'USA-3'))).toEqual({
        rank: 'wedge',
        total: 6,
      })
    })

    it('should complete a side holding one card', () => {
      expect(bestCompletion(cards('USA-7'), cards('RUS-7', 'CHN-7', 'USA-10', 'USA-9'))).toEqual({
        rank: 'phalanx',
        total: 21,
      })
    })

    it('should complete a side holding two cards', () => {
      expect(bestCompletion(cards('GBR-4', 'GBR-5'), cards('FRA-6', 'GBR-9', 'GBR-6'))).toEqual({
        rank: 'wedge',
        total: 15,
      })
    })

    it('should prefer the higher total within the best rank', () => {
      expect(bestCompletion(cards('GBR-4', 'GBR-5'), cards('GBR-3', 'GBR-6'))).toEqual({
        rank: 'wedge',
        total: 15,
      })
    })

    it('should rank a complete side as it is, whatever the pool', () => {
      expect(bestCompletion(cards('RUS-10', 'GBR-2', 'CHN-7'), [])).toEqual({
        rank: 'host',
        total: 19,
      })
    })

    it('should return null when the pool holds too few cards', () => {
      expect(bestCompletion(cards('USA-7'), cards('RUS-7'))).toBeNull()
      expect(bestCompletion([], cards('RUS-7', 'USA-2'))).toBeNull()
    })

    it('should refuse a side holding more than 3 cards', () => {
      expect(() => bestCompletion(cards('USA-1', 'USA-2', 'USA-3', 'USA-4'), [])).toThrow(Error)
    })
  })
})
