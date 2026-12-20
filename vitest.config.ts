import {fileURLToPath, URL} from 'node:url'
import {defineConfig, mergeConfig} from 'vitest/config'
import viteConfig from './vite.config.ts'

// Tests run in Node with happy-dom standing in for the browser, so they can mount Vue components
export default mergeConfig(viteConfig, defineConfig({
  resolve: {
    alias: {
      // Test helpers, which have no counterpart under src/
      '@tests': fileURLToPath(new URL('./tests', import.meta.url)),
    },
  },
  test: {
    environment: 'happy-dom',
    include: ['tests/**/*.test.ts'],
    // Replaces the Firebase SDK with an in-memory fake for every test file
    setupFiles: ['tests/support/setup.ts'],
    coverage: {
      provider: 'v8',
      include: [
        'src/**/*.ts',
        'src/**/*.vue',
      ],
      reporter: [
        'text',
        'html',
      ],
      reportsDirectory: 'coverage',
    },
  },
}))
