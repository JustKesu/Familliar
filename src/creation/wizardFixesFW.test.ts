import { describe, expect, it, vi } from 'vitest'
import type { Character } from '../storage/character'
import type { CharacterStore } from '../storage/characterStore'
import { stampFromSlots } from './grantSlots'
import {
	classesNeedingGrantSlots,
	classPicksComplete,
	emptyWizardData,
	isStepComplete,
	saveCharacter,
	unfinishedHeldClasses,
	wizardDataFromCharacter,
	wizardReducer,
	type ClassPickRequirements,
	type WizardControllerState,
	type WizardData,
} from './wizardState'

/* D461: the fixes from docs/REPORT-BUGS-wizard.md that live in the wizard's state and save. */

const XPHB = 'XPHB'
const UNKNOWN: ClassPickRequirements = { subclass: null, fightingStyle: null, masteryCount: null, optionalFeatureCount: null, skillCount: null, classFeatureNames: null }

function stateOf(data: Partial<WizardData>): WizardControllerState {
	return { step: 'class', data: { ...emptyWizardData(), ...data } }
}

describe('lowering a new character’s level', () => {
	it('drops Expertise only when the level is known to grant none', () => {
		const ranger = stateOf({ classChoice: { className: 'Ranger', classSource: XPHB, level: 1 }, expertiseSkills: ['stealth'] })
		expect(wizardReducer(ranger, { type: 'pruneClassPicks', requirements: { ...UNKNOWN, expertiseCount: 0 } }).data.expertiseSkills).toEqual([])
		expect(wizardReducer(ranger, { type: 'pruneClassPicks', requirements: { ...UNKNOWN, expertiseCount: 1 } })).toBe(ranger)
		expect(wizardReducer(ranger, { type: 'pruneClassPicks', requirements: { ...UNKNOWN, expertiseCount: null } })).toBe(ranger)
	})

	it('drops subclass spell picks granted above the level', () => {
		const state = stateOf({
			classChoice: { className: 'Bard', classSource: XPHB, level: 5 },
			subclass: { name: 'College of Lore', source: XPHB, featureType: null },
			subclassSpellChoices: [
				{ name: 'Bless', source: XPHB, grantedAtLevel: 3, slotIndex: 0 },
				{ name: 'Fireball', source: XPHB, grantedAtLevel: 6, slotIndex: 0 },
			],
		})
		expect(wizardReducer(state, { type: 'pruneClassPicks', requirements: UNKNOWN }).data.subclassSpellChoices.map((pick) => pick.name)).toEqual(['Bless'])
	})

	it('drops spells and unwritten book entries above the highest slot; cantrips, stored entries and unknown levels stay', () => {
		const state = stateOf({
			spellChoices: [
				{ name: 'Fire Bolt', source: XPHB, level: 0 },
				{ name: 'Shield', source: XPHB, level: 1 },
				{ name: 'Fireball', source: XPHB, level: 3 },
			],
			spellbook: [
				{ name: 'Fireball', source: XPHB, level: 3, origin: null },
				{ name: 'Fly', source: XPHB, level: 3, origin: { kind: 'copied' } },
				{ name: 'Homebrew', source: 'X', level: null, origin: null },
			],
		})
		const pruned = wizardReducer(state, { type: 'pruneSpellsAboveLevel', maxSpellLevel: 1 })
		expect(pruned.data.spellChoices.map((pick) => pick.name)).toEqual(['Fire Bolt', 'Shield'])
		expect(pruned.data.spellbook?.map((entry) => entry.name)).toEqual(['Fly', 'Homebrew'])
		expect(wizardReducer(pruned, { type: 'pruneSpellsAboveLevel', maxSpellLevel: 1 })).toBe(pruned)
	})

	it('drops a rune the level does not allow, and the gate refuses one that is still held', () => {
		const knight = stateOf({
			classChoice: { className: 'Fighter', classSource: XPHB, level: 3 },
			subclass: { name: 'Rune Knight', source: 'TCE', featureType: 'RN' },
			optionalFeatureChoices: ['Cloud Rune', 'Hill Rune'],
		})
		const requirements = { ...UNKNOWN, optionalFeatureCount: 2, ineligibleOptionalFeatures: ['Hill Rune', 'Storm Rune'] }
		expect(classPicksComplete(knight.data, { ...requirements, ineligibleOptionalFeatures: [] })).toBe(true)
		expect(classPicksComplete(knight.data, requirements)).toBe(false)
		expect(wizardReducer(knight, { type: 'pruneClassPicks', requirements }).data.optionalFeatureChoices).toEqual(['Cloud Rune'])
	})
})

