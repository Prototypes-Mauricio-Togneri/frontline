import {mount} from '@vue/test-utils'
import {describe, expect, it} from 'vitest'
import UnitCard from '@/components/board/unit_card.vue'
import {UNIT_NAMES} from '@/game/cards'

const UK_TANK = {
  country: 'GBR',
  value: 6,
} as const

describe('unit_card', () => {
  it('should show the country code and value, named by the full card name', () => {
    const wrapper = mount(UnitCard, {
      props: {
        card: UK_TANK,
        size: 'hand',
      },
    })

    expect(wrapper.get('.band').text()).toBe('GBR')
    expect(wrapper.get('.value').text()).toBe('6')
    expect(wrapper.get('[role="img"]').attributes('aria-label')).toBe('UK Tank (6)')
  })

  it('should not print the unit name on the card', () => {
    const wrapper = mount(UnitCard, {
      props: {
        card: UK_TANK,
        size: 'slot',
      },
    })

    expect(wrapper.text()).not.toContain(UNIT_NAMES[6])
  })

  it('should show a back with no text when it has no card', () => {
    const wrapper = mount(UnitCard, {
      props: {
        card: null,
        size: 'back',
      },
    })

    expect(wrapper.classes()).toContain('back')
    expect(wrapper.text()).toBe('')
    expect(wrapper.attributes('aria-hidden')).toBe('true')
  })

  it('should mark its state', () => {
    for (const state of [
      'selected',
      'last',
      'claimed',
    ] as const) {
      const wrapper = mount(UnitCard, {
        props: {
          card: UK_TANK,
          size: 'hand',
          state: state,
        },
      })

      expect(wrapper.classes()).toContain(`state-${state}`)
    }
  })
})
