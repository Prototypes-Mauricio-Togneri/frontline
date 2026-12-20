import {describe, expect, it} from 'vitest'
import {botView, chooseBotMove, isLostObjective} from '@/game/bot_strategy'
import {cardId, createFullDeck, parseCardId, shuffle} from '@/game/cards'
import type {Card} from '@/game/cards'
import {createGame, legalPlays, nextSeat, OBJECTIVE_COUNT, STARTING_SEAT, takeTurn} from '@/game/rules'
import type {GameState, Move, ObjectiveState, PlayerSeat, Victory} from '@/game/types'

/** What to put on one objective in a test game. */
interface ObjectiveSetup {
  seat0?: string[] // Card identifiers on seat 0's side
  seat1?: string[] // Card identifiers on seat 1's side
  claimedBy?: PlayerSeat
  firstComplete?: PlayerSeat
}

/** What to put in a test game; anything left out is empty. */
interface GameSetup {
  hand0?: string[] // Card identifiers in seat 0's hand
  hand1?: string[] // Card identifiers in seat 1's hand
  deck?: string[] // Card identifiers in the deck, top card first
  objectives?: Record<number, ObjectiveSetup> // What to put on some objectives, by index
}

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
 * Builds a game from card identifiers.
 * @param setup - The hands, deck and objectives to set
 * @returns The game, with no last move
 */
function gameWith(setup: GameSetup): GameState {
  const objectives: ObjectiveState[] = Array.from({
    length: OBJECTIVE_COUNT,
  }, (_, index) => {
    const objective = setup.objectives?.[index]

    return {
      sides: [
        cards(...(objective?.seat0 ?? [])),
        cards(...(objective?.seat1 ?? [])),
      ],
      claimedBy: objective?.claimedBy ?? null,
      firstComplete: objective?.firstComplete ?? null,
    }
  })

  return {
    hands: [
      cards(...(setup.hand0 ?? [])),
      cards(...(setup.hand1 ?? [])),
    ],
    deck: cards(...(setup.deck ?? [])),
    objectives: objectives,
    lastMove: null,
  }
}

/**
 * Builds a play move.
 * @param id - Identifier of the card to play
 * @param objective - Index of the objective to play on
 * @returns The move
 */
function play(id: string, objective: number): Move {
  const [card] = cards(id)

  if (card === undefined) {
    throw new Error(`Not a card: ${id}`)
  }

  return {
    kind: 'play',
    card: card,
    objective: objective,
  }
}

/**
 * Chooses seat 0's move in a test game.
 * @param setup - The game to build
 * @returns The bot's move
 */
function choose(setup: GameSetup): Move {
  return chooseBotMove(botView(gameWith(setup), 0))
}

/**
 * Claims some objectives for a seat in a test setup, leaving their sides empty.
 * @param seat - The seat holding them
 * @param indexes - Indexes of the objectives
 * @returns The objective setups, by index
 */
function claimed(seat: PlayerSeat, indexes: number[]): Record<number, ObjectiveSetup> {
  return Object.fromEntries(indexes.map((index) => [
    index,
    {
      claimedBy: seat,
    },
  ]))
}

/** A complete wedge for the opponent's side, which the bot can never beat. */
const TOP_WEDGE: ObjectiveSetup = {
  seat1: [
    'FRA-8',
    'FRA-9',
    'FRA-10',
  ],
  firstComplete: 1,
}

/**
 * Plays a game to its end with the bot in both seats.
 * @param game - The dealt game
 * @returns The win, or `null` when 200 turns pass without one
 */
function playOut(game: GameState): Victory | null {
  let current = game
  let seat: PlayerSeat = STARTING_SEAT

  for (let turn = 0; turn < 200; turn++) {
    const move = chooseBotMove(botView(current, seat))

    // The bot passes exactly when it has no legal play
    expect(move.kind === 'pass').toBe(legalPlays(current, seat).length === 0)

    const result = takeTurn(current, seat, move)

    if (result.victory !== null) {
      return result.victory
    }

    current = result.game
    seat = nextSeat(seat)
  }

  return null
}

