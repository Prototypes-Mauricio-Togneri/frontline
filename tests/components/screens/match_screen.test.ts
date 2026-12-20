import {flushPromises} from '@vue/test-utils'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {failListeners,
  failTransactions,
  holdAcknowledgements,
  readDocument,
  releaseAcknowledgements,
  signInAs,
  writeDocument} from '@tests/support/fake_firebase'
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
  })
}

/**
 * Stores a match in play.
 * @param opponent - Player in the second seat
 * @param turnIndex - Seat to play
 * @param turnCount - Turn number
 */
function storePlaying(opponent: typeof GUEST, turnIndex: 0 | 1 = 0, turnCount = 1): void {
  writeDocument(MATCH, {
    phase: 'playing',
    players: [
      HOST,
      opponent,
    ],
    turnIndex: turnIndex,
    turnCount: turnCount,
    winner: null,
  })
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

      expect(mounted.wrapper.text()).toContain('YOUR TURN')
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
      expect(wrapper.text()).toContain('OPPONENT TURN')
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
      expect(wrapper.get('.my-seat').text()).toContain('Falcon')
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

    it('should show whose turn it is from each side', async () => {
      storePlaying(GUEST)
      signInAs('host')

      const host = await openMatch()

      expect(host.wrapper.text()).toContain('YOUR TURN')
      expect(host.wrapper.get('.my-seat').text()).toContain('YOU // SEAT 1')
      expect(host.wrapper.get('.opponent-seat').text()).toContain('Falcon')
      expect(host.wrapper.get('.turn-counter').text()).toBe('TURN 1')

      host.wrapper.unmount()
      signInAs('guest')

      const guest = await openMatch()

      expect(guest.wrapper.text()).toContain('Viper is playing...')
      expect(guest.wrapper.get('.my-seat').text()).toContain('YOU // SEAT 2')
      expect(buttonWithText(guest.wrapper, 'WAITING FOR OPPONENT...').attributes('disabled')).toBeDefined()
    })

    it('should pass the turn to the opponent', async () => {
      storePlaying(GUEST)
      signInAs('host')

      const {
        wrapper,
      } = await openMatch()

      await buttonWithText(wrapper, 'PASS TURN').trigger('click')
      await flushPromises()

      expect(readDocument(MATCH)).toMatchObject({
        turnIndex: 1,
        turnCount: 2,
      })
      expect(wrapper.text()).toContain('OPPONENT TURN')
      expect(wrapper.get('.turn-counter').text()).toBe('TURN 2')
    })

    it('should lock the pass button while the pass is committing', async () => {
      storePlaying(GUEST)
      signInAs('host')

      const {
        wrapper,
      } = await openMatch()

      holdAcknowledgements()
      await buttonWithText(wrapper, 'PASS TURN').trigger('click')

      expect(buttonWithText(wrapper, 'COMMITTING...').attributes('disabled')).toBeDefined()

      releaseAcknowledgements()
      await flushPromises()
    })

    it('should say why the turn could not be passed', async () => {
      storePlaying(GUEST)
      signInAs('host')

      const {
        wrapper,
      } = await openMatch()

      failTransactions(new Error('Network unavailable.'))
      await buttonWithText(wrapper, 'PASS TURN').trigger('click')
      await flushPromises()

      expect(wrapper.get('.error-card').text()).toContain('Network unavailable.')
    })

    it('should show the opponent move', async () => {
      storePlaying(GUEST)
      signInAs('guest')

      const {
        wrapper,
      } = await openMatch()

      storePlaying(GUEST, 1, 2)
      await flushPromises()

      expect(wrapper.text()).toContain('YOUR TURN')
    })
  })

  describe('bots', () => {
    it('should mark the bot opponent', async () => {
      storePlaying(BOT)
      signInAs('host')

      const {
        wrapper,
      } = await openMatch()

      expect(wrapper.get('.bot-badge').text()).toBe('AI BOT')
    })

    it('should play the bot turn after a pause', async () => {
      storePlaying(BOT)
      signInAs('host')

      const {
        wrapper,
      } = await openMatch()

      await buttonWithText(wrapper, 'PASS TURN').trigger('click')
      await flushPromises()
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS - 1)

      expect(storedTurnCount()).toBe(2)

      await vi.advanceTimersByTimeAsync(1)
      await flushPromises()

      expect(readDocument(MATCH)).toMatchObject({
        turnIndex: 0,
        turnCount: 3,
      })
      expect(wrapper.text()).toContain('YOUR TURN')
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
      storePlaying(BOT, 1, 2)
      signInAs('host')

      const {
        wrapper,
      } = await openMatch()

      // The bot's move lands and the player answers before the server acknowledges it
      holdAcknowledgements()
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS)
      await flushPromises()

      expect(storedTurnCount()).toBe(3)

      await buttonWithText(wrapper, 'PASS TURN').trigger('click')
      await flushPromises()

      expect(storedTurnCount()).toBe(4)

      releaseAcknowledgements()
      await flushPromises()
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS)
      await flushPromises()

      expect(storedTurnCount()).toBe(5)
    })
  })
})
