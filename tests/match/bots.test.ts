import {describe, expect, it} from 'vitest'
import {isBotTurn} from '@/match/bots'
import type {MatchState} from '@/match/match_state'
import {dealtGame} from '@tests/support/dealt_game'

/**
 * Builds a match between a human in seat 1 and a bot in seat 2.
 * @param overrides - Fields to replace
 * @returns Match state
 */
function botMatch(overrides: Partial<MatchState> = {}): MatchState {
  return {
    code: 'ACEF',
    phase: 'playing',
    players: [
      {
        uid: 'host',
        name: 'Host',
        bot: false,
      },
      {
        uid: 'bot_1',
        name: 'Frontline Bot',
        bot: true,
      },
    ],
    turnIndex: 1,
    turnCount: 2,
    winner: null,
    game: dealtGame(),
    ...overrides,
  }
}

describe('isBotTurn', () => {
  it('should be true when the bot is to play', () => {
    expect(isBotTurn(botMatch())).toBe(true)
  })

  it('should be false when the human is to play', () => {
    expect(isBotTurn(botMatch({
      turnIndex: 0,
    }))).toBe(false)
  })

  it('should be false outside the playing phase', () => {
    expect(isBotTurn(botMatch({
      phase: 'finished',
    }))).toBe(false)
  })
})
