# Stage 2 — Bot strategy

Tick a box when the step is implemented and verified.
Stage 2 of 3, after stage-1-game-rules.md, before stage-3-playable-match.md

## Goal and scope

The whole plan makes Frontline playable as `docs/specs.md` describes its first version (60 unit cards, 9 objectives, automatic claiming, one game per match, a simple bot), in three stages: the game rules, the bot strategy, then wiring both into the stored match and the match screen.

This stage builds the bot's choice of move as pure TypeScript under `src/game/`, with unit tests. The bot decides only from what a player would see. Its strategy follows the spec's Bot section: avoid lost objectives, prefer good plays in the spec's order, and fall back to dumping its lowest card. It passes only when it has no legal play. When the stage is done, nothing outside `src/game/` uses the strategy yet; the app still plays bot turns by passing, as today.

## Out of scope

- Running the bot in a match, its one-second pause and who triggers it (stage 3).
- Any search or lookahead: the spec asks for a simple strategy.
- Changing `src/match/bots.ts`: it keeps telling when it is a bot's turn.

## Decisions

1. **Three stages.** The work splits into ordered chunks that each leave the app working: the rules (pure, unused), the bot (pure, unused), then the wiring. The wiring cannot be split further, because the stored match and the screen must change together.
2. **The bot sees a public view only.** `botView(game, seat)` keeps the bot's own hand, the objectives, the opponent's hand size and the deck size, and drops the opponent's hand and the deck order. The strategy receives only that view, so the spec's rule (never look at hidden cards) is enforced by the types.
3. **The fallback is measured before placing the card.** When there is no good play and no lost objective with an empty slot, the bot puts its lowest card where its side's best possible formation, before that card is added, is the weakest. A side that can no longer be completed counts as the weakest of all. Reason: "lowest rank" can only differ between objectives before the card is placed.
4. **The strategy lives in `src/game/`.** It is pure game logic (project layering rule); `src/match/bots.ts` keeps only the "is it the bot's turn" check.
5. **Several lost objectives with an empty slot are ordered as the spec's step 4 orders good plays:** next to an objective the bot holds, then closest to E, then the earlier letter. The spec gives no order here; this is the plan's reading, reusing the spec's only objective ordering.
6. **For a lost objective, the bot must strictly beat a complete opponent side.** The opponent completed first, so a tie goes to them (spec tie rule).
7. **A good play is judged after the card is placed.** That card is then on the table and no longer in the pool, as the spec's "after which" says.
8. **The first ordering key compares formation rank only, not total.** Reason: the spec lists only ranks there, and counting the total would decide most ties before the spec's later keys are reached.
9. **Go on bot move speed (2026-12-20).** Over the 20 simulated games (870 moves) a move averaged 2.7 ms (median 1.3 ms, slowest 29 ms), far under the 200 ms threshold, so no speed-up is needed before stage 3.

## Facts checked in the code

Read on 2026-12-20.

- `src/match/bots.ts` holds only `isBotTurn(state)`. `src/components/screens/match_screen.vue` plays a bot turn by calling `client.passTurn(turnCount)` after a 1000 ms pause, from the first seat's app only.
- Stage 1 provides, under `src/game/`: `Card`, `GameState`, `ObjectiveState`, `Move`, the country table order, `bestCompletion`, `compareFormations`, `cardsOffTable`, `canClaim(objectives, index, seat, opponentOutOfCards)`, `isOutOfCards`, `legalPlays` and `takeTurn`. Its claim proof takes public information only, so the bot can call it.
- Conventions in `docs/typescript.md` as in stage 1: pure functions, JSDoc, `@/` imports, no `!`.

## Phase 1 — The bot's view and lost objectives

When done, the bot can tell which objectives are lost to it, from public information only.

