<script setup lang="ts">
import {computed, onBeforeUnmount, onMounted, ref, shallowRef, watch} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import GameBoard from '@/components/board/game_board.vue'
import UnitCard from '@/components/board/unit_card.vue'
import {botView, chooseBotMove} from '@/game/bot_strategy'
import {cardName, sameCard, sortHand} from '@/game/cards'
import type {Card} from '@/game/cards'
import {findVictory} from '@/game/claims'
import {legalPlays, nextSeat} from '@/game/rules'
import type {GameState, Move, PlayerSeat} from '@/game/types'
import {isBotTurn} from '@/match/bots'
import {isMatchCode, normaliseMatchCode} from '@/match/codes'
import {MatchClient} from '@/match/match_client'
import type {MatchPlayer, MatchState} from '@/match/match_state'

const PLAYER_NAME_STORAGE_KEY = 'frontline.player-name'
const AUTOMATIC_MOVE_DELAY_MS = 1000 // Pause before a bot move or an automatic pass
const LETTERS = 'ABCDEFGHI'

const route = useRoute()
const router = useRouter()

const code = computed<string>(() => normaliseMatchCode(String(route.params.code ?? '')))
// Each snapshot replaces the whole state, which stays plain data so the bot's view can copy it
const matchState = shallowRef<MatchState | null>(null)
const clientUid = ref<string>('')
const loading = ref(true)
const joining = ref(false)
const committing = ref(false)
const copied = ref(false)
const errorMessage = ref<string | null>(null)
const joinNameInput = ref('')
const selectedCard = ref<Card | null>(null)

let client: MatchClient | null = null
let automaticMoveInProgress = false
let automaticMoveTimer = 0

function clearAutomaticMoveTimer(): void {
  if (automaticMoveTimer !== 0) {
    window.clearTimeout(automaticMoveTimer)
    automaticMoveTimer = 0
  }
}

/**
 * Names objectives by their letters, as a sentence lists them.
 * @param indexes - Objective indexes
 * @returns The letters, such as "C", "C and D" or "A, C, E, G and H"
 */
function listLetters(indexes: number[]): string {
  const letters = indexes.map((index) => LETTERS.charAt(index))
  const last = letters.pop() ?? ''

  return letters.length === 0 ? last : `${letters.join(', ')} and ${last}`
}

const isCodeValid = computed<boolean>(() => isMatchCode(code.value))

const isSeated = computed<boolean>(() => {
  if (matchState.value === null || clientUid.value === '') {
    return false
  }

  return matchState.value.players.some((player) => player.uid === clientUid.value)
})

const mySeatIndex = computed<number>(() => {
  if (matchState.value === null || clientUid.value === '') {
    return -1
  }

  return matchState.value.players.findIndex((player) => player.uid === clientUid.value)
})

const mySeat = computed<PlayerSeat | null>(() => {
  if (mySeatIndex.value === 0 || mySeatIndex.value === 1) {
    return mySeatIndex.value
  }

  return null
})

const opponentPlayer = computed<MatchPlayer | null>(() => {
  if (matchState.value === null) {
    return null
  }

  return matchState.value.players.find((player) => player.uid !== clientUid.value) ?? null
})

const opponentName = computed<string>(() => opponentPlayer.value?.name ?? 'Opponent')

const callsigns = computed<[string, string]>(() => [
  matchState.value?.players[0]?.name ?? 'Player 1',
  matchState.value?.players[1]?.name ?? 'Player 2',
])

const game = computed<GameState | null>(() => matchState.value?.game ?? null)

const isMyTurn = computed<boolean>(() => {
  if (matchState.value === null || matchState.value.phase !== 'playing') {
    return false
  }

  return matchState.value.turnIndex === mySeatIndex.value
})

const myHand = computed<Card[]>(() => (game.value === null || mySeat.value === null ? [] : sortHand(game.value.hands[mySeat.value])))

const opponentHandSize = computed<number>(() => (
  game.value === null || mySeat.value === null ? 0 : game.value.hands[nextSeat(mySeat.value)].length
))

const statusText = computed<string>(() => (isMyTurn.value ? 'Your turn' : `${opponentName.value} is playing`))

const moveMessage = computed<string>(() => {
  const lastMove = game.value?.lastMove ?? null

  if (lastMove === null) {
    return ''
  }

  const mine = lastMove.seat === mySeat.value
  const name = mine ? 'You' : callsigns.value[lastMove.seat]

  if (lastMove.passed || lastMove.card === null || lastMove.objective === null) {
    return mine ? 'You had no legal play, so your turn passed.' : `${name} had no legal play, so their turn passed.`
  }

  const taken = lastMove.claimed.length > 0 ? ` and took ${listLetters(lastMove.claimed)}` : ''

  return `${name} played ${cardName(lastMove.card)} at ${LETTERS.charAt(lastMove.objective)}${taken}.`
})

