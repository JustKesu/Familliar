import { describe, expect, it } from 'vitest'
import type { SpellRange } from '../spells/spellDetailData'
import { formatCastingTime, formatDuration, formatRange, formatScalingLevelDice, spellRange } from './spellFormatting'

describe('formatDuration (D454)', () => {
	it('reads a permanent duration that also ends on a trigger (Glyph of Warding, Symbol)', () => {
		expect(formatDuration([{ type: 'permanent', ends: ['dispel', 'trigger'] }])).toBe('Until dispelled or triggered')
		expect(formatDuration([{ type: 'permanent', ends: ['dispel'] }])).toBe('Until dispelled')
	})
})

describe('text that carries 5etools markup', () => {
	it('shows the words of a casting time condition, not the tag', () => {
		expect(formatCastingTime([{ number: 1, unit: 'bonus', condition: 'after hitting with a weapon or an {@variantrule Unarmed Strike|XPHB}' }])).toBe(
			'1 bonus action (after hitting with a weapon or an Unarmed Strike)',
		)
	})

	it("names the fill-in of Green-Flame Blade's scaling", () => {
		expect(formatScalingLevelDice([{ label: 'Fire', scaling: { '1': '{{spellcasting_mod}}', '5': '1d8 + {{spellcasting_mod}}' } }])).toEqual([
			'Fire: spellcasting modifier (1-4), 1d8 + spellcasting modifier (5+)',
		])
	})
})

describe('formatRange', () => {
	it('pluralizes a foot distance as "feet", not "foots"', () => {
		expect(formatRange({ type: 'point', distance: { type: 'feet', amount: 60 } })).toBe('60 feet')
	})

	it('keeps the singular "foot" at a distance of one', () => {
		expect(formatRange({ type: 'point', distance: { type: 'feet', amount: 1 } })).toBe('1 foot')
	})

	it('pluralizes miles with a plain -s', () => {
		expect(formatRange({ type: 'point', distance: { type: 'miles', amount: 2 } })).toBe('2 miles')
		expect(formatRange({ type: 'point', distance: { type: 'miles', amount: 1 } })).toBe('1 mile')
	})

	it('labels the special point-distance types', () => {
		expect(formatRange({ type: 'point', distance: { type: 'self' } })).toBe('Self')
		expect(formatRange({ type: 'point', distance: { type: 'touch' } })).toBe('Touch')
	})

	it('uses the attributive singular for an area shape ("30-foot cone")', () => {
		const cone: SpellRange = { type: 'cone', distance: { type: 'feet', amount: 30 } }
		expect(formatRange(cone)).toBe('30-foot cone')
	})

	it('returns "Unknown" when the range is absent', () => {
		expect(formatRange(undefined)).toBe('Unknown')
	})
})

describe('spellRange (D478)', () => {
	const range = { type: 'point', distance: { type: 'feet', amount: 15 } } as SpellRange
	it('doubles the 2024 Spare the Dying at levels 5, 11 and 17', () => {
		const spell = { name: 'Spare the Dying', source: 'XPHB', range }
		expect([1, 4, 5, 10, 11, 16, 17].map((level) => spellRange(spell, level))).toEqual(['15 feet', '15 feet', '30 feet', '30 feet', '60 feet', '60 feet', '120 feet'])
	})

	it('leaves every other spell alone', () => {
		expect(spellRange({ name: 'Guidance', source: 'XPHB', range }, 17)).toBe('15 feet')
	})
})
