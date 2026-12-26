import { describe, expect, it } from 'vitest'
import { computeArmourClass, type EquippedGear } from '../calculation/armourClass'
import { flatBonusesByTarget } from '../calculation/itemFlatBonuses'
import type { ClassHitDie } from '../calculation/hitDice'
import { computeInitiative } from '../calculation/initiative'
import { computeMaxHitPoints } from '../calculation/maxHitPoints'
import { computeSavingThrow, computeSavingThrows, type ClassSavingThrowProficiencies } from '../calculation/savingThrows'
import { computePassiveInsight, computePassivePerception, computeSkill, computeSkills } from '../calculation/skills'
import { computeAbilitySpellcasting, computeSpellcasting, type ClassSpellcastingAbility } from '../calculation/spellcasting'
import type { ItemRef } from '../inventory/inventoryData'
import { CUSTOM_ITEM_SOURCE, type Character, type CharacterInventoryItem } from '../storage/character'
import { buildItemFlatBonusGrants, CLASS_LIMITED_SPELL_BONUS } from './itemFlatBonusData'

/** The real fields, as scripts/investigate-worn-bonuses.js found them: every carrier requires attunement, and the values are "+N" strings parsed to numbers. */
const cloakOfProtection: ItemRef = { name: 'Cloak of Protection', source: 'XDMG', requiresAttunement: true, bonusAc: 1, bonusSavingThrow: 1 }
const ringOfProtection: ItemRef = { name: 'Ring of Protection', source: 'XDMG', typeCode: 'RG', requiresAttunement: true, bonusAc: 1, bonusSavingThrow: 1 }
const rodOfThePactKeeper: ItemRef = { name: '+2 Rod of the Pact Keeper', source: 'XDMG', typeCode: 'RD', requiresAttunement: true, bonusSpellAttack: 2, bonusSpellSaveDc: 2 }
const robeOfTheArchmagi: ItemRef = { name: 'Robe of the Archmagi', source: 'XDMG', requiresAttunement: true, bonusSpellAttack: 2, bonusSpellSaveDc: 2 }
const stoneOfGoodLuck: ItemRef ={ name: 'Stone of Good Luck', source: 'XDMG', requiresAttunement: true, bonusSavingThrow: 1, bonusAbilityCheck: 1 }
const iounStoneOfMastery: ItemRef = { name: 'Ioun Stone, Mastery', source: 'XDMG', requiresAttunement: true, bonusProficiencyBonus: 1 }
/** The only two carriers of any of the six keys that need no attunement, and both are armour — slice e already applies their bonusAc through the armour role. */
const glamouredStuddedLeather: ItemRef = { name: 'Glamoured Studded Leather', source: 'XDMG', typeCode: 'LA', ac: 12, bonusAc: 1 }
const repulsionShield: ItemRef = { name: 'Repulsion Shield', source: 'EFA', typeCode: 'S', ac: 2, bonusAc: 1 }

const itemRefs = [cloakOfProtection, ringOfProtection, rodOfThePactKeeper, robeOfTheArchmagi,stoneOfGoodLuck, iounStoneOfMastery, glamouredStuddedLeather, repulsionShield]

function row(name: string, source: string, extra: Partial<CharacterInventoryItem> = {}): CharacterInventoryItem {
	return { name, source, quantity: 1, ...extra }
}

function bonuses(inventory: CharacterInventoryItem[]) {
	return flatBonusesByTarget(buildItemFlatBonusGrants(inventory, itemRefs))
}

/** DEX 14 (+2), CON 13 (+1), WIS 10 (+0), CHA 8 (-1), STR 15 (+2). */
const fighter5: Character = {
	id: '1',
	name: 'Fighter5',
	classes: [{ className: 'Fighter', classSource: 'XPHB', subclass: null, level: 5 }],
	abilityScores: {
		method: 'standardArray',
		scores: { strength: 15, dexterity: 14, constitution: 13, intelligence: 12, wisdom: 10, charisma: 8 },
	},
}