it('changing the Artificer subclass drops the old one’s replacement tool and keeps the class pick', () => {
	const artificer = stateOf({
		classChoice: { className: 'Artificer', classSource: 'EFA', level: 3 },
		subclass: { name: 'Armorer', source: 'EFA', featureType: null },
		toolChoices: [
			{ grantedBy: 'artificer', name: "Potter's Tools" },
			{ grantedBy: 'artificerSubclass', name: "Weaver's Tools" },
		],
	})
	const next = wizardReducer(artificer, { type: 'setSubclass', subclass: { name: 'Alchemist', source: 'EFA', featureType: null } })
	expect(next.data.toolChoices).toEqual([{ grantedBy: 'artificer', name: "Potter's Tools" }])
})

describe('an illegal Wild Shape form', () => {
	const druid = {
		...emptyWizardData(),
		name: 'Fern',
		classChoice: { className: 'Druid', classSource: XPHB, level: 2 },
		wildShapeForms: [{ name: 'Brown Bear', source: 'XMM' }],
	}

	it('blocks the Class step', () => {
		expect(isStepComplete('class', druid, { wildShapeFormCount: 1 })).toBe(true)
		expect(isStepComplete('class', druid, { wildShapeFormCount: 1, wildShapeFormsLegal: false })).toBe(false)
	})

	it('is named for a held class of a multiclass Edit', () => {
		expect(unfinishedHeldClasses({ ...druid, otherClasses: [] }, () => ({ wildShapeFormCount: 1, wildShapeFormsLegal: false }))[0]?.missing).toEqual(['replace a Wild Shape form it no longer allows'])
	})
})

