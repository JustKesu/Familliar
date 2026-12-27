import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EMPTY_FILTER, filterMonsters, filterOptions } from './bestiaryFilter'
import type { Monster } from './monsterData'

const monsters = JSON.parse(readFileSync('data/monsters.json', 'utf8')) as Monster[]
const names = (patch: Partial<typeof EMPTY_FILTER>): string[] => filterMonsters(monsters, { ...EMPTY_FILTER, ...patch }).map((monster) => monster.name)

describe('Bestiary filters over the real data', () => {
	it('an environment includes the monsters that live in any, and "any" is not a choice of its own', () => {
		const forest = names({ environment: 'forest' })
		const expected = monsters.filter((monster) => monster.environment?.includes('forest') || monster.environment?.includes('any'))
		expect(forest).toHaveLength(expected.length)
		expect(forest).toContain('Bandit Captain')
		expect(filterOptions(monsters).environments).not.toContain('any')
	})

	it('CR fractions, type and book combine', () => {
		const found = names({ crMin: 0.125, crMax: 0.5, type: 'beast', source: 'XMM' })
		const expected = monsters.filter((monster) => ['1/8', '1/4', '1/2'].includes(monster.cr) && monster.type !== undefined && JSON.stringify(monster.type).includes('beast') && monster.source === 'XMM')
		expect(found).toHaveLength(expected.length)
		expect(found.length).toBeGreaterThan(0)
	})
})
