import { describe, expect, it } from 'vitest'
import type { Character } from '../storage/character'
import type { FeatEffectEntry } from './featEffects'
import { computePassiveInsight, computePassiveInvestigation, computePassivePerception, computeSkill, computeSkills, SKILLS } from './skills'

const bard5: Character = {
	id: '1',
	name: 'Bard5',
	classes: [{ className: 'Bard', classSource: 'XPHB', subclass: null, level: 5 }],
	abilityScores: {
		method: 'standardArray',
		scores: { strength: 10, dexterity: 14, constitution: 12, intelligence: 10, wisdom: 10, charisma: 16 },
	},
	classSkills: ['performance'],
}

const rogue5: Character = {
	id: '2',
	name: 'Rogue5',
	classes: [{ className: 'Rogue', classSource: 'XPHB', subclass: null, level: 5 }],
	abilityScores: {
		method: 'standardArray',
		scores: { strength: 10, dexterity: 18, constitution: 12, intelligence: 12, wisdom: 10, charisma: 10 },
	},
	classSkills: ['stealth'],
	expertiseSkills: [{ name: 'stealth' }],
}

/** The same character whose expertise pick carries a level (D98) — nothing computed may differ. */
const rogue5WithLevel: Character = { ...rogue5, expertiseSkills: [{ name: 'stealth', level: 5 }] }

const fighter5: Character = {
	id: '3',
	name: 'Fighter5',
	classes: [{ className: 'Fighter', classSource: 'XPHB', subclass: null, level: 5 }],
	abilityScores: {
		method: 'standardArray',
		scores: { strength: 16, dexterity: 10, constitution: 14, intelligence: 10, wisdom: 14, charisma: 10 },
	},
	classSkills: ['athletics', 'perception'],
	background: {
		name: 'Soldier',
		source: 'XPHB',
		skillProficiencies: ['perception', 'history'],
		toolProficiency: 'Vehicles (land)',
	},
}

