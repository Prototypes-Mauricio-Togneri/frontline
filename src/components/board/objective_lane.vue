<script setup lang="ts">
import {computed} from 'vue'
import UnitCard from '@/components/board/unit_card.vue'
import type {UnitCardState} from '@/components/board/unit_card.vue'
import {cardName, sameCard} from '@/game/cards'
import type {Card} from '@/game/cards'
import {nextSeat, SLOTS_PER_SIDE} from '@/game/rules'
import type {ObjectiveState, PlayerSeat} from '@/game/types'

/** One card slot of a side: a card, or an empty place. */
interface Slot {
  key: string
  card: Card | null
  state: UnitCardState
  target: boolean // The empty slot the selected card would go to
}

const props = withDefaults(defineProps<{
  letter: string // The objective's letter, A to I
  objective: ObjectiveState
  seat: PlayerSeat // The viewer's seat, whose side is drawn below or right of the letter
  holder?: string | null // Callsign of the player who claimed the objective
  playable?: boolean // Whether the selected card can be played here now
  dimmed?: boolean // Whether a card is selected that cannot be played here
  lastCard?: Card | null // Card to outline as the opponent's last move
  fresh?: boolean // Whether the objective was claimed by the last move
}>(), {
  holder: null,
  playable: false,
  dimmed: false,
  lastCard: null,
  fresh: false,
})

const emit = defineEmits<{
  play: []
}>()

const claimedByViewer = computed<boolean>(() => props.objective.claimedBy === props.seat)
const claimedByOpponent = computed<boolean>(() => props.objective.claimedBy === nextSeat(props.seat))

/**
 * Lays out one side's 3 slots, nearest the letter first.
 * @param side - The side's cards, in the order played
 * @param own - Whether the side is the viewer's
 * @returns The slots
 */
function slotsOf(side: Card[], own: boolean): Slot[] {
  return Array.from({
    length: SLOTS_PER_SIDE,
  }, (_, index): Slot => {
    const card = side[index] ?? null
    let state: UnitCardState = 'normal'

    if (card !== null && props.lastCard !== null && !own && sameCard(card, props.lastCard)) {
      state = 'last'
    } else if (props.objective.claimedBy !== null) {
      state = 'claimed'
    }

    return {
      key: `${own ? 'own' : 'opponent'}-${index}`,
      card: card,
      state: state,
      target: own && props.playable && card === null && index === side.length,
    }
  })
}

// The opponent's slots are drawn outward from the letter, so the first card sits next to it
const opponentSlots = computed<Slot[]>(() => slotsOf(props.objective.sides[nextSeat(props.seat)], false).reverse())
const ownSlots = computed<Slot[]>(() => slotsOf(props.objective.sides[props.seat], true))

/**
 * Names the cards on one side, for the lane's accessible name, which replaces the names of the cards inside it.
 * @param side - The side's cards
 * @returns The card names, or "empty"
 */
function sideLabel(side: Card[]): string {
  return side.length === 0 ? 'empty' : side.map(cardName).join(', ')
}

const label = computed<string>(() => {
  const holder = props.holder === null ? '' : `, held by ${props.holder}`
  const action = props.playable ? ', play here' : ''
  const yours = sideLabel(props.objective.sides[props.seat])
  const theirs = sideLabel(props.objective.sides[nextSeat(props.seat)])

  return `Objective ${props.letter}${holder}${action}. Your side: ${yours}. Opponent's side: ${theirs}.`
})

/** Plays the selected card here, when allowed. */
function onPlay(): void {
  if (props.playable) {
    emit('play')
  }
}
</script>