const lastMovePassed = computed<boolean>(() => game.value?.lastMove?.passed === true)

const winnerSeat = computed<PlayerSeat | null>(() => {
  const state = matchState.value

  if (state === null || state.phase !== 'finished' || state.winner === null) {
    return null
  }

  const index = state.players.findIndex((player) => player.uid === state.winner)

  return index === 0 || index === 1 ? index : null
})

const endTitle = computed<string>(() => {
  if (winnerSeat.value === null) {
    return 'Match over'
  }

  return winnerSeat.value === mySeat.value ? 'You won' : `${callsigns.value[winnerSeat.value]} won`
})

const victoryLine = computed<string>(() => {
  if (game.value === null || winnerSeat.value === null) {
    return ''
  }

  const victory = findVictory(game.value.objectives, winnerSeat.value)

  if (victory === null) {
    return ''
  }

  const letters = listLetters(victory.objectives)

  return victory.kind === 'breakthrough' ? `Breakthrough: ${letters} in a row` : `Envelopment: ${letters}`
})

// A selected card that has left the hand is no longer selected
watch(myHand, (hand) => {
  const selected = selectedCard.value

  if (selected !== null && !hand.some((card) => sameCard(card, selected))) {
    selectedCard.value = null
  }
})

async function connectToMatch(): Promise<void> {
  if (!isCodeValid.value) {
    errorMessage.value = 'Invalid match room code format.'
    loading.value = false

    return
  }

  try {
    const activeClient = await MatchClient.open(code.value)

    client = activeClient
    clientUid.value = activeClient.uid

    activeClient.listen((state) => {
      loading.value = false
      matchState.value = state

      // If user is not yet seated and in lobby, check if we can auto-join
      if (state.phase === 'lobby' && !state.players.some((p) => p.uid === activeClient.uid)) {
        const remembered = localStorage.getItem(PLAYER_NAME_STORAGE_KEY)

        if (remembered !== null && remembered.trim() !== '') {
          void attemptJoin(remembered.trim())
        }
      }
    }, (err: unknown) => {
      loading.value = false
      errorMessage.value = err instanceof Error ? err.message : 'Connection to match lost.'
    })
  } catch (err: unknown) {
    loading.value = false
    errorMessage.value = err instanceof Error ? err.message : 'Failed to connect to match.'
  }
}

async function attemptJoin(name: string): Promise<void> {
  if (joining.value) {
    return
  }

  joining.value = true
  errorMessage.value = null

  try {
    const trimmed = name.trim() || 'Player 2'

    localStorage.setItem(PLAYER_NAME_STORAGE_KEY, trimmed)
    await MatchClient.join(code.value, trimmed)
  } catch (err: unknown) {
    errorMessage.value = err instanceof Error ? err.message : 'Failed to join match.'
  } finally {
    joining.value = false
  }
}

/**
 * Selects a card in the hand, or puts it back when it is already selected.
 * @param card - The tapped card
 */
function toggleCard(card: Card): void {
  if (committing.value) {
    return
  }

  selectedCard.value = selectedCard.value !== null && sameCard(selectedCard.value, card) ? null : card
}

/**
 * Plays the selected card on an objective.
 * @param objective - Index of the objective
 */
async function playSelectedCard(objective: number): Promise<void> {
  const card = selectedCard.value

  if (!isMyTurn.value || committing.value || card === null || client === null || matchState.value === null) {
    return
  }

  committing.value = true

  try {
    await client.takeTurn(matchState.value.turnCount, {
      kind: 'play',
      card: card,
      objective: objective,
    })
  } catch (err: unknown) {
    errorMessage.value = err instanceof Error ? err.message : 'Failed to play the card.'
  } finally {
    committing.value = false
    selectedCard.value = null
  }
}

async function copyInviteLink(): Promise<void> {
  try {
    await navigator.clipboard.writeText(window.location.href)
    copied.value = true
    setTimeout(() => {
      copied.value = false
    }, 2000)
  } catch {
    // Fallback if clipboard API restricted
    copied.value = false
  }
}

function returnToLobby(): void {
  void router.push({
    name: 'lobby',
  })
}

/**
 * Tells which move this app makes on its own now: the bot's, from the first seat, or a pass for a player who cannot play.
 * @param state - Match state
 * @returns The kind of automatic move due, or null
 */
