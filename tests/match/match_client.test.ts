import {flushPromises} from '@vue/test-utils'
import {describe, expect, it, vi} from 'vitest'
import {parseCardId} from '@/game/cards'
import {legalPlays, takeTurn} from '@/game/rules'
import type {GameState, Move} from '@/game/types'
import {MatchClient} from '@/match/match_client'
import {parseMatchState, toStoredGame} from '@/match/match_state'
import type {MatchState} from '@/match/match_state'
import {emitFromCache,
  failListeners,
  listenerCount,
  readDocument,
  signInAs,
  writeDocument} from '@tests/support/fake_firebase'
import {arrangedGame, dealtGame, storedDeal} from '@tests/support/dealt_game'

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
 * @param game - The game to store; a fresh deal by default
 */
function storePlayingMatch(code: string, turnIndex: 0 | 1, turnCount: number, game: GameState = dealtGame()): void {
  writeDocument(`matches/${code}`, {
    phase: 'playing',
    players: [
      HOST,
      GUEST,
    ],
    turnIndex: turnIndex,
    turnCount: turnCount,
    winner: null,
    ...toStoredGame(game),
  })
}

/**
 * Returns the first card the first seat may play in the dealt game.
 * @returns A legal play
 */
function firstPlay(): Move {
  const [play] = legalPlays(dealtGame(), 0)

  if (play === undefined) {
    throw new Error('The dealt game has no play')
  }

  return play
}

/**
 * Builds a play move.
 * @param id - Card id
 * @param objective - Index of the objective
 * @returns The move
 */
function playOf(id: string, objective: number): Move {
  const card = parseCardId(id)

  if (card === null) {
    throw new Error(`Not a card: ${id}`)
  }

  return {
    kind: 'play',
    card: card,
    objective: objective,
  }
}

/**
 * Checks that a stored match holds a fresh deal: 7 cards in each hand, 46 in the deck, an empty board.
 * @param stored - Raw document data
 */
function expectFreshDeal(stored: Record<string, unknown> | undefined): void {
  const game = parseMatchState('ACEF', stored)?.game

  expect(game?.hands[0]).toHaveLength(7)
  expect(game?.hands[1]).toHaveLength(7)
  expect(game?.deck).toHaveLength(46)
  expect(game?.objectives).toHaveLength(9)
  expect(game?.objectives.every((objective) => (
    objective.sides[0].length === 0 && objective.sides[1].length === 0 && objective.claimedBy === null
  ))).toBe(true)
  expect(game?.lastMove).toBeNull()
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
    ...storedDeal(),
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
      expectFreshDeal(readDocument('matches/AAAA'))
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
      expectFreshDeal(stored)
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

    it('should keep the deal when the second seat joins', async () => {
      storeLobby('ACEF')
      signInAs('guest')

      await MatchClient.join('ACEF', 'Guest')

      expect(readDocument('matches/ACEF')).toMatchObject({
        ...storedDeal(),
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
            game: dealtGame(),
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

  describe('takeTurn', () => {
    it('should store a play and hand the turn to the other seat', async () => {
      storePlayingMatch('ACEF', 0, 1)
      signInAs('host')

      const client = await MatchClient.open('ACEF')

      await client.takeTurn(1, firstPlay())

      expect(readDocument('matches/ACEF')).toMatchObject({
        ...toStoredGame(takeTurn(dealtGame(), 0, firstPlay()).game),
        phase: 'playing',
        turnIndex: 1,
        turnCount: 2,
        winner: null,
      })
    })

    it('should store a pass when the seat has no legal play', async () => {
      storePlayingMatch('ACEF', 0, 1, arrangedGame({
        hand1: [
          'PRK-1',
          'PRK-2',
          'PRK-3',
          'PRK-4',
          'PRK-5',
          'PRK-6',
          'PRK-7',
        ],
        objectives: {
          0: {
            seat0: [
              'USA-1',
              'USA-2',
              'USA-3',
            ],
          },
          1: {
            seat0: [
              'RUS-1',
              'RUS-2',
              'RUS-3',
            ],
          },
          2: {
            seat0: ['CHN-1'],
          },
        },
      }))

      const client = await MatchClient.open('ACEF')

      await client.takeTurn(1, {
        kind: 'pass',
      })

      expect(readDocument('matches/ACEF')).toMatchObject({
        phase: 'playing',
        turnIndex: 1,
        turnCount: 2,
        lastMove: {
          seat: 0,
          card: null,
          objective: null,
          passed: true,
        },
      })
    })

    it('should ignore a move made on a turn that has already moved on', async () => {
      storePlayingMatch('ACEF', 1, 2)

      const before = readDocument('matches/ACEF')
      const client = await MatchClient.open('ACEF')

      await client.takeTurn(1, firstPlay())

      expect(readDocument('matches/ACEF')).toEqual(before)
    })

    it('should count a double submit of the same move once', async () => {
      storePlayingMatch('ACEF', 0, 1)

      const client = await MatchClient.open('ACEF')

      await Promise.all([
        client.takeTurn(1, firstPlay()),
        client.takeTurn(1, firstPlay()),
      ])

      expect(readDocument('matches/ACEF')).toMatchObject({
        ...toStoredGame(takeTurn(dealtGame(), 0, firstPlay()).game),
        turnIndex: 1,
        turnCount: 2,
      })
    })

    it('should finish the match with the winning player when a move wins', async () => {
      storePlayingMatch('ACEF', 1, 2, arrangedGame({
        hand0: [
          'USA-4',
          'USA-5',
          'USA-6',
          'USA-7',
          'USA-8',
          'USA-9',
          'USA-10',
        ],
        hand1: [
          'GBR-10',
          'FRA-1',
          'FRA-2',
          'FRA-3',
          'FRA-4',
          'FRA-5',
          'FRA-6',
        ],
        objectives: {
          0: {
            seat0: [
              'RUS-1',
              'RUS-2',
              'RUS-4',
            ],
            seat1: [
              'USA-1',
              'USA-2',
              'USA-3',
            ],
            claimedBy: 1,
          },
          1: {
            seat0: [
              'PRK-1',
              'PRK-2',
              'PRK-4',
            ],
            seat1: [
              'CHN-1',
              'CHN-2',
              'CHN-3',
            ],
            claimedBy: 1,
          },
          2: {
            seat1: [
              'GBR-8',
              'GBR-9',
            ],
          },
        },
      }))

      const client = await MatchClient.open('ACEF')

      await client.takeTurn(2, playOf('GBR-10', 2))

      expect(readDocument('matches/ACEF')).toMatchObject({
        phase: 'finished',
        winner: 'guest',
        turnIndex: 0,
        turnCount: 3,
        lastMove: {
          seat: 1,
          card: 'GBR-10',
          objective: 2,
          claimed: [2],
        },
      })
    })

    it('should refuse an illegal move and write nothing', async () => {
      storePlayingMatch('ACEF', 0, 1)

      const before = readDocument('matches/ACEF')
      const client = await MatchClient.open('ACEF')
      const notInHand = dealtGame().deck[0]

      if (notInHand === undefined) {
        throw new Error('The dealt game has no deck')
      }

      await expect(client.takeTurn(1, {
        kind: 'play',
        card: notInHand,
        objective: 0,
      })).rejects.toThrow('is not in the hand')
      expect(readDocument('matches/ACEF')).toEqual(before)
    })

    it('should not touch a match that is not playing', async () => {
      storeLobby('ACEF')

      const before = readDocument('matches/ACEF')
      const client = await MatchClient.open('ACEF')

      await client.takeTurn(1, firstPlay())

      expect(readDocument('matches/ACEF')).toEqual(before)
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
