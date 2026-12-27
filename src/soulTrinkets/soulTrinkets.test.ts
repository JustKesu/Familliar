import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { plainText } from '../calculation/resources'
import { afterLongRest, afterShortRest } from '../rest/rest'
import type { CharacterPlayState } from '../storage/character'
import { heldSoulTrinkets, lifeEssenceSaveAdvantages, maxSoulTrinkets, soulTrinketsWithin } from './soulTrinkets'

const phantom = (level: number) => [{ className: 'Rogue', classSource: 'XPHB', subclass: 'Phantom', level }]

describe('soul trinkets (D516)', () => {
	it('match what the real text says', () => {
		const features = JSON.parse(readFileSync('data/subclass-features.json', 'utf8')) as { name: string; level: number; entries: unknown }[]
		const tokens = features.filter((feature) => feature.name === 'Tokens of the Departed')
		expect(tokens.map((feature) => feature.level)).toEqual([9])
		const text = plainText(tokens[0].entries).join(' ')
		expect(text).toContain('You gain two soul trinkets')
		expect(text).toContain('maximum of two soul trinkets')
		expect(text).toContain('Rogue levels 13 (three trinkets) and 17 (four trinkets)')
		expect(text).toContain('with fewer than two soul trinkets, you gain soul trinkets until you have two')
		expect(text).toMatch(/at least one soul trinket, you have Advantage on Death Saving Throws? and Constitution saving throws/)
	})

	it('the maximum grows with Rogue levels, for a Phantom only', () => {
		expect([8, 9, 12, 13, 16, 17, 20].map((level) => maxSoulTrinkets(phantom(level)))).toEqual([0, 2, 2, 3, 3, 4, 4])
		expect(maxSoulTrinkets([{ ...phantom(20)[0], subclass: 'Thief' }])).toBe(0)
	})

	it('a higher maximum brings no trinket, a lower one takes the extra', () => {
		expect([9, 13, 17].map((level) => heldSoulTrinkets(undefined, phantom(level)))).toEqual([2, 2, 2])
		expect(soulTrinketsWithin(4, phantom(16))).toBe(3)
		expect(soulTrinketsWithin(4, phantom(8))).toBeUndefined()
		expect(soulTrinketsWithin(0, phantom(9))).toBe(0)
	})

	it('a Long Rest fills up to two and keeps more, a Short Rest changes nothing', () => {
		const rested = (soulTrinkets: number) => afterLongRest(10, { soulTrinkets } as CharacterPlayState, 10).soulTrinkets
		expect([0, 1, 3, 4].map(rested)).toEqual([2, 2, 3, 4])
		expect(afterLongRest(10, {}, 10)).not.toHaveProperty('soulTrinkets')
		expect(afterShortRest(10, { soulTrinkets: 0 }, [], null)).not.toHaveProperty('soulTrinkets')
	})

	it('Life Essence needs one', () => {
		expect(lifeEssenceSaveAdvantages(0)).toEqual([])
		expect(lifeEssenceSaveAdvantages(1)).toHaveLength(2)
	})
})