function automaticMoveDue(state: MatchState): 'bot' | 'pass' | null {
  if (state.phase !== 'playing' || mySeat.value === null) {
    return null
  }

  if (isBotTurn(state)) {
    return mySeat.value === 0 ? 'bot' : null
  }

  if (state.turnIndex === mySeat.value && legalPlays(state.game, mySeat.value).length === 0) {
    return 'pass'
  }

  return null
}

/**
 * Makes the bot's move, or passes for a player with no legal play, after a pause when one is due.
 * @param state - Latest match state
 */
function playAutomaticMoveIfDue(state: MatchState | null): void {
  if (state === null || client === null || automaticMoveInProgress) {
    return
  }

  const due = automaticMoveDue(state)

  if (due === null) {
    return
  }

  automaticMoveInProgress = true
  clearAutomaticMoveTimer()

  automaticMoveTimer = window.setTimeout(() => {
    if (client === null) {
      automaticMoveInProgress = false

      return
    }

    // The bot decides from its public view only, though this app can read the whole match
    const move: Move = due === 'bot'
      ? chooseBotMove(botView(state.game, state.turnIndex))
      : {
        kind: 'pass',
      }

    client.takeTurn(state.turnCount, move).then(() => {
      automaticMoveInProgress = false
      automaticMoveTimer = 0

      // Another automatic move may have come due while this one awaited acknowledgement, when new states were ignored
      playAutomaticMoveIfDue(matchState.value)
    }, (err: unknown) => {
      const fallback = due === 'bot' ? 'Bot turn execution failed.' : 'Failed to pass turn.'

      errorMessage.value = err instanceof Error ? err.message : fallback
      automaticMoveInProgress = false
      automaticMoveTimer = 0
    })
  }, AUTOMATIC_MOVE_DELAY_MS)
}

// Watch for bot turns and turns with no legal play
watch(matchState, playAutomaticMoveIfDue)

onMounted(() => {
  void connectToMatch()
})

onBeforeUnmount(() => {
  clearAutomaticMoveTimer()
  client?.dispose()
  client = null
})
</script>