<template>
  <button
    type="button"
    class="objective-lane"
    :class="{
      playable: playable,
      dimmed: dimmed,
      'claimed-own': claimedByViewer,
      'claimed-opponent': claimedByOpponent,
      fresh: fresh,
    }"
    :disabled="!playable"
    :aria-label="label"
    @click="onPlay"
  >
    <span class="side opponent-side">
      <template
        v-for="slot in opponentSlots"
        :key="slot.key"
      >
        <UnitCard
          v-if="slot.card !== null"
          :card="slot.card"
          size="slot"
          :state="slot.state"
        />
        <span
          v-else
          class="slot"
          :class="{blank: objective.claimedBy !== null}"
        />
      </template>
      <span
        v-if="claimedByOpponent && holder !== null"
        class="holder"
      >{{ holder }}</span>
    </span>
    <span class="chip">{{ letter }}</span>
    <span class="side own-side">
      <template
        v-for="slot in ownSlots"
        :key="slot.key"
      >
        <UnitCard
          v-if="slot.card !== null"
          :card="slot.card"
          size="slot"
          :state="slot.state"
        />
        <span
          v-else
          class="slot"
          :class="{blank: objective.claimedBy !== null, target: slot.target}"
        />
      </template>
      <span
        v-if="claimedByViewer && holder !== null"
        class="holder"
      >{{ holder }}</span>
    </span>
  </button>
</template>

<style scoped>
/* Phone layout: a row, the opponent's side left of the letter; desktop: a column, the opponent's side above */
.objective-lane {
  --slot-width: 50px;
  --slot-height: 38px;
  --slot-radius: 5px;
  --side-gap: 4px;
  --shift: translateX(4px);
  --shift-back: translateX(-4px);

  display: flex;
  flex-direction: row;
  align-items: center;
  gap: var(--side-gap);
  padding: 0;
  cursor: default;
  transition: opacity var(--transition-base);
}

.objective-lane.playable {
  cursor: pointer;
}

.objective-lane.dimmed {
  opacity: 0.4;
}

.objective-lane:disabled {
  color: inherit;
}

.side {
  position: relative;
  display: flex;
  flex-direction: row;
  gap: var(--side-gap);
}

.slot {
  width: var(--slot-width);
  height: var(--slot-height);
  flex: none;
  border: 1px dashed var(--border-subtle);
  border-radius: var(--slot-radius);
  box-sizing: border-box;
}

.slot.blank {
  border-color: transparent;
}

.slot.target {
  border: 2px dashed var(--accent-amber);
  background: var(--accent-amber-glow);
}

.chip {
  width: 26px;
  height: 38px;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 2px;
  border: 1px solid var(--border-prominent);
  border-radius: 5px;
  background: var(--bg-surface);
  color: var(--text-primary);
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 700;
  transition: transform var(--transition-base), background-color var(--transition-fast), border-color var(--transition-fast);
}

.playable .chip {
  border-color: var(--accent-amber);
  background: var(--accent-amber-glow);
  color: var(--accent-amber);
}

.claimed-own .chip {
  border-color: var(--accent-green);
  background: rgba(52, 211, 153, 0.15);
  color: var(--accent-green);
  transform: var(--shift);
}

.claimed-opponent .chip {
  border-color: var(--border-prominent);
  background: var(--bg-surface-elevated);
  color: var(--text-secondary);
  transform: var(--shift-back);
}

.fresh.claimed-own .chip {
  box-shadow: 0 0 0 2px var(--bg-primary), 0 0 0 4px var(--accent-green);
}

.fresh.claimed-opponent .chip {
  box-shadow: 0 0 0 2px var(--bg-primary), 0 0 0 4px var(--accent-cyan);
}

/* The holder's callsign sits over their dimmed side, cut short when it does not fit */
.holder {
  position: absolute;
  top: 50%;
  left: 50%;
  max-width: 100%;
  transform: translate(-50%, -50%);
  padding: 1px 6px;
  overflow: hidden;
  border-radius: 4px;
  background: rgba(13, 17, 21, 0.88);
  color: var(--text-secondary);
  font-size: 11px;
  font-weight: 600;
  line-height: 16px;
  white-space: nowrap;
  text-overflow: ellipsis;
  pointer-events: none;
}

.claimed-own .holder {
  color: var(--accent-green);
}

@media (min-width: 720px) {
  .objective-lane {
    --slot-width: 64px;
    --slot-height: 56px;
    --slot-radius: 6px;
    --shift: translateY(4px);
    --shift-back: translateY(-4px);

    flex-direction: column;
  }

  .side {
    flex-direction: column;
  }

  .chip {
    width: 64px;
    height: 26px;
    margin: 4px 0;
    border-radius: 6px;
    font-size: 13px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .objective-lane,
  .chip {
    transition: none;
  }
}
</style>
