import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { extractSubclassAlwaysPreparedSpells } from '../spells/subclassPreparedSpells'
import { DIVINE_SOUL_AFFINITIES } from '../storage/character'
import { AFFINITY_SPELLS, affinityEntryFor, affinitySwapFor } from './divineSoul'

/* D460: Divine Magic grants the chosen affinity's spell only. Read against the generated data. */
const classes: unknown = JSON.parse(readFileSync('data/classes.json', 'utf8'))
const spells: unknown = JSON.parse(readFileSync('data/spells.json', 'utf8'))
const granted = (affinity: string | null) =>
	extractSubclassAlwaysPreparedSpells(classes, spells, 'Divine Soul', 'XGE', 'Sorcerer', 'XPHB', 20, undefined, 3, affinity).map((s) => s.name)

describe('Divine Soul affinity', () => {
	it.each(DIVINE_SOUL_AFFINITIES)('%s grants only the spell its label names', (affinity) => {
		expect(granted(affinity)).toEqual([AFFINITY_SPELLS[affinity]])
	})

	it('no affinity chosen grants nothing', () => {
		expect(granted(null)).toEqual([])
	})

	it('a swapped Cleric spell stands in for the affinity spell; one the data lacks leaves the original (D465)', () => {
		const withSwap = (name: string) =>
			extractSubclassAlwaysPreparedSpells(classes, spells, 'Divine Soul', 'XGE', 'Sorcerer', 'XPHB', 5, undefined, 3, 'Law', { name, source: 'XPHB', grantedAtLevel: 5 })
		expect(withSwap('Spirit Guardians')).toEqual([
			{ name: 'Spirit Guardians', source: 'XPHB', level: 3, grantedAtLevel: 5, ritual: false, concentration: true, origin: 'subclass', usage: null },
		])
		expect(withSwap('No Such Spell').map((s) => s.name)).toEqual(['Bless'])
	})

	it('a swap counts from Sorcerer 4 and while its level is held (D465)', () => {
		const at = (level: number) => ({ className: 'Sorcerer', classSource: 'XPHB', subclass: 'Divine Soul', level })
		const swap = (grantedAtLevel: number) => ({ name: 'Aid', source: 'XPHB', grantedAtLevel })
		expect(affinitySwapFor(at(4), 'Law', swap(4))).toEqual(swap(4))
		expect(affinitySwapFor(at(3), 'Law', swap(3))).toBeNull()
		expect(affinitySwapFor(at(4), 'Law', swap(5))).toBeNull()
		expect(affinitySwapFor(at(4), undefined, swap(4))).toBeNull()
		expect(affinitySwapFor({ ...at(4), subclass: 'Draconic Sorcery' }, 'Law', swap(4))).toBeNull()
	})

	it('affinityEntryFor answers only for the XPHB Sorcerer Divine Soul', () => {
		expect(affinityEntryFor({ className: 'Sorcerer', classSource: 'XPHB', subclass: 'Divine Soul' }, 'Law')).toBe('Law')
		expect(affinityEntryFor({ className: 'Sorcerer', classSource: 'XPHB', subclass: 'Draconic Sorcery' }, 'Law')).toBeNull()
	})
})
