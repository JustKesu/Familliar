import { describe, expect, it } from 'vitest'
import type { Character } from '../storage/character'
import { abilityModifier, computeAbilityScore, computeAbilityScores } from './abilityScores'
import type { FeatEffectEntry } from './featEffects'

const fighter5: Character = {
	id: '1',
	name: 'Fighter5',
	classes: [{ className: 'Fighter', classSource: 'XPHB', subclass: null, level: 5 }],
	abilityScores: {
		method: 'standardArray',
		scores: { strength: 15, dexterity: 14, constitution: 13, intelligence: 12, wisdom: 10, charisma: 8 },
	},
	abilityBonus: { strength: 2, constitution: 1 },
}

describe('abilityModifier', () => {
	it('follows the standard D&D modifier table', () => {
		expect(abilityModifier(8)).toBe(-1)
		expect(abilityModifier(10)).toBe(0)
		expect(abilityModifier(11)).toBe(0)
		expect(abilityModifier(17)).toBe(3)
		expect(abilityModifier(20)).toBe(5)
	})
})

describe('computeAbilityScore', () => {
	it('sums base score and background bonus (D17), with a breakdown (D42)', () => {
		const result = computeAbilityScore('strength', fighter5)
		expect(result).toEqual({
			status: 'known',
			value: { score: 17, modifier: 3 },
			breakdown: [
				{ source: 'base', amount: 15 },
				{ source: 'background', amount: 2 },
			],
		})
	})

	it('omits the background bonus from the breakdown when there is none', () => {
		const result = computeAbilityScore('dexterity', fighter5)
		expect(result).toEqual({
			status: 'known',
			value: { score: 14, modifier: 2 },
			breakdown: [{ source: 'base', amount: 14 }],
		})
	})

	it('returns unknown when the character has no ability scores yet', () => {
		const noScores: Character = { id: '2', name: 'Blank', classes: [] }
		const result = computeAbilityScore('strength', noScores)
		expect(result.status).toBe('unknown')
	})

	it('adds a half-feat\'s +1 to the chosen ability as its own contribution (D42/D57)', () => {
		const athlete: FeatEffectEntry = { name: 'Athlete', source: 'XPHB', ability: [{ choose: { from: ['str', 'dex'] } }] }
		const withAthlete: Character = {
			...fighter5,
			featAsiChoices: [{ level: 4, kind: 'feat', name: 'Athlete', source: 'XPHB', chosenAbility: 'dexterity' }],
		}
		expect(computeAbilityScore('dexterity', withAthlete, [athlete])).toEqual({
			status: 'known',
			value: { score: 15, modifier: 2 },
			breakdown: [
				{ source: 'base', amount: 14 },
				{ source: 'feat (Athlete)', amount: 1 },
			],
		})
	})

	it('adds a fixed-bonus feat\'s amount from the feat data, not the choice (D57)', () => {
		const actor: FeatEffectEntry = { name: 'Actor', source: 'XPHB', ability: [{ cha: 1 }] }
		const withActor: Character = { ...fighter5, featAsiChoices: [{ level: 4, kind: 'feat', name: 'Actor', source: 'XPHB' }] }
		expect(computeAbilityScore('charisma', withActor, [actor])).toEqual({
			status: 'known',
			value: { score: 9, modifier: -1 },
			breakdown: [
				{ source: 'base', amount: 8 },
				{ source: 'feat (Actor)', amount: 1 },
			],
		})
	})

	it('adds a manually added feat’s bonus after the level feats (D215)', () => {
		const actor: FeatEffectEntry = { name: 'Actor', source: 'XPHB', ability: [{ cha: 1 }] }
		const withManual: Character = { ...fighter5, featAsiChoices: [{ level: 4, kind: 'asi', increases: { charisma: 2 } }], grantedFeats: [{ origin: 'manual', name: 'Actor', source: 'XPHB' }] }
		const result = computeAbilityScore('charisma', withManual, [actor])
		expect(result.status === 'known' && result.breakdown).toEqual([
			{ source: 'base', amount: 8 },
			{ source: 'ASI (level 4)', amount: 2 },
			{ source: 'feat (Actor)', amount: 1 },
		])
	})

	it('adds an ASI increase as a further list entry, alongside background (D42)', () => {
		const withAsi: Character = { ...fighter5, featAsiChoices: [{ level: 4, kind: 'asi', increases: { strength: 1, dexterity: 1 } }] }
		expect(computeAbilityScore('strength', withAsi, [])).toEqual({
			status: 'known',
			value: { score: 18, modifier: 4 },
			breakdown: [
				{ source: 'base', amount: 15 },
				{ source: 'background', amount: 2 },
				{ source: 'ASI (level 4)', amount: 1 },
			],
		})
	})
})