<template>
  <main class="match-container">
    <!-- Header / Navigation -->
    <header class="match-navbar">
      <div class="brand-group">
        <button class="nav-back-btn" @click="returnToLobby">
          &larr; LEAVE
        </button>
        <span class="room-code-tag">ROOM: {{ code }}</span>
      </div>
    </header>

    <!-- Error State -->
    <div v-if="errorMessage" class="state-card error-card">
      <h2>TACTICAL ADVISORY</h2>
      <p>{{ errorMessage }}</p>
      <button class="btn btn-primary" @click="returnToLobby">
        RETURN TO LOBBY
      </button>
    </div>

    <!-- Loading State -->
    <div v-else-if="loading" class="state-card loading-card">
      <div class="pulse-radar" />
      <p>ESTABLISHING SECURE UPLINK...</p>
    </div>

    <!-- Lobby: Unseated Player 2 prompt -->
    <div v-else-if="matchState?.phase === 'lobby' && !isSeated" class="state-card join-prompt-card">
      <div class="card-badge">DIRECT INVITATION</div>
      <h2>JOIN OPERATION</h2>
      <p>You have been invited to engage by {{ matchState.players[0]?.name }}.</p>

      <form class="join-form" @submit.prevent="attemptJoin(joinNameInput)">
        <div class="field-group">
          <label for="joinCallsign" class="field-label">YOUR CALLSIGN</label>
          <input
            id="joinCallsign"
            v-model="joinNameInput"
            type="text"
            maxlength="20"
            placeholder="Enter your name"
            class="callsign-input"
            autocomplete="off"
            spellcheck="false"
            :disabled="joining"
          >
        </div>

        <button type="submit" class="btn btn-primary" :disabled="joining">
          <span v-if="joining">TAKING SEAT...</span>
          <span v-else>ENGAGE</span>
        </button>
      </form>
    </div>

    <!-- Lobby: Waiting for Opponent -->
    <div v-else-if="matchState?.phase === 'lobby' && isSeated" class="state-card waiting-card">
      <div class="pulse-radar" />
      <h2>AWAITING OPPONENT</h2>
      <p>Share this match code or transmission link with Player 2.</p>

      <div class="share-box">
        <span class="share-code">{{ code }}</span>
        <button class="btn btn-secondary copy-btn" @click="copyInviteLink">
          <span v-if="copied">COPIED!</span>
          <span v-else>COPY LINK</span>
        </button>
      </div>
    </div>

    <!-- Occupied / In-progress match for unseated viewer -->
    <div v-else-if="matchState?.phase !== 'lobby' && !isSeated" class="state-card error-card">
      <div class="card-badge">SEATS OCCUPIED</div>
      <h2>OPERATION IN PROGRESS</h2>
      <p>This match is already in progress between two operatives.</p>
      <button class="btn btn-primary" @click="returnToLobby">
        RETURN TO LOBBY
      </button>
    </div>

    <!-- Match in play, or finished with its final board -->
    <div v-else-if="game !== null && mySeat !== null" class="match-arena">
      <section class="opponent-row" :aria-label="`${opponentName} holds ${opponentHandSize} cards`">
        <span class="opponent-name">
          {{ opponentName }}
          <span v-if="opponentPlayer?.bot" class="bot-badge">Bot</span>
        </span>
        <span class="opponent-hand">
          <UnitCard
            v-for="index in opponentHandSize"
            :key="index"
            :card="null"
            size="back"
          />
        </span>
      </section>

      <GameBoard
        :game="game"
        :seat="mySeat"
        :callsigns="callsigns"
        :selected-card="selectedCard"
        :active="isMyTurn && !committing"
        @play="playSelectedCard"
      />

      <section v-if="matchState?.phase === 'finished'" class="end-panel" :class="{won: winnerSeat === mySeat}">
        <div class="end-text">
          <h2 class="end-title">{{ endTitle }}</h2>
          <p class="victory-line">{{ victoryLine }}</p>
        </div>
        <button class="btn btn-secondary" @click="returnToLobby">
          Back to lobby
        </button>
      </section>
      <section v-else class="status-line">
        <span class="turn-status" :class="{mine: isMyTurn}">{{ statusText }}</span>
        <span class="deck-size">
          <UnitCard :card="null" size="back" class="deck-icon" />
          Deck {{ game.deck.length }}
        </span>
        <span class="turn-number">Turn {{ matchState?.turnCount }}</span>
      </section>

      <p class="move-message" :class="{passed: lastMovePassed}" aria-live="polite">{{ moveMessage }}</p>

      <section class="hand" aria-label="Your hand">
        <button
          v-for="card in myHand"
          :key="`${card.country}-${card.value}`"
          type="button"
          class="hand-card"
          :aria-label="cardName(card)"
          :aria-pressed="selectedCard !== null && sameCard(selectedCard, card)"
          :disabled="committing || matchState?.phase !== 'playing'"
          @click="toggleCard(card)"
        >
          <UnitCard
            :card="card"
            size="hand"
            :state="selectedCard !== null && sameCard(selectedCard, card) ? 'selected' : 'normal'"
          />
        </button>
      </section>
    </div>
  </main>
</template>

<style scoped>
.match-container {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background-color: var(--bg-primary);
  color: var(--text-primary);
}

.match-navbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 1rem 1.5rem;
  border-bottom: 1px solid var(--border-subtle);
  background-color: var(--bg-surface);
}

.brand-group {
  display: flex;
  align-items: center;
  gap: 1rem;
}

.nav-back-btn {
  font-family: var(--font-mono);
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--text-secondary);
  padding: 0.4rem 0.75rem;
  border-radius: var(--radius-sm);
  background-color: var(--bg-surface-elevated);
  transition: color var(--transition-fast), background-color var(--transition-fast);
}

.nav-back-btn:hover {
  color: var(--text-primary);
  background-color: var(--border-prominent);
}

.room-code-tag {
  font-family: var(--font-mono);
  font-size: 0.85rem;
  letter-spacing: 0.1em;
  color: var(--accent-amber);
  background-color: var(--accent-amber-glow);
  padding: 0.25rem 0.6rem;
  border-radius: var(--radius-sm);
}

.state-card {
  margin: auto;
  max-width: 460px;
  width: calc(100% - 3rem);
  background-color: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  padding: 2.5rem 2rem;
  text-align: center;
  box-shadow: 0 20px 40px -15px rgba(0, 0, 0, 0.5);
}

.state-card h2 {
  font-family: var(--font-display);
  font-size: 1.5rem;
  font-weight: 700;
  letter-spacing: 0.05em;
  margin-bottom: 0.75rem;
}

.state-card p {
  color: var(--text-secondary);
  font-size: 0.95rem;
  margin-bottom: 1.5rem;
}

.card-badge {
  display: inline-block;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  letter-spacing: 0.1em;
  color: var(--accent-cyan);
  background-color: var(--accent-cyan-glow);
  padding: 0.2rem 0.6rem;
  border-radius: var(--radius-sm);
  margin-bottom: 1rem;
}

