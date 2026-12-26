import { describe, expect, it } from 'vitest'
import { optionalFeatureChoicesFor, subclassOptionPrerequisites } from '../optionalFeatures/optionalFeatureData'
import { subclassFeatureTypesFor } from '../subclass/subclassData'
import type { Character } from '../storage/character'
import { hasFightingStyle } from './fightingStyles'

/* D463: Champion's Additional Fighting Style sits in the subclass's featProgression, not in optionalfeatureProgression. */
const CHAMPION = {
	entryType: 'subclass',
	name: 'Champion',
	shortName: 'Champion',
	source: 'XPHB',
	className: 'Fighter',
	classSource: 'XPHB',
	featProgression: [{ name: 'Fighting Style', category: ['FS'], progression: { '7': 1 } }],
}
const FEATS = [
	{ name: 'Defense', source: 'XPHB', category: 'FS', entries: ['+1 AC.'], prerequisite: [{ feature: ['Fighting Style'] }] },
	{ name: 'Alert', source: 'XPHB', category: 'O', entries: ['Alert.'] },
]
const at = (level: number) => optionalFeatureChoicesFor([CHAMPION], [], FEATS, 'Fighter', 'XPHB', 'Champion', 'XPHB', level)

describe("a subclass's extra Fighting Style", () => {
	it('is one Fighting Style feat from Fighter 7 on', () => {
		expect(at(6)).toBeNull()
		expect(at(7)).toMatchObject({ featureType: 'FS:C', count: 1, options: [{ name: 'Defense' }] })
		expect(subclassFeatureTypesFor([CHAMPION], 'Fighter', 'XPHB', 'Champion')).toEqual(['FS:C'])
	})

	it('meets the feat\'s own "Fighting Style feature" prerequisite', () => {
		expect(subclassOptionPrerequisites(at(7)!.options[0], 'Fighter', 7, 'Champion').eligible).toBe(true)
	})

	it('counts in the calculations like the class style', () => {
		const champion: Character = { id: 'c', name: 'C', classes: [{ className: 'Fighter', classSource: 'XPHB', subclass: 'Champion', level: 7 }], optionalFeatureChoices: [{ featureType: 'FS:C', choices: [{ name: 'Defense', source: 'XPHB' }] }] }
		expect(hasFightingStyle(champion, [], 'Defense')).toBe(true)
		expect(hasFightingStyle({ ...champion, optionalFeatureChoices: [] }, [], 'Defense')).toBe(false)
	})
})