/** DEX 16 (+3), CON 16 (+3) — Unarmored Defense gives 10 + 3 + 3 = 16. */
const barbarian3: Character = {
	id: '2',
	name: 'Barbarian3',
	classes: [{ className: 'Barbarian', classSource: 'XPHB', subclass: null, level: 3 }],
	abilityScores: {
		method: 'standardArray',
		scores: { strength: 15, dexterity: 16, constitution: 16, intelligence: 8, wisdom: 10, charisma: 12 },
	},
}

/** INT 16 (+3), PB +3 at level 5 → attack +6, DC 14. */
const wizard5: Character = {
	id: '3',
	name: 'Wizard5',
	classes: [{ className: 'Wizard', classSource: 'XPHB', subclass: null, level: 5 }],
	abilityScores: {
		method: 'standardArray',
		scores: { strength: 8, dexterity: 14, constitution: 13, intelligence: 16, wisdom: 12, charisma: 10 },
	},
}

const fighterSaves: ClassSavingThrowProficiencies[] = [{ className: 'Fighter', classSource: 'XPHB', abilities: ['str', 'con'] }]
const wizardAbility: ClassSpellcastingAbility = { className: 'Wizard', classSource: 'XPHB', ability: 'int' }

function emptyGear(overrides: Partial<EquippedGear> = {}): EquippedGear {
	return { armour: null, shield: null, unresolved: [], carriedArmourNotWorn: [], incompleteArmour: [], ...overrides }
}

describe('a Cloak of Protection', () => {
	it('reaches BOTH Armour Class and every saving throw once attuned', () => {
		const applied = bonuses([row('Cloak of Protection', 'XDMG', { attuned: true })])

		const ac = computeArmourClass(fighter5, emptyGear(), [], [], applied.armourClass)
		expect(ac).toMatchObject({ status: 'known', value: { value: 13 } })
		expect(ac.status === 'known' && ac.breakdown).toContainEqual({ source: 'Cloak of Protection', amount: 1 })

		const save = computeSavingThrow('dexterity', fighter5, fighterSaves, [], applied.savingThrow)
		expect(save).toMatchObject({ status: 'known', value: { modifier: 3 } })
		expect(save.status === 'known' && save.breakdown).toContainEqual({ source: 'Cloak of Protection', amount: 1 })
	})

	it('reaches NEITHER while it is carried unattuned, and says so in both places (D76)', () => {
		const applied = bonuses([row('Cloak of Protection', 'XDMG')])

		const ac = computeArmourClass(fighter5, emptyGear(), [], [], applied.armourClass)
		expect(ac).toMatchObject({ status: 'known', value: { value: 12 } })

		const save = computeSavingThrow('dexterity', fighter5, fighterSaves, [], applied.savingThrow)
		expect(save).toMatchObject({ status: 'known', value: { modifier: 2 } })

		for (const result of [ac, save]) {
			const note = result.status === 'known' ? result.breakdown.find((line) => line.source === 'Cloak of Protection')?.note : undefined
			expect(note).toBe('considered (+1) — not applied: requires attunement and you are not attuned to it')
		}
	})
})

describe('a worn bonus and the AC formula that won', () => {
	it('adds to an Unarmored Defense, not only to worn armour', () => {
		const applied = bonuses([row('Ring of Protection', 'XDMG', { attuned: true })])
		const ac = computeArmourClass(barbarian3, emptyGear(), ['barbarian-unarmored-defense'], [], applied.armourClass)

		// 10 + Dex 3 + Con 3 = 16, plus the ring.
		expect(ac).toMatchObject({ status: 'known', value: { value: 17 } })
		expect(ac.status === 'known' && ac.breakdown).toContainEqual({ source: 'Ring of Protection', amount: 1 })
	})
})