.pulse-radar {
  width: 48px;
  height: 48px;
  margin: 0 auto 1.5rem;
  border-radius: 50%;
  border: 2px solid var(--accent-amber);
  box-shadow: 0 0 15px var(--accent-amber-glow);
  animation: pulse-ring 1.8s infinite ease-out;
}

@keyframes pulse-ring {
  0% {
    transform: scale(0.9);
    opacity: 0.8;
  }
  50% {
    transform: scale(1.15);
    opacity: 0.4;
  }
  100% {
    transform: scale(0.9);
    opacity: 0.8;
  }
}

.share-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background-color: var(--bg-surface-elevated);
  border: 1px solid var(--border-prominent);
  border-radius: var(--radius-md);
  padding: 0.75rem 1rem;
}

.share-code {
  font-family: var(--font-mono);
  font-size: 1.5rem;
  font-weight: 700;
  letter-spacing: 0.15em;
  color: var(--text-primary);
}

.join-form {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  text-align: left;
}

.field-group {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.field-label {
  font-family: var(--font-mono);
  font-size: 0.75rem;
  color: var(--text-secondary);
}

.callsign-input {
  background-color: var(--bg-surface-elevated);
  border: 1px solid var(--border-prominent);
  border-radius: var(--radius-md);
  padding: 0.75rem 1rem;
  color: var(--text-primary);
  font-size: 1rem;
}

.callsign-input:focus {
  border-color: var(--accent-amber);
}

.btn {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0.8rem 1.25rem;
  border-radius: var(--radius-md);
  font-weight: 600;
  letter-spacing: 0.04em;
  transition: transform var(--transition-fast), background-color var(--transition-fast);
}

.btn:active:not(:disabled) {
  transform: scale(0.98);
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-primary {
  background-color: var(--accent-amber);
  color: #0b0e11;
}

.btn-primary:hover:not(:disabled) {
  background-color: #f0b54e;
}

.btn-secondary {
  background-color: var(--bg-surface-elevated);
  border: 1px solid var(--border-prominent);
  color: var(--text-primary);
}

.btn-secondary:hover:not(:disabled) {
  border-color: var(--text-secondary);
}

/* Match arena: the opponent, the board, the status, the last move and the hand, top to bottom */
.match-arena {
  flex: 1;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 760px;
  margin: 0 auto;
  padding-bottom: 8px;
}

.opponent-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px 0;
}

.opponent-name {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  overflow: hidden;
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.bot-badge {
  font-size: 11px;
  font-weight: 600;
  padding: 0 6px;
  border: 1px solid var(--border-prominent);
  border-radius: var(--radius-sm);
  color: var(--text-secondary);
}

.opponent-hand {
  display: flex;
  align-items: center;
  gap: 2px;
}

.status-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 12px;
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 700;
  color: var(--text-secondary);
}

.turn-status {
  color: var(--accent-cyan);
}

.turn-status.mine {
  color: var(--accent-amber);
}

.deck-size {
  display: flex;
  align-items: center;
  gap: 6px;
}

.move-message {
  min-height: 19px;
  margin: 8px 12px 0;
  border-radius: var(--radius-sm);
  font-size: 14px;
  line-height: 1.35;
  color: #cbd5e1;
}

.move-message.passed {
  padding: 8px 10px;
  background: var(--accent-amber-glow);
  color: var(--accent-amber);
}

.hand {
  display: flex;
  justify-content: center;
  gap: 3px;
  padding: 16px 8px;
}

.hand-card {
  display: block;
  padding: 0;
  border-radius: 6px;
}

.hand-card:disabled {
  cursor: default;
}

.end-panel {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 0 12px;
  padding: 14px 16px;
  border: 1px solid var(--border-prominent);
  border-radius: var(--radius-md);
  background: var(--bg-surface);
}

.end-panel.won {
  border-color: var(--accent-green);
  background: rgba(52, 211, 153, 0.08);
}

.end-title {
  font-family: var(--font-display);
  font-size: 26px;
  font-weight: 700;
  line-height: 1.1;
}

.won .end-title {
  color: var(--accent-green);
}

.victory-line {
  font-size: 14px;
  color: var(--text-secondary);
}

@media (min-width: 720px) {
  .opponent-hand {
    gap: 4px;
  }

  .hand {
    gap: 8px;
  }

  .deck-size .deck-icon {
    --width: 22px;
    --height: 32px;
    --radius: 4px;
    --chevron: 12px;
  }
}
</style>