describe('computeSkill', () => {
	it('Bard 5: class-proficient skill is ability modifier + full proficiency bonus', () => {
		expect(computeSkill('performance', bard5)).toEqual({
			status: 'known',
			value: { status: 'proficient', modifier: 6 },
			breakdown: [
				{ source: 'charisma modifier', amount: 3 },
				{ source: 'proficiency (class)', amount: 3 },
			],
		})
	})

	it('Bard 5: non-proficient skill gets half proficiency bonus (Jack of All Trades)', () => {
		expect(computeSkill('persuasion', bard5)).toEqual({
			status: 'known',
			value: { status: 'half', modifier: 4 },
			breakdown: [
				{ source: 'charisma modifier', amount: 3 },
				{ source: 'half proficiency (Jack of All Trades)', amount: 1 },
			],
		})
	})

	it('Bard 5: half proficiency rounds down (D45)', () => {
		expect(computeSkill('acrobatics', bard5)).toEqual({
			status: 'known',
			value: { status: 'half', modifier: 3 },
			breakdown: [
				{ source: 'dexterity modifier', amount: 2 },
				{ source: 'half proficiency (Jack of All Trades)', amount: 1 },
			],
		})
	})

	it('a Bard below level 2 does not get Jack of All Trades yet', () => {
		const bard1: Character = { ...bard5, classes: [{ className: 'Bard', classSource: 'XPHB', subclass: null, level: 1 }] }
		const result = computeSkill('persuasion', bard1)
		expect(result.status === 'known' && result.value.status).toBe('none')
	})

	it('Rogue 5: expertise doubles the proficiency bonus and never applies Jack of All Trades', () => {
		expect(computeSkill('stealth', rogue5)).toEqual({
			status: 'known',
			value: { status: 'expertise', modifier: 10 },
			breakdown: [
				{ source: 'dexterity modifier', amount: 4 },
				{ source: 'expertise (class)', amount: 6 },
			],
		})
	})

	it('Rogue 5: an expertise pick that records a level computes exactly what one without a level does (D98)', () => {
		expect(computeSkill('stealth', rogue5WithLevel)).toEqual(computeSkill('stealth', rogue5))
		expect(computeSkills(rogue5WithLevel)).toEqual(computeSkills(rogue5))
	})

	it('Rogue 5: a skill with no proficiency source is just the ability modifier', () => {
		expect(computeSkill('religion', rogue5)).toEqual({
			status: 'known',
			value: { status: 'none', modifier: 1 },
			breakdown: [{ source: 'intelligence modifier', amount: 1 }],
		})
	})

	it('Fighter 5: class-proficient skill, no expertise, no Jack of All Trades', () => {
		expect(computeSkill('athletics', fighter5)).toEqual({
			status: 'known',
			value: { status: 'proficient', modifier: 6 },
			breakdown: [
				{ source: 'strength modifier', amount: 3 },
				{ source: 'proficiency (class)', amount: 3 },
			],
		})
	})

	it('D44: a skill granted by both class and background is counted once, both sources named', () => {
		expect(computeSkill('perception', fighter5)).toEqual({
			status: 'known',
			value: { status: 'proficient', modifier: 5 },
			breakdown: [
				{ source: 'wisdom modifier', amount: 2 },
				{ source: 'proficiency (class, background)', amount: 3 },
			],
		})
	})

	it('returns unknown when ability scores are missing (D43)', () => {
		const blank: Character = { id: '4', name: 'Blank', classes: fighter5.classes }
		expect(computeSkill('athletics', blank).status).toBe('unknown')
	})

	it('D44: a skill granted by both a class and a feat (Boon of Skill) is counted once, both sources named', () => {
		const boonOfSkill: FeatEffectEntry = {
			name: 'Boon of Skill',
			source: 'XPHB',
			skillProficiencies: [{ athletics: true } as Record<string, boolean>],
			expertise: [{ anyProficientSkill: 1 }],
		}
		const withBoon: Character = { ...fighter5, featAsiChoices: [{ level: 19, kind: 'feat', name: 'Boon of Skill', source: 'XPHB' }] }
		expect(computeSkill('athletics', withBoon, [boonOfSkill])).toEqual({
			status: 'known',
			value: { status: 'proficient', modifier: 6 },
			breakdown: [
				{ source: 'strength modifier', amount: 3 },
				{ source: 'proficiency (class, feat (Boon of Skill))', amount: 3 },
				{ source: 'feat (Boon of Skill)', amount: 0, note: expect.stringContaining('waiting on a player pick') },
			],
		})
	})

	it("a half-feat's structured skill CHOICE (Keen Mind) with no stored pick notes the skill as awaiting a choice, not silently dropped", () => {
		const keenMind: FeatEffectEntry = {
			name: 'Keen Mind',
			source: 'XPHB',
			skillProficiencies: [{ choose: { from: ['arcana', 'history', 'investigation', 'nature', 'religion'] } }],
		}
		const withKeenMind: Character = { ...fighter5, featAsiChoices: [{ level: 4, kind: 'feat', name: 'Keen Mind', source: 'XPHB' }] }
		const result = computeSkill('arcana', withKeenMind, [keenMind])
		expect(result.status).toBe('known')
		expect(result.status === 'known' && result.value.status).toBe('none')
		expect(result.status === 'known' && result.breakdown).toContainEqual(
			expect.objectContaining({ source: 'feat (Keen Mind)', amount: 0 }),
		)
		// A skill Keen Mind never offers stays untouched.
		const unrelated = computeSkill('athletics', withKeenMind, [keenMind])
		expect(unrelated.status === 'known' && unrelated.breakdown.some((c) => c.source.includes('Keen Mind'))).toBe(false)
	})
})