- [x] **Bot view.** New `src/game/bot_strategy.ts`: the `BotView` type (seat, own hand, objectives, opponent hand size, deck size) and `botView(game, seat)`. Checked by a test that the view holds no opponent cards and no deck cards.
- [x] **Lost objective.** `isLostObjective(view, index)`: the objective is unclaimed and either the opponent could prove the claim now (`canClaim` for the opponent, with the bot counting as out of cards from its hand size and the deck size), or the opponent's side is complete and `bestCompletion` of the bot's side using only its hand does not strictly beat it.
- [x] **Lost objective tests.** New `tests/game/bot_strategy.test.ts`: an objective the opponent could claim now is lost; a complete opponent side the bot's hand can beat is not lost; one it can only tie is lost; claimed objectives are never offered.
- [x] **Verify.** `npx vitest run tests/game/bot_strategy.test.ts`, `npm run lint`, `npm run build` pass.

## Phase 2 — Choosing a move

When done, `chooseBotMove(view)` returns a legal move for any position.

- [x] **Good plays.** A play of a hand card on an objective that is not lost and has an empty slot on the bot's side, after which the bot's best possible formation there is above a host (`bestCompletion` of the side with the card, from `cardsOffTable` with the card placed).
- [x] **Ordering.** Among good plays, in order: the highest formation rank the side can still become (rank only, Decision 8); a card that completes a formation, then one added to a side that already has cards, then one starting an empty side; the higher value; an objective next to one the bot holds, then closest to E, then the earlier letter; the country that comes first in the country table.
- [x] **No good play.** The lowest card (equal values: the country first in the table). It goes on a lost objective with an empty slot (several: ordered as in Decision 5). If there is none, it goes on the objective whose side's best possible formation, measured before placing, is the weakest (lowest rank, then lowest total; a side that cannot be completed is weakest), with ties broken as in step 4.
- [x] **Passing.** `chooseBotMove` returns a pass only when `legalPlays` is empty.
- [x] **Strategy tests.** In `tests/game/bot_strategy.test.ts`: one test per ordering key, with positions where only that key decides; the lowest-card fallback onto a lost objective; the weakest-side fallback, measured before placing; a pass only with no legal play. Hidden information: two games that differ only in the opponent's hand and the deck order give the same move. Whole games: 20 seeded games with the bot in both seats, where every move is accepted by `takeTurn` and every game ends with a winner.
- [x] **Docs.** `docs/specs.md`, Bot section: the fallback line says the weakest side is measured before the card is placed, and a side that cannot be completed counts as weakest. `docs/game.md`, Bots: the strategy exists but match bots still pass until stage 3. `AGENTS.md`: the `game/` line lists `bot_strategy.ts`.
- [x] **Verify.** `npm run lint:fix`, `npm test`, `npm run build` pass; run `delta-review` on the files changed in this stage and re-run the bot tests after any fix it applies.

## Tests

- Unit: new `tests/game/bot_strategy.test.ts`, covering the view, lost objectives, each ordering key, both fallbacks, passing and the hidden-information check.
- Simulation: 20 seeded bot-against-bot games played to the end through `takeTurn`.
- Checks: `npm run lint`, `npm run build`, the full `npm test` at the end of the stage.

## Risks

- **A bot move is slow.** Up to 7 cards × 9 objectives each need a best-completion search, plus 9 lost-objective checks. The simulation test's run time shows it; see the go/no-go point.
- **Ordering keys interact in ways the tests miss.** One test per key isolates each; the simulation catches illegal or stuck moves.
- **The Decision 5 reading is wrong.** It only changes which lost objective receives a dumped card. It is cheap to change later.

## Done when

- [x] `chooseBotMove(botView(game, seat))` returns a legal move for every position reached in the simulation.
- [x] Every rule in the spec's Bot section has a passing test.
- [x] The bot's move does not change when only the opponent's hand or the deck order changes.
- [x] `npm run lint`, `npm test` and `npm run build` pass.
- [x] `docs/specs.md`, `docs/game.md` and `AGENTS.md` are updated.
- [x] The app behaves as before.

## Go/no-go points

- **Bot move speed.** If one bot move averages more than about 200 ms in the simulation, speed up the best-completion search before stage 3, because stage 3 runs the bot in the browser's main thread.
