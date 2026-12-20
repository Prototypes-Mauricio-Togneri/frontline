import {describe, expect, it, vi} from 'vitest'
import {createMatchCode, isMatchCode, normaliseMatchCode} from '@/match/codes'

const ALPHABET = 'ACEFGHJKMNPQRTUVWXY34679'

describe('codes', () => {
  describe('createMatchCode', () => {
    it('should make a 4-character code from the unambiguous alphabet', () => {
      for (let i = 0; i < 200; i++) {
        const code = createMatchCode()

        expect(code).toHaveLength(4)
        expect([...code].every((char) => ALPHABET.includes(char))).toBe(true)
      }
    })

    it('should reach both ends of the alphabet', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0)
      expect(createMatchCode()).toBe('AAAA')

      vi.spyOn(Math, 'random').mockReturnValue(0.999)
      expect(createMatchCode()).toBe('9999')
    })
  })

  describe('normaliseMatchCode', () => {
    it('should strip whitespace and upper-case the input', () => {
      expect(normaliseMatchCode(' ac\te f\n')).toBe('ACEF')
    })
  })

  describe('isMatchCode', () => {
    it('should accept a 4-character code from the alphabet', () => {
      expect(isMatchCode('AC79')).toBe(true)
    })

    it('should refuse the wrong length', () => {
      expect(isMatchCode('ACE')).toBe(false)
      expect(isMatchCode('ACEFG')).toBe(false)
      expect(isMatchCode('')).toBe(false)
    })

    it('should refuse ambiguous or lower-case characters', () => {
      for (const ambiguous of 'OD0IL1S5B8Z2') {
        expect(isMatchCode(`ACE${ambiguous}`)).toBe(false)
      }

      expect(isMatchCode('acef')).toBe(false)
    })
  })
})
