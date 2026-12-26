import { describe, expect, it } from 'vitest'
import type { Character } from '../storage/character'
import { computeArmourClass, type EquippedGear } from './armourClass'
import { initiativeFeatureBonuses, saveFeatureBonuses, skillFeatureBonuses } from './featureModifierBonuses'
import { computeInitiative } from './initiative'
import { computeSkill } from './skills'

function character(className: string, subclass: string | null, level: number, scores: Partial<Record<string, number>> = {}, option?: [string, string]): Character {
	return {
		id: 'x',
		name: 'X',
		classes: [{ className, classSource: 'XPHB', subclass, level }],
		abilityScores: { method: 'roll', scores: { strength: 10, dexterity: 10, constitution: 10, intelligence: 10, wisdom: 10, charisma: 10, ...scores } },
		...(option ? { classFeatureChoices: [{ className, classSource: 'XPHB', featureName: option[0], grantedAtLevel: 1, optionName: option[1] }] } : {}),
	}
}

describe('ability-modifier bonuses written only in feature text', () => {
	it('Thaumaturge and Magician: +WIS to their two skills, minimum +1, and only for that option', () => {
		const thaumaturge = character('Cleric', null, 1, { wisdom: 16 }, ['Divine Order', 'Thaumaturge'])
		for (const skill of ['arcana', 'religion'] as const) expect(computeSkill(skill, thaumaturge)).toMatchObject({ value: { modifier: 3 } })
		expect(computeSkill('nature', thaumaturge)).toMatchObject({ value: { modifier: 0 } })
		const magician = character('Druid', null, 1, { wisdom: 8 }, ['Primal Order', 'Magician'])
		expect(skillFeatureBonuses('nature', magician, [], [])).toEqual([{ source: 'Magician', amount: 1 }])
		expect(skillFeatureBonuses('arcana', character('Cleric', null, 1, { wisdom: 16 }, ['Divine Order', 'Protector']), [], [])).toEqual([])
	})

	it('Otherworldly Glamour reaches every Charisma skill, Elegant Courtier only Persuasion from Fighter 7', () => {
		const wanderer = character('Ranger', 'Fey Wanderer', 3, { wisdom: 14 })
		for (const skill of ['deception', 'intimidation', 'performance', 'persuasion']) expect(skillFeatureBonuses(skill, wanderer, [], [])).toEqual([{ source: 'Otherworldly Glamour', amount: 2 }])
		expect(skillFeatureBonuses('persuasion', character('Fighter', 'Samurai', 7, { wisdom: 14 }), [], [])).toEqual([{ source: 'Elegant Courtier', amount: 2 }])
		expect(skillFeatureBonuses('persuasion', character('Fighter', 'Samurai', 6, { wisdom: 14 }), [], [])).toEqual([])
	})

	it('Rakish Audacity and Tactical Wit raise initiative and never lower it', () => {
		expect(computeInitiative(character('Rogue', 'Swashbuckler', 3, { dexterity: 16, charisma: 14 }))).toMatchObject({ value: 5 })
		expect(initiativeFeatureBonuses(character('Rogue', 'Swashbuckler', 3, { charisma: 8 }), [], [])).toEqual([{ source: 'Rakish Audacity', amount: 0 }])
		expect(initiativeFeatureBonuses(character('Wizard', 'War Magic', 3, { intelligence: 16 }), [], [])).toEqual([{ source: 'Tactical Wit', amount: 3 }])
	})

	it('Hungering Might: Constitution saves only', () => {
		const warden = character('Ranger', 'Hollow Warden', 7, { wisdom: 16 })
		expect(saveFeatureBonuses('constitution', warden, [], [])).toEqual([{ source: 'Hungering Might', amount: 3 }])
		expect(saveFeatureBonuses('wisdom', warden, [], [])).toEqual([])
	})

	it('Soul of the Forge: +1 AC in heavy armour only', () => {
		const gear = (category: 'heavy' | 'medium'): EquippedGear => ({
			armour: { name: 'Suit', source: 'XPHB', category, baseAc: 14, stealthDisadvantage: false, strengthRequirement: null, magicBonus: { total: 0, contributions: [] } },
			shield: null,
			carriedArmourNotWorn: [],
			unresolved: [],
			incompleteArmour: [],
		}) as unknown as EquippedGear
		const forge = character('Cleric', 'Forge Domain', 6)
		const source = (worn: 'heavy' | 'medium', who: Character) => {
			const ac = computeArmourClass(who, gear(worn))
			return ac.status === 'known' && ac.breakdown.some((row) => row.source === 'Soul of the Forge')
		}
		expect(source('heavy', forge)).toBe(true)
		expect(source('medium', forge)).toBe(false)
		expect(source('heavy', character('Cleric', 'Forge Domain', 5))).toBe(false)
	})
})
