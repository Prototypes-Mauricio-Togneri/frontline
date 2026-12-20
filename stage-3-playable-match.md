# Stage 3 — Playable match

Tick a box when the step is implemented and verified.
Stage 3 of 3, after stage-2-bot-strategy.md

## Goal and scope

The whole plan makes Frontline playable as `docs/specs.md` describes its first version (60 unit cards, 9 objectives, automatic claiming, one game per match, a simple bot), in three stages: the game rules, the bot strategy, then wiring both into the stored match and the match screen.

This stage wires stages 1 and 2 into the app:

- the match document stores the deal, the board and the last move; it is dealt when the match is created;
- a turn is a play or a pass, applied with the game rules inside the Firestore transaction;
- the security rules accept only well-shaped moves, and the deploy script ships them with the app;
- the match screen shows the board, the hand, the status and message lines, passes automatically when there is no legal play, runs the bot's strategy, and shows the end screen;
- the docs describe all of it; then the app is released and checked in a browser.

## Out of scope

- Rematch, multi-game scoring, conceding, timeouts, tactics cards (spec excludes or defers them).
- A local emulator mode for the app.
- Moving existing live matches to the new format: they become unreadable.
- The lobby screen: creating a match keeps the same buttons; only what gets stored changes.
- A visitor without a seat who opens a finished match still sees the existing "operation in progress" card. Its wording is slightly off for a finished match; left as is.

## Decisions

1. **Three stages.** The work splits into ordered chunks that each leave the app working: the rules (pure, unused), the bot (pure, unused), then the wiring. The wiring cannot be split further, because the stored match and the screen must change together.
2. **The browser check runs after release, against the live project.** The local dev server runs against the live Firebase project once the new rules are deployed; there is no emulator mode. Chosen to keep the work small; it means test matches are created in live data.
3. **`npm run deploy` deploys the security rules with the app**, after the same lint, test and build checks. The new app only works with the new rules and the old app is rejected by them, so one command ships both. `AGENTS.md`'s Deployment line changes to match.
4. **Old live matches are not migrated.** A stored match without the new fields is refused as unreadable, as any malformed match is today.
5. **The message line names cards as the spec does,** for example "UK Tank (6)", not the board preview's "GBR 6".
6. **The spec beats the board preview** where they differ: no Rematch button, and no formation names anywhere.
7. **Seats become player ids only in the match layer.** The game rules return the winning seat; the stored `winner` is that player's id, as today's field already holds a player id string.
8. **The bot's strategy sees only its public view** (stage 2), even though the first seat's app that runs it can read the whole document.

## Facts checked in the code

Read on 2026-12-20.

