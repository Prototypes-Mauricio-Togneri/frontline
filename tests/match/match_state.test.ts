import {describe, expect, it} from 'vitest'
import {parseMatchState} from '@/match/match_state'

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
    ...overrides,
  }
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
    })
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
})
