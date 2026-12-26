import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ALLEGIANCE_CANTRIPS, DAMAGE_TYPE_CHOICES, damageTypeOptionLabel, ENERGY_BOON_COUNT, ENERGY_BOON_TYPES, isEnergyBoon } from './damageTypeChoices'

type Feature = { name: string; className: string; level: number; subclassShortName: string; entries: unknown }
type Subclass = { entryType: string; name: string; shortName?: string; className: string }

const read = <T,>(file: string): T[] => Object.values(JSON.parse(readFileSync(`data/${file}`, 'utf8')) as Record<string, T>).flat() as T[]

describe('damage type choices against the data (D473)', () => {
	const features = read<Feature>('subclass-features.json')
	const subclasses = read<Subclass>('classes.json').filter((entry) => entry.entryType === 'subclass')

	it.each(DAMAGE_TYPE_CHOICES.map((choice) => [choice.feature, choice] as const))('%s is where the data has it and offers what its text names', (name, choice) => {
		const feature = features.find((entry) => entry.name === name && entry.className === choice.className)!
		expect(feature.level).toBe(choice.level)
		expect(subclasses.some((entry) => entry.name === choice.subclass && entry.shortName === feature.subclassShortName)).toBe(true)
		const text = JSON.stringify(feature.entries)
		// Fiendish Resilience names no list, only "other than Force".
		if (name === 'Fiendish Resilience') expect([text.includes('other than Force'), Object.keys(choice.options).length]).toEqual([true, 12])
		else for (const [option, type] of Object.entries(choice.options)) expect(text.toLowerCase()).toMatch(new RegExp(`${option.toLowerCase()}[^]*${type}|${type}`))
	})

	it('Boon of Energy Resistance offers the types and the count of its resist field (D474)', () => {
		const boon = read<{ name: string; source: string; resist?: unknown }>('feats.json').find(isEnergyBoon)!
		expect(boon.resist).toEqual([{ choose: { from: ENERGY_BOON_TYPES, count: ENERGY_BOON_COUNT } }])
	})

	it('each of the Dead Three has its cantrip in the data', () => {
		const text = JSON.stringify(features.find((entry) => entry.name === 'Dread Allegiance')!.entries).toLowerCase()
		const allegiance = DAMAGE_TYPE_CHOICES.find((choice) => choice.feature === 'Dread Allegiance')!
		expect(Object.keys(ALLEGIANCE_CANTRIPS)).toEqual(Object.keys(allegiance.options))
		// One table row: god, resistance, cantrip.
		for (const [god, cantrip] of Object.entries(ALLEGIANCE_CANTRIPS)) expect(text).toMatch(new RegExp(`"[^"]*${god.toLowerCase()}[^"]*","[^"]*${allegiance.options[god]}[^"]*","[^"]*${cantrip.toLowerCase()}`))
		expect(damageTypeOptionLabel(allegiance, 'Bane')).toBe('Bane (Psychic)')
	})
})
