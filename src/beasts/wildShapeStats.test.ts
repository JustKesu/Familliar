import { describe, expect, it } from 'vitest'
import { ABILITIES, type Ability } from '../abilities/abilityScores'
import { abilityModifier } from '../calculation/abilityScores'
import { SKILL_ABILITIES, SKILLS } from '../calculation/skills'
import { known, unknown } from '../calculation/types'
import type { Beast } from './beastData'
import { attackRiders, type FeatureValueInputs } from '../calculation/featureValues'
import { WEAPON_SPELL_RIDERS, weaponSpellRiders } from '../sheet/weaponSpellRiders'
import type { Character } from '../storage/character'
import { wildShapeAttackNotes, wildShapeFormNotes, wildShapeItemNotes, wildShapeStats, type WildShapeSelf } from './wildShapeStats'

// XMM Wolf.
const WOLF: Beast = { name: 'Wolf', source: 'XMM', size: ['M'], type: 'beast', cr: '1/4', crNumber: 0.25, ac: [12], hp: { average: 11 }, speed: { walk: 40 }, str: 14, dex: 15, con: 12, int: 3, wis: 12, cha: 6, skill: { perception: '+5', stealth: '+4' }, passive: 15, action: [] }

const SCORES: Record<Ability, number> = { strength: 8, dexterity: 14, constitution: 14, intelligence: 10, wisdom: 18, charisma: 12 }
const PB = 3

/** Proficient in Intelligence and Wisdom saves, Athletics and Nature; expert in Stealth when asked. */
function self(overrides: Partial<WildShapeSelf> = {}, stealth: 'none' | 'expertise' = 'none'): WildShapeSelf {
	const modifier = (ability: Ability) => abilityModifier(SCORES[ability])
	const saves = ['intelligence', 'wisdom']
	const status = (skill: string) => (skill === 'stealth' ? stealth : ['athletics', 'nature'].includes(skill) ? 'proficient' : 'none')
	const bonus = { none: 0, proficient: PB, expertise: 2 * PB }
	return {
		abilityScores: Object.fromEntries(ABILITIES.map((ability) => [ability, known({ score: SCORES[ability], modifier: modifier(ability) }, [])])) as never,
		savingThrows: Object.fromEntries(ABILITIES.map((ability) => [ability, known({ status: saves.includes(ability) ? 'proficient' : 'none', modifier: modifier(ability) + (saves.includes(ability) ? PB : 0) }, [])])) as never,
		skills: Object.fromEntries(SKILLS.map((skill) => [skill, known({ status: status(skill), modifier: modifier(SKILL_ABILITIES[skill]) + bonus[status(skill)] }, [])])) as never,
		proficiencyBonus: known(PB, []),
		initiative: known(2, []),
		passivePerception: known(14, []),
		increasedToughness: false,
		...overrides,
	}
}

describe('wildShapeStats (D496)', () => {
	it("keeps the druid's Intelligence, Wisdom and Charisma and the Beast's Strength, Dexterity and Constitution", () => {
		expect(wildShapeStats(WOLF, self(), 2)?.beast).toMatchObject({ str: 14, dex: 15, con: 12, int: 10, wis: 18, cha: 12, ac: [12] })
	})

	it("uses the druid's proficiencies on the form's scores and gains the Beast's", () => {
		const beast = wildShapeStats(WOLF, self(), 2)!.beast
		expect(beast.save).toEqual({ str: '+2', dex: '+2', con: '+1', int: '+3', wis: '+7', cha: '+1' })
		// Perception: Wisdom +4 with the wolf's proficiency +3; Stealth: Dexterity +2 with it.
		expect(beast.skill).toEqual({ athletics: '+5', nature: '+3', perception: '+7', stealth: '+5' })
		expect(beast.passive).toBe(17)
	})

	it('keeps Expertise, and takes the stat block where it is higher', () => {
		expect(wildShapeStats(WOLF, self({}, 'expertise'), 2)!.beast.skill?.stealth).toBe('+8')
		const sharp = { ...WOLF, skill: { perception: '+12' }, save: { con: '+9' }, passive: 22 }
		const stats = wildShapeStats(sharp, self(), 6)!
		expect(stats.beast).toMatchObject({ skill: { perception: '+12' }, save: { con: '+9' }, passive: 22 })
		expect(stats.initiative).toBe(6)
	})

	it('Improved Circle Forms adds Wisdom to the Constitution save', () => {
		expect(wildShapeStats(WOLF, self({ increasedToughness: true }), 2)!.beast.save?.con).toBe('+5')
	})

	it('is null when a number of the druid is unknown', () => {
		expect(wildShapeStats(WOLF, self({ proficiencyBonus: unknown('no class') }), 2)).toBeNull()
	})

	it('says what the druid can cast in the form', () => {
		expect(wildShapeFormNotes(new Set())[1]).toBe("You can't cast spells in this form, but you keep your Concentration.")
		expect(wildShapeFormNotes(new Set(['Circle of the Moon Spells', 'Improved Circle Forms', 'Lunar Form']))).toHaveLength(4)
		expect(wildShapeFormNotes(new Set(['Circle of the Moon Spells', 'Beast Spells']))[1]).toContain('You can cast spells in this form')
	})
})

