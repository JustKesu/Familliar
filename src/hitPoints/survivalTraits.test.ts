import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { plainText, type ResourceFeature } from '../calculation/resources'
import { magicalCunningSlots } from '../calculation/slotRefresh'
import { SURVIVAL_TRAITS, survivalOptions } from './survivalTraits'

const read = (name: string) => JSON.parse(readFileSync(`data/${name}.json`, 'utf8')) as ResourceFeature[]
const traits = read('species').flatMap((species) => (Array.isArray(species.entries) ? (species.entries as ResourceFeature[]).filter((entry) => typeof entry === 'object' && entry.name) : []))
const features = [...['class-features', 'subclass-features', 'optional-features', 'feats'].flatMap(read), ...traits]
const paladin = [{ className: 'Paladin', classSource: 'XPHB', subclass: null, level: 15 }]

describe('D508: traits that prevent the drop to 0, against the generated data', () => {
	it('finds every row in the real text, with the hit points it leaves', () => {
		expect(survivalOptions(features, paladin, 101).map(({ name, hitPoints }) => [name, hitPoints])).toEqual([
			['Relentless Endurance', 1],
			['Undying Sentinel', 46],
			['Boon of Recovery', 51],
			['Gift of the Protectors', 1],
		])
	})

	it('has a row for every such trait that asks for nothing the app cannot see', () => {
		const found = features.filter((feature) => /\bdrops? to 1 Hit Points? instead\b/i.test(plainText(feature.entries).join(' '))).map((feature) => feature.name)
		expect([...new Set(found)].filter((name) => !(name in SURVIVAL_TRAITS))).toEqual([])
	})
})

describe('magicalCunningSlots (D508)', () => {
	const cunning = features.filter((feature) => feature.name === 'Magical Cunning')
	const master = features.filter((feature) => feature.name === 'Eldritch Master')
	it.each([
		[2, 2, 1],
		[3, 3, 2],
		[3, 1, 1],
		[4, 0, 0],
	])('of %i slots with %i spent gives back %i', (maximum, spent, expected) => {
		expect(magicalCunningSlots(cunning, maximum, spent)).toBe(expected)
	})
	it('gives back all of them with Eldritch Master, none without the feature', () => {
		expect(magicalCunningSlots([...cunning, ...master], 4, 4)).toBe(4)
		expect(magicalCunningSlots([], 4, 4)).toBe(0)
	})
})
