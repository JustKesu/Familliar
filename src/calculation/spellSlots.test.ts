import { describe, expect, it } from 'vitest'
import type { Character } from '../storage/character'
import { type ClassSpellSlotsData, characterSpellSlotMaxima, computeSpellSlots, spellSlotMaxima, spentSpellSlotsWithinMaxima } from './spellSlots'

// Rows confirmed against data/classes.json by scripts/investigate-spell-slots.js.
const wizardSlots: ClassSpellSlotsData = {
	className: 'Wizard',
	classSource: 'XPHB',
	casterProgression: 'full',
	spellSlotsByLevel: [
		[2, 0, 0, 0, 0, 0, 0, 0, 0],
		[3, 0, 0, 0, 0, 0, 0, 0, 0],
		[4, 2, 0, 0, 0, 0, 0, 0, 0],
		[4, 3, 0, 0, 0, 0, 0, 0, 0],
		[4, 3, 2, 0, 0, 0, 0, 0, 0],
	],
	pactSlotsByLevel: null,
}

const paladinSlots: ClassSpellSlotsData = {
	className: 'Paladin',
	classSource: 'XPHB',
	casterProgression: 'artificer',
	// Paladin's own table stops at spell level 5 — only 5 columns, never padded to 9 in the source data.
	spellSlotsByLevel: [
		[2, 0, 0, 0, 0],
		[2, 0, 0, 0, 0],
		[3, 0, 0, 0, 0],
		[3, 0, 0, 0, 0],
		[4, 2, 0, 0, 0],
	],
	pactSlotsByLevel: null,
}

const warlockSlots: ClassSpellSlotsData = {
	className: 'Warlock',
	classSource: 'XPHB',
	casterProgression: 'pact',
	spellSlotsByLevel: null,
	pactSlotsByLevel: [
		{ count: 1, slotLevel: 1 },
		{ count: 2, slotLevel: 1 },
		{ count: 2, slotLevel: 2 },
		{ count: 2, slotLevel: 2 },
		{ count: 2, slotLevel: 3 },
	],
}

// D46: Eldritch Knight/Arcane Trickster keep their table on the subclass entry (subclassTableGroups),
// not the base class — rows confirmed against data/classes.json by scripts/investigate-third-caster-slots.js.
const fighterSlots: ClassSpellSlotsData = {
	className: 'Fighter',
	classSource: 'XPHB',
	casterProgression: null,
	spellSlotsByLevel: null,
	pactSlotsByLevel: null,
	subclasses: [
		{
			subclassName: 'Eldritch Knight',
			casterProgression: '1/3',
			spellSlotsByLevel: [
				[0, 0, 0, 0],
				[0, 0, 0, 0],
				[2, 0, 0, 0],
				[3, 0, 0, 0],
				[3, 0, 0, 0],
				[3, 0, 0, 0],
				[4, 2, 0, 0],
			],
		},
		// Champion carries no spell-slot table at all — confirms a non-spellcasting subclass yields no slots, not an error.
	],
}

const rogueSlots: ClassSpellSlotsData = {
	className: 'Rogue',
	classSource: 'XPHB',
	casterProgression: null,
	spellSlotsByLevel: null,
	pactSlotsByLevel: null,
	subclasses: [
		{
			subclassName: 'Arcane Trickster',
			casterProgression: '1/3',
			spellSlotsByLevel: [
				[0, 0, 0, 0],
				[0, 0, 0, 0],
				[2, 0, 0, 0],
				[3, 0, 0, 0],
				[3, 0, 0, 0],
				[3, 0, 0, 0],
				[4, 2, 0, 0],
			],
		},
	],
}

const classData = [wizardSlots, paladinSlots, warlockSlots, fighterSlots, rogueSlots]

function characterWithClass(className: string, level: number, subclass: string | null = null): Character {
	return {
		id: '1',
		name: 'Test',
		classes: [{ className, classSource: 'XPHB', subclass, level }],
	}
}

