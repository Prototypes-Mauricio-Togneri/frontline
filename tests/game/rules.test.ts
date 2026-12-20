import {describe, expect, it} from 'vitest'
import {cardId, createFullDeck, parseCardId, sortHand} from '@/game/cards'
import type {Card} from '@/game/cards'
import {advanceTurn, createGame, createInitialSessionState, HAND_SIZE, legalPlays, nextSeat, OBJECTIVE_COUNT, REQUIRED_PLAYERS, SLOTS_PER_SIDE, STARTING_SEAT, takeTurn} from '@/game/rules'
import type {GameSessionState, GameState, Move, ObjectiveState, PlayerSeat} from '@/game/types'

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

/** A pass move. */
const PASS: Move = {
  kind: 'pass',
}

describe('rules', () => {
  it('should require two players', () => {
    expect(REQUIRED_PLAYERS).toBe(2)
  })

  it('should start with the first seat', () => {
    expect(STARTING_SEAT).toBe(0)
  })

  describe('nextSeat', () => {
    it('should alternate between the two seats', () => {
      expect(nextSeat(0)).toBe(1)
      expect(nextSeat(1)).toBe(0)
    })
  })

  describe('createInitialSessionState', () => {
    it('should start a playing session on turn 1 in the starting seat with no winner', () => {
      expect(createInitialSessionState()).toEqual({
        turnIndex: 0,
        turnCount: 1,
        phase: 'playing',
        winner: null,
      })
    })
  })

  describe('advanceTurn', () => {
    it('should hand the turn to the other seat and count it', () => {
      const first = advanceTurn(createInitialSessionState())
      const second = advanceTurn(first)

      expect(first).toMatchObject({
        turnIndex: 1,
        turnCount: 2,
      })
      expect(second).toMatchObject({
        turnIndex: 0,
        turnCount: 3,
      })
    })

    it('should not change the given state', () => {
      const state = createInitialSessionState()

      advanceTurn(state)

      expect(state).toEqual(createInitialSessionState())
    })

    it('should leave a session that is not playing as it is', () => {
      const lobby: GameSessionState = {
        ...createInitialSessionState(),
        phase: 'lobby',
      }
      const finished: GameSessionState = {
        ...createInitialSessionState(),
        phase: 'finished',
        winner: 'player-1',
      }

      expect(advanceTurn(lobby)).toBe(lobby)
      expect(advanceTurn(finished)).toBe(finished)
    })
  })

  describe('createGame', () => {
    it('should set up 9 objectives with 3 slots a side and 7-card hands', () => {
      expect(OBJECTIVE_COUNT).toBe(9)
      expect(SLOTS_PER_SIDE).toBe(3)
      expect(HAND_SIZE).toBe(7)
    })

    it('should deal 7 cards to each seat and leave 46 in the deck', () => {
      const game = createGame(seeded(1))

      expect(game.hands[0]).toHaveLength(7)
      expect(game.hands[1]).toHaveLength(7)
      expect(game.deck).toHaveLength(46)
    })

    it('should hold the 60 cards once each between the hands and the deck', () => {
      const game = createGame(seeded(2))
      const cards = [
        ...game.hands[0],
        ...game.hands[1],
        ...game.deck,
      ]

      expect(sortHand(cards)).toEqual(createFullDeck())
    })

    it('should sort both hands', () => {
      const game = createGame(seeded(3))

      expect(game.hands[0]).toEqual(sortHand(game.hands[0]))
      expect(game.hands[1]).toEqual(sortHand(game.hands[1]))
    })

    it('should start with 9 empty unclaimed objectives and no last move', () => {
      const game = createGame(seeded(4))

      expect(game.objectives).toHaveLength(9)

      for (const objective of game.objectives) {
        expect(objective).toEqual({
          sides: [
            [],
            [],
          ],
          claimedBy: null,
          firstComplete: null,
        })
      }

      expect(game.lastMove).toBeNull()
    })

    it('should give a different side array to every objective', () => {
      const game = createGame(seeded(5))
      const first = game.objectives[0]
      const second = game.objectives[1]

      expect(first?.sides[0]).not.toBe(second?.sides[0])
    })

    it('should deal the same game from the same random source', () => {
      expect(createGame(seeded(6))).toEqual(createGame(seeded(6)))
    })

    it('should deal a different game from another random source', () => {
      expect(createGame(seeded(7)).hands[0].map(cardId)).not.toEqual(createGame(seeded(8)).hands[0].map(cardId))
    })
  })

  describe('legalPlays', () => {
    it('should offer every card in hand on every objective at the start', () => {
      expect(legalPlays(createGame(seeded(9)), 0)).toHaveLength(7 * 9)
    })

    it('should leave out claimed objectives and full sides', () => {
      const game = gameWith({
        hand0: [
          'USA-1',
          'USA-2',
        ],
        objectives: {
          0: {
            claimedBy: 1,
          },
          1: {
            seat0: [
              'RUS-1',
              'RUS-2',
              'RUS-3',
            ],
          },
          2: {
            seat1: [
              'CHN-1',
              'CHN-2',
              'CHN-3',
            ],
          },
        },
      })
      const plays = legalPlays(game, 0)

      expect(plays).toHaveLength(2 * 7)
      expect(plays.map((move) => move.objective)).not.toContain(0)
      expect(plays.map((move) => move.objective)).not.toContain(1)
      expect(plays.map((move) => move.objective)).toContain(2)
    })

    it('should offer nothing for an empty hand', () => {
      expect(legalPlays(gameWith({}), 1)).toEqual([])
    })
  })

  describe('takeTurn', () => {
    it('should put the card in the next empty slot and remove it from the hand', () => {
      const game = gameWith({
        hand1: [
          'USA-4',
          'RUS-9',
        ],
        deck: ['FRA-1'],
        objectives: {
          5: {
            seat1: ['CHN-2'],
          },
        },
      })
      const {
        game: after,
      } = takeTurn(game, 1, play('RUS-9', 5))

      expect(after.objectives[5]?.sides[1].map(cardId)).toEqual([
        'CHN-2',
        'RUS-9',
      ])
      expect(after.objectives[5]?.sides[0]).toEqual([])
      expect(after.hands[1].map(cardId)).toEqual([
        'USA-4',
        'FRA-1',
      ])
    })

    it('should record the seat that completed its formation first, once', () => {
      const game = gameWith({
        hand0: ['USA-5'],
        hand1: ['RUS-5'],
        deck: [
          'GBR-1',
          'GBR-2',
          'GBR-3',
          'GBR-4',
        ],
        objectives: {
          0: {
            seat0: [
              'USA-1',
              'USA-2',
            ],
            seat1: [
              'RUS-1',
              'RUS-2',
            ],
          },
        },
      })
      const first = takeTurn(game, 0, play('USA-5', 0))
      const second = takeTurn(first.game, 1, play('RUS-5', 0))

      // RUS 3 could still have made a wedge, so the first battalion cannot claim yet
      expect(first.claimed).toEqual([])
      expect(first.game.objectives[0]?.firstComplete).toBe(0)
      expect(second.game.objectives[0]?.firstComplete).toBe(0)
      // The equal battalions tie, and the tie goes to the seat that completed first
      expect(second.game.objectives[0]?.claimedBy).toBeNull()
      expect(takeTurn(second.game, 0, play('GBR-1', 1)).claimed).toEqual([0])
    })

    it('should claim several objectives in one turn', () => {
      const game = gameWith({
        hand0: ['RUS-10'],
        deck: ['FRA-1'],
        objectives: {
          0: {
            seat0: [
              'USA-8',
              'USA-9',
              'USA-10',
            ],
            firstComplete: 0,
          },
          4: {
            seat0: [
              'RUS-8',
              'RUS-9',
            ],
          },
        },
      })
      const result = takeTurn(game, 0, play('RUS-10', 4))

      expect(result.claimed).toEqual([
        0,
        4,
      ])
      expect(result.game.objectives[0]?.claimedBy).toBe(0)
      expect(result.game.objectives[4]?.claimedBy).toBe(0)
      expect(result.game.lastMove?.claimed).toEqual([
        0,
        4,
      ])
    })

    it('should still claim on a pass, and not draw', () => {
      const game = gameWith({
        deck: ['FRA-1'],
        objectives: {
          2: {
            seat1: [
              'USA-8',
              'USA-9',
              'USA-10',
            ],
            firstComplete: 1,
          },
        },
      })
      const result = takeTurn(game, 1, PASS)

      expect(result.claimed).toEqual([2])
      expect(result.game.hands[1]).toEqual([])
      expect(result.game.deck.map(cardId)).toEqual(['FRA-1'])
      expect(result.game.lastMove).toEqual({
        seat: 1,
        card: null,
        objective: null,
        claimed: [2],
        passed: true,
      })
    })

    it('should let play go on without a draw once the deck is empty', () => {
      const game = gameWith({
        hand0: [
          'USA-1',
          'USA-5',
        ],
        hand1: ['RUS-1'],
      })
      const result = takeTurn(game, 0, play('USA-1', 3))

      expect(result.game.hands[0].map(cardId)).toEqual(['USA-5'])
      expect(result.game.deck).toEqual([])
      expect(result.victory).toBeNull()
    })

    it('should claim against an opponent who is out of cards', () => {
      const game = gameWith({
        hand0: ['CHN-7'],
        objectives: {
          6: {
            seat0: [
              'RUS-10',
              'GBR-2',
            ],
            seat1: ['USA-9'],
          },
        },
      })

      // The opponent's hand and the deck are empty, so their side can never grow
      expect(takeTurn(game, 0, play('CHN-7', 6)).claimed).toEqual([6])
    })

    it('should end the game on a win without drawing', () => {
      const game = gameWith({
        hand0: [
          'USA-10',
          'FRA-2',
        ],
        deck: ['FRA-1'],
        objectives: {
          0: {
            claimedBy: 0,
          },
          1: {
            claimedBy: 0,
          },
          2: {
            seat0: [
              'USA-8',
              'USA-9',
            ],
          },
        },
      })
      const result = takeTurn(game, 0, play('USA-10', 2))

      expect(result.victory).toEqual({
        kind: 'breakthrough',
        objectives: [
          0,
          1,
          2,
        ],
      })
      expect(result.game.hands[0].map(cardId)).toEqual(['FRA-2'])
      expect(result.game.deck.map(cardId)).toEqual(['FRA-1'])
    })

    it('should draw the top card and keep the hand sorted', () => {
      const game = gameWith({
        hand0: [
          'USA-1',
          'FRA-5',
        ],
        deck: [
          'RUS-3',
          'CHN-4',
        ],
      })
      const result = takeTurn(game, 0, play('USA-1', 0))

      expect(result.game.hands[0].map(cardId)).toEqual([
        'RUS-3',
        'FRA-5',
      ])
      expect(result.game.deck.map(cardId)).toEqual(['CHN-4'])
      expect(result.game.lastMove).toEqual({
        seat: 0,
        card: cards('USA-1')[0],
        objective: 0,
        claimed: [],
        passed: false,
      })
    })

    it('should refuse a card that is not in the hand', () => {
      expect(() => takeTurn(gameWith({
        hand0: ['USA-1'],
      }), 0, play('USA-2', 0))).toThrow(Error)
    })

    it('should refuse a claimed objective', () => {
      expect(() => takeTurn(gameWith({
        hand0: ['USA-1'],
        objectives: {
          0: {
            claimedBy: 1,
          },
        },
      }), 0, play('USA-1', 0))).toThrow(Error)
    })

    it('should refuse a full side', () => {
      expect(() => takeTurn(gameWith({
        hand0: ['USA-1'],
        objectives: {
          0: {
            seat0: [
              'RUS-1',
              'RUS-2',
              'RUS-3',
            ],
          },
        },
      }), 0, play('USA-1', 0))).toThrow(Error)
    })

    it('should refuse an objective that does not exist', () => {
      expect(() => takeTurn(gameWith({
        hand0: ['USA-1'],
      }), 0, play('USA-1', 9))).toThrow(Error)
    })

    it('should refuse a pass while a card can be played', () => {
      expect(() => takeTurn(gameWith({
        hand0: ['USA-1'],
      }), 0, PASS)).toThrow(Error)
    })

    it('should not change the given game', () => {
      const game = gameWith({
        hand0: ['USA-10'],
        deck: ['FRA-1'],
        objectives: {
          0: {
            seat0: [
              'USA-8',
              'USA-9',
            ],
          },
        },
      })
      const snapshot = structuredClone(game)

      takeTurn(game, 0, play('USA-10', 0))

      expect(game).toEqual(snapshot)
    })

    it('should play a whole dealt game to a win', () => {
      let game = createGame(seeded(10))
      let seat: PlayerSeat = STARTING_SEAT
      let victory = null

      for (let turn = 0; turn < 200 && victory === null; turn++) {
        const [move] = legalPlays(game, seat)
        const result = takeTurn(game, seat, move ?? PASS)

        game = result.game
        victory = result.victory
        seat = nextSeat(seat)
      }

      const onTable = game.objectives.flatMap((objective) => [
        ...objective.sides[0],
        ...objective.sides[1],
      ])

      expect(victory).not.toBeNull()
      expect(sortHand([
        ...game.hands[0],
        ...game.hands[1],
        ...game.deck,
        ...onTable,
      ])).toEqual(createFullDeck())
    })
  })
})
