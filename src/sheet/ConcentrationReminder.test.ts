import { describe, expect, it } from 'vitest'
import { concentrationDc } from './ConcentrationReminder'

describe('concentrationDc (D486)', () => {
	it('is 10 or half the damage rounded down, at most 30', () => {
		expect([1, 21, 22, 27, 60, 200].map(concentrationDc)).toEqual([10, 10, 11, 13, 30, 30])
	})
})