describe('stored feat proficiency picks (task A2)', () => {
	it('Keen Mind: a stored skill pick applies as proficiency, or as Expertise in a skill held already (D501), and clears the awaiting note', () => {
		const keenMind: FeatEffectEntry = {
			name: 'Keen Mind',
			source: 'XPHB',
			skillProficiencies: [{ choose: { from: ['arcana', 'history', 'investigation', 'nature', 'religion'] } }],
		}
		const character: Character = { ...fighter5, featAsiChoices: [{ level: 4, kind: 'feat', name: 'Keen Mind', source: 'XPHB', proficiencies: { skills: ['history'] } }] }
		const elsewhere: Character = { ...character, background: { ...character.background!, skillProficiencies: ['persuasion', 'insight'] } }
		expect(computeSkill('history', elsewhere, [keenMind])).toMatchObject({ value: { status: 'proficient', modifier: 3 } })
		expect(computeSkill('history', character, [keenMind])).toEqual({
			status: 'known',
			value: { status: 'expertise', modifier: 6 },
			breakdown: [
				{ source: 'intelligence modifier', amount: 0 },
				{ source: 'expertise (background, feat (Keen Mind))', amount: 6 },
			],
		})
	})

	it('Skilled granted by a background (Noble): 2 stored skills apply as proficiency, the stored tool is not applied anywhere', () => {
		const skilled: FeatEffectEntry = {
			name: 'Skilled',
			source: 'XPHB',
			grantedByBackgrounds: [{ name: 'Noble', source: 'XPHB' }],
			skillToolLanguageProficiencies: [{ choose: [{ from: ['anySkill', 'anyTool'], count: 3 }] }],
		}
		const character: Character = {
			...fighter5,
			background: { name: 'Noble', source: 'XPHB', skillProficiencies: ['persuasion', 'history'], toolProficiency: 'one game of your choice' },
			grantedFeats: [{ origin: 'background', name: 'Skilled', source: 'XPHB', proficiencies: { skills: ['persuasion', 'insight'], tools: ['Gaming Set (Dice)'] } }],
		}
		const persuasion = computeSkill('persuasion', character, [skilled])
		expect(persuasion.status === 'known' && persuasion.value.status).toBe('proficient')
		expect(persuasion.status === 'known' && persuasion.breakdown).toContainEqual({ source: 'proficiency (background, feat (Skilled))', amount: 3 })

		const insight = computeSkill('insight', character, [skilled])
		expect(insight.status === 'known' && insight.value.status).toBe('proficient')
		expect(insight.status === 'known' && insight.breakdown).toContainEqual({ source: 'proficiency (feat (Skilled))', amount: 3 })

		// The stored tool pick has nowhere to apply yet (task A2 scope) — no skill's breakdown mentions it.
		for (const skill of SKILLS) {
			const result = computeSkill(skill, character, [skilled])
			expect(result.status === 'known' && JSON.stringify(result.breakdown).includes('Gaming Set')).toBe(false)
		}
	})

	it('Skill Expert: a stored skill pick plus expertise on that same skill applies expertise (D159)', () => {
		const skillExpert: FeatEffectEntry = { name: 'Skill Expert', source: 'XPHB', skillProficiencies: [{ any: 1 }], expertise: [{ anyProficientSkill: 1 }] }
		const character: Character = {
			...fighter5,
			featAsiChoices: [{ level: 19, kind: 'feat', name: 'Skill Expert', source: 'XPHB', proficiencies: { skills: ['religion'], expertise: ['religion'] } }],
		}
		expect(computeSkill('religion', character, [skillExpert])).toEqual({
			status: 'known',
			value: { status: 'expertise', modifier: 6 },
			breakdown: [
				{ source: 'intelligence modifier', amount: 0 },
				{ source: 'expertise (feat (Skill Expert))', amount: 6 },
			],
		})
	})
})

describe('computeSkills', () => {
	it('computes all 18 skills', () => {
		const result = computeSkills(fighter5)
		expect(Object.keys(result)).toHaveLength(18)
	})
})

describe('passive values (D48)', () => {
	it('Passive Perception is 10 + the Perception bonus', () => {
		expect(computePassivePerception(fighter5)).toEqual({
			status: 'known',
			value: 15,
			breakdown: [
				{ source: 'base', amount: 10 },
				{ source: 'wisdom modifier', amount: 2 },
				{ source: 'proficiency (class, background)', amount: 3 },
			],
		})
	})

	it('Passive Investigation and Passive Insight use their own skills', () => {
		const investigation = computePassiveInvestigation(rogue5)
		expect(investigation.status === 'known' && investigation.value).toBe(11)

		const insight = computePassiveInsight(bard5)
		expect(insight.status === 'known' && insight.value).toBe(11)
	})
})
