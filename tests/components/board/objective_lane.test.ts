import {mount} from '@vue/test-utils'
import {describe, expect, it} from 'vitest'
import ObjectiveLane from '@/components/board/objective_lane.vue'
import {parseCardId} from '@/game/cards'
import type {Card} from '@/game/cards'
import type {ObjectiveState, PlayerSeat} from '@/game/types'

/**
 * Builds cards from their ids.
 * @param ids - Card ids such as `"USA-4"`
 * @returns The cards
 */
function cards(...ids: string[]): Card[] {
  return ids.map((id) => {
    const card = parseCardId(id)

    if (card === null) {
      throw new Error(`Not a card: ${id}`)
    }

    return card
  })
}

/**
 * Builds an objective.
 * @param seat0 - Card ids on seat 0's side
 * @param seat1 - Card ids on seat 1's side
 * @param claimedBy - Seat holding it, if any
 * @returns The objective
 */
function objective(seat0: string[], seat1: string[], claimedBy: PlayerSeat | null = null): ObjectiveState {
  return {
    sides: [
      cards(...seat0),
      cards(...seat1),
    ],
    claimedBy: claimedBy,
    firstComplete: null,
  }
}

describe('objective_lane', () => {
  it('should draw 3 slots a side, empty ones dashed, with the letter between them', () => {
    const wrapper = mount(ObjectiveLane, {
      props: {
        letter: 'C',
        objective: objective(['USA-4'], [
          'FRA-2',
          'FRA-3',
        ]),
        seat: 0,
      },
    })

    expect(wrapper.get('.chip').text()).toBe('C')
    expect(wrapper.findAll('.own-side [role="img"]')).toHaveLength(1)
    expect(wrapper.findAll('.own-side .slot')).toHaveLength(2)
    expect(wrapper.findAll('.opponent-side [role="img"]')).toHaveLength(2)
    expect(wrapper.findAll('.opponent-side .slot')).toHaveLength(1)
  })

  it('should put the viewer\'s cards on their own side', () => {
    const wrapper = mount(ObjectiveLane, {
      props: {
        letter: 'A',
        objective: objective(['USA-4'], ['FRA-2']),
        seat: 1,
      },
    })

    expect(wrapper.get('.own-side [role="img"]').attributes('aria-label')).toBe('France Machine Gun (2)')
  })

  it('should ignore taps while not playable', async () => {
    const wrapper = mount(ObjectiveLane, {
      props: {
        letter: 'A',
        objective: objective([], []),
        seat: 0,
      },
    })

    await wrapper.trigger('click')

    expect(wrapper.attributes('disabled')).toBeDefined()
    expect(wrapper.emitted('play')).toBeUndefined()
  })

  it('should play when tapped while playable, and mark the slot the card goes to', async () => {
    const wrapper = mount(ObjectiveLane, {
      props: {
        letter: 'A',
        objective: objective(['USA-4'], []),
        seat: 0,
        playable: true,
      },
    })

    await wrapper.trigger('click')

    expect(wrapper.emitted('play')).toHaveLength(1)
    expect(wrapper.findAll('.own-side .slot.target')).toHaveLength(1)
    expect(wrapper.attributes('aria-label')).toBe('Objective A, play here. Your side: USA Sniper (4). Opponent\'s side: empty.')
  })

  it('should show the holder\'s callsign on a claimed objective, on their side', () => {
    const wrapper = mount(ObjectiveLane, {
      props: {
        letter: 'B',
        objective: objective([
          'USA-4',
          'USA-5',
          'USA-6',
        ], ['FRA-2'], 1),
        seat: 0,
        holder: 'Kestrel the Unbelievably Long Callsign',
      },
    })

    expect(wrapper.classes()).toContain('claimed-opponent')
    expect(wrapper.get('.opponent-side .holder').text()).toBe('Kestrel the Unbelievably Long Callsign')
    expect(wrapper.find('.own-side .holder').exists()).toBe(false)
    expect(wrapper.attributes('aria-label')).toBe('Objective B, held by Kestrel the Unbelievably Long Callsign. '
      + 'Your side: USA Sniper (4), USA Humvee (5), USA Tank (6). Opponent\'s side: France Machine Gun (2).')
  })

  it('should outline the opponent\'s last card', () => {
    const [last] = cards('FRA-3')
    const wrapper = mount(ObjectiveLane, {
      props: {
        letter: 'D',
        objective: objective(['USA-4'], [
          'FRA-2',
          'FRA-3',
        ]),
        seat: 0,
        lastCard: last ?? null,
      },
    })

    expect(wrapper.findAll('.state-last')).toHaveLength(1)
    expect(wrapper.get('.state-last').attributes('aria-label')).toBe('France Mortar (3)')
  })
})