describe('computeSpellSlots', () => {
	it('a full caster (Wizard 5): exact 1-9 slot counts from the table, no pact slots', () => {
		const result = computeSpellSlots(characterWithClass('Wizard', 5), classData)
		expect(result.status).toBe('known')
		if (result.status !== 'known') return
		expect(result.value).toHaveLength(1)
		expect(result.value[0].ordinarySlots).toEqual([4, 3, 2, 0, 0, 0, 0, 0, 0])
		expect(result.value[0].pactSlots).toBeUndefined()
	})

	it('a half caster (Paladin 5): correct reduced slots, zero-padded past the table width, no pact slots', () => {
		const result = computeSpellSlots(characterWithClass('Paladin', 5), classData)
		expect(result.status).toBe('known')
		if (result.status !== 'known') return
		expect(result.value[0].ordinarySlots).toEqual([4, 2, 0, 0, 0, 0, 0, 0, 0])
		expect(result.value[0].pactSlots).toBeUndefined()
	})

	it('a Warlock: pact slots (count + slot level) present, ordinary 1-9 matrix absent', () => {
		const result = computeSpellSlots(characterWithClass('Warlock', 5), classData)
		expect(result.status).toBe('known')
		if (result.status !== 'known') return
		expect(result.value[0].pactSlots).toEqual({ count: 2, slotLevel: 3 })
		expect(result.value[0].ordinarySlots).toBeUndefined()
	})

	it('a non-caster (Fighter): no slots at all, cleanly — empty list, not zeroes, not an error', () => {
		const result = computeSpellSlots(characterWithClass('Fighter', 5), classData)
		expect(result.status).toBe('known')
		if (result.status !== 'known') return
		expect(result.value).toEqual([])
	})

	it('D46: Eldritch Knight (Fighter 7) reads its slot table off the SUBCLASS entry, padded to 1-9, no pact slots', () => {
		const result = computeSpellSlots(characterWithClass('Fighter', 7, 'Eldritch Knight'), classData)
		expect(result.status).toBe('known')
		if (result.status !== 'known') return
		expect(result.value).toHaveLength(1)
		expect(result.value[0].ordinarySlots).toEqual([4, 2, 0, 0, 0, 0, 0, 0, 0])
		expect(result.value[0].pactSlots).toBeUndefined()
	})

	it('D46: Arcane Trickster (Rogue 3) reads its slot table off the SUBCLASS entry, padded to 1-9', () => {
		const result = computeSpellSlots(characterWithClass('Rogue', 3, 'Arcane Trickster'), classData)
		expect(result.status).toBe('known')
		if (result.status !== 'known') return
		expect(result.value[0].ordinarySlots).toEqual([2, 0, 0, 0, 0, 0, 0, 0, 0])
		expect(result.value[0].pactSlots).toBeUndefined()
	})

	it('D46: a Fighter with a non-spellcasting subclass (Champion) still yields no slots, cleanly — not an error', () => {
		const result = computeSpellSlots(characterWithClass('Fighter', 7, 'Champion'), classData)
		expect(result.status).toBe('known')
		if (result.status !== 'known') return
		expect(result.value).toEqual([])
	})

	it('returns unknown when a class is not in the supplied data (D43)', () => {
		const result = computeSpellSlots(characterWithClass('Made Up Class', 1), classData)
		expect(result.status).toBe('unknown')
	})

	it('returns unknown when the character has no classes', () => {
		const result = computeSpellSlots({ id: '2', name: 'Blank', classes: [] }, classData)
		expect(result.status).toBe('unknown')
	})
})