describe('levels of picks changed in an Edit', () => {
	const scores = { strength: 15, dexterity: 14, constitution: 13, intelligence: 12, wisdom: 10, charisma: 8 }
	const order = (className: string, level: number) => Array.from({ length: level }, () => ({ className, classSource: XPHB }))
	const base = (className: string, subclass: string | null, level: number, extra: Partial<Character>): Character => ({
		id: 'c1',
		name: 'Aria',
		classes: [{ className, classSource: XPHB, subclass, level }],
		levelOrder: order(className, level),
		createdAtLevel: 1,
		abilityScores: { method: 'standardArray', scores },
		species: { name: 'Elf', source: XPHB },
		background: { name: 'Soldier', source: XPHB, skillProficiencies: ['athletics', 'intimidation'], toolProficiency: 'Dice Set' },
		abilityBonus: { strength: 2, constitution: 1 },
		languages: [
			{ name: 'Common', source: XPHB, grantedBy: 'automatic' },
			{ name: 'Draconic', source: XPHB, grantedBy: 'creation' },
			{ name: 'Dwarvish', source: XPHB, grantedBy: 'creation' },
		],
		classSkills: ['arcana', 'deception'],
		hitPointLevels: Array.from({ length: level - 1 }, (_, index) => ({ level: index + 2, kind: 'average' as const, dieResult: 5 })),
		...extra,
	})
	const conditions = (level: number) => ({ characterLevel: level, editingExistingCharacter: true, hitDieFaces: 8 })

	function saved(data: WizardData, character: Character, level: number, slots?: Parameters<typeof saveCharacter>[10]) {
		const store = { update: vi.fn((id: string) => ({ id, name: 'Aria', classes: [] })) } as unknown as CharacterStore
		saveCharacter(store, data, ['athletics', 'intimidation'], conditions(level), undefined, character, undefined, undefined, undefined, undefined, slots)
		return vi.mocked(store.update).mock.calls[0]![1]
	}

	it('a new invocation takes the level of the one it replaced; a rechecked copy gets its own back', () => {
		const warlock = base('Warlock', null, 3, {
			optionalFeatureChoices: [{ featureType: 'EI', choices: [{ name: 'Armor of Shadows' }, { name: 'Lessons of the First Ones', level: 2 }, { name: 'Lessons of the First Ones', level: 3 }] }],
		})
		const data = wizardDataFromCharacter(warlock, { subclasses: [], spellLevels: [] })
		const withChoices = (choices: { name: string; level?: number }[]) => saved({ ...data, classOptionalFeatureChoices: [{ featureType: 'EI', choices }] }, warlock, 3).optionalFeatureChoices?.[0]?.choices
		expect(withChoices([{ name: 'Armor of Shadows' }, { name: 'Lessons of the First Ones', level: 2 }, { name: 'Fiendish Vigor' }])).toEqual([
			{ name: 'Armor of Shadows' },
			{ name: 'Lessons of the First Ones', level: 2 },
			{ name: 'Fiendish Vigor', level: 3 },
		])
		expect(withChoices([{ name: 'Lessons of the First Ones', level: 2 }, { name: 'Armor of Shadows' }, { name: 'Lessons of the First Ones' }])).toEqual([
			{ name: 'Lessons of the First Ones', level: 2 },
			{ name: 'Armor of Shadows' },
			{ name: 'Lessons of the First Ones', level: 3 },
		])
	})

	it('a changed class forgets the old stamps and takes the new class’s grant levels', () => {
		const fighter = base('Fighter', null, 6, { masteries: [{ name: 'Longsword' }, { name: 'Dagger', level: 4 }] })
		const seeded = wizardDataFromCharacter(fighter, { subclasses: [], spellLevels: [] })
		const data: WizardData = {
			...seeded,
			classChoice: { className: 'Rogue', classSource: XPHB, level: 6 },
			masteries: ['Dagger', 'Rapier'],
			expertiseSkills: ['arcana', 'deception', 'athletics', 'intimidation'],
			featureLanguages: [{ name: 'Elvish', source: XPHB, grantedBy: 'thievesCant' }],
		}
		expect(classesNeedingGrantSlots(fighter, data).map((entry) => entry.classChoice.className)).toEqual(['Rogue'])
		expect(classesNeedingGrantSlots(fighter, seeded)).toEqual([])
		const input = saved(data, fighter, 6, { 'Rogue|XPHB': { expertise: [1, 1, 6, 6], masteries: [1, 1], options: {} } })
		expect(input.masteries).toEqual([{ name: 'Dagger' }, { name: 'Rapier' }])
		expect(input.expertiseSkills).toEqual([{ name: 'arcana' }, { name: 'deception' }, { name: 'athletics', level: 6 }, { name: 'intimidation', level: 6 }])
		// A failed load records no level rather than the old class's.
		expect(saved(data, fighter, 6).masteries).toEqual([{ name: 'Dagger' }, { name: 'Rapier' }])
	})

	it('a subclass new in the Edit stamps its options by its own grants', () => {
		const champion = base('Fighter', 'Champion', 7, {})
		const data: WizardData = {
			...wizardDataFromCharacter(champion, { subclasses: [{ name: 'Champion', source: XPHB, featureType: null }], spellLevels: [] }),
			subclass: { name: 'Battle Master', source: XPHB, featureType: 'MV:B' },
			optionalFeatureChoices: ['A', 'B', 'C', 'D', 'E'],
			toolChoices: [{ grantedBy: 'battleMaster', name: "Smith's Tools" }],
			subclassSkills: [{ grantedBy: 'battleMaster', name: 'history' }],
		}
		expect(classesNeedingGrantSlots(champion, data)).toHaveLength(1)
		const input = saved(data, champion, 7, { 'Fighter|XPHB': { expertise: [], masteries: [], options: { 'MV:B': [3, 3, 3, 7, 7] } } })
		expect(input.optionalFeatureChoices?.[0]?.choices.map((choice) => choice.level)).toEqual([3, 3, 3, 7, 7])
	})

	it('stampFromSlots leaves creation levels, unknown creation levels and picks without a slot unstamped', () => {
		const picks = [{ name: 'A', level: 9 }, { name: 'B' }, { name: 'C' }]
		expect(stampFromSlots(picks, [3, 7], 3)).toEqual([{ name: 'A' }, { name: 'B', level: 7 }, { name: 'C' }])
		expect(stampFromSlots(picks, [3, 7], undefined)).toEqual([{ name: 'A' }, { name: 'B' }, { name: 'C' }])
	})

	it('a level up keeps the stored background even when its data did not load', () => {
		const fighter = base('Fighter', null, 1, {})
		const store = { update: vi.fn((id: string) => ({ id, name: 'Aria', classes: [] })) } as unknown as CharacterStore
		const data = wizardDataFromCharacter(fighter, { subclasses: [], spellLevels: [] })
		const levelled = { ...data, classChoice: { ...data.classChoice!, level: 2 }, hitPointLevels: [{ level: 2, kind: 'average' as const, dieResult: 6 }] }
		saveCharacter(store, levelled, undefined, { characterLevel: 2, editingExistingCharacter: true, hitDieFaces: 10, levelUpSteps: new Set(['hitPoints']), levelUpTargetLevel: 2 }, undefined, fighter, 2)
		expect(vi.mocked(store.update).mock.calls[0]![1].background).toEqual(fighter.background)
	})
})
