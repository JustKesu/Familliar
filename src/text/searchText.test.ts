import { describe, expect, it } from 'vitest'
import { matchesSearch } from './searchText'

describe('matchesSearch', () => {
	it.each([
		["Hunter's Mark", 'hunter’s mark'],
		["Hunter's Mark", 'HUNTERS  mark '],
		["Syluné's Viper", 'sylune'],
		["Will-o'-Wisp", 'will o wisp'],
		['Half Plate Armor', 'half-plate'],
		['Carpet of Flying, 3 ft. × 5 ft.', '3 ft. x 5 ft.'],
		['Fireball', '  '],
	])('finds %s by "%s"', (name, query) => {
		expect(matchesSearch(name, query)).toBe(true)
	})

	it('still needs the text in the name', () => {
		expect(matchesSearch('Fire Bolt', 'fireball')).toBe(false)
	})
})
