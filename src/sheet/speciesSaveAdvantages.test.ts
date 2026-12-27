import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { SPECIES_SAVE_ADVANTAGES, speciesSaveAdvantages } from './speciesSaveAdvantages'

interface SpeciesRecord {
	name: string
	source: string
	entries?: unknown[]
}

describe('SPECIES_SAVE_ADVANTAGES — against the generated data (D314)', () => {
	const species = JSON.parse(readFileSync('data/species.json', 'utf8')) as SpeciesRecord[]
	const traitNames = new Map(
		species.map((record) => [
			`${record.name}|${record.source}`,
			new Set((record.entries ?? []).flatMap((child) => (child && typeof child === 'object' && 'name' in child && typeof child.name === 'string' ? [child.name] : []))),
		]),
	)

	it.each(SPECIES_SAVE_ADVANTAGES.flatMap((entry) => entry.records.map((record) => [record, entry.trait])))('%s carries %s', (record, trait) => {
		expect(traitNames.get(record)?.has(trait)).toBe(true)
	})
})

const lines = (of: Parameters<typeof speciesSaveAdvantages>[0]) => speciesSaveAdvantages(of).map(({ line }) => line)

describe('speciesSaveAdvantages', () => {
	it('Gnome lineages get Gnomish Cunning', () => {
		expect(lines({ name: 'Gnome; Rock Gnome Lineage', source: 'XPHB' })).toEqual(['Advantage on Intelligence, Wisdom and Charisma saves (Gnomish Cunning)'])
	})

	it('an Elf lineage gets Fey Ancestry', () => {
		expect(lines({ name: 'Elf; Drow Lineage', source: 'XPHB' })).toEqual(['Advantage on saves to avoid or end Charmed (Fey Ancestry)'])
	})

	it('Tortle gets the conditional Shell Defense line', () => {
		expect(lines({ name: 'Tortle', source: 'MPMM' })).toEqual(['Advantage on Strength and Constitution saves while in your shell (Shell Defense)'])
	})

	it('a species with two traits gets two lines; one without an entry or no species gets none', () => {
		expect(lines({ name: 'Yuan-Ti', source: 'MPMM' })).toEqual(['Advantage on saves to avoid or end Poisoned (Poison Resilience)', 'Advantage on saves against spells (Magic Resistance)'])
		expect(lines({ name: 'Human', source: 'XPHB' })).toEqual([])
		expect(lines(undefined)).toEqual([])
	})
})
