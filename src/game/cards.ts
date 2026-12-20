/**
 * Unit cards: the six countries, the ten unit values, and the deck they make.
 *
 * Kept strictly pure: shuffling takes its random number source as a parameter.
 */

/** Country codes, in the order of the spec's country table. */
export const COUNTRY_CODES = [
  'USA',
  'RUS',
  'CHN',
  'PRK',
  'GBR',
  'FRA',
] as const

/** A country's three-letter code, which takes the place of a Battle Line colour. */
export type CountryCode = typeof COUNTRY_CODES[number]

/** One row of the country table. */
export interface Country {
  code: CountryCode
  name: string
  colour: string
}

/** The country table, keyed by code; `COUNTRY_CODES` gives its order. */
export const COUNTRIES: Record<CountryCode, Country> = {
  USA: {
    code: 'USA',
    name: 'USA',
    colour: '#1f70ea',
  },
  RUS: {
    code: 'RUS',
    name: 'Russia',
    colour: '#5eff3d',
  },
  CHN: {
    code: 'CHN',
    name: 'China',
    colour: '#ff3429',
  },
  PRK: {
    code: 'PRK',
    name: 'North Korea',
    colour: '#e5ff1f',
  },
  GBR: {
    code: 'GBR',
    name: 'UK',
    colour: '#ffffff',
  },
  FRA: {
    code: 'FRA',
    name: 'France',
    colour: '#ff5cb3',
  },
}

/** Card values, from weakest to strongest. */
export const CARD_VALUES = [
  1,
  2,
  3,
  4,
  5,
  6,
  7,
  8,
  9,
  10,
] as const

/** A unit card's value, 1 to 10. */
export type CardValue = typeof CARD_VALUES[number]

/** Unit names by card value. */
export const UNIT_NAMES: Record<CardValue, string> = {
  1: 'Infantry',
  2: 'Machine Gun',
  3: 'Mortar',
  4: 'Sniper',
  5: 'Humvee',
  6: 'Tank',
  7: 'Artillery',
  8: 'Helicopter',
  9: 'Fighter Jet',
  10: 'Bomber',
}

/** One unit card. */
export interface Card {
  country: CountryCode
  value: CardValue
}

/**
 * Returns a card's stable identifier.
 * @param card - The card
 * @returns The country code and value, e.g. `"GBR-6"`
 */
export function cardId(card: Card): string {
  return `${card.country}-${card.value}`
}

/**
 * Reads a card identifier written by `cardId`.
 * @param id - The identifier to read
 * @returns The card, or `null` when the text is not a card identifier
 */
export function parseCardId(id: string): Card | null {
  const separator = id.indexOf('-')
  const country = COUNTRY_CODES.find((code) => code === id.slice(0, separator))
  const value = CARD_VALUES.find((cardValue) => String(cardValue) === id.slice(separator + 1))

  if (separator < 0 || country === undefined || value === undefined) {
    return null
  }

  return {
    country: country,
    value: value,
  }
}

/**
 * Returns a card's display name.
 * @param card - The card
 * @returns The country name, unit and value, e.g. `"UK Tank (6)"`
 */
export function cardName(card: Card): string {
  return `${COUNTRIES[card.country].name} ${UNIT_NAMES[card.value]} (${card.value})`
}

/**
 * Tells whether two cards are the same card.
 * @param first - One card
 * @param second - The other card
 * @returns Whether both have the same country and value
 */
export function sameCard(first: Card, second: Card): boolean {
  return first.country === second.country && first.value === second.value
}

/**
 * Creates the 60 unit cards, one of every value for every country.
 * @returns The cards in country table order, then by value
 */
export function createFullDeck(): Card[] {
  return COUNTRY_CODES.flatMap((country) => CARD_VALUES.map((value) => ({
    country: country,
    value: value,
  })))
}

/**
 * Orders two cards by country table order, then by value.
 * @param first - One card
 * @param second - The other card
 * @returns Negative when `first` comes first, positive when `second` does, 0 for the same card
 */
function compareCards(first: Card, second: Card): number {
  const byCountry = COUNTRY_CODES.indexOf(first.country) - COUNTRY_CODES.indexOf(second.country)

  return byCountry !== 0 ? byCountry : first.value - second.value
}

/**
 * Sorts a hand the way the spec shows it.
 * @param cards - The cards to sort
 * @returns A sorted copy, by country table order, then by value
 */
export function sortHand(cards: readonly Card[]): Card[] {
  return [...cards].sort(compareCards)
}

/**
 * Shuffles cards with the Fisher–Yates algorithm.
 * @param cards - The cards to shuffle
 * @param random - A source of numbers in [0, 1), such as `Math.random`
 * @returns A shuffled copy
 */
export function shuffle(cards: readonly Card[], random: () => number): Card[] {
  const shuffled = [...cards]

  for (let i = shuffled.length - 1; i > 0; i--) {
    // Clamp so a source that returns exactly 1 still picks a card in range
    const j = Math.min(Math.floor(random() * (i + 1)), i)
    const current = shuffled[i]
    const picked = shuffled[j]

    if (current !== undefined && picked !== undefined) {
      shuffled[i] = picked
      shuffled[j] = current
    }
  }

  return shuffled
}