/* M3 (D322): the multiclass table only for 2+ Spellcasting classes; Wizard XPHB's table is the multiclass table (DATA.md). */
describe('characterSpellSlotMaxima', () => {
	const fullCasterRows = [
		[2, 0, 0, 0, 0, 0, 0, 0, 0],
		[3, 0, 0, 0, 0, 0, 0, 0, 0],
		[4, 2, 0, 0, 0, 0, 0, 0, 0],
		[4, 3, 0, 0, 0, 0, 0, 0, 0],
		[4, 3, 2, 0, 0, 0, 0, 0, 0],
		[4, 3, 3, 0, 0, 0, 0, 0, 0],
	]
	const fullCaster = (className: string): ClassSpellSlotsData => ({
		className,
		classSource: 'XPHB',
		casterProgression: 'full',
		spellSlotsByLevel: fullCasterRows,
		pactSlotsByLevel: null,
	})
	const rangerSlots: ClassSpellSlotsData = {
		className: 'Ranger',
		classSource: 'XPHB',
		casterProgression: 'artificer',
		spellSlotsByLevel: [
			[2, 0, 0, 0, 0],
			[2, 0, 0, 0, 0],
			[3, 0, 0, 0, 0],
		],
		pactSlotsByLevel: null,
	}
	const warlock6: ClassSpellSlotsData = { ...warlockSlots, pactSlotsByLevel: [...(warlockSlots.pactSlotsByLevel ?? []), { count: 2, slotLevel: 3 }] }
	const data = [fullCaster('Wizard'), fullCaster('Cleric'), fullCaster('Sorcerer'), fullCaster('Druid'), rangerSlots, paladinSlots, fighterSlots, warlock6]

	function multiclass(...classes: [string, number, string?][]): Character {
		return {
			id: '1',
			name: 'Test',
			classes: classes.map(([className, level, subclass]) => ({ className, classSource: 'XPHB', subclass: subclass ?? null, level })),
		}
	}

	function maxima(character: Character) {
		const result = characterSpellSlotMaxima(character, data)
		if (result.status !== 'known') throw new Error(result.reason)
		return result.value
	}

	it('Wizard 3 / Cleric 3: caster level 6, 4/3/3', () => {
		const value = maxima(multiclass(['Wizard', 3], ['Cleric', 3]))
		expect(value.casterLevel).toBe(6)
		expect(value.ordinary).toEqual([4, 3, 3, 0, 0, 0, 0, 0, 0])
	})

	it('Paladin 5 / Fighter 1: one Spellcasting class, Paladin’s own table', () => {
		const value = maxima(multiclass(['Paladin', 5], ['Fighter', 1]))
		expect(value.casterLevel).toBeNull()
		expect(value.ordinary).toEqual([4, 2, 0, 0, 0, 0, 0, 0, 0])
	})

	it('Wizard 1 / Paladin 1: Paladin rounds up, caster level 2, three 1st-level slots', () => {
		const value = maxima(multiclass(['Wizard', 1], ['Paladin', 1]))
		expect(value.casterLevel).toBe(2)
		expect(value.ordinary).toEqual([3, 0, 0, 0, 0, 0, 0, 0, 0])
		expect(value.ordinaryBreakdown.map((contribution) => contribution.source)).toEqual(['Wizard level 1 (full caster)', 'Paladin level 1 (half caster, rounded up)'])
	})

	it('Fighter (Eldritch Knight) 3 / Wizard 1: EK rounds down to 1, caster level 2', () => {
		const value = maxima(multiclass(['Fighter', 3, 'Eldritch Knight'], ['Wizard', 1]))
		expect(value.casterLevel).toBe(2)
		expect(value.ordinary).toEqual([3, 0, 0, 0, 0, 0, 0, 0, 0])
	})

	it('Fighter (no subclass) 2 / Wizard 1: Wizard 1’s own table', () => {
		const value = maxima(multiclass(['Fighter', 2], ['Wizard', 1]))
		expect(value.casterLevel).toBeNull()
		expect(value.ordinary).toEqual([2, 0, 0, 0, 0, 0, 0, 0, 0])
	})

	it('Warlock 6 / Sorcerer 3: Pact Magic never counts, Sorcerer 3’s own table, pact unchanged', () => {
		const value = maxima(multiclass(['Warlock', 6], ['Sorcerer', 3]))
		expect(value.casterLevel).toBeNull()
		expect(value.ordinary).toEqual([4, 2, 0, 0, 0, 0, 0, 0, 0])
		expect(value.pact).toBe(2)
	})

	it('Ranger 3 / Druid 2: ceil(3/2) + 2 = caster level 4', () => {
		const value = maxima(multiclass(['Ranger', 3], ['Druid', 2]))
		expect(value.casterLevel).toBe(4)
		expect(value.ordinary).toEqual([4, 3, 0, 0, 0, 0, 0, 0, 0])
	})

	it('Warlock 5 / Wizard 3 / Cleric 3: the combined ordinary pool and the pact pool come together', () => {
		const value = maxima(multiclass(['Warlock', 5], ['Wizard', 3], ['Cleric', 3]))
		expect(value.casterLevel).toBe(6)
		expect(value.ordinary).toEqual([4, 3, 3, 0, 0, 0, 0, 0, 0])
		expect(value.pact).toBe(2)
		expect(value.pactSlotLevel).toBe(3)
	})

	it('Rogue (Arcane Trickster) 4 / Wizard 3: Arcane Trickster contributes floor(4/3) = 1, caster level 4', () => {
		const withRogue = [...data, rogueSlots]
		const result = characterSpellSlotMaxima(multiclass(['Rogue', 4, 'Arcane Trickster'], ['Wizard', 3]), withRogue)
		if (result.status !== 'known') throw new Error(result.reason)
		expect(result.value.casterLevel).toBe(4)
		expect(result.value.ordinary).toEqual([4, 3, 0, 0, 0, 0, 0, 0, 0])
	})

	it('Wizard 2 / Cleric 2 / Ranger 3: three Spellcasting classes add up, 2 + 2 + 2 = caster level 6', () => {
		const value = maxima(multiclass(['Wizard', 2], ['Cleric', 2], ['Ranger', 3]))
		expect(value.casterLevel).toBe(6)
		expect(value.ordinary).toEqual([4, 3, 3, 0, 0, 0, 0, 0, 0])
		expect(value.ordinaryBreakdown.map((contribution) => contribution.amount)).toEqual([2, 2, 2])
	})

	it('a lone Warlock reports its pact slot level, a character without Pact Magic reports 0', () => {
		expect(maxima(multiclass(['Warlock', 5])).pactSlotLevel).toBe(3)
		expect(maxima(multiclass(['Wizard', 3])).pactSlotLevel).toBe(0)
	})

	it('unknown: no Wizard XPHB row for the combined caster level, and a class missing from the data', () => {
		const noWizard = data.filter((entry) => entry.className !== 'Wizard')
		const missingTable = characterSpellSlotMaxima(multiclass(['Cleric', 3], ['Sorcerer', 3]), noWizard)
		expect(missingTable.status).toBe('unknown')
		expect(missingTable.status === 'unknown' && missingTable.reason).toContain('Wizard XPHB')
		expect(characterSpellSlotMaxima(multiclass(['Wizard', 3], ['Artificer', 3]), data).status).toBe('unknown')
	})

	it('a single-class character gets exactly spellSlotMaxima’s result', () => {
		const character = characterWithClass('Wizard', 5)
		const result = computeSpellSlots(character, classData)
		if (result.status !== 'known') throw new Error(result.reason)
		const value = characterSpellSlotMaxima(character, classData)
		expect(value.status === 'known' && { ordinary: value.value.ordinary, pact: value.value.pact }).toEqual(spellSlotMaxima(result.value))
	})
})