describe('spell attack and spell save DC', () => {
	it('each get their own bonus from the same item', () => {
		const applied = bonuses([row('Robe of the Archmagi', 'XDMG', { attuned: true })])
		const result = computeSpellcasting(wizard5, [wizardAbility], [], applied.spellAttack, applied.spellSaveDc)

		expect(result.status).toBe('known')
		const entry = result.status === 'known' ? result.value[0] : null
		expect(entry?.spellAttackBonus).toBe(8)
		expect(entry?.spellSaveDC).toBe(16)
		expect(entry?.spellAttackBreakdown).toContainEqual({ source: 'Robe of the Archmagi', amount: 2 })
		expect(entry?.spellSaveDCBreakdown).toContainEqual({ source: 'Robe of the Archmagi', amount: 2 })
	})
})

describe('D403: a class-limited spell bonus', () => {
	/** INT 16 (+3), CHA 14 (+2), level 5 → PB +3. */
	const warlockWizard: Character = { ...wizard5, classes: [{ className: 'Warlock', classSource: 'XPHB', subclass: null, level: 2 }, { className: 'Wizard', classSource: 'XPHB', subclass: null, level: 3 }], abilityScores: { method: 'standardArray', scores: { strength: 8, dexterity: 13, constitution: 12, intelligence: 16, wisdom: 10, charisma: 14 } } }
	const casters: ClassSpellcastingAbility[] = [{ className: 'Warlock', classSource: 'XPHB', ability: 'cha' }, wizardAbility]
	const entries = (inventory: CharacterInventoryItem[]) => {
		const applied = bonuses(inventory)
		const result = computeSpellcasting(warlockWizard, casters, [], applied.spellAttack, applied.spellSaveDc)
		return result.status === 'known' ? Object.fromEntries(result.value.map((entry) => [entry.className, entry])) : {}
	}

	it('names every +1/+2/+3 version of the seven items', () => {
		expect(Object.keys(CLASS_LIMITED_SPELL_BONUS)).toHaveLength(19)
		expect(CLASS_LIMITED_SPELL_BONUS['+3 Moon Sickle']).toEqual(['Druid', 'Ranger'])
		expect(CLASS_LIMITED_SPELL_BONUS["Reveler's Concertina"]).toEqual(['Bard'])
		expect(CLASS_LIMITED_SPELL_BONUS['Robe of the Archmagi']).toBeUndefined()
	})

	it('reaches the named class entry only, with its named line', () => {
		const { Warlock, Wizard } = entries([row('+2 Rod of the Pact Keeper', 'XDMG', { attuned: true })])
		expect(Warlock?.spellAttackBonus).toBe(7)
		expect(Warlock?.spellSaveDC).toBe(15)
		expect(Warlock?.spellAttackBreakdown).toContainEqual(expect.objectContaining({ source: '+2 Rod of the Pact Keeper', amount: 2 }))
		expect(Wizard?.spellAttackBonus).toBe(6)
		expect(Wizard?.spellSaveDC).toBe(14)
		expect(Wizard?.spellAttackBreakdown.map((line) => line.source)).not.toContain('+2 Rod of the Pact Keeper')
	})

	it('adds no not-attuned line to a class that would not get it', () => {
		const { Warlock, Wizard } = entries([row('+2 Rod of the Pact Keeper', 'XDMG')])
		expect(Warlock?.spellAttackBreakdown).toContainEqual(expect.objectContaining({ source: '+2 Rod of the Pact Keeper', amount: 0 }))
		expect(Wizard?.spellSaveDCBreakdown.map((line) => line.source)).not.toContain('+2 Rod of the Pact Keeper')
	})

	it('gives a feat, species or item source (no class) nothing', () => {
		const applied = bonuses([row('+2 Rod of the Pact Keeper', 'XDMG', { attuned: true }), row('Robe of the Archmagi', 'XDMG', { attuned: true })])
		const result = computeAbilitySpellcasting(warlockWizard, 'charisma', [], applied.spellAttack, applied.spellSaveDc)
		expect(result.status === 'known' && result.value.spellAttackBreakdown.map((line) => line.source)).toEqual(['charisma modifier', 'proficiency bonus', 'Robe of the Archmagi'])
	})
})

