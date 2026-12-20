import {flushPromises} from '@vue/test-utils'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {botView, chooseBotMove} from '@/game/bot_strategy'
import {cardId, cardName, parseCardId, sortHand} from '@/game/cards'
import type {Card} from '@/game/cards'
import {legalPlays, takeTurn} from '@/game/rules'
import type {GameState, PlayMove} from '@/game/types'
import {toStoredGame} from '@/match/match_state'
import {failListeners,
  failTransactions,
  holdAcknowledgements,
  readDocument,
  releaseAcknowledgements,
  signInAs,
  writeDocument} from '@tests/support/fake_firebase'
import {arrangedGame, dealtGame, storedDeal} from '@tests/support/dealt_game'
import {buttonWithText, mountApp} from '@tests/support/mount_app'
import type {MountedApp} from '@tests/support/mount_app'

const NAME_KEY = 'frontline.player-name'
const MATCH = 'matches/ACEF'
const BOT_DELAY_MS = 1000

const HOST = {
  uid: 'host',
  name: 'Viper',
  bot: false,
}

const GUEST = {
  uid: 'guest',
  name: 'Falcon',
  bot: false,
}

const BOT = {
  uid: 'bot_1',
  name: 'Frontline Bot',
  bot: true,
}

let mounted: MountedApp | null = null

/**
 * Mounts the app on a match, to be unmounted after the test.
 * @param code - Code in the route
 * @returns The mounted app
 */
async function openMatch(code = 'ACEF'): Promise<MountedApp> {
  mounted = await mountApp(`/match/${code}`)

  return mounted
}

/** Stores a lobby the host is waiting in. */
function storeLobby(): void {
  writeDocument(MATCH, {
    phase: 'lobby',
    players: [HOST],
    turnIndex: 0,
    turnCount: 1,
    winner: null,
    ...storedDeal(),
  })
}

/**
 * Stores a match in play.
 * @param opponent - Player in the second seat
 * @param turnIndex - Seat to play
 * @param turnCount - Turn number
 * @param game - The game; a fresh deal by default
 */
function storePlaying(opponent: typeof GUEST, turnIndex: 0 | 1 = 0, turnCount = 1, game: GameState = dealtGame()): void {
  writeDocument(MATCH, {
    phase: 'playing',
    players: [
      HOST,
      opponent,
    ],
    turnIndex: turnIndex,
    turnCount: turnCount,
    winner: null,
    ...toStoredGame(game),
  })
}

/**
 * Stores a finished match between the host and the guest.
 * @param winner - The winner's player id
 * @param game - The final game
 */
function storeFinished(winner: string, game: GameState): void {
  writeDocument(MATCH, {
    phase: 'finished',
    players: [
      HOST,
      GUEST,
    ],
    turnIndex: 1,
    turnCount: 30,
    winner: winner,
    ...toStoredGame(game),
  })
}

/**
 * Builds cards from their ids.
 * @param ids - Card ids such as `"USA-4"`
 * @returns The cards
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
 * Returns the first play the host may make in the dealt game.
 * @returns A legal play
 */
function hostFirstPlay(): PlayMove {
  const [play] = legalPlays(dealtGame(), 0)

  if (play === undefined) {
    throw new Error('The dealt game has no play')
  }

  return play
}

/** The dealt game after the host's first play. */
function afterHostPlay(): GameState {
  return takeTurn(dealtGame(), 0, hostFirstPlay()).game
}

/** A game in which the host holds no cards, so has no legal play. */
function hostCannotPlay(): GameState {
  return arrangedGame({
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
  })
}

/**
 * Finds the hand card button for a card.
 * @param wrapper - Mounted app
 * @param card - The card
 * @returns The button
 */
function handCard(wrapper: MountedApp['wrapper'], card: Card): ReturnType<MountedApp['wrapper']['get']> {
  return wrapper.get(`.hand-card[aria-label="${cardName(card)}"]`)
}

/**
 * Finds an objective's button.
 * @param wrapper - Mounted app
 * @param letter - The objective's letter
 * @returns The button
 */
function lane(wrapper: MountedApp['wrapper'], letter: string): ReturnType<MountedApp['wrapper']['get']> {
  const found = wrapper.findAll('.objective-lane').find((candidate) => candidate.get('.chip').text() === letter)

  if (found === undefined) {
    throw new Error(`No objective ${letter}`)
  }

  return found
}

