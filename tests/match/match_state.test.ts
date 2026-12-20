import {describe, expect, it} from 'vitest'
import {legalPlays, takeTurn} from '@/game/rules'
import {parseMatchState, toStoredGame} from '@/match/match_state'
import type {StoredGame} from '@/match/match_state'
import {dealtGame, storedDeal} from '@tests/support/dealt_game'

const HOST = {
  uid: 'host',
  name: 'Host',
  bot: false,
}

const GUEST = {
  uid: 'guest',
  name: 'Guest',
  bot: false,
}

/**
 * Builds a valid stored match in the playing phase, with fields overridden.
 * @param overrides - Fields to replace
 * @returns Raw document data
 */
function playingMatch(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    phase: 'playing',
    players: [
      HOST,
      GUEST,
    ],
    turnIndex: 1,
    turnCount: 4,
    winner: null,
    ...storedDeal(),
    ...overrides,
  }
}

/**
 * Builds a valid stored match whose game has been changed.
 * @param change - Changes the stored game in place
 * @returns Raw document data
 */
function changedGame(change: (game: StoredGame) => void): Record<string, unknown> {
  const game = storedDeal()

  change(game)

  return playingMatch({
    ...game,
  })
}

describe('parseMatchState', () => {
  it('should read a valid playing match', () => {
    expect(parseMatchState('ACEF', playingMatch())).toEqual({
      code: 'ACEF',
      phase: 'playing',
      players: [
        HOST,
        GUEST,
      ],
      turnIndex: 1,
      turnCount: 4,
      winner: null,
      game: dealtGame(),
    })
  })

  it('should read back a played game as it was written', () => {
    const dealt = dealtGame()
    const [play] = legalPlays(dealt, 0)

    if (play === undefined) {
      throw new Error('The dealt game has no play')
    }

    const played = takeTurn(dealt, 0, play).game

    expect(parseMatchState('ACEF', playingMatch({
      ...toStoredGame(played),
    }))?.game).toEqual(played)
  })

  it('should store a game as card ids in maps of lists', () => {
    const stored = storedDeal()

    expect(stored.deck).toHaveLength(46)
    expect(stored.hands.seat0).toHaveLength(7)
    expect(stored.hands.seat1).toHaveLength(7)
    expect(stored.deck[0]).toMatch(/^[A-Z]{3}-\d+$/u)
    expect(stored.objectives).toHaveLength(9)
    expect(stored.objectives[0]).toEqual({
      seat0: [],
      seat1: [],
      claimedBy: null,
      firstComplete: null,
    })
    expect(stored.lastMove).toBeNull()
  })

  it('should read a lobby with its one player', () => {
    expect(parseMatchState('ACEF', playingMatch({
      phase: 'lobby',
      players: [HOST],
    }))?.phase).toBe('lobby')
  })

  it('should keep only the known player fields', () => {
    const state = parseMatchState('ACEF', playingMatch({
      players: [
        {
          ...HOST,
          extra: true,
        },
        GUEST,
      ],
    }))

    expect(state?.players[0]).toEqual(HOST)
  })

  it('should read a winner', () => {
    expect(parseMatchState('ACEF', playingMatch({
      phase: 'finished',
      winner: 'host',
    }))?.winner).toBe('host')
  })

  it('should refuse anything that is not an object', () => {
    expect(parseMatchState('ACEF', null)).toBeNull()
    expect(parseMatchState('ACEF', undefined)).toBeNull()
    expect(parseMatchState('ACEF', 'match')).toBeNull()
  })

  it('should refuse an unknown phase', () => {
    expect(parseMatchState('ACEF', playingMatch({
      phase: 'paused',
    }))).toBeNull()
  })

  it('should refuse players that are not a list', () => {
    expect(parseMatchState('ACEF', playingMatch({
      players: {
        0: HOST,
      },
    }))).toBeNull()
  })

  it('should refuse a player with a missing, empty or mistyped field', () => {
    const broken = [
      null,
      {
        ...HOST,
        uid: '  ',
      },
      {
        ...HOST,
        name: '',
      },
      {
        ...HOST,
        name: 7,
      },
      {
        uid: 'host',
        name: 'Host',
      },
      {
        ...HOST,
        bot: 'no',
      },
    ]

    for (const player of broken) {
      expect(parseMatchState('ACEF', playingMatch({
        players: [
          player,
          GUEST,
        ],
      }))).toBeNull()
    }
  })

  it('should refuse a player count that does not fit the phase', () => {
    expect(parseMatchState('ACEF', playingMatch({
      phase: 'lobby',
    }))).toBeNull()
    expect(parseMatchState('ACEF', playingMatch({
      players: [HOST],
    }))).toBeNull()
    expect(parseMatchState('ACEF', playingMatch({
      phase: 'finished',
      players: [
        HOST,
        GUEST,
        HOST,
      ],
    }))).toBeNull()
  })

  it('should fall back to the first seat for any turn index but 1', () => {
    for (const turnIndex of [
      0,
      2,
      '1',
      undefined,
    ]) {
      expect(parseMatchState('ACEF', playingMatch({
        turnIndex: turnIndex,
      }))?.turnIndex).toBe(0)
    }
  })

  it('should fall back to turn 1 for a missing, non-positive or fractional turn count', () => {
    for (const turnCount of [
      undefined,
      0,
      -3,
      '4',
      2.5,
    ]) {
      expect(parseMatchState('ACEF', playingMatch({
        turnCount: turnCount,
      }))?.turnCount).toBe(1)
    }
  })

  it('should read no winner unless it is a string', () => {
    expect(parseMatchState('ACEF', playingMatch({
      winner: 3,
    }))?.winner).toBeNull()
  })

  it('should refuse a match missing any game field', () => {
    for (const field of [
      'deck',
      'hands',
      'objectives',
      'lastMove',
    ]) {
      const match = playingMatch()

      Reflect.deleteProperty(match, field)

      expect(parseMatchState('ACEF', match)).toBeNull()
    }
  })

  it('should refuse an unknown card id', () => {
    expect(parseMatchState('ACEF', changedGame((game) => {
      game.deck[0] = 'XXX-6'
    }))).toBeNull()
    expect(parseMatchState('ACEF', changedGame((game) => {
      game.hands.seat0[0] = 'GBR-12'
    }))).toBeNull()
    expect(parseMatchState('ACEF', changedGame((game) => {
      game.deck = game.deck.map((id, index) => (index === 0 ? 7 : id)) as string[]
    }))).toBeNull()
  })

  it('should refuse a card stored twice', () => {
    expect(parseMatchState('ACEF', changedGame((game) => {
      game.deck[1] = game.deck[0] ?? ''
    }))).toBeNull()
  })

  it('should refuse a card total other than 60', () => {
    expect(parseMatchState('ACEF', changedGame((game) => {
      game.deck.pop()
    }))).toBeNull()
  })

  it('should refuse a hand over 7 cards', () => {
    expect(parseMatchState('ACEF', changedGame((game) => {
      game.hands.seat1.push(game.deck.shift() ?? '')
    }))).toBeNull()
  })

  it('should refuse a side over 3 cards', () => {
    expect(parseMatchState('ACEF', changedGame((game) => {
      const objective = game.objectives[0]

      if (objective !== undefined) {
        objective.seat0 = game.deck.splice(0, 4)
      }
    }))).toBeNull()
  })

  it('should refuse a deck over 46 cards', () => {
    expect(parseMatchState('ACEF', changedGame((game) => {
      game.deck.push(game.hands.seat0.pop() ?? '')
    }))).toBeNull()
  })

  it('should refuse an objective count other than 9', () => {
    expect(parseMatchState('ACEF', changedGame((game) => {
      game.objectives.pop()
    }))).toBeNull()
  })

  it('should refuse a bad seat number', () => {
    const lastMove = {
      seat: 0,
      card: null,
      objective: null,
      claimed: [],
      passed: true,
    }

    expect(parseMatchState('ACEF', changedGame((game) => {
      Reflect.set(game.objectives[0] ?? {}, 'claimedBy', 2)
    }))).toBeNull()
    expect(parseMatchState('ACEF', changedGame((game) => {
      Reflect.set(game.objectives[0] ?? {}, 'firstComplete', '0')
    }))).toBeNull()
    expect(parseMatchState('ACEF', playingMatch({
      lastMove: lastMove,
    }))).not.toBeNull()
    expect(parseMatchState('ACEF', playingMatch({
      lastMove: {
        ...lastMove,
        seat: 2,
      },
    }))).toBeNull()
  })

  it('should refuse a malformed last move', () => {
    const lastMove = {
      seat: 1,
      card: 'GBR-6',
      objective: 2,
      claimed: [2],
      passed: false,
    }

    expect(parseMatchState('ACEF', playingMatch({
      lastMove: lastMove,
    }))).not.toBeNull()

    for (const broken of [
      'pass',
      {
        ...lastMove,
        card: 'GBR-12',
      },
      {
        ...lastMove,
        objective: 9,
      },
      {
        ...lastMove,
        claimed: [-1],
      },
      {
        ...lastMove,
        claimed: 2,
      },
      {
        ...lastMove,
        passed: 'no',
      },
    ]) {
      expect(parseMatchState('ACEF', playingMatch({
        lastMove: broken,
      }))).toBeNull()
    }
  })
})