describe('two bonus-carrying items attuned at once', () => {
	it('shows both as separate breakdown lines, never one summed line', () => {
		const applied = bonuses([row('Cloak of Protection', 'XDMG', { attuned: true }), row('Stone of Good Luck', 'XDMG', { attuned: true })])

		const save = computeSavingThrow('dexterity', fighter5, fighterSaves, [], applied.savingThrow)
		expect(save).toMatchObject({ status: 'known', value: { modifier: 4 } })
		expect(save.status === 'known' && save.breakdown.filter((line) => line.amount === 1)).toEqual([
			{ source: 'Cloak of Protection', amount: 1 },
			{ source: 'Stone of Good Luck', amount: 1 },
		])
	})

	it('lands the Stone of Good Luck on ability checks too', () => {
		const applied = bonuses([row('Stone of Good Luck', 'XDMG', { attuned: true })])
		const skill = computeSkill('acrobatics', fighter5, [], applied.abilityCheck)

		expect(skill).toMatchObject({ status: 'known', value: { modifier: 3 } })
		expect(skill.status === 'known' && skill.breakdown).toContainEqual({ source: 'Stone of Good Luck', amount: 1 })
	})
})

describe('buildItemFlatBonusGrants', () => {
	it('leaves an armour’s and a shield’s own bonusAc to slice e, so it is never counted twice', () => {
		const grants = buildItemFlatBonusGrants([row('Glamoured Studded Leather', 'XDMG', { equipped: 'worn' }), row('Repulsion Shield', 'EFA', { equipped: 'held' })], itemRefs)

		expect(grants).toEqual([])
	})

	it('names an attuned row the item data does not know, on every value it could have touched (D43)', () => {
		const grants = buildItemFlatBonusGrants([row('Amulet of Nothing', 'HB', { attuned: true })], itemRefs)

		// R14a1: the six items.json targets plus initiative, max HP, weapon attack and weapon damage — a custom item can reach those too.
		expect(grants).toHaveLength(10)
		expect(new Set(grants.map((grant) => grant.target)).size).toBe(10)
		expect(grants[0].unresolvedReason).toBe('attuned but not found in the item data (HB) — any flat bonus it grants is not counted')
	})

	it('says nothing about an UNATTUNED row the item data does not know — it could not have contributed either way', () => {
		expect(buildItemFlatBonusGrants([row('Amulet of Nothing', 'HB')], itemRefs)).toEqual([])
	})

	it('ignores quantity — a second cloak in the pack is not a second +1', () => {
		const grants = buildItemFlatBonusGrants([row('Cloak of Protection', 'XDMG', { quantity: 3, attuned: true })], itemRefs)

		expect(grants.filter((grant) => grant.target === 'armourClass')).toEqual([{ sourceName: 'Cloak of Protection', target: 'armourClass', amount: 1 }])
	})

	it('carries the Ioun Stone of Mastery’s bonus as a grant, so the sheet can show it even though nothing applies it', () => {
		const grants = buildItemFlatBonusGrants([row('Ioun Stone, Mastery', 'XDMG', { attuned: true })], itemRefs)

		expect(grants).toEqual([{ sourceName: 'Ioun Stone, Mastery', target: 'proficiencyBonus', amount: 1 }])
	})

	/* Slice e2b: a custom item's five bonus fields land on the same ItemRef keys, so this file reads them with no second branch. */
	describe('a custom item', () => {
		const charm: CharacterInventoryItem = {
			name: 'Charm of the Sage',
			source: CUSTOM_ITEM_SOURCE,
			quantity: 1,
			custom: {
				name: 'Charm of the Sage',
				kind: 'worn',
				requiresAttunement: true,
				bonuses: [
					{ target: 'armourClass', amount: 1 },
					{ target: 'allSavingThrows', amount: 2 },
					{ target: 'spellAttack', amount: 1 },
					{ target: 'spellSaveDc', amount: 1 },
					{ target: 'allAbilityChecks', amount: 1 },
				],
			},
		}

		it('reaches all five targets once attuned, and none of them before', () => {
			expect(buildItemFlatBonusGrants([charm], itemRefs).every((grant) => grant.withheldReason !== undefined)).toBe(true)

			const applied = buildItemFlatBonusGrants([{ ...charm, attuned: true }], itemRefs)
			expect(applied).toEqual([
				{ sourceName: 'Charm of the Sage', target: 'armourClass', amount: 1 },
				{ sourceName: 'Charm of the Sage', target: 'savingThrow', amount: 2 },
				{ sourceName: 'Charm of the Sage', target: 'spellAttack', amount: 1 },
				{ sourceName: 'Charm of the Sage', target: 'spellSaveDc', amount: 1 },
				{ sourceName: 'Charm of the Sage', target: 'abilityCheck', amount: 1 },
			])
		})

		it('reaches a real saving throw with its own named line', () => {
			const grants = flatBonusesByTarget(buildItemFlatBonusGrants([{ ...charm, attuned: true }], itemRefs))
			const save = computeSavingThrow('constitution', fighter5, fighterSaves, [], grants.savingThrow)

			// CON +1, proficient +3, charm +2.
			expect(save).toMatchObject({ status: 'known', value: { modifier: 6 } })
			expect(save.status === 'known' && save.breakdown).toContainEqual({ source: 'Charm of the Sage', amount: 2 })
		})

		/* A custom SUIT's bonusArmourClass is that suit's magic bonus, applied by slice e — reading it here too would count it twice. */
		it('leaves a custom suit’s own AC bonus to the armour role', () => {
			const suit: CharacterInventoryItem = {
				name: 'Bark Plate',
				source: CUSTOM_ITEM_SOURCE,
				quantity: 1,
				equipped: 'worn',
				custom: { name: 'Bark Plate', kind: 'armour', armourClass: 14, armourCategory: 'medium', bonuses: [{ target: 'armourClass', amount: 1 }] },
			}
			expect(buildItemFlatBonusGrants([suit], itemRefs)).toEqual([])
		})
	})
})