describe('wildShapeAttackNotes (D528)', () => {
	const biting: Beast = { ...WOLF, action: [{ name: 'Bite', entries: ['{@atkr m} {@hit 4}, reach 5 ft.'] }] }
	const RING = 'Advantage against Elementals (Ring of Elemental Command)'

	it('names only the spells that work on any attack or a melee one, never those that ask for a weapon or an Unarmed Strike', () => {
		const named = WEAPON_SPELL_RIDERS.filter((name) => wildShapeAttackNotes(biting, weaponSpellRiders([name], { foeSlayer: false, maxSlot: 9 }), []).length > 0)
		expect(named).toEqual(['Hex', "Hunter's Mark", 'Bestow Curse', 'Bless', 'Spirit Shroud', 'Conjure Minor Elementals', 'Fount of Moonlight', 'Absorb Elements', 'Guardian of Nature'])
	})

	it('Primal Strike counts on the form, in the die of the level', () => {
		const druid = (level: number) =>
			({ classes: [{ className: 'Druid', classSource: 'XPHB', subclass: null, level }], classFeatureChoices: [{ className: 'Druid', classSource: 'XPHB', featureName: 'Elemental Fury', grantedAtLevel: 7, optionName: 'Primal Strike' }] }) as unknown as Character
		const notes = (level: number) => wildShapeAttackNotes(biting, attackRiders(druid(level), [], {} as FeatureValueInputs), [])
		expect(notes(6)).toEqual([])
		expect(notes(7)[0]).toContain('Primal Strike: +1d8')
		expect(notes(15)[0]).toContain('Primal Strike: +2d8')
	})

	it('an item helps only while the form wears it, and a form without an attack says nothing', () => {
		expect(wildShapeAttackNotes(biting, [], [RING])).toEqual([`${RING}, only while the form wears the item. An item merged into the form has no effect.`])
		expect(wildShapeAttackNotes(WOLF, weaponSpellRiders(['Hex'], { foeSlayer: false, maxSlot: 9 }), [RING])).toEqual([])
	})
})

describe('wildShapeItemNotes (D529)', () => {
	it('names each item in effect once with everything it would add', () => {
		const notes = wildShapeItemNotes(
			[
				{ sourceName: 'Cloak of Protection', target: 'armourClass', amount: 1 },
				{ sourceName: 'Cloak of Protection', target: 'savingThrow', amount: 1 },
				{ sourceName: 'Lucky Charm', target: 'savingThrow:wisdom', amount: 2 },
				{ sourceName: 'Lucky Charm', target: 'passive:perception', amount: 5 },
				{ sourceName: 'Sentinel Shield', target: 'initiative', amount: 0, note: 'Advantage on Initiative rolls' },
			],
			[{ sourceName: 'Headband of Intellect', ability: 'intelligence', effect: { kind: 'set', score: 19 } }],
			[{ sourceName: 'Lucky Charm', proficiency: { kind: 'skill', skill: 'stealth', expertise: true } }],
		)
		expect(notes).toEqual([
			'Not included: Cloak of Protection (+1 to AC, +1 to saving throws); Lucky Charm (+2 to Wisdom saving throws, +5 to passive Perception, Expertise in Stealth); Sentinel Shield (Advantage on Initiative rolls); Headband of Intellect (Intelligence 19 if lower). An item counts only while the form wears it. An item merged into the form has no effect.',
		])
	})

	it('says nothing about an item that is not in effect or that raises no number of a form', () => {
		expect(
			wildShapeItemNotes(
				[
					{ sourceName: 'Cloak of Protection', target: 'savingThrow', amount: 1, withheldReason: 'not attuned' },
					{ sourceName: '+1 Moon Sickle', target: 'spellAttack', amount: 1 },
				],
				[{ sourceName: 'Headband of Intellect', ability: 'intelligence', effect: { kind: 'set', score: 19 }, withheldReason: 'not attuned' }],
				[],
			),
		).toEqual([])
	})
})