/**
 * Reads the stored turn number.
 * @returns The match's turn count
 */
function storedTurnCount(): unknown {
  return readDocument(MATCH)?.turnCount
}

describe('match_screen', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: [
        'setTimeout',
        'clearTimeout',
      ],
    })
  })

  afterEach(() => {
    mounted?.wrapper.unmount()
    mounted = null
  })

  describe('connecting', () => {
    it('should refuse a malformed code without connecting', async () => {
      const {
        wrapper,
      } = await openMatch('ab')

      expect(wrapper.text()).toContain('Invalid match room code format.')
    })

    it('should show the code it was given, normalised', async () => {
      storePlaying(GUEST)
      signInAs('host')

      const {
        wrapper,
      } = await openMatch('acef')

      expect(wrapper.get('.room-code-tag').text()).toBe('ROOM: ACEF')
    })

    it('should show a loading state until the match arrives', async () => {
      storePlaying(GUEST)
      signInAs('host')
      mounted = await mountApp('/match/ACEF', false)

      expect(mounted.wrapper.text()).toContain('ESTABLISHING SECURE UPLINK...')

      await flushPromises()

      expect(mounted.wrapper.text()).toContain('Your turn')
    })

    it('should say when there is no match with that code', async () => {
      const {
        wrapper,
      } = await openMatch()

      expect(wrapper.get('.error-card').text()).toContain('No match found with that code.')
    })

    it('should say when the connection is lost', async () => {
      storePlaying(GUEST)
      signInAs('host')

      const {
        wrapper,
      } = await openMatch()

      failListeners(MATCH, new Error('Connection dropped.'))
      await flushPromises()

      expect(wrapper.get('.error-card').text()).toContain('Connection dropped.')
    })

    it('should go back to the lobby when leaving', async () => {
      storePlaying(GUEST)
      signInAs('host')

      const app = await openMatch()

      await buttonWithText(app.wrapper, 'LEAVE').trigger('click')
      await flushPromises()

      expect(app.router.currentRoute.value.name).toBe('lobby')
    })
  })

  describe('lobby', () => {
    it('should show the creator the code to share while waiting', async () => {
      storeLobby()
      signInAs('host')

      const {
        wrapper,
      } = await openMatch()

      expect(wrapper.text()).toContain('AWAITING OPPONENT')
      expect(wrapper.get('.share-code').text()).toBe('ACEF')
    })

    it('should copy the invite link and say so for 2 seconds', async () => {
      storeLobby()
      signInAs('host')

      const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
      const {
        wrapper,
      } = await openMatch()

      await buttonWithText(wrapper, 'COPY LINK').trigger('click')
      await flushPromises()

      expect(writeText).toHaveBeenCalledWith(window.location.href)
      expect(wrapper.text()).toContain('COPIED!')

      await vi.advanceTimersByTimeAsync(2000)

      expect(wrapper.text()).toContain('COPY LINK')
    })

    it('should stay quiet when the clipboard refuses', async () => {
      storeLobby()
      signInAs('host')
      vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'))

      const {
        wrapper,
      } = await openMatch()

      await buttonWithText(wrapper, 'COPY LINK').trigger('click')
      await flushPromises()

      expect(wrapper.text()).toContain('COPY LINK')
      expect(wrapper.find('.error-card').exists()).toBe(false)
    })

    it('should invite a visitor with no callsign to join', async () => {
      storeLobby()
      signInAs('guest')

      const {
        wrapper,
      } = await openMatch()

      expect(wrapper.text()).toContain('You have been invited to engage by Viper.')
      expect(readDocument(MATCH)?.phase).toBe('lobby')
    })

    it('should seat a visitor who enters a callsign, and remember it', async () => {
      storeLobby()
      signInAs('guest')

      const {
        wrapper,
      } = await openMatch()

      await wrapper.get('#joinCallsign').setValue(' Falcon ')
      await wrapper.get('form').trigger('submit')
      await flushPromises()

      expect(localStorage.getItem(NAME_KEY)).toBe('Falcon')
      expect(readDocument(MATCH)).toMatchObject({
        phase: 'playing',
        players: [
          HOST,
          GUEST,
        ],
      })
      expect(wrapper.text()).toContain('Viper is playing')
    })

    it('should seat a visitor with a remembered callsign at once', async () => {
      storeLobby()
      signInAs('guest')
      localStorage.setItem(NAME_KEY, 'Falcon')

      const {
        wrapper,
      } = await openMatch()

      expect(readDocument(MATCH)?.players).toEqual([
        HOST,
        GUEST,
      ])
      expect(wrapper.get('.turn-status').text()).toBe('Viper is playing')
    })

    it('should say why a visitor could not join', async () => {
      storeLobby()
      signInAs('guest')
      failTransactions(new Error('Network unavailable.'))

      const {
        wrapper,
      } = await openMatch()

      await wrapper.get('#joinCallsign').setValue('Falcon')
      await wrapper.get('form').trigger('submit')
      await flushPromises()

      expect(wrapper.get('.error-card').text()).toContain('Network unavailable.')
    })
  })

  describe('in play', () => {
    it('should turn away a visitor who has no seat', async () => {
      storePlaying(GUEST)
      signInAs('third')

      const {
        wrapper,
      } = await openMatch()

      expect(wrapper.text()).toContain('OPERATION IN PROGRESS')
    })

    it('should show the opponent, the board, the status and the hand from each side', async () => {
      storePlaying(GUEST)
      signInAs('host')

      const host = await openMatch()

      expect(host.wrapper.get('.opponent-name').text()).toBe('Falcon')
      expect(host.wrapper.findAll('.opponent-hand .back')).toHaveLength(7)
      expect(host.wrapper.findAll('.objective-lane')).toHaveLength(9)
      expect(host.wrapper.get('.turn-status').text()).toBe('Your turn')
      expect(host.wrapper.get('.deck-size').text()).toBe('Deck 46')
      expect(host.wrapper.get('.turn-number').text()).toBe('Turn 1')
      expect(host.wrapper.findAll('.hand-card')).toHaveLength(7)

      host.wrapper.unmount()
      signInAs('guest')

      const guest = await openMatch()

      expect(guest.wrapper.get('.opponent-name').text()).toBe('Viper')
      expect(guest.wrapper.get('.turn-status').text()).toBe('Viper is playing')
    })

    it('should show the hand sorted by country, then value', async () => {
      const game = dealtGame()

      game.hands[0] = [...game.hands[0]].reverse()
      storePlaying(GUEST, 0, 1, game)
      signInAs('host')

      const {
        wrapper,
      } = await openMatch()

      expect(wrapper.findAll('.hand-card').map((button) => button.attributes('aria-label'))).toEqual(
        sortHand(game.hands[0]).map(cardName),
      )
    })

    it('should select a card on a tap and put it back on a second tap', async () => {
      storePlaying(GUEST)
      signInAs('host')

      const {
        wrapper,
      } = await openMatch()
      const card = hostFirstPlay().card

      await handCard(wrapper, card).trigger('click')

      expect(handCard(wrapper, card).attributes('aria-pressed')).toBe('true')
      expect(handCard(wrapper, card).find('.state-selected').exists()).toBe(true)
      expect(lane(wrapper, 'A').attributes('disabled')).toBeUndefined()

      await handCard(wrapper, card).trigger('click')

      expect(handCard(wrapper, card).attributes('aria-pressed')).toBe('false')
      expect(lane(wrapper, 'A').attributes('disabled')).toBeDefined()
    })

    it('should let a card be selected off turn, with objectives that ignore taps', async () => {
      storePlaying(GUEST)
      signInAs('guest')

      const {
        wrapper,
      } = await openMatch()
      const [card] = dealtGame().hands[1]

      if (card === undefined) {
        throw new Error('The guest has no card')
      }

      await handCard(wrapper, card).trigger('click')
      await lane(wrapper, 'A').trigger('click')
      await flushPromises()

      expect(handCard(wrapper, card).attributes('aria-pressed')).toBe('true')
      expect(wrapper.findAll('.objective-lane:not([disabled])')).toHaveLength(0)
      expect(storedTurnCount()).toBe(1)
    })

    it('should leave claimed and full objectives out of play', async () => {
      storePlaying(GUEST, 0, 1, arrangedGame({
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
          'FRA-3',
          'FRA-5',
          'FRA-6',
          'FRA-7',
          'FRA-8',
          'FRA-9',
          'FRA-10',
        ],
        objectives: {
          0: {
            seat0: [
              'USA-1',
              'USA-2',
              'USA-3',
            ],
            seat1: [
              'FRA-1',
              'FRA-2',
              'FRA-4',
            ],
            claimedBy: 0,
          },
          1: {
            seat0: [
              'RUS-1',
              'RUS-2',
              'RUS-3',
            ],
          },
        },
      }))
      signInAs('host')

      const {
        wrapper,
      } = await openMatch()

      const [card] = cards('USA-7')

      if (card === undefined) {
        throw new Error('No card')
      }

      await handCard(wrapper, card).trigger('click')

      expect(lane(wrapper, 'A').attributes('disabled')).toBeDefined()
      expect(lane(wrapper, 'A').classes()).toContain('dimmed')
      expect(lane(wrapper, 'B').attributes('disabled')).toBeDefined()
      expect(lane(wrapper, 'C').attributes('disabled')).toBeUndefined()

      await lane(wrapper, 'A').trigger('click')
      await lane(wrapper, 'B').trigger('click')
      await flushPromises()

      expect(storedTurnCount()).toBe(1)
    })

    it('should play the selected card, then name it in the message line', async () => {
      storePlaying(GUEST)
      signInAs('host')

      const {
        wrapper,
      } = await openMatch()
      const play = hostFirstPlay()

      await handCard(wrapper, play.card).trigger('click')
      await lane(wrapper, 'A').trigger('click')
      await flushPromises()

      expect(readDocument(MATCH)).toMatchObject({
        turnIndex: 1,
        turnCount: 2,
        lastMove: {
          seat: 0,
          card: cardId(play.card),
          objective: 0,
        },
      })
      expect(wrapper.get('.move-message').text()).toBe(`You played ${cardName(play.card)} at A.`)
      expect(wrapper.get('.turn-status').text()).toBe('Falcon is playing')
      expect(wrapper.find('.state-selected').exists()).toBe(false)
    })

    it('should lock the hand while the move is committing', async () => {
      storePlaying(GUEST)
      signInAs('host')

      const {
        wrapper,
      } = await openMatch()
      const play = hostFirstPlay()

      holdAcknowledgements()
      await handCard(wrapper, play.card).trigger('click')
      await lane(wrapper, 'A').trigger('click')
      await flushPromises()

      // The write itself lands at once, so the board is already off turn here; the hand shows the lock
      expect(wrapper.findAll('.hand-card:not([disabled])')).toHaveLength(0)

      releaseAcknowledgements()
      await flushPromises()

      expect(wrapper.findAll('.hand-card:not([disabled])')).toHaveLength(7)
    })

    it('should say why the card could not be played', async () => {
      storePlaying(GUEST)
      signInAs('host')

      const {
        wrapper,
      } = await openMatch()

      failTransactions(new Error('Network unavailable.'))
      await handCard(wrapper, hostFirstPlay().card).trigger('click')
      await lane(wrapper, 'A').trigger('click')
      await flushPromises()

      expect(wrapper.get('.error-card').text()).toContain('Network unavailable.')
    })

    it('should outline the opponent\'s last card and name their move', async () => {
      storePlaying(GUEST, 1, 2, afterHostPlay())
      signInAs('guest')

      const {
        wrapper,
      } = await openMatch()
      const card = hostFirstPlay().card

      expect(wrapper.text()).toContain('Your turn')
      expect(wrapper.findAll('.state-last')).toHaveLength(1)
      expect(wrapper.get('.state-last').attributes('aria-label')).toBe(cardName(card))
      expect(wrapper.get('.move-message').text()).toBe(`Viper played ${cardName(card)} at A.`)
    })

    it('should show the opponent\'s move when it arrives', async () => {
      storePlaying(GUEST)
      signInAs('guest')

      const {
        wrapper,
      } = await openMatch()

      expect(wrapper.get('.turn-status').text()).toBe('Viper is playing')

      storePlaying(GUEST, 1, 2, afterHostPlay())
      await flushPromises()

      expect(wrapper.get('.turn-status').text()).toBe('Your turn')
      expect(wrapper.get('.turn-number').text()).toBe('Turn 2')
      expect(wrapper.get('.state-last').attributes('aria-label')).toBe(cardName(hostFirstPlay().card))
      expect(wrapper.get('.move-message').text()).toBe(`Viper played ${cardName(hostFirstPlay().card)} at A.`)
    })

    it('should not outline the player\'s own last card', async () => {
      storePlaying(GUEST, 1, 2, afterHostPlay())
      signInAs('host')

      const {
        wrapper,
      } = await openMatch()

      expect(wrapper.find('.state-last').exists()).toBe(false)
    })

    it('should name the objectives a move took', async () => {
      const game = afterHostPlay()

      if (game.lastMove !== null) {
        game.lastMove.claimed = [
          0,
          3,
        ]
      }

      storePlaying(GUEST, 1, 2, game)
      signInAs('guest')

      const {
        wrapper,
      } = await openMatch()

      expect(wrapper.get('.move-message').text()).toBe(`Viper played ${cardName(hostFirstPlay().card)} at A and took A and D.`)
    })
  })

  describe('automatic pass', () => {
    it('should pass for a player with no legal play after a pause', async () => {
      storePlaying(GUEST, 0, 1, hostCannotPlay())
      signInAs('host')

      const {
        wrapper,
      } = await openMatch()

      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS - 1)

      expect(storedTurnCount()).toBe(1)

      await vi.advanceTimersByTimeAsync(1)
      await flushPromises()

      expect(readDocument(MATCH)).toMatchObject({
        turnIndex: 1,
        turnCount: 2,
        lastMove: {
          seat: 0,
          passed: true,
        },
      })
      expect(wrapper.get('.move-message').text()).toBe('You had no legal play, so your turn passed.')
      expect(wrapper.get('.move-message').classes()).toContain('passed')
      expect(wrapper.find('.state-last').exists()).toBe(false)
    })

    it('should leave the pass to the player whose turn it is', async () => {
      storePlaying(GUEST, 0, 1, hostCannotPlay())
      signInAs('guest')

      await openMatch()
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS)
      await flushPromises()

      expect(storedTurnCount()).toBe(1)
    })

    it('should tell the opponent their turn was passed', async () => {
      storePlaying(GUEST, 1, 2, takeTurn(hostCannotPlay(), 0, {
        kind: 'pass',
      }).game)
      signInAs('guest')

      const {
        wrapper,
      } = await openMatch()

      expect(wrapper.get('.move-message').text()).toBe('Viper had no legal play, so their turn passed.')
    })

    it('should not pass once the screen is gone', async () => {
      storePlaying(GUEST, 0, 1, hostCannotPlay())
      signInAs('host')

      const app = await openMatch()

      app.wrapper.unmount()
      mounted = null
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS)
      await flushPromises()

      expect(storedTurnCount()).toBe(1)
    })
  })

  describe('bots', () => {
    it('should mark the bot opponent', async () => {
      storePlaying(BOT)
      signInAs('host')

      const {
        wrapper,
      } = await openMatch()

      expect(wrapper.get('.bot-badge').text()).toBe('Bot')
    })

    it('should play the bot strategy\'s move after a pause', async () => {
      storePlaying(BOT, 1, 2, afterHostPlay())
      signInAs('host')

      const {
        wrapper,
      } = await openMatch()

      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS - 1)

      expect(storedTurnCount()).toBe(2)

      await vi.advanceTimersByTimeAsync(1)
      await flushPromises()

      const move = chooseBotMove(botView(afterHostPlay(), 1))

      if (move.kind !== 'play') {
        throw new Error('The bot should have a play')
      }

      expect(readDocument(MATCH)).toMatchObject({
        turnIndex: 0,
        turnCount: 3,
        lastMove: {
          seat: 1,
          card: cardId(move.card),
          objective: move.objective,
        },
      })
      expect(wrapper.get('.move-message').text()).toContain(`Frontline Bot played ${cardName(move.card)} at `)
      expect(wrapper.text()).toContain('Your turn')
    })

    it('should play a bot turn found on arrival', async () => {
      storePlaying(BOT, 1, 2)
      signInAs('host')

      await openMatch()
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS)
      await flushPromises()

      expect(storedTurnCount()).toBe(3)
    })

    it('should leave the bot to the first seat, not a visitor', async () => {
      storePlaying(BOT, 1, 2)
      signInAs('third')

      await openMatch()
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS)
      await flushPromises()

      expect(storedTurnCount()).toBe(2)
    })

    it('should not play the bot turn once the screen is gone', async () => {
      storePlaying(BOT, 1, 2)
      signInAs('host')

      const app = await openMatch()

      app.wrapper.unmount()
      mounted = null
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS)
      await flushPromises()

      expect(storedTurnCount()).toBe(2)
    })

    it('should say why the bot turn failed', async () => {
      storePlaying(BOT, 1, 2)
      signInAs('host')

      const {
        wrapper,
      } = await openMatch()

      failTransactions(new Error('Network unavailable.'))
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS)
      await flushPromises()

      expect(wrapper.get('.error-card').text()).toContain('Network unavailable.')
    })

    it('should still play the bot when its turn comes back before its last move is acknowledged', async () => {
      storePlaying(BOT, 1, 2, afterHostPlay())
      signInAs('host')

      const {
        wrapper,
      } = await openMatch()

      // The bot's move lands and the player answers before the server acknowledges it
      holdAcknowledgements()
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS)
      await flushPromises()

      expect(storedTurnCount()).toBe(3)

      const card = wrapper.findAll('.hand-card')[0]

      if (card === undefined) {
        throw new Error('The host has no card')
      }

      await card.trigger('click')
      await wrapper.get('.objective-lane:not([disabled])').trigger('click')
      await flushPromises()

      expect(storedTurnCount()).toBe(4)

      releaseAcknowledgements()
      await flushPromises()
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS)
      await flushPromises()

      expect(storedTurnCount()).toBe(5)
    })
  })

  describe('end screen', () => {
    it('should show the winner and a breakthrough over the final board', async () => {
      storeFinished('host', arrangedGame({
        hand0: [
          'USA-1',
          'USA-2',
          'USA-3',
          'USA-4',
          'USA-5',
          'USA-6',
          'USA-7',
        ],
        hand1: [
          'FRA-1',
          'FRA-2',
          'FRA-3',
          'FRA-4',
          'FRA-5',
          'FRA-6',
          'FRA-7',
        ],
        objectives: {
          1: {
            claimedBy: 0,
          },
          2: {
            claimedBy: 0,
          },
          3: {
            claimedBy: 0,
          },
        },
      }))
      signInAs('host')

      const {
        wrapper,
      } = await openMatch()

      expect(wrapper.get('.end-title').text()).toBe('You won')
      expect(wrapper.get('.victory-line').text()).toBe('Breakthrough: B, C and D in a row')
      expect(wrapper.findAll('.objective-lane')).toHaveLength(9)
      expect(wrapper.find('.status-line').exists()).toBe(false)
      expect(wrapper.findAll('.hand-card:not([disabled])')).toHaveLength(0)
      expect(wrapper.text()).not.toContain('Rematch')
    })

    it('should show the opponent as winner of an envelopment', async () => {
      storeFinished('guest', arrangedGame({
        hand0: [
          'USA-1',
          'USA-2',
          'USA-3',
          'USA-4',
          'USA-5',
          'USA-6',
          'USA-7',
        ],
        hand1: [
          'FRA-1',
          'FRA-2',
          'FRA-3',
          'FRA-4',
          'FRA-5',
          'FRA-6',
          'FRA-7',
        ],
        objectives: {
          0: {
            claimedBy: 1,
          },
          2: {
            claimedBy: 1,
          },
          4: {
            claimedBy: 1,
          },
          6: {
            claimedBy: 1,
          },
          7: {
            claimedBy: 1,
          },
        },
      }))
      signInAs('host')

      const {
        wrapper,
      } = await openMatch()

      expect(wrapper.get('.end-title').text()).toBe('Falcon won')
      expect(wrapper.get('.victory-line').text()).toBe('Envelopment: A, C, E, G and H')
      expect(lane(wrapper, 'C').attributes('aria-label')).toContain('held by Falcon')
    })

    it('should go back to the lobby', async () => {
      storeFinished('host', arrangedGame({
        hand0: [
          'USA-1',
          'USA-2',
          'USA-3',
          'USA-4',
          'USA-5',
          'USA-6',
          'USA-7',
        ],
        hand1: [
          'FRA-1',
          'FRA-2',
          'FRA-3',
          'FRA-4',
          'FRA-5',
          'FRA-6',
          'FRA-7',
        ],
        objectives: {
          0: {
            claimedBy: 0,
          },
          1: {
            claimedBy: 0,
          },
          2: {
            claimedBy: 0,
          },
        },
      }))
      signInAs('host')

      const app = await openMatch()

      await buttonWithText(app.wrapper, 'Back to lobby').trigger('click')
      await flushPromises()

      expect(app.router.currentRoute.value.name).toBe('lobby')
    })
  })
})
