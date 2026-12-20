import {flushPromises, mount} from '@vue/test-utils'
import type {DOMWrapper, VueWrapper} from '@vue/test-utils'
import {createMemoryHistory, createRouter} from 'vue-router'
import type {Router} from 'vue-router'
import App from '@/app.vue'
import appRouter from '@/router'

/** The app mounted at a route, with the router it navigates through. */
export interface MountedApp {
  wrapper: VueWrapper
  router: Router
}

/**
 * Mounts the whole app at a path, on a fresh in-memory router with the app's routes.
 * @param path - Route to start at, such as `/match/ACEF`
 * @param settle - Whether to wait for pending work (sign-in, first snapshots) before returning
 * @returns The mounted app and its router
 */
export async function mountApp(path: string, settle = true): Promise<MountedApp> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: appRouter.options.routes,
  })

  await router.push(path)
  await router.isReady()

  const wrapper = mount(App, {
    global: {
      plugins: [router],
    },
  })

  if (settle) {
    await flushPromises()
  }

  return {
    wrapper: wrapper,
    router: router,
  }
}

/**
 * Finds the button whose text contains a label.
 * @param wrapper - Mounted app
 * @param label - Text the button shows
 * @returns The button
 */
export function buttonWithText(wrapper: VueWrapper, label: string): DOMWrapper<HTMLButtonElement> {
  const button = wrapper.findAll('button').find((candidate) => candidate.text().includes(label))

  if (button === undefined) {
    throw new Error(`No button shows "${label}".`)
  }

  return button
}
