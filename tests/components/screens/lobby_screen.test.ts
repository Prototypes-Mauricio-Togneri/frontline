import {flushPromises} from '@vue/test-utils'
import {afterEach, describe, expect, it} from 'vitest'
import {failTransactions, holdAcknowledgements, readDocument, signInAs} from '@tests/support/fake_firebase'
import {buttonWithText, mountApp} from '@tests/support/mount_app'
import type {MountedApp} from '@tests/support/mount_app'

const NAME_KEY = 'frontline.player-name'

let mounted: MountedApp | null = null

/**
 * Mounts the app on the lobby, to be unmounted after the test.
 * @returns The mounted app
 */
async function openLobby(): Promise<MountedApp> {
  mounted = await mountApp('/')

  return mounted
}

/**
 * Reads the match code from the route the app is on.
 * @param app - Mounted app
 * @returns The code in the current route
 */
function routeCode(app: MountedApp): string {
  return String(app.router.currentRoute.value.params.code)
}

describe('lobby_screen', () => {
  afterEach(() => {
    mounted?.wrapper.unmount()
    mounted = null
  })

  it('should fill in the remembered callsign', async () => {
    localStorage.setItem(NAME_KEY, '  Viper  ')

    const {
      wrapper,
    } = await openLobby()

    expect(wrapper.get<HTMLInputElement>('#callsign').element.value).toBe('Viper')
  })

  it('should create a lobby, remember the callsign and open the match', async () => {
    signInAs('host')

    const app = await openLobby()

    await app.wrapper.get('#callsign').setValue(' Viper ')
    await app.wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(localStorage.getItem(NAME_KEY)).toBe('Viper')
    expect(app.router.currentRoute.value.name).toBe('match')
    expect(readDocument(`matches/${routeCode(app)}`)).toMatchObject({
      phase: 'lobby',
      players: [
        {
          uid: 'host',
          name: 'Viper',
          bot: false,
        },
      ],
    })
  })

  it('should call a player who gave no callsign Operative', async () => {
    const app = await openLobby()

    await app.wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(localStorage.getItem(NAME_KEY)).toBe('Operative')
    expect(readDocument(`matches/${routeCode(app)}`)?.players).toMatchObject([
      {
        name: 'Operative',
      },
    ])
  })

  it('should start a match against a bot', async () => {
    signInAs('host')

    const app = await openLobby()

    await app.wrapper.get('#callsign').setValue('Viper')
    await buttonWithText(app.wrapper, 'PLAY WITH BOTS').trigger('click')
    await flushPromises()

    expect(app.router.currentRoute.value.name).toBe('match')
    expect(readDocument(`matches/${routeCode(app)}`)).toMatchObject({
      phase: 'playing',
      players: [
        {
          uid: 'host',
          name: 'Viper',
          bot: false,
        },
        {
          name: 'Frontline Bot',
          bot: true,
        },
      ],
    })
  })

  it('should lock the form while connecting', async () => {
    holdAcknowledgements()

    const {
      wrapper,
    } = await openLobby()

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('CONNECTING...')
    expect(wrapper.get('#callsign').attributes('disabled')).toBeDefined()
    expect(buttonWithText(wrapper, 'PLAY WITH BOTS').attributes('disabled')).toBeDefined()
  })

  it('should show why a match could not be created and allow another try', async () => {
    failTransactions(new Error('Network unavailable.'))

    const app = await openLobby()

    await app.wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(app.wrapper.get('.error-banner').text()).toBe('Network unavailable.')
    expect(app.router.currentRoute.value.name).toBe('lobby')
    expect(buttonWithText(app.wrapper, 'CREATE MATCH').attributes('disabled')).toBeUndefined()
  })

  it('should show why a bot match could not be created', async () => {
    failTransactions(new Error('Network unavailable.'))

    const {
      wrapper,
    } = await openLobby()

    await buttonWithText(wrapper, 'PLAY WITH BOTS').trigger('click')
    await flushPromises()

    expect(wrapper.get('.error-banner').text()).toBe('Network unavailable.')
  })
})
