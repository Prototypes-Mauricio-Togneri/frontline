## Project

Frontline (Vite + Vue 3, TypeScript, Composition API with `<script setup>`, Vitest with Vue Test Utils and happy-dom, ESLint + @stylistic + type-aware typescript-eslint via @vue/eslint-config-typescript).

`src/` is layered, and the layers only ever talk downwards:

- `components/screens/` — the routed screens. `lobby_screen.vue` sets operative callsigns and creates matches (PvP or vs Bot); `match_screen.vue` joins a match opened by its link (`/match/:code`), displays active seats and turn status, coordinates passing turns, and triggers bot moves.
- `game/` — the game domain, as pure TypeScript functions and types. `types.ts` holds the seat, phase, session and game state types; `cards.ts` the countries, units, deck and shuffle; `formations.ts` how three cards rank and compare; `claims.ts` the claim proof and the win check; `rules.ts` the deal and the turn; `bot_strategy.ts` the bot's public view and its choice of move.
- `match/` — Firestore, as plain classes and functions. `match_client.ts` is one player's connection to one match; `match_state.ts` holds the stored shapes and validates them; `bots.ts` tells when it is a bot's turn, which `match_screen.vue` plays; `codes.ts` generates and validates match codes; `firebase.ts` initialises the app, anonymous auth, and Firestore.
- `assets/styles.css` — the global design tokens (tactical palette, font families, radii, transitions) and reset. Everything else is a scoped component style.
- `main.ts` creates the root `app.vue`, installs `router.ts`, and mounts.

## Layering

- **Architecture**: The layers run `components` → `match` → `game`. Nothing under `src/game/` may import Vue, Firebase, or browser APIs — the domain logic is strictly pure and framework-free. Nothing under `src/match/` may import Vue. A screen is what joins the UI to the match client and game domain.
- **State**: Authoritative game state is stored in Firestore (`matches/{code}`). Local component state uses Vue 3 Composition API primitives (`ref`, `computed`). Callsigns are persisted in `localStorage` under `frontline.player-name`.

## Reference Docs

- `docs/game.md` — match authority, rules of play, lifecycle, and bots. Read before editing `src/match/` or `src/game/`.
- `docs/specs.md` — the full rulebook the game is being built towards (Battle Line rules, screens, bot strategy); `docs/game.md` describes only what is built so far. Read before adding rules of play.
- `docs/future.md` — ideas for later versions; none is planned or implemented.
- `docs/typescript.md` — style, naming, imports, comment conventions. Read when editing TypeScript files.

## Workflow

- **After completing code changes**: Run `npm run lint:fix` and fix remaining errors, run `npm test` and fix any failures, run `npm run build` (typechecks first) and fix any failures, then run `/delta-review` before responding. `npm run verify` runs the same lint (without fixing), the tests and the build, and changes no tracked file (`npm run check` is the fix-then-test-then-build shortcut).
- **Tests**: Vitest, in `tests/`, mirroring `src/` (`tests/<path>/<file>.test.ts` for `src/<path>/<file>`); shared helpers live in `tests/support/`, imported through the `@tests` alias. Tests run in Node with happy-dom standing in for the browser. `tests/support/setup.ts` replaces `firebase/app`, `firebase/auth` and `firebase/firestore` in every test file with the in-memory fake in `tests/support/fake_firebase.ts` (documents, transactions that retry on a changed read, snapshots from cache or server, anonymous sign-in, plus controls to fail or hold back writes), so tests never reach the network. Screens are tested by mounting the whole app at a route (`mountApp` in `tests/support/mount_app.ts`), then `flushPromises`; bot pauses use `vi.useFakeTimers` faking only `setTimeout` and `clearTimeout`. Fix a bug by first writing a test that fails because of it. `npm run test:watch` reruns on save; `npm run test:coverage` writes a report to `coverage/` (git-ignored). Firestore security rules are not tested. Do not weaken `strict` or `noUncheckedIndexedAccess`, and do not add `any` to silence an error.
- **Doc Maintenance**: After changes, check if `AGENTS.md`, `docs/game.md`, and `docs/typescript.md` need updating. A rule that changes, or a new one, goes in the file that already holds its section: workflow, layering, tooling and deployment in `AGENTS.md`, match and rules in `docs/game.md`, code conventions in `docs/typescript.md`.

## Tooling

- **TypeScript projects**: `tsconfig.json` only references `tsconfig.app.json` (browser, `src/`, extends `@vue/tsconfig/tsconfig.dom.json`), `tsconfig.node.json` (`vite.config.ts` and `vitest.config.ts`, extends `@tsconfig/node24`) and `tsconfig.vitest.json` (`tests/` with the `src/` files they import, extends `tsconfig.app.json`). An option the bases don't already cover must be set in the app and node configs (the vitest config inherits the app's).
- **Fonts**: Fonts come from Google Fonts (`Space Grotesk`, `Plus Jakarta Sans`, `Chivo Mono`), served by its CDN via a `<link>` in `index.html`. No font packages in `package.json` and no font files in the repo.
- **Images**: Import assets from `src/assets/` so Vite fingerprints them; nothing goes in `public/`.

## Deployment

- **Build output**: `npm run build` writes into `dist`, the directory Firebase Hosting serves, and empties it first. Routing is history mode, which relies on the catch-all rewrite in `firebase.json`, and on the `headers` block beside it: the entry document is served `no-cache` so that a returning visitor does not ask for hashed assets the last deploy removed and get the catch-all's HTML back with a 200, while `/assets/**` is `immutable` because those names are content-hashed. `npm run deploy` runs `scripts/deploy.sh`, which runs `npm run verify` first (stopping on any lint, test or build failure) and passes `--only hosting` (never touching Firestore).
- **Firebase**: The web config lives in `src/match/firebase.ts` and is public by design — it is a set of identifiers, not a secret, and security rules are the boundary. The project needs both Firestore created *and* the Anonymous sign-in provider enabled; without the second, every write fails with `auth/configuration-not-found`.
