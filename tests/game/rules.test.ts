import {describe, expect, it} from 'vitest'
import {advanceTurn, createInitialSessionState, nextSeat, REQUIRED_PLAYERS, STARTING_SEAT} from '@/game/rules'
import type {GameSessionState} from '@/game/types'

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
})