describe('R14a1 bonus targets on a custom item', () => {
	function custom(bonusList: NonNullable<NonNullable<CharacterInventoryItem['custom']>['bonuses']>, extra: Partial<CharacterInventoryItem> = {}, requiresAttunement = false): CharacterInventoryItem {
		return {
			name: 'Lucky Pin',
			source: CUSTOM_ITEM_SOURCE,
			quantity: 1,
			custom: { name: 'Lucky Pin', kind: 'other', ...(requiresAttunement ? { requiresAttunement: true as const } : {}), bonuses: bonusList },
			...extra,
		}
	}
	const byTarget = (inventory: CharacterInventoryItem[], level = 5) => flatBonusesByTarget(buildItemFlatBonusGrants(inventory, itemRefs), level)
	const hitDice: ClassHitDie[] = [{ className: 'Fighter', classSource: 'XPHB', faces: 10 }]

	it('applies with no attunement requirement even carried in the pack, and ignores quantity', () => {
		const applied = byTarget([custom([{ target: 'initiative', amount: 2 }], { quantity: 3 })])
		const initiative = computeInitiative(fighter5, [], applied.initiative)
		// DEX +2, pin +2.
		expect(initiative).toMatchObject({ status: 'known', value: 4 })
		expect(initiative.status === 'known' && initiative.breakdown).toContainEqual({ source: 'Lucky Pin', amount: 2 })
	})

	it('withholds every target of an unattuned item that requires attunement, as a considered note (D76)', () => {
		const pin = custom([{ target: 'initiative', amount: 2 }, { target: 'maxHitPoints', amount: 1, perLevel: true }], {}, true)
		const withheld = byTarget([pin])
		expect(computeInitiative(fighter5, [], withheld.initiative)).toMatchObject({ value: 2 })
		expect(withheld.initiative).toEqual([{ source: 'Lucky Pin', amount: 0, note: 'considered (+2) — not applied: requires attunement and you are not attuned to it' }])
		expect(withheld.maxHitPoints).toEqual([{ source: 'Lucky Pin (+1 per level × 5)', amount: 0, note: 'considered (+5) — not applied: requires attunement and you are not attuned to it' }])

		expect(computeInitiative(fighter5, [], byTarget([{ ...pin, attuned: true }]).initiative)).toMatchObject({ value: 4 })
	})

	it('lands a single save bonus on that save only, stacking with an all-saves bonus', () => {
		const applied = byTarget([custom([{ target: 'savingThrow', ability: 'wisdom', amount: 2 }]), { ...custom([{ target: 'allSavingThrows', amount: 1 }]), name: 'Ward Ring' }])
		const saves = computeSavingThrows(fighter5, fighterSaves, [], applied.savingThrow, applied.savingThrowFor)
		// WIS +0, pin +2, ring +1; DEX +2, ring +1.
		expect(saves.wisdom).toMatchObject({ value: { modifier: 3 } })
		expect(saves.dexterity).toMatchObject({ value: { modifier: 3 } })
	})

	it('lands a skill bonus on that skill and its passive value; a passive bonus on the passive only', () => {
		const applied = byTarget([custom([{ target: 'skill', skill: 'perception', amount: 3 }, { target: 'passive', passive: 'insight', amount: 5 }])])
		const skills = computeSkills(fighter5, [], applied.abilityCheck, applied.skillFor)
		expect(skills.perception).toMatchObject({ value: { modifier: 3 } })
		expect(skills.stealth).toMatchObject({ value: { modifier: 2 } })
		expect(skills.insight).toMatchObject({ value: { modifier: 0 } })
		expect(computePassivePerception(fighter5, [], applied.abilityCheck, applied.skillFor, applied.passiveFor.perception)).toMatchObject({ value: 13 })
		expect(computePassiveInsight(fighter5, [], applied.abilityCheck, applied.skillFor, applied.passiveFor.insight)).toMatchObject({ value: 15 })
	})

	it('multiplies a per-level max HP bonus by the total character level, and names the rule on the line', () => {
		const applied = byTarget([custom([{ target: 'maxHitPoints', amount: 1, perLevel: true }])])
		const maxHp = computeMaxHitPoints(fighter5, hitDice, [], [], applied.maxHitPoints)
		// 10 + 4 × 6 = 34, CON +1 × 5 = 5, pin 5.
		expect(maxHp).toMatchObject({ status: 'known', value: 44 })
		expect(maxHp.status === 'known' && maxHp.breakdown).toContainEqual({ source: 'Lucky Pin (+1 per level × 5)', amount: 5 })

		const flat = computeMaxHitPoints(fighter5, hitDice, [], [], byTarget([custom([{ target: 'maxHitPoints', amount: 3 }])]).maxHitPoints)
		expect(flat).toMatchObject({ value: 42 })
	})
})

