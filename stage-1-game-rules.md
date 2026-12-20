# Stage 1 — Game rules

Tick a box when the step is implemented and verified.
Stage 1 of 3, before stage-2-bot-strategy.md

## Goal and scope

The whole plan makes Frontline playable as `docs/specs.md` describes its first version (60 unit cards, 9 objectives, automatic claiming, one game per match, a simple bot), in three stages: the game rules, the bot strategy, then wiring both into the stored match and the match screen.

This stage builds the rules of play as pure TypeScript under `src/game/`, with unit tests:

- cards, countries and units; shuffling and dealing;
- formations and how two formations compare;
- the claim proof for an objective, and the win check (breakthrough, envelopment);
- the legal plays of a player, and applying one turn: play or pass, claim, win check, draw.

When it is done, nothing outside `src/game/` uses the new code yet, and the app behaves exactly as today.

## Out of scope

- The bot's strategy (stage 2).
- Storing the game in Firestore, the security rules, the match screen, the deploy script (stage 3).
- Tactics cards, conceding, timeouts: the spec defers or excludes them.
- Changing the existing turn bookkeeping (`GameSessionState`, `createInitialSessionState`, `advanceTurn`): it stays as is and stage 3 uses it next to the new game state.

## Decisions

1. **Three stages.** The work splits into ordered chunks that each leave the app working: the rules (pure, unused), the bot (pure, unused), then the wiring. The wiring cannot be split further, because the stored match and the screen must change together.
2. **The game logic stays pure.** No Vue, Firebase or browser APIs under `src/game/` (project layering rule in `AGENTS.md`). Shuffling takes the random number source as a parameter, so tests are repeatable and stage 3 passes `Math.random`.
3. **Claim proofs use public information only.** The proof takes the objectives and whether the opponent is out of cards (from the opponent's hand size and the deck size), never the hidden hands. Reason: the spec's "cards not on the table" is all 60 cards minus those on the table, which needs no hidden information, and the stage 2 bot must run the same proof without seeing the opponent's hand.
4. **The domain names players by seat (0 or 1).** Turning a seat into a player id stays in the match layer, which already stores `winner` as a player id string.
5. **How a game was won is not stored.** It is recomputed from the claimed objectives, breakthrough first, as the spec says the end screen names the breakthrough when one turn brings both.
6. **Ties need the completion order.** Each objective records which seat completed its formation first, because the order of play is not otherwise kept and the spec's tie rule depends on it.
7. **The deck's top card is its first element, and hands are kept sorted** (country table order, then value) after the deal and after every draw, so every screen shows the spec's hand order.
8. **Keep the brute-force claim proof** (go/no-go, 2026-12-20). The worst case measured about 23 ms for 9 proofs, well under the 100 ms limit, so the faster search is not needed before stage 2.

## Facts checked in the code

Read on 2026-12-20.

- `src/game/rules.ts` holds `REQUIRED_PLAYERS = 2`, `STARTING_SEAT = 0`, `nextSeat`, `createInitialSessionState` and `advanceTurn`. `src/game/types.ts` holds `PlayerSeat = 0 | 1`, `SessionPhase` and `GameSessionState {turnIndex, turnCount, phase, winner: string | null}`.
- Nothing in `src/` knows about cards, objectives or formations yet.
- `tests/game/rules.test.ts` (70 lines) tests the existing rules. Tests import `describe`, `it`, `expect` from `vitest`, and test names read "should …".
- Conventions in `docs/typescript.md`: no semicolons, no object shorthand, braces on every block, `snake_case` file names, `@/` imports only, JSDoc on every function, `strict` and `noUncheckedIndexedAccess` (handle `undefined` with `??`, never `!`), `import type` for types.
- Unverified: how long the worst-case claim proof takes by brute force (an empty opponent side needs 3 cards from up to 57, which is 29,260 combinations per objective). Phase 3 measures it.
- Measured on 2026-12-20 (Phase 3, Node 24 in this codespace, mean of 10 runs after 3 warm-ups): 9 claim proofs against an empty opponent side with 57 cards off the table take about 23 ms; 9 proofs with 33 cards off the table (every seat-0 side complete) take about 4 ms. Both are under the 100 ms go/no-go limit.

## Phase 1 — Cards and the deal

When done, a fresh game can be dealt from a random source.

- [x] **Cards module.** New `src/game/cards.ts`: the country code type (`USA`, `RUS`, `CHN`, `PRK`, `GBR`, `FRA`); the country table in the spec's order with name, code and colour; unit names by value (1 Infantry … 10 Bomber); `Card {country, value}`; `cardId` (`"GBR-6"`) and `parseCardId` (returns `null` for anything else); `cardName` (`"UK Tank (6)"`); `createFullDeck` (60 cards); `sortHand` (country table order, then value); `shuffle(cards, random)` (Fisher–Yates on a copy). Checked by new `tests/game/cards.test.ts`.
- [x] **Game types.** In `src/game/types.ts`: `ObjectiveState {sides: [Card[], Card[]], claimedBy: PlayerSeat | null, firstComplete: PlayerSeat | null}`; `LastMove {seat, card: Card | null, objective: number | null, claimed: number[], passed: boolean}`; `GameState {hands: [Card[], Card[]], deck: Card[], objectives: ObjectiveState[], lastMove: LastMove | null}`; `Move`, either a play `{card, objective}` or a pass. In `src/game/rules.ts`: `OBJECTIVE_COUNT = 9`, `SLOTS_PER_SIDE = 3`, `HAND_SIZE = 7`. Checked by `npm run build`.
- [x] **Deal.** `createGame(random)` in `src/game/rules.ts`: shuffle the 60 cards, deal 7 to each seat, sort both hands, leave 46 in the deck, 9 empty unclaimed objectives, no last move. Tests in `tests/game/rules.test.ts`: 60 distinct cards in total, sizes 7/7/46, hands sorted, the same random source gives the same deal.
- [x] **Verify.** `npx vitest run tests/game`, `npm run lint`, `npm run build` all pass.

## Phase 2 — Formations

When done, any three cards can be ranked, and the best formation a side can still reach is known.

- [x] **Formations module.** New `src/game/formations.ts`: ranks from strongest to weakest wedge, phalanx, battalion, skirmish, host; `evaluateFormation(cards)` for exactly 3 cards, returning rank and total ("consecutive" never wraps: 9, 10, 1 is not a run); `compareFormations(a, b)` (positive when `a` is stronger, by rank then total; 0 when equal); `bestCompletion(sideCards, pool)`, the strongest formation the side's cards can reach with `3 − n` cards from `pool`, or `null` when the pool holds too few cards. Brute force over combinations.
- [x] **Formation tests.** New `tests/game/formations.test.ts`: each example row of the spec's formation table; 9, 10, 1 is a host; same rank, higher total wins; equal rank and total compare as 0; `bestCompletion` from 0, 1, 2 and 3 cards; `null` when the pool is too small.
- [x] **Verify.** `npx vitest run tests/game`, `npm run lint`, `npm run build` all pass.

## Phase 3 — Claims and winning

When done, the app can tell which objectives a player has proven, and whether someone has won.

- [x] **Claim proof.** New `src/game/claims.ts`: `cardsOffTable(objectives)` (all 60 cards minus every card on any side, so it includes both hands and the deck); `isOutOfCards(handSize, deckSize)`; `canClaim(objectives, index, seat, opponentOutOfCards)`. It is false when the objective is claimed or the seat's side is not complete. If the opponent's side is complete, compare the two; a tie goes to the seat in `firstComplete`. If the opponent is out of cards, the claim holds. Otherwise take the opponent's `bestCompletion` from `cardsOffTable`: the claim holds when that is `null` or at most ties.
- [x] **Win check.** `findVictory(objectives, seat)`: a breakthrough (the first 3 adjacent objectives the seat holds; A and I are not adjacent), else an envelopment (all objectives held, when 5 or more), else `null`.
- [x] **Claim tests.** New `tests/game/claims.test.ts`: both sides complete, stronger wins; equal, the first to complete wins; an incomplete opponent who could still win blocks the claim; one who could at most tie does not; a card in the claimer's own hand still counts as one the opponent might get; a USA 8-9-10 wedge claims against an empty side (another 8-9-10 wedge only ties); an opponent out of cards loses to any complete formation; a claimed objective cannot be claimed again; breakthrough, envelopment, both (breakthrough named), none.
- [x] **Measure the proof's speed.** A throwaway script in the scratchpad (not committed) times `canClaim` on all 9 objectives with every opponent side empty. Record the result under Facts checked in the code. See the go/no-go point.
- [x] **Verify.** `npx vitest run tests/game`, `npm run lint`, `npm run build` all pass.

## Phase 4 — Taking a turn

When done, a whole game can be played through pure functions.

- [x] **Legal plays.** `legalPlays(game, seat)` in `src/game/rules.ts`: every card in the seat's hand on every unclaimed objective with an empty slot on the seat's side.
- [x] **One turn.** `takeTurn(game, seat, move)` in `src/game/rules.ts`, returning `{game, claimed, victory}` and leaving its input untouched. It throws an `Error` for a card not in hand, a claimed or full objective, or a pass while a legal play exists. A play puts the card in the next empty slot and, when the side becomes complete and `firstComplete` is empty, records the seat. Then it claims every objective `canClaim` allows for the seat (the opponent counts as out of cards from their hand size and the deck size at that moment), then checks for a win. It draws one card only when there is no win, the move was a play and the deck is not empty, and keeps the hand sorted. It sets `lastMove`, including the claimed objectives and whether it was a pass.
- [x] **Turn tests.** In `tests/game/rules.test.ts`: a card goes to the next slot; completion order is recorded once; several objectives are claimed in one turn; a pass still claims and does not draw; an empty deck means no draw and play goes on; a win stops the draw; each illegal move throws; the input state is not changed; the hand stays sorted after a draw.
- [x] **Docs.** `docs/game.md`, Rules of play: describe the new cards, formations, claims and turn functions as built but not yet used by the match. `AGENTS.md`: the `game/` line lists `cards.ts`, `formations.ts` and `claims.ts`.
- [x] **Verify.** `npm run lint:fix`, `npm test`, `npm run build` pass; run `delta-review` on the files changed in this stage and re-run the game tests after any fix it applies.

## Tests

- Unit: new `tests/game/cards.test.ts`, `tests/game/formations.test.ts` and `tests/game/claims.test.ts`; `tests/game/rules.test.ts` extended for the deal, legal plays and turns.
- Checks: `npm run lint`, `npm run build` (typechecks), the full `npm test` at the end of the stage.
- Manual: the timing script in Phase 3.

## Risks

- **Brute force is too slow.** The worst case is 29,260 combinations per objective, and stage 2's bot runs the proof many times per move. The Phase 3 timing shows it early.
- **The spec's claim rules are misread** (ties, the claimer's own hand, an opponent out of cards). Each rule gets a test written from the spec's sentence.
- **Shapes chosen here get stored in stage 3.** Changing them later means reworking stage 3's reading and writing of stored matches.

## Done when

- [x] A game can be dealt, played turn by turn and won using only `src/game/` functions.
- [x] Every rule in the spec's Formations, Claiming an objective and Winning sections has a passing test.
- [x] The worst-case claim proof time is recorded in this file.
- [x] `npm run lint`, `npm test` and `npm run build` pass.
- [x] `docs/game.md` and `AGENTS.md` describe the new modules.
- [x] The app behaves as before: no file outside `src/game/`, `tests/game/` and the two docs changed.

## Go/no-go points

- **Claim proof speed** (Phase 3). If checking all 9 objectives with empty opponent sides takes more than about 100 ms, replace the brute-force `bestCompletion` with a search that tries the strongest formations first and stops at the first one it can build, before starting stage 2. Stage 2's bot calls it many times per move.
