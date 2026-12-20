import {flushPromises} from '@vue/test-utils'
import {describe, expect, it, vi} from 'vitest'
import {MatchClient} from '@/match/match_client'
import type {MatchState} from '@/match/match_state'
import {emitFromCache,
  failListeners,
  listenerCount,
  readDocument,
  signInAs,
  writeDocument} from '@tests/support/fake_firebase'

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
 * Stores a match between the host and the guest, playing on the given turn.
 * @param code - Match code
 * @param turnIndex - Seat to play
 * @param turnCount - Turn number
 */
function storePlayingMatch(code: string, turnIndex: 0 | 1, turnCount: number): void {
  writeDocument(`matches/${code}`, {
    phase: 'playing',
    players: [
      HOST,
      GUEST,
    ],
    turnIndex: turnIndex,
    turnCount: turnCount,
    winner: null,
  })
}

/**
 * Stores a lobby the host is waiting in.
 * @param code - Match code
 */
function storeLobby(code: string): void {
  writeDocument(`matches/${code}`, {
    phase: 'lobby',
    players: [HOST],
    turnIndex: 0,
    turnCount: 1,
    winner: null,
  })
}

describe('MatchClient', () => {
  describe('open', () => {
    it('should sign in anonymously and play under that UID', async () => {
      const client = await MatchClient.open('ACEF')

      expect(client.uid).toBe('anonymous-1')
    })

    it('should keep an existing sign-in', async () => {
      signInAs('host')

      const client = await MatchClient.open('ACEF')

      expect(client.uid).toBe('host')
    })
  })

  describe('create', () => {
    it('should open a lobby with the creator in the first seat', async () => {
      signInAs('host')
      vi.spyOn(Math, 'random').mockReturnValue(0)

      const code = await MatchClient.create('  Host  ', false)

      expect(code).toBe('AAAA')
      expect(readDocument('matches/AAAA')).toMatchObject({
        phase: 'lobby',
        players: [HOST],
        turnIndex: 0,
        turnCount: 1,
        winner: null,
      })
      expect(readDocument('matches/AAAA')?.createdAt).toBeInstanceOf(Date)
    })

    it('should name a creator who gave no name Player 1', async () => {
      signInAs('host')

      const code = await MatchClient.create('   ', false)

      expect(readDocument(`matches/${code}`)?.players).toEqual([
        {
          ...HOST,
          name: 'Player 1',
        },
      ])
    })

    it('should start a bot match at once with the bot in the second seat', async () => {
      signInAs('host')

      const code = await MatchClient.create('Host', true)
      const stored = readDocument(`matches/${code}`)

      expect(stored).toMatchObject({
        phase: 'playing',
        turnIndex: 0,
        turnCount: 1,
        winner: null,
      })
      expect(stored?.players).toEqual([
        HOST,
        {
          uid: expect.stringMatching(/^bot_/u) as string,
          name: 'Frontline Bot',
          bot: true,
        },
      ])
    })

    it('should try another code when the first is taken', async () => {
      signInAs('host')
      storeLobby('AAAA')

      const random = vi.spyOn(Math, 'random').mockReturnValue(0.999)

      for (let i = 0; i < 4; i++) {
        random.mockReturnValueOnce(0)
      }

      const code = await MatchClient.create('Host', false)

      expect(code).toBe('9999')
      expect(readDocument('matches/AAAA')?.players).toEqual([HOST])
    })

    it('should give up when every attempt finds its code taken', async () => {
      signInAs('host')
      storeLobby('AAAA')
      vi.spyOn(Math, 'random').mockReturnValue(0)

      await expect(MatchClient.create('Host', false)).rejects.toThrow('Could not find an available match code')
    })
  })

  describe('join', () => {
    it('should take the second seat and start the match', async () => {
      storeLobby('ACEF')
      signInAs('guest')

      await MatchClient.join('ACEF', ' Guest ')

      expect(readDocument('matches/ACEF')).toMatchObject({
        phase: 'playing',
        players: [
          HOST,
          GUEST,
        ],
        turnIndex: 0,
        turnCount: 1,
      })
    })

    it('should name a joiner who gave no name Player 2', async () => {
      storeLobby('ACEF')
      signInAs('guest')

      await MatchClient.join('ACEF', '')

      expect(readDocument('matches/ACEF')?.players).toEqual([
        HOST,
        {
          ...GUEST,
          name: 'Player 2',
        },
      ])
    })

    it('should change nothing for a player already seated', async () => {
      storeLobby('ACEF')
      signInAs('host')

      await MatchClient.join('ACEF', 'Host')

      expect(readDocument('matches/ACEF')?.phase).toBe('lobby')
    })

    it('should refuse a code with no match', async () => {
      signInAs('guest')

      await expect(MatchClient.join('ACEF', 'Guest')).rejects.toThrow('No match found')
    })

    it('should refuse a match it cannot read', async () => {
      writeDocument('matches/ACEF', {
        phase: 'unknown',
      })
      signInAs('guest')

      await expect(MatchClient.join('ACEF', 'Guest')).rejects.toThrow('could not be read')
    })

    it('should refuse a match already in progress', async () => {
      storePlayingMatch('ACEF', 0, 1)
      signInAs('third')

      await expect(MatchClient.join('ACEF', 'Third')).rejects.toThrow('already full or in progress')
    })
  })

  describe('listen', () => {
    it('should deliver the stored match, server-confirmed', async () => {
      storePlayingMatch('ACEF', 0, 1)
      signInAs('host')

      const client = await MatchClient.open('ACEF')
      const states: [MatchState, boolean][] = []

      client.listen((state, confirmed) => states.push([
        state,
        confirmed,
      ]), () => undefined)
      await flushPromises()

      expect(states).toEqual([
        [
          {
            code: 'ACEF',
            phase: 'playing',
            players: [
              HOST,
              GUEST,
            ],
            turnIndex: 0,
            turnCount: 1,
            winner: null,
          },
          true,
        ],
      ])
    })

    it('should deliver later changes', async () => {
      storePlayingMatch('ACEF', 0, 1)

      const client = await MatchClient.open('ACEF')
      const turnCounts: number[] = []

      client.listen((state) => turnCounts.push(state.turnCount), () => undefined)
      await flushPromises()
      storePlayingMatch('ACEF', 1, 2)

      expect(turnCounts).toEqual([
        1,
        2,
      ])
    })

    it('should pass on a match read from the cache as not confirmed', async () => {
      storePlayingMatch('ACEF', 0, 1)

      const client = await MatchClient.open('ACEF')
      const confirmations: boolean[] = []

      client.listen((_state, confirmed) => confirmations.push(confirmed), () => undefined)
      await flushPromises()
      emitFromCache('matches/ACEF', readDocument('matches/ACEF'))

      expect(confirmations).toEqual([
        true,
        false,
      ])
    })

    it('should report a missing match only once the server confirms it', async () => {
      const client = await MatchClient.open('ACEF')
      const onLost = vi.fn()

      client.listen(() => undefined, onLost)
      emitFromCache('matches/ACEF', undefined)

      expect(onLost).not.toHaveBeenCalled()

      await flushPromises()

      expect(onLost).toHaveBeenCalledOnce()
      expect(onLost).toHaveBeenCalledWith(new Error('No match found with that code.'))
    })

    it('should report an unreadable match only once the server confirms it', async () => {
      const client = await MatchClient.open('ACEF')
      const onState = vi.fn()
      const onLost = vi.fn()

      client.listen(onState, onLost)
      await flushPromises()
      onLost.mockClear()
      emitFromCache('matches/ACEF', {
        phase: 'unknown',
      })

      expect(onLost).not.toHaveBeenCalled()

      writeDocument('matches/ACEF', {
        phase: 'unknown',
      })

      expect(onLost).toHaveBeenCalledWith(new Error('This match payload is corrupted.'))
      expect(onState).not.toHaveBeenCalled()
    })

    it('should report a listener failure', async () => {
      storePlayingMatch('ACEF', 0, 1)

      const client = await MatchClient.open('ACEF')
      const onLost = vi.fn()
      const failure = new Error('permission-denied')

      client.listen(() => undefined, onLost)
      failListeners('matches/ACEF', failure)

      expect(onLost).toHaveBeenCalledWith(failure)
    })
  })

  describe('passTurn', () => {
    it('should hand the turn to the other seat and count it', async () => {
      storePlayingMatch('ACEF', 0, 1)
      signInAs('host')

      const client = await MatchClient.open('ACEF')

      await client.passTurn(1)

      expect(readDocument('matches/ACEF')).toMatchObject({
        turnIndex: 1,
        turnCount: 2,
      })
    })

    it('should ignore a pass made on a turn that has already moved on', async () => {
      storePlayingMatch('ACEF', 1, 2)

      const client = await MatchClient.open('ACEF')

      await client.passTurn(1)

      expect(readDocument('matches/ACEF')).toMatchObject({
        turnIndex: 1,
        turnCount: 2,
      })
    })

    it('should count a double pass of the same turn once', async () => {
      storePlayingMatch('ACEF', 0, 1)

      const client = await MatchClient.open('ACEF')

      await Promise.all([
        client.passTurn(1),
        client.passTurn(1),
      ])

      expect(readDocument('matches/ACEF')).toMatchObject({
        turnIndex: 1,
        turnCount: 2,
      })
    })

    it('should not touch a match that is not playing', async () => {
      storeLobby('ACEF')

      const client = await MatchClient.open('ACEF')

      await client.passTurn(1)

      expect(readDocument('matches/ACEF')).toMatchObject({
        phase: 'lobby',
        turnCount: 1,
      })
    })
  })

  describe('dispose', () => {
    it('should stop every subscription', async () => {
      storePlayingMatch('ACEF', 0, 1)

      const client = await MatchClient.open('ACEF')

      client.listen(() => undefined, () => undefined)
      client.listen(() => undefined, () => undefined)

      expect(listenerCount('matches/ACEF')).toBe(2)

      client.dispose()

      expect(listenerCount('matches/ACEF')).toBe(0)
    })
  })
})
