import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { resourceCandidateName } from '../sheet/featureActionRowData'
import { POOL_REFRESHES, poolRefreshes } from './poolRefresh'
import { plainText, type ResourceFeature } from './resources'

const read = (name: string) => JSON.parse(readFileSync(`data/${name}.json`, 'utf8')) as ResourceFeature[]
const features = ['class-features', 'subclass-features', 'optional-features', 'feats', 'species'].flatMap(read)
const textOf = (feature: ResourceFeature) => plainText(feature.entries).join(' ').replace(/\s+/g, ' ')

describe('D515: uses another pool buys back, against the generated data', () => {
	it('finds every row of the table in the real text', () => {
		expect([...poolRefreshes(features).keys()].sort()).toEqual(Object.keys(POOL_REFRESHES).sort())
	})

	it('has a row for every feature whose text offers it for something other than a spell slot', () => {
		const offered = /\bunless you (?:expend|spend|destroy|sacrifice) (?![^.]*\bslot\b)[^.]*\brestore your use\b|\brestore (?:your|a) use of (?:it|the feature|this feature) by expending (?![^.]*\bslot\b)/i
		// Ghost Walk is paid with a soul trinket, which the app does not count.
		expect([...new Set(features.filter((feature) => offered.test(textOf(feature))).map((feature) => feature.name))].filter((name) => !(name in POOL_REFRESHES))).toEqual(['Ghost Walk'])
	})

	it('files each of them under its own use, not under the pool it names', () => {
		const held = features.filter((feature) => feature.name in POOL_REFRESHES)
		expect(held.map(resourceCandidateName)).toEqual(held.map((feature) => feature.name))
	})
})