describe('D449 caps and level-20 capstones', () => {
	const athlete: FeatEffectEntry = { name: 'Athlete', source: 'XPHB', ability: [{ choose: { from: ['str', 'dex'] } }] }
	const boon = { name: 'Boon of Combat Prowess', source: 'XPHB', ability: [{ choose: { from: ['str'] }, max: 30 }] } as unknown as FeatEffectEntry
	const str20: Character = { ...fighter5, abilityScores: { ...fighter5.abilityScores!, scores: { ...fighter5.abilityScores!.scores, strength: 18 } } }
	const manual = (name: string): Character['grantedFeats'] => [{ origin: 'manual', name, source: 'XPHB', chosenAbility: 'strength' }]

	it('a manual half-feat on STR 20 adds nothing and says so', () => {
		const result = computeAbilityScore('strength', { ...str20, grantedFeats: manual('Athlete') }, [athlete])
		expect(result.status === 'known' && result.value.score).toBe(20)
		expect(result.status === 'known' && result.breakdown.at(-1)).toEqual({ source: 'feat (Athlete)', amount: 0, note: 'no effect: the score is already 20' })
	})

	it('an Epic Boon may go past 20 up to its own max of 30', () => {
		const result = computeAbilityScore('strength', { ...str20, grantedFeats: manual('Boon of Combat Prowess') }, [boon])
		expect(result.status === 'known' && result.value.score).toBe(21)
	})

	const barbarian20: Character = { ...fighter5, classes: [{ className: 'Barbarian', classSource: 'XPHB', subclass: null, level: 20 }] }
	it('Barbarian 20 adds Primal Champion +4 to STR and CON, up to 25', () => {
		const strength = computeAbilityScore('strength', barbarian20)
		expect(strength.status === 'known' && strength.value.score).toBe(15 + 2 + 4)
		expect(strength.status === 'known' && strength.breakdown.at(-1)).toEqual({ source: 'Primal Champion (Barbarian 20)', amount: 4 })
		const constitution = computeAbilityScore('constitution', barbarian20)
		expect(constitution.status === 'known' && constitution.value.score).toBe(13 + 1 + 4)
		expect(computeAbilityScore('dexterity', barbarian20).status === 'known' && computeAbilityScore('dexterity', barbarian20)).toMatchObject({ value: { score: 14 } })
		const high: Character = { ...barbarian20, abilityScores: { ...barbarian20.abilityScores!, scores: { ...barbarian20.abilityScores!.scores, strength: 21 } } }
		expect(computeAbilityScore('strength', high)).toMatchObject({ value: { score: 25 } })
	})

	it('Monk 20 adds Body and Mind +4 to DEX and WIS; Monk 19 does not', () => {
		const monk = (level: number): Character => ({ ...fighter5, classes: [{ className: 'Monk', classSource: 'XPHB', subclass: null, level }] })
		expect(computeAbilityScore('wisdom', monk(20))).toMatchObject({ value: { score: 14 } })
		expect(computeAbilityScore('dexterity', monk(20))).toMatchObject({ value: { score: 18 } })
		expect(computeAbilityScore('wisdom', monk(19))).toMatchObject({ value: { score: 10 } })
	})
})

describe('computeAbilityScores', () => {
	it('computes all six abilities', () => {
		const result = computeAbilityScores(fighter5)
		expect(Object.keys(result)).toHaveLength(6)
		expect(result.strength).toEqual({
			status: 'known',
			value: { score: 17, modifier: 3 },
			breakdown: [
				{ source: 'base', amount: 15 },
				{ source: 'background', amount: 2 },
			],
		})
		expect(result.charisma).toEqual({
			status: 'known',
			value: { score: 8, modifier: -1 },
			breakdown: [{ source: 'base', amount: 8 }],
		})
	})
})