/* Slice 9b3: the clamp the level-removal plan applies to a stored spent count. */
describe('spellSlotMaxima / spentSpellSlotsWithinMaxima', () => {
	const ordinaryEntry = { className: 'Wizard', classSource: 'XPHB', ordinarySlots: [4, 3, 2, 0, 0, 0, 0, 0, 0] }
	const pactEntry = { className: 'Warlock', classSource: 'XPHB', pactSlots: { count: 2, slotLevel: 3 } }

	it('reads the two pools separately, each staying 0 when the character has none of it', () => {
		expect(spellSlotMaxima([ordinaryEntry])).toEqual({ ordinary: [4, 3, 2, 0, 0, 0, 0, 0, 0], pact: 0 })
		expect(spellSlotMaxima([pactEntry])).toEqual({ ordinary: [0, 0, 0, 0, 0, 0, 0, 0, 0], pact: 2 })
	})

	it('brings each count down to its own pool max and drops the ones left at 0', () => {
		const clamped = spentSpellSlotsWithinMaxima({ ordinary: { 1: 9, 2: 1, 4: 2 }, pact: 5 }, spellSlotMaxima([ordinaryEntry, pactEntry]))
		expect(clamped).toEqual({ ordinary: { 1: 4, 2: 1 }, pact: 2 })
	})

	it('returns absence for nothing stored, and for a record nothing survives', () => {
		expect(spentSpellSlotsWithinMaxima(undefined, spellSlotMaxima([ordinaryEntry]))).toBeUndefined()
		expect(spentSpellSlotsWithinMaxima({ ordinary: { 4: 2 }, pact: 1 }, spellSlotMaxima([ordinaryEntry]))).toBeUndefined()
	})
})
