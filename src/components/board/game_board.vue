<script setup lang="ts">
import {computed} from 'vue'
import ObjectiveLane from '@/components/board/objective_lane.vue'
import type {Card} from '@/game/cards'
import {SLOTS_PER_SIDE} from '@/game/rules'
import type {GameState, ObjectiveState, PlayerSeat} from '@/game/types'

/** What one lane is told to show. */
interface LaneView {
  letter: string
  objective: ObjectiveState
  holder: string | null
  playable: boolean
  dimmed: boolean
  lastCard: Card | null
  fresh: boolean
}

const LETTERS = 'ABCDEFGHI'

const props = withDefaults(defineProps<{
  game: GameState
  seat: PlayerSeat // The viewer's seat
  callsigns: [string, string] // Each seat's callsign
  selectedCard?: Card | null // The card the viewer has selected
  active?: boolean // Whether objectives respond: the viewer's turn, with no move being sent
}>(), {
  selectedCard: null,
  active: false,
})

const emit = defineEmits<{
  play: [objective: number]
}>()

const lanes = computed<LaneView[]>(() => {
  const lastMove = props.game.lastMove
  const choosing = props.active && props.selectedCard !== null

  return props.game.objectives.map((objective, index): LaneView => {
    const open = objective.claimedBy === null && objective.sides[props.seat].length < SLOTS_PER_SIDE
    const opponentsLastCard = lastMove !== null && lastMove.seat !== props.seat && lastMove.objective === index
      ? lastMove.card
      : null

    return {
      letter: LETTERS.charAt(index),
      objective: objective,
      holder: objective.claimedBy === null ? null : props.callsigns[objective.claimedBy],
      playable: choosing && open,
      dimmed: choosing && !open,
      lastCard: opponentsLastCard,
      fresh: lastMove?.claimed.includes(index) ?? false,
    }
  })
})
</script>

<template>
  <div class="game-board">
    <ObjectiveLane
      v-for="(lane, index) in lanes"
      :key="lane.letter"
      :letter="lane.letter"
      :objective="lane.objective"
      :seat="seat"
      :holder="lane.holder"
      :playable="lane.playable"
      :dimmed="lane.dimmed"
      :last-card="lane.lastCard"
      :fresh="lane.fresh"
      @play="emit('play', index)"
    />
  </div>
</template>

<style scoped>
/* Phone held upright: the objectives stacked, A on top; desktop: side by side, A on the left */
.game-board {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 14px 6px 12px;
}

@media (min-width: 720px) {
  .game-board {
    flex-direction: row;
    justify-content: center;
    align-items: flex-start;
    gap: 8px;
    padding: 18px 16px 16px;
  }
}
</style>
