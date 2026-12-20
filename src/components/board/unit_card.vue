<script setup lang="ts">
import {computed} from 'vue'
import {cardName, COUNTRIES} from '@/game/cards'
import type {Card} from '@/game/cards'

/** Where a card is drawn, which sets its size. */
export type UnitCardSize = 'slot' | 'hand' | 'back'

/** How a card is marked. */
export type UnitCardState = 'normal' | 'selected' | 'last' | 'claimed'

const props = withDefaults(defineProps<{
  card: Card | null // The card to show face up, or null for a card back
  size: UnitCardSize
  state?: UnitCardState
}>(), {
  state: 'normal',
})

const colour = computed<string>(() => (props.card === null ? '' : COUNTRIES[props.card.country].colour))
const label = computed<string>(() => (props.card === null ? '' : cardName(props.card)))
</script>

<template>
  <div
    v-if="card === null"
    class="unit-card back"
    :class="`size-${size}`"
    aria-hidden="true"
  >
    <svg
      class="chevrons"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2.4"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path d="M5 9l7-5 7 5M5 15l7-5 7 5M5 21l7-5 7 5" />
    </svg>
  </div>
  <div
    v-else
    class="unit-card face"
    :class="[`size-${size}`, `state-${state}`]"
    :style="{'--country': colour}"
    role="img"
    :aria-label="label"
  >
    <span class="band">{{ card.country }}</span>
    <span class="value">{{ card.value }}</span>
  </div>
</template>

<style scoped>
.unit-card {
  --width: 64px;
  --height: 56px;
  --radius: 6px;
  --band: 16px;
  --code-size: 10px;
  --value-size: 24px;
  --chevron: 22px;

  width: var(--width);
  height: var(--height);
  flex: none;
  border-radius: var(--radius);
  box-sizing: border-box;
}

/* Phone sizes; the desktop sizes follow under the breakpoint */
.size-slot {
  --width: 50px;
  --height: 38px;
  --radius: 5px;
  --band: 12px;
  --code-size: 9px;
  --value-size: 19px;
}

.size-hand {
  --width: 48px;
  --height: 68px;
  --radius: 6px;
  --band: 15px;
  --code-size: 9px;
  --value-size: 26px;
  --chevron: 20px;
}

.size-back {
  --width: 22px;
  --height: 32px;
  --radius: 4px;
  --chevron: 12px;
}

@media (min-width: 720px) {
  .size-slot {
    --width: 64px;
    --height: 56px;
    --radius: 6px;
    --band: 16px;
    --code-size: 10px;
    --value-size: 24px;
  }

  .size-hand {
    --width: 88px;
    --height: 124px;
    --radius: 8px;
    --band: 22px;
    --code-size: 12px;
    --value-size: 44px;
    --chevron: 34px;
  }

  .size-back {
    --width: 48px;
    --height: 68px;
    --radius: 6px;
    --chevron: 20px;
  }
}

.back {
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--border-prominent);
  background: repeating-linear-gradient(135deg, var(--bg-surface-elevated) 0 2px, var(--bg-surface) 2px 6px);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.45);
  color: var(--text-tertiary);
}

.chevrons {
  width: var(--chevron);
  height: var(--chevron);
  display: block;
}

.face {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  overflow: hidden;
  border: 1px solid var(--country);
  background: var(--bg-surface-elevated);
  transition: transform var(--transition-fast), box-shadow var(--transition-fast);
}

.face.size-hand {
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.45);
}

.band {
  height: var(--band);
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--country);
  color: var(--bg-primary);
  font-family: var(--font-mono);
  font-weight: 700;
  font-size: var(--code-size);
  line-height: 1;
}

.value {
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--country);
  font-family: var(--font-display);
  font-weight: 700;
  font-size: var(--value-size);
  line-height: 0.95;
  letter-spacing: -0.02em;
}

.state-selected {
  box-shadow: 0 0 0 2px var(--bg-primary), 0 0 0 4px var(--accent-amber);
}

.state-selected.size-hand {
  transform: translateY(-6px);
  box-shadow: 0 0 0 2px var(--bg-primary), 0 0 0 4px var(--accent-amber);
}

.state-last {
  box-shadow: 0 0 0 2px var(--bg-primary), 0 0 0 4px var(--accent-cyan);
}

.state-claimed {
  filter: saturate(0.5) brightness(0.72);
}

@media (prefers-reduced-motion: reduce) {
  .face {
    transition: none;
  }
}
</style>