describe('bot_strategy', () => {
  describe('botView', () => {
    const game = gameWith({
      hand0: [
        'USA-1',
        'RUS-2',
      ],
      hand1: [
        'CHN-3',
        'PRK-4',
        'GBR-5',
      ],
      deck: [
        'FRA-6',
        'FRA-7',
        'FRA-8',
        'FRA-9',
      ],
      objectives: {
        2: {
          seat0: ['USA-10'],
          seat1: ['RUS-10'],
        },
      },
    })

    it('should keep the bot\'s hand, the objectives and the sizes of the opponent\'s hand and the deck', () => {
      const view = botView(game, 0)

      expect(view).toEqual({
        seat: 0,
        hand: game.hands[0],
        objectives: game.objectives,
        opponentHandSize: 3,
        deckSize: 4,
      })
    })

    it('should hold no opponent card and no deck card', () => {
      const hidden = new Set([
        ...game.hands[1],
        ...game.deck,
      ].map(cardId))
      const view = botView(game, 0)
      const seen = [
        ...view.hand,
        ...view.objectives.flatMap((objective) => [
          ...objective.sides[0],
          ...objective.sides[1],
        ]),
      ].map(cardId)

      expect(seen.filter((id) => hidden.has(id))).toEqual([])
      expect(Object.keys(view).sort()).toEqual([
        'deckSize',
        'hand',
        'objectives',
        'opponentHandSize',
        'seat',
      ])
    })

    it('should show the second seat its own hand', () => {
      const view = botView(game, 1)

      expect(view.hand).toEqual(game.hands[1])
      expect(view.opponentHandSize).toBe(2)
    })

    it('should not share arrays with the game', () => {
      const view = botView(game, 0)

      view.hand.pop()
      view.objectives[2]?.sides[0].pop()

      expect(game.hands[0]).toHaveLength(2)
      expect(game.objectives[2]?.sides[0]).toHaveLength(1)
    })
  })

  describe('isLostObjective', () => {
    it('should treat an objective the opponent could claim now as lost', () => {
      // Both sides complete, the opponent's stronger: only the claim proof decides
      const view = botView(gameWith({
        hand0: [
          'GBR-8',
          'GBR-9',
          'GBR-10',
        ],
        deck: ['FRA-1'],
        objectives: {
          0: {
            seat0: [
              'USA-1',
              'RUS-5',
              'CHN-9',
            ],
            seat1: [
              'USA-2',
              'USA-3',
              'USA-4',
            ],
            firstComplete: 0,
          },
        },
      }), 0)

      expect(isLostObjective(view, 0)).toBe(true)
    })

    it('should treat an objective as lost when the bot is out of cards and the opponent\'s side is complete', () => {
      const view = botView(gameWith({
        objectives: {
          0: {
            seat1: [
              'USA-1',
              'RUS-5',
              'CHN-9',
            ],
            firstComplete: 1,
          },
        },
      }), 0)

      expect(isLostObjective(view, 0)).toBe(true)
    })

    it('should not treat a tie the bot completed first as lost', () => {
      const view = botView(gameWith({
        hand0: ['FRA-1'],
        deck: ['FRA-2'],
        objectives: {
          0: {
            seat0: [
              'USA-1',
              'RUS-2',
              'CHN-3',
            ],
            seat1: [
              'PRK-1',
              'GBR-2',
              'FRA-3',
            ],
            firstComplete: 0,
          },
        },
      }), 0)

      expect(isLostObjective(view, 0)).toBe(false)
    })

    it('should not treat a complete opponent side the bot\'s hand can beat as lost', () => {
      const view = botView(gameWith({
        hand0: [
          'GBR-4',
          'GBR-5',
          'GBR-6',
          'FRA-1',
        ],
        deck: ['FRA-2'],
        objectives: {
          0: {
            seat1: [
              'USA-1',
              'RUS-2',
              'CHN-3',
            ],
            firstComplete: 1,
          },
        },
      }), 0)

      expect(isLostObjective(view, 0)).toBe(false)
    })

    it('should treat a complete opponent side the bot\'s hand can only tie as lost', () => {
      const view = botView(gameWith({
        hand0: [
          'PRK-1',
          'GBR-2',
          'FRA-3',
          'FRA-10',
        ],
        deck: ['FRA-2'],
        objectives: {
          0: {
            seat1: [
              'USA-1',
              'RUS-2',
              'CHN-3',
            ],
            firstComplete: 1,
          },
        },
      }), 0)

      expect(isLostObjective(view, 0)).toBe(true)
    })

    it('should count the cards already on the bot\'s side', () => {
      // The bot's two cards on the side and its hand make a wedge that beats the skirmish
      const view = botView(gameWith({
        hand0: [
          'GBR-6',
          'FRA-1',
        ],
        deck: ['FRA-2'],
        objectives: {
          0: {
            seat0: [
              'GBR-4',
              'GBR-5',
            ],
            seat1: [
              'USA-1',
              'RUS-2',
              'CHN-3',
            ],
            firstComplete: 1,
          },
        },
      }), 0)

      expect(isLostObjective(view, 0)).toBe(false)
    })

    it('should not treat an incomplete opponent side the opponent cannot yet prove as lost', () => {
      const view = botView(gameWith({
        hand0: ['FRA-1'],
        deck: ['FRA-2'],
        objectives: {
          0: {
            seat1: [
              'USA-9',
              'USA-10',
            ],
          },
        },
      }), 0)

      expect(isLostObjective(view, 0)).toBe(false)
    })

    it('should never offer a claimed objective', () => {
      const objective: ObjectiveSetup = {
        seat1: [
          'USA-8',
          'USA-9',
          'USA-10',
        ],
        firstComplete: 1,
      }
      const view = botView(gameWith({
        objectives: {
          0: {
            ...objective,
            claimedBy: 1,
          },
          1: {
            ...objective,
            claimedBy: 0,
          },
        },
      }), 0)

      expect(isLostObjective(view, 0)).toBe(false)
      expect(isLostObjective(view, 1)).toBe(false)
    })

    it('should work for the second seat', () => {
      const view = botView(gameWith({
        hand1: [
          'PRK-1',
          'GBR-2',
          'FRA-3',
        ],
        deck: ['FRA-2'],
        objectives: {
          4: {
            seat0: [
              'USA-1',
              'RUS-2',
              'CHN-3',
            ],
            firstComplete: 0,
          },
        },
      }), 1)

      expect(isLostObjective(view, 4)).toBe(true)
    })
  })

  describe('chooseBotMove', () => {
    describe('good plays', () => {
      it('should prefer the highest formation rank the side can still become', () => {
        // RUS-8 on the table stops RUS-9 from ever making a wedge; the higher value loses to the better rank
        expect(choose({
          hand0: [
            'USA-1',
            'RUS-9',
          ],
          deck: ['FRA-1'],
          objectives: {
            8: {
              seat1: ['RUS-8'],
            },
          },
        })).toEqual(play('USA-1', 4))
      })

      it('should prefer completing a formation, even with a lower card on an objective further from E', () => {
        expect(choose({
          hand0: [
            'USA-2',
            'RUS-9',
          ],
          deck: ['FRA-1'],
          objectives: {
            0: {
              seat0: [
                'USA-3',
                'USA-4',
              ],
            },
          },
        })).toEqual(play('USA-2', 0))
      })

      it('should prefer adding to a side that has cards over starting an empty one', () => {
        expect(choose({
          hand0: [
            'USA-4',
            'RUS-9',
          ],
          deck: ['FRA-1'],
          objectives: {
            0: {
              seat0: ['USA-3'],
            },
          },
        })).toEqual(play('USA-4', 0))
      })

      it('should prefer the higher value', () => {
        expect(choose({
          hand0: [
            'USA-1',
            'RUS-9',
          ],
          deck: ['FRA-1'],
        })).toEqual(play('RUS-9', 4))
      })

      it('should prefer an objective next to one the bot holds', () => {
        expect(choose({
          hand0: ['USA-5'],
          deck: ['FRA-1'],
          objectives: claimed(0, [0]),
        })).toEqual(play('USA-5', 1))
      })

      it('should prefer the objective closest to E', () => {
        expect(choose({
          hand0: ['USA-5'],
          deck: ['FRA-1'],
          objectives: claimed(1, [0]),
        })).toEqual(play('USA-5', 4))
      })

      it('should prefer the earlier letter between objectives as close to E', () => {
        // E is held by the opponent, which does not count as held by the bot
        expect(choose({
          hand0: ['USA-5'],
          deck: ['FRA-1'],
          objectives: claimed(1, [4]),
        })).toEqual(play('USA-5', 3))
      })

      it('should prefer the country that comes first in the country table', () => {
        expect(choose({
          hand0: [
            'RUS-5',
            'USA-5',
          ],
          deck: ['FRA-1'],
        })).toEqual(play('USA-5', 4))
      })

      it('should not make a good play on a lost objective', () => {
        // Only E is open, and it is lost: the card is dumped there rather than skipped
        expect(choose({
          hand0: [
            'USA-1',
            'USA-9',
          ],
          deck: ['FRA-1'],
          objectives: {
            ...claimed(1, [
              0,
              1,
              2,
              3,
              5,
              6,
              7,
              8,
            ]),
            4: TOP_WEDGE,
          },
        })).toEqual(play('USA-1', 4))
      })
    })

    describe('no good play', () => {
      it('should dump its lowest card on a lost objective, next to one it holds first', () => {
        // Objective G can only ever hold a host; C and E are lost, and C is next to B, which the bot holds
        expect(choose({
          hand0: [
            'GBR-7',
            'FRA-2',
            'PRK-2',
          ],
          deck: ['USA-9'],
          objectives: {
            ...claimed(1, [
              0,
              3,
              5,
              7,
              8,
            ]),
            1: {
              claimedBy: 0,
            },
            2: {
              seat1: [
                'CHN-8',
                'CHN-9',
                'CHN-10',
              ],
              firstComplete: 1,
            },
            4: TOP_WEDGE,
            6: {
              seat0: [
                'USA-1',
                'RUS-5',
              ],
            },
          },
        })).toEqual(play('PRK-2', 2))
      })

      it('should dump its lowest card where the side\'s best formation, before placing, is weakest', () => {
        // Before placing, A can only make a host and E a skirmish; after placing GBR-7, E's host would be the weaker
        expect(choose({
          hand0: ['GBR-7'],
          deck: ['FRA-1'],
          objectives: {
            ...claimed(1, [
              1,
              2,
              3,
              5,
              6,
              7,
              8,
            ]),
            0: {
              seat0: [
                'USA-1',
                'RUS-9',
              ],
            },
            4: {
              seat0: [
                'USA-3',
                'RUS-4',
              ],
            },
          },
        })).toEqual(play('GBR-7', 0))
      })

      it('should treat a side that cannot be completed as the weakest', () => {
        // Every card but four sits on a claimed objective, so D's side lacks the cards to complete
        const free = new Set([
          'USA-1',
          'USA-5',
          'RUS-9',
          'GBR-7',
        ])
        const rest = createFullDeck().map(cardId).filter((id) => !free.has(id))

        expect(choose({
          hand0: ['GBR-7'],
          objectives: {
            ...claimed(1, [
              1,
              2,
              5,
              6,
              7,
              8,
            ]),
            0: {
              seat1: rest,
              claimedBy: 1,
            },
            3: {
              seat0: ['USA-1'],
            },
            4: {
              seat0: [
                'USA-5',
                'RUS-9',
              ],
            },
          },
        })).toEqual(play('GBR-7', 3))
      })
    })

    describe('passing', () => {
      it('should pass with an empty hand', () => {
        const game = gameWith({})

        expect(legalPlays(game, 0)).toEqual([])
        expect(chooseBotMove(botView(game, 0))).toEqual({
          kind: 'pass',
        })
      })

      it('should pass when every objective is claimed or full on its side', () => {
        const game = gameWith({
          hand0: ['USA-5'],
          objectives: {
            ...claimed(1, [
              0,
              1,
              2,
              3,
              5,
              6,
              7,
            ]),
            4: {
              seat0: [
                'USA-1',
                'USA-2',
                'USA-3',
              ],
            },
            8: {
              claimedBy: 0,
            },
          },
        })

        expect(legalPlays(game, 0)).toEqual([])
        expect(chooseBotMove(botView(game, 0))).toEqual({
          kind: 'pass',
        })
      })

      it('should play when a card can be played', () => {
        expect(chooseBotMove(botView(createGame(seeded(1)), 0)).kind).toBe('play')
      })
    })

    describe('hidden information', () => {
      it.each([
        11,
        12,
        13,
        14,
        15,
      ])('should choose the same move whatever the opponent holds and the deck order (seed %i)', (seed) => {
        let game = createGame(seeded(seed))
        let seat: PlayerSeat = STARTING_SEAT

        // Play into the middle of the game first
        for (let turn = 0; turn < 12; turn++) {
          game = takeTurn(game, seat, chooseBotMove(botView(game, seat))).game
          seat = nextSeat(seat)
        }

        const opponent = nextSeat(seat)
        const unseen = shuffle([
          ...game.hands[opponent],
          ...game.deck,
        ], seeded(seed + 100))
        const opponentHand = unseen.slice(0, game.hands[opponent].length)
        const other: GameState = {
          ...game,
          hands: seat === 0 ? [
            game.hands[0],
            opponentHand,
          ] : [
            opponentHand,
            game.hands[1],
          ],
          deck: unseen.slice(opponentHand.length),
        }

        expect(other.hands[opponent].map(cardId)).not.toEqual(game.hands[opponent].map(cardId))
        expect(chooseBotMove(botView(other, seat))).toEqual(chooseBotMove(botView(game, seat)))
      })
    })

    describe('whole games', () => {
      it.each(Array.from({
        length: 20,
      }, (_, index) => index + 1))('should play seeded game %i to a win with only legal moves', (seed) => {
        expect(playOut(createGame(seeded(seed)))).not.toBeNull()
      })
    })
  })
})
