import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { extractSubclassAlwaysPreparedSpells } from '../spells/subclassPreparedSpells'
import { DIVINE_SOUL_AFFINITIES } from '../storage/character'
import { AFFINITY_SPELLS, affinityEntryFor } from './divineSoul'

/* D459: Divine Magic grants the chosen affinity's spell only. Read against the generated data. */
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

	it('affinityEntryFor answers only for the XPHB Sorcerer Divine Soul', () => {
		expect(affinityEntryFor({ className: 'Sorcerer', classSource: 'XPHB', subclass: 'Divine Soul' }, 'Law')).toBe('Law')
		expect(affinityEntryFor({ className: 'Sorcerer', classSource: 'XPHB', subclass: 'Draconic Sorcery' }, 'Law')).toBeNull()
	})
})