- `src/match/match_state.ts`: `MatchState {code, phase, players, turnIndex, turnCount, winner}`; `parseMatchState` refuses malformed documents (returns `null`) rather than repairing them.
- `src/match/match_client.ts`: `create(name, vsBot)` writes a lobby, or a playing match with a bot in the second seat; `join` updates `players`, `phase`, `turnIndex`, `turnCount`; `passTurn(expectedTurnCount)` flips the turn in a transaction and ignores a stale turn count; `listen`, `dispose`.
- `firestore.rules`: create, join and pass each list exactly the keys they may touch (`hasOnly`); `isActiveTurnActor` lets the first seat act for a bot; a pass must flip `turnIndex` and add 1 to `turnCount`.
- `src/components/screens/match_screen.vue` (721 lines): seat panels, a turn banner and a PASS TURN button; the bot turn runs after a 1000 ms pause from the first seat's app only, ignoring new states while it is pending, then re-checks.
- `scripts/deploy.sh` runs `npm run verify`, then `firebase deploy --only hosting`. `firebase.json` already points Firestore at `firestore.rules`.
- `src/match/firebase.ts` connects to the live project `frontline-game`; there is no emulator connection.
- Tests: `tests/match/match_client.test.ts` (406 lines) and `tests/components/screens/match_screen.test.ts` (499 lines) store match documents without cards; `tests/support/fake_firebase.ts` is an in-memory Firestore that does not enforce Firestore's data limits.
- Firestore does not allow an array directly inside an array (Firestore documentation; not checked in this repo, and the in-memory fake would not catch it). The stored shape below puts lists only inside maps.
- Board layout preview (https://claude.ai/artifact/BM1fVLqh5v183KMg4kUkvp, option C): desktop slot cards 64×56 px, objective chip 64×26, hand cards 88×124, opponent card backs 48×68; phone (375 px wide) slots 50×38, chip 26×38, hand cards 48×68, backs 22×32. Selected card lifted with an amber ring; on the player's turn, playable objectives turn amber and the others dim; a claimed objective shifts 4 px toward its holder; the pass message sits on an amber tint. It also draws a Rematch button and formation captions, which the spec drops.
- Card design preview (https://claude.ai/artifact/XwMCDxPQRuvjpbVCHaEMEa, round 2): the chosen card is dark, with a band in the country colour holding the code and the value below in the same colour, without unit name or motto; the back is striped with a chevron mark.
- `firebase` CLI and Java are installed in the dev container.

## What the user sees

1. In the lobby, nothing changes: create a match or play against the bot.
2. The match opens on the board. The opponent's name and a row of card backs (their hand size) are above it. Below it: the turn status ("Your turn" or "Kestrel is playing"), the deck size and the turn number, then the message line, then the player's own 7 cards, sorted by country and value.
3. On a phone held upright the 9 objectives are stacked, A at the top, with the opponent's cards on the left and the player's on the right. On desktop they stand side by side, A on the left, with the opponent's cards above and the player's below.
4. Tapping a card lifts it. On the player's turn, the objectives where it can go light up; the others dim. Tapping the same card again puts it back. Off turn, a card can be selected but objectives do not respond.
5. Tapping a lit objective plays the card into its next empty slot on the player's side. The move is final; the hand gains a card from the deck while the deck lasts.
6. When an objective is proven, it moves toward its holder and shows their callsign, shortened with an ellipsis if needed. The message line says, for example, "You played UK Tank (6) at C and took C."
7. On the opponent's turn the status line says they are playing. Their move arrives with their new card outlined and a message such as "Kestrel played France Humvee (5) at H." Against the bot, its move comes after a one-second pause.
8. A player with no legal play is passed automatically after one second: "You had no legal play, so your turn passed." (or "Kestrel had no legal play, so their turn passed."). Nothing is outlined after a pass.
9. When someone wins, the final board stays in view with "You won" or "Kestrel won", how ("Breakthrough: B, C and D in a row" or "Envelopment: A, C, E, G and H") and a Back to lobby button. There is no rematch.

## Phase 1 — Store the game in the match

When done, a stored match holds its deal and board, and the existing screen still works with it.

- [ ] **Stored shape.** In `src/match/match_state.ts`, `MatchState` gains `game: GameState`. The document stores cards as ids (`"GBR-6"`): `deck: string[]`; `hands: {seat0: string[], seat1: string[]}`; `objectives`, a list of 9 maps `{seat0: string[], seat1: string[], claimedBy: 0 | 1 | null, firstComplete: 0 | 1 | null}`; `lastMove: {seat, card: string | null, objective: number | null, claimed: number[], passed: boolean} | null`. A `toStoredGame(game)` function writes the same shape.
- [ ] **Parsing.** `parseMatchState` refuses: missing fields, unknown or repeated card ids, a card total other than 60, a hand over 7, a side over 3, a deck over 46, an objective count other than 9, a bad seat number. Tests in `tests/match/match_state.test.ts`: a valid dealt match reads back equal to what `toStoredGame` wrote; each refusal above.
- [ ] **Test fixtures.** `tests/match/match_client.test.ts` and `tests/components/screens/match_screen.test.ts` store a dealt game (from `createGame` with a fixed random source) in every match they write, so their existing tests keep passing unchanged in intent.
- [ ] **Verify.** `npx vitest run tests/match tests/components`, `npm run lint`, `npm run build` pass.

## Phase 2 — Deal on create, apply a turn

When done, the match connection deals new matches and can apply a play or a pass.

- [ ] **Deal on create.** `MatchClient.create` stores `toStoredGame(createGame(Math.random))` for both a lobby and a bot match. `join` stays as is and never touches the cards. Tests in `tests/match/match_client.test.ts`: both kinds of match are created with 7/7/46 cards and an empty board; joining keeps the deal.
- [ ] **Take a turn.** New `MatchClient.takeTurn(expectedTurnCount, move)`. In one transaction it reads the match, ignores it when it is not playing or the turn count has moved on (as `passTurn` does today), applies `takeTurn` from `src/game/rules.ts` for the active seat, writes the game fields, then advances the turn with `advanceTurn`. On a win it also sets `phase: 'finished'` and `winner` to the winning seat's player id. An illegal move rejects with the rules' error. `passTurn` stays until Phase 5 so the screen keeps building.
- [ ] **Turn tests.** In `tests/match/match_client.test.ts`: a play is stored and the turn moves on; a pass with no legal play is stored; a stale turn count changes nothing; a double submit counts once; a winning move finishes the match with the right winner; an illegal move is refused and nothing is written.
- [ ] **Verify.** `npx vitest run tests/match`, `npm run lint`, `npm run build` pass.

## Phase 3 — Security rules and deploy script

When done, the rules accept new matches and moves of the right shape, and one deploy ships rules and app.

- [ ] **Create and join rules.** In `firestore.rules`, creation also allows and requires `deck`, `hands`, `objectives`, `lastMove`: deck of 46, two hands of 7, 9 objectives with empty sides, nothing claimed, no first completion, no last move. Join keeps its list of keys, so it cannot change the cards.
- [ ] **Move rule.** Replace the pass rule with a move rule: the match was playing; the caller is the active player, or the first seat acting for a bot; only `turnIndex`, `turnCount`, `deck`, `hands`, `objectives`, `lastMove`, `phase` and `winner` may change; `turnIndex` flips and `turnCount` rises by 1; the new phase is playing with no winner, or finished with one of the two players' ids as winner; the deck holds at most 46, each hand at most 7, there are 9 objectives with at most 3 cards per side, and all of them hold 60 cards together. The 9 objectives are written out one by one, as the rules language has no loops.
- [ ] **Rules compile check.** `firebase emulators:exec --only firestore --project demo-frontline "true"` loads the rules without touching the live project; check its output for rule errors. Unverified whether a rule error makes the command fail, so read the log. The rules are not unit-tested (project rule).
- [ ] **Deploy script.** `scripts/deploy.sh` runs `firebase deploy --only hosting,firestore:rules` after `npm run verify`. `AGENTS.md` Deployment: the script deploys hosting and the security rules, never Firestore data or indexes.
- [ ] **Verify.** Read the rules against every field `toStoredGame` and `MatchClient.takeTurn` write; `bash -n scripts/deploy.sh`; the compile check is clean.

## Phase 4 — Board components

When done, the card, objective and board pieces render on their own, in both layouts.

- [ ] **Design pass.** Use the `frontend-design` skill, starting from the two previews listed under Facts and the tokens in `src/assets/styles.css`. Country colours come from the country table in `src/game/cards.ts`.
- [ ] **Card.** New `src/components/board/unit_card.vue`: face (band with code, value below, both in the country colour, no unit name or motto) or back; sizes for slot, hand and opponent backs, phone and desktop; states: normal, selected (lifted, amber ring), last move (outlined), on a claimed objective (dimmed). Accessible name: the card's full name ("UK Tank (6)").
- [ ] **Objective.** New `src/components/board/objective_lane.vue`: the opponent's 3 slots, the lettered chip, the player's 3 slots; empty slots drawn dashed; a claimed objective shifts toward its holder and shows the holder's callsign, cut with an ellipsis; a `button` that responds only when told it is playable, otherwise disabled.
- [ ] **Board.** New `src/components/board/game_board.vue`: the 9 lanes stacked (A on top, opponent left) on a phone held upright, side by side (A on the left, opponent above) on desktop, switched by a CSS width breakpoint chosen in the design pass.
- [ ] **Component tests.** New `tests/components/board/unit_card.test.ts` and `tests/components/board/objective_lane.test.ts`: a card shows its code and value and no unit name; a disabled lane ignores taps; a claimed lane shows the callsign.
- [ ] **Docs.** `AGENTS.md`: a `components/board/` line describing the three pieces.
- [ ] **Verify.** `npx vitest run tests/components/board`, `npm run lint`, `npm run build` pass.

## Phase 5 — Match screen

When done, a match can be played to its end against a person or the bot.

- [ ] **Playing view.** In `src/components/screens/match_screen.vue`, replace the seat panels, turn banner and PASS TURN button with: the opponent's callsign and card backs; `game_board.vue`; the status line (turn, deck size, turn number); the message line; the hand. The turn number moves from the header to the status line.
- [ ] **Selecting and playing.** Tap a card to select it, tap it again to deselect; objectives respond only on the player's turn and only when playable; tapping one calls `client.takeTurn(turnCount, play)`. Inputs lock while the move commits; the selection clears afterwards; an error shows in the existing advisory card.
- [ ] **Message and last move.** The message line is built from `lastMove`, the players' callsigns and `cardName`: "{Name} played {card} at {letter}." with " and took {letters}" when objectives were claimed, "You …" for the viewer's own move, and the two pass sentences shown under What the user sees. The opponent's last card is outlined; nothing after a pass.
- [ ] **Automatic pass.** When it is this player's turn and `legalPlays` is empty, the screen passes for them after 1000 ms, guarded like the bot turn (one pending pass, timer cleared on leaving, latest state re-checked after it lands).
- [ ] **Bot turn.** The existing bot timer now calls `client.takeTurn(turnCount, chooseBotMove(botView(game, botSeat)))`, still only from the first seat's app.
- [ ] **End screen.** For `phase === 'finished'`: the final board, "You won" or "{Name} won", the victory line from `findVictory` on the winner's seat ("Breakthrough: B, C and D in a row" / "Envelopment: A, C, E, G and H"), and Back to lobby. No rematch.
- [ ] **Remove the old pass.** Delete `MatchClient.passTurn` and its tests, which tested the PASS TURN button and pass call that no longer exist. Their safeguards (stale turn ignored, double submit counted once, lock while committing, error shown) are covered by the new `takeTurn` and screen tests.
- [ ] **Screen tests.** In `tests/components/screens/match_screen.test.ts`: the hand is shown sorted; select and deselect; off-turn objectives ignore taps; claimed and full objectives ignore taps; a play is stored and the message line names it; the opponent's last card is outlined; the automatic pass fires after 1000 ms and only on the player's own turn; the bot plays its strategy's move after 1000 ms, only from the first seat, and not after leaving; the end screen shows the winner, a breakthrough and an envelopment, has no rematch, and Back to lobby returns to the lobby. The connecting, lobby and visitor tests stay.
- [ ] **Verify.** `npm run lint:fix`, `npx vitest run tests/components tests/match`, `npm run build` pass.

## Phase 6 — Docs

When done, the docs describe the game as built.

- [ ] **`docs/game.md`.** Match authority: moves replace passing and what the rules now check. Reading a stored match: the new fields and refusals. Rules of play: turns applied in the transaction; ending a match sets `finished` and the winner's id. Bots: strategy, public view, one-second pause. Remove the line saying nothing ends a match.
- [ ] **`AGENTS.md`.** The `match_screen.vue` description (plays cards, passes automatically, end screen); the Deployment line from Phase 3 is in place.
- [ ] **Verify.** Read both files against the code; no line describes the old PASS TURN flow.

## Phase 7 — Release and browser check

When done, the game runs live and has been seen working on phone and desktop widths.

- [ ] **Full check.** `npm run verify` passes (lint, all tests, build); run `delta-review` on the files changed in this stage and re-run the affected tests after any fix it applies.
- [ ] **Deploy.** The user runs `npm run deploy`, which now ships the app and the security rules together.
- [ ] **Browser check.** With Claude in Chrome: start `npm run dev -- --port 5180`, open it in a new tab, create a bot match, play several turns (select, deselect, play, watch the bot answer and the message line), at a phone width (375 px) and a desktop width; check the console has no errors; close the tab and stop the server.
- [ ] **Two-player check.** The user plays a match between two devices (a person, not the bot) to its end, confirming that join, moves, claims and the end screen work under the live rules.
- [ ] **Verify.** Both checks passed; anything not checked is reported.

## Tests

- Unit: `tests/match/match_state.test.ts` (stored shape, refusals), `tests/match/match_client.test.ts` (deal on create, `takeTurn`), new `tests/components/board/unit_card.test.ts` and `tests/components/board/objective_lane.test.ts`.
- Screen: `tests/components/screens/match_screen.test.ts`, mounting the whole app at `/match/ACEF` with fake timers for the 1000 ms pauses.
- Checks: `npm run lint`, `npm run build`, `npm run verify` before release, and the rules compile check through the Firestore emulator.
- Manual: browser check on the local dev server against the live project (phone and desktop widths, console); a two-device game to the end.

## Risks

- **Rules reject a valid move in production.** They are not unit-tested and the finishing write only happens at the end of a game. Early signs: the compile check, reading the rules against every written field, then the two-device game played to the end. A rejected write shows in the screen's advisory card.
- **Test matches land in live data.** Accepted (Decision 2); they are ordinary matches that are never finished.
- **The old app and new rules overlap briefly during the deploy.** Matches created in that window may fail; they can be created again.
- **Old live matches become unreadable** (Decision 4).
- **Bot or claim checks make the screen stutter on phones.** Stage 1 and stage 2 measured their speed; watch for delays in the browser check.
- **Layout on real phones differs from the preview.** The browser check at 375 px covers the common case; the two-device game covers one real phone.

## Done when

- [ ] A match is dealt on creation, and a joining player finds the same deal.
- [ ] Both players, or a player and the bot, can play a match to a breakthrough or envelopment, with automatic claims, draws and automatic passes.
- [ ] The screen matches What the user sees on phone and desktop widths.
- [ ] The security rules accept the app's creates, joins and moves, and refuse badly shaped ones.
- [ ] `npm run deploy` ships the app and the rules.
- [ ] `npm run verify` passes.
- [ ] `docs/game.md` and `AGENTS.md` describe the game as built.
- [ ] The browser check and the two-device game have been done.