describe('Bracers of Defense (D478)', () => {
	const bracers: ItemRef = { name: 'Bracers of Defense', source: 'XDMG', requiresAttunement: true, bonusAc: 2 }
	const plate: ItemRef = { name: 'Plate Armor', source: 'XPHB', typeCode: 'HA', ac: 18 }
	const shield: ItemRef = { name: 'Shield', source: 'XPHB', typeCode: 'S', ac: 2 }
	const worn = row('Bracers of Defense', 'XDMG', { attuned: true })
	const grant = (...others: CharacterInventoryItem[]) => buildItemFlatBonusGrants([worn, ...others], [bracers, plate, shield]).find((entry) => entry.sourceName === 'Bracers of Defense')!

	it('count without armour or Shield, also when they are only carried', () => {
		expect(grant().withheldReason).toBeUndefined()
		expect(grant(row('Plate Armor', 'XPHB'), row('Shield', 'XPHB')).withheldReason).toBeUndefined()
	})

	it('are withheld by worn armour or a held Shield', () => {
		expect(grant(row('Plate Armor', 'XPHB', { equipped: 'worn' })).withheldReason).toBe('not available while using Plate Armor')
		expect(grant(row('Shield', 'XPHB', { equipped: 'held' })).withheldReason).toBe('not available while using Shield')
	})
})
