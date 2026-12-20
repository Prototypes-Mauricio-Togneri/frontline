import {describe, expect, it} from 'vitest'
import {cardId, cardName, COUNTRIES, COUNTRY_CODES, createFullDeck, parseCardId, sameCard, shuffle, sortHand, UNIT_NAMES} from '@/game/cards'
import type {Card} from '@/game/cards'

/**
 * Returns a number source that repeats the given values in turn.
 * @param values - Numbers in [0, 1)
 * @returns A replacement for `Math.random`
 */
function sequence(values: number[]): () => number {
  let next = 0

  return () => {
    const value = values[next % values.length] ?? 0
    next++

    return value
  }
}

describe('cards', () => {
  describe('country table', () => {
    it('should list the six countries in the spec order with their colours', () => {
      expect(COUNTRY_CODES.map((code) => [
        COUNTRIES[code].name,
        code,
        COUNTRIES[code].colour,
      ])).toEqual([
        [
          'USA',
          'USA',
          '#1f70ea',
        ],
        [
          'Russia',
          'RUS',
          '#5eff3d',
        ],
        [
          'China',
          'CHN',
          '#ff3429',
        ],
        [
          'North Korea',
          'PRK',
          '#e5ff1f',
        ],
        [
          'UK',
          'GBR',
          '#ffffff',
        ],
        [
          'France',
          'FRA',
          '#ff5cb3',
        ],
      ])
    })

    it('should name the units from Infantry to Bomber', () => {
      expect(UNIT_NAMES[1]).toBe('Infantry')
      expect(UNIT_NAMES[6]).toBe('Tank')
      expect(UNIT_NAMES[10]).toBe('Bomber')
    })
  })

  describe('cardId', () => {
    it('should join the country code and the value', () => {
      expect(cardId({
        country: 'GBR',
        value: 6,
      })).toBe('GBR-6')
    })
  })

  describe('parseCardId', () => {
    it('should read back every card identifier', () => {
      for (const card of createFullDeck()) {
        expect(parseCardId(cardId(card))).toEqual(card)
      }
    })

    it('should refuse anything that is not a card identifier', () => {
      for (const id of [
        '',
        'GBR',
        'GBR-',
        'GBR-0',
        'GBR-11',
        'GBR-06',
        'gbr-6',
        'XYZ-6',
        'GBR6',
        'GBR-6-1',
        ' GBR-6',
      ]) {
        expect(parseCardId(id)).toBeNull()
      }
    })
  })

  describe('cardName', () => {
    it('should name the country, the unit and the value', () => {
      expect(cardName({
        country: 'GBR',
        value: 6,
      })).toBe('UK Tank (6)')
      expect(cardName({
        country: 'PRK',
        value: 9,
      })).toBe('North Korea Fighter Jet (9)')
    })
  })

  describe('sameCard', () => {
    it('should match on both country and value', () => {
      const card: Card = {
        country: 'USA',
        value: 3,
      }

      expect(sameCard(card, {
        country: 'USA',
        value: 3,
      })).toBe(true)
      expect(sameCard(card, {
        country: 'USA',
        value: 4,
      })).toBe(false)
      expect(sameCard(card, {
        country: 'RUS',
        value: 3,
      })).toBe(false)
    })
  })

  describe('createFullDeck', () => {
    it('should hold 60 distinct cards, ten per country', () => {
      const deck = createFullDeck()

      expect(deck).toHaveLength(60)
      expect(new Set(deck.map(cardId)).size).toBe(60)

      for (const code of COUNTRY_CODES) {
        expect(deck.filter((card) => card.country === code)).toHaveLength(10)
      }
    })
  })

  describe('sortHand', () => {
    it('should order by country table order, then by value', () => {
      const hand: Card[] = [
        {
          country: 'FRA',
          value: 1,
        },
        {
          country: 'USA',
          value: 9,
        },
        {
          country: 'CHN',
          value: 2,
        },
        {
          country: 'USA',
          value: 3,
        },
        {
          country: 'RUS',
          value: 10,
        },
      ]

      expect(sortHand(hand).map(cardId)).toEqual([
        'USA-3',
        'USA-9',
        'RUS-10',
        'CHN-2',
        'FRA-1',
      ])
    })

    it('should not change the given cards', () => {
      const hand: Card[] = [
        {
          country: 'FRA',
          value: 1,
        },
        {
          country: 'USA',
          value: 9,
        },
      ]

      sortHand(hand)

      expect(hand.map(cardId)).toEqual([
        'FRA-1',
        'USA-9',
      ])
    })
  })

  describe('shuffle', () => {
    it('should keep every card exactly once', () => {
      const deck = createFullDeck()
      const shuffled = shuffle(deck, sequence([
        0.3,
        0.9,
        0.1,
        0.5,
      ]))

      expect(shuffled).toHaveLength(60)
      expect(sortHand(shuffled)).toEqual(deck)
    })

    it('should give the same order for the same numbers', () => {
      const numbers = [
        0.42,
        0.07,
        0.77,
      ]

      expect(shuffle(createFullDeck(), sequence(numbers))).toEqual(shuffle(createFullDeck(), sequence(numbers)))
    })

    it('should change the order', () => {
      expect(shuffle(createFullDeck(), sequence([0]))).not.toEqual(createFullDeck())
    })

    it('should not change the given cards', () => {
      const deck = createFullDeck()

      shuffle(deck, sequence([0]))

      expect(deck).toEqual(createFullDeck())
    })

    it('should stay in range when the source returns 1', () => {
      const shuffled = shuffle(createFullDeck(), () => 1)

      expect(sortHand(shuffled)).toEqual(createFullDeck())
    })
  })
})
