import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { computeCharacterResources, plainText, subLimitKey, type AbilityScores, type ResourceFeature } from './resources'
import { SLOT_REFRESHES, slotOffers, slotRefreshes } from './slotRefresh'
import { ABILITIES } from '../abilities/abilityScores'
import { known } from './types'
import type { Character } from '../storage/character'

const read = (name: string) => JSON.parse(readFileSync(`data/${name}.json`, 'utf8')) as ResourceFeature[]
const features = ['class-features', 'subclass-features', 'optional-features', 'feats'].flatMap(read)
const textOf = (feature: ResourceFeature) => plainText(feature.entries).join(' ').replace(/\s+/g, ' ')

describe('D507: uses a spell slot buys back, against the generated data', () => {
	it('finds every row of the table in the real text', () => {
		expect([...slotRefreshes(features).keys()].sort()).toEqual(Object.keys(SLOT_REFRESHES).sort())
	})

	it('has a row for every feature whose text offers it', () => {
		const offered =
			/\bunless you expend an? [^.]*\bslot\b|\bexpend a spell slot to create one\b|\brestore your use of (?:it|this feature) by expending\b|\bexpend an? [^.]*\bslot\b[^.]*\b(?:restore your use|regain one expended use)\b|\bregain uses by expending\b|\bgive yourself one use by expending\b/i
		const covered = new Set(Object.entries(SLOT_REFRESHES).map(([name, row]) => row.grantedBy ?? name))
		// Beguiling Magic is bought back with Bardic Inspiration (POOL_REFRESHES, D515), Strixhaven Mascot is hidden (D200).
		expect([...new Set(features.filter((feature) => offered.test(textOf(feature))).map((feature) => feature.name))].filter((name) => !covered.has(name))).toEqual(['Beguiling Magic', 'Strixhaven Mascot'])
	})

	it('has a counter for every row', () => {
		const character: Character = { id: 'c', name: 'Test', classes: [{ className: 'Bard', classSource: 'XPHB', subclass: null, level: 20 }] }
		const scores = Object.fromEntries(ABILITIES.map((ability) => [ability, known({ score: 18, modifier: 4 }, [])])) as unknown as AbilityScores
		const resources = computeCharacterResources(character, read('classes'), features.filter((feature) => feature.name in SLOT_REFRESHES), [], scores)
		const counts = Object.fromEntries(Object.entries(SLOT_REFRESHES).map(([name, { limit }]) => [name, resources.find((resource) => resource.name === (limit ? subLimitKey(name, limit) : name))?.max]))
		// Wild Shape counts from the Druid table, which this Bard does not have.
		expect(Object.entries(counts).filter(([, max]) => max?.status !== 'known').map(([name]) => name)).toEqual(['Wild Shape'])
		expect(Object.entries(counts).filter(([, max]) => max?.status === 'known' && max.value !== 1).map(([name]) => name)).toEqual(['Bardic Inspiration', 'Moonlight Step'])
	})
})

describe('slotOffers', () => {
	const maxima = { ordinary: [4, 3, 2, 0, 0, 0, 0, 0, 0], pact: 2, pactSlotLevel: 3 }

	it('takes the lowest slot left that is high enough', () => {
		expect(slotOffers({ level: 2 }, maxima, { ordinary: { 2: 3 } })).toEqual([
			{ pool: 'ordinary', level: 3, empty: false },
			{ pool: 'pact', level: 3, empty: false },
		])
	})

	it('says when every slot that would do is spent', () => {
		expect(slotOffers({ level: 3 }, maxima, { ordinary: { 3: 2 }, pact: 2 })).toEqual([
			{ pool: 'ordinary', level: 3, empty: true },
			{ pool: 'pact', level: 3, empty: true },
		])
	})

	it('leaves out a pool that never has such a slot', () => {
		expect(slotOffers({ level: 1, pactOnly: true }, maxima, {})).toEqual([{ pool: 'pact', level: 3, empty: false }])
		expect(slotOffers({ level: 4 }, maxima, {})).toEqual([])
		expect(slotOffers({ level: 5, exact: true }, { ordinary: [4, 3, 3, 3, 0, 1], pact: 0, pactSlotLevel: 0 }, {})).toEqual([])
	})
})
