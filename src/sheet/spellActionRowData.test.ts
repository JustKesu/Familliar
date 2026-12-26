import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { FeatSpellcastingEntry, SpellcastingEntry } from '../calculation/spellcasting'
import type { SpellDetail, SpellScalingLevelDiceEntry } from '../spells/spellDetailData'
import type { SheetSpellEntry } from './SpellList'
import { affinityNote, agonizingBlastFor, beamNote, cantripAddsModifier, cantripDamage, cantripDamageAtLevel, casterFor, diceTags, hasAgonizingBlast,isScaledHealing, leveledSpellDice, spellActionRows, toCaster, withSpellcastingModifier } from './spellActionRowData'

function detail(over: Partial<SpellDetail> & { name: string }): SpellDetail {
	return {
		source: 'XPHB',
		level: 1,
		ritual: false,
		concentration: false,
		time: [],
		range: { type: 'point', distance: { type: 'feet', amount: 60 } },
		components: undefined,
		duration: [],
		entries: [],
		entriesHigherLevel: [],
		scalingLevelDice: [],
		damageInflict: [],
		conditionInflict: [],
		...over,
	}
}

function entry(name: string, over: Partial<SheetSpellEntry> = {}): SheetSpellEntry {
	return { name, source: 'XPHB', chosen: true, subclassOrigins: [], classOrigins: [], featOrigins: [], optionalFeatureOrigins: [], itemInvocationOrigins: [], speciesOrigins: [], usages: [], unresolvedAbilityReasons: [], grants: [], ...over }
}

const wizard: SpellcastingEntry = {
	className: 'Wizard',
	classSource: 'XPHB',
	ability: 'intelligence',
	spellAttackBonus: 7,
	spellAttackBreakdown: [{ source: 'Intelligence', amount: 4 }],
	spellSaveDC: 15,
	spellSaveDCBreakdown: [{ source: 'Intelligence', amount: 4 }],
}

const magicInitiate: FeatSpellcastingEntry = {
	featName: 'Magic Initiate',
	featKey: 'Magic Initiate',
	ability: 'charisma',
	spellAttackBonus: 4,
	spellAttackBreakdown: [{ source: 'Charisma', amount: 1 }],
	spellSaveDC: 12,
	spellSaveDCBreakdown: [{ source: 'Charisma', amount: 1 }],
}

const details = [
	detail({ name: 'Fire Bolt', level: 0, spellAttack: ['R'], scalingLevelDice: [{ label: 'fire damage', scaling: { '1': '1d10', '5': '2d10', '11': '3d10', '17': '4d10' } }] }),
	detail({ name: 'Fireball', level: 3, savingThrow: ['dexterity'] }),
	detail({ name: 'Storm Sphere', level: 4, spellAttack: ['R'], savingThrow: ['strength'] }),
	detail({ name: 'Mage Armor', level: 1 }),
	detail({ name: 'Transmute Rock', level: 5, savingThrow: ['strength', 'dexterity'] }),
	detail({ name: 'Detect Magic', level: 1, ritual: true, concentration: true }),
]

describe('casterFor — subclass ability (D371)', () => {
	const steelHawkWis: SpellcastingEntry = { ...wizard, className: 'Fighter', ability: 'wisdom', spellAttackBonus: 3, spellSaveDC: 11 }
	const animalMessenger = (owner: string) =>
		entry('Animal Messenger', { chosen: false, subclassOrigins: ['Steel Hawk'], subclassOwners: [{ className: owner, classSource: 'XPHB' }], grants: [{ origin: 'subclass', originName: 'Steel Hawk', usage: { kind: 'ritual' } }] })
	const dc = (caster: ReturnType<typeof casterFor>) => ('reason' in caster ? caster.reason : caster.save.dc)

	it('Fighter 3 Steel Hawk: Animal Messenger casts with the subclass Wisdom', () => {
		expect(dc(casterFor(animalMessenger('Fighter'), [], [], [], null, [steelHawkWis]))).toBe(11)
		expect(dc(casterFor(animalMessenger('Fighter'), [], [], []))).toMatch(/No spellcasting ability is known/)
	})

	it('Wizard 3 / Fighter 3 Steel Hawk: the Wizard pick keeps Intelligence, the Steel Hawk spell takes Wisdom', () => {
		expect(dc(casterFor(entry('Fireball', { chosenBy: { className: 'Wizard', classSource: 'XPHB' } }), [wizard], [], [], null, [steelHawkWis]))).toBe(15)
		expect(dc(casterFor(animalMessenger('Fighter'), [wizard], [], [], null, [steelHawkWis]))).toBe(11)
	})

	it('Fighter 18 Psi Warrior / Wizard 1: Telekinesis is one row with the subclass Intelligence DC, not the Wizard one', () => {
		const psiWarriorInt: SpellcastingEntry = { ...wizard, className: 'Fighter', ability: 'intelligence', spellAttackBonus: 9, spellSaveDC: 17 }
		const telekinesis = entry('Telekinesis', {
			chosen: false,
			subclassOrigins: ['Psi Warrior'],
			subclassOwners: [{ className: 'Fighter', classSource: 'XPHB' }],
			grants: [{ origin: 'subclass', originName: 'Psi Warrior', usage: { kind: 'ritual' } }],
		})
		const rows = spellActionRows([telekinesis], [detail({ name: 'Telekinesis', level: 5, savingThrow: ['strength'] })], 19, [wizard], [], [], [], [psiWarriorInt])
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({ name: 'Telekinesis', save: { dc: 17, abilities: ['strength'] } })
		expect(rows[0]!.save!.breakdown).toEqual(psiWarriorInt.spellSaveDCBreakdown)
	})

	it('a class with spellcasting of its own keeps its ability over a subclass ability', () => {
		expect(dc(casterFor(animalMessenger('Wizard'), [wizard], [], [], null, [{ ...steelHawkWis, className: 'Wizard' }]))).toBe(15)
	})
})

describe('casterFor — invocation in a multiclass (D453)', () => {
	const warlock: SpellcastingEntry = { ...wizard, className: 'Warlock', ability: 'charisma', spellAttackBonus: 6, spellSaveDC: 14 }
	const dc = (caster: ReturnType<typeof casterFor>) => ('reason' in caster ? caster.reason : caster.save.dc)

	it('Warlock 5 / Wizard 1: Ascendant Step Levitate casts with the Warlock DC', () => {
		expect(dc(casterFor(entry('Levitate', { chosen: false, optionalFeatureOrigins: ['Ascendant Step'] }), [wizard, warlock], [], []))).toBe(14)
		expect(dc(casterFor(entry('Levitate', { chosen: false, itemInvocationOrigins: ['Ascendant Step'] }), [wizard, warlock], [], []))).toBe(14)
	})

	it('a Wizard pick of the same spell keeps the Wizard DC', () => {
		expect(dc(casterFor(entry('Levitate', { chosenBy: { className: 'Wizard', classSource: 'XPHB' }, optionalFeatureOrigins: ['Ascendant Step'] }), [wizard, warlock], [], []))).toBe(15)
	})
})

describe('spellActionRows', () => {
	it('gives a row only to a spell with an attack roll or a save, sorted by level then name', () => {
		const rows = spellActionRows(
			[entry('Fire Bolt'), entry('Fireball'), entry('Mage Armor'), entry('Detect Magic'), entry('Transmute Rock')],
			details,
			5,
			[wizard],
			[],
		)
		expect(rows.map((row) => row.name)).toEqual(['Fire Bolt', 'Fireball', 'Transmute Rock'])
	})

	it('puts the class attack bonus on an attack spell and the class DC plus ability on a save spell', () => {
		const rows = spellActionRows([entry('Fire Bolt'), entry('Fireball')], details, 5, [wizard], [])
		expect(rows[0]).toMatchObject({ attack: { bonus: 7 }, save: null })
		expect(rows[1]).toMatchObject({ attack: null, save: { dc: 15, abilities: ['dexterity'] } })
		expect(rows[1]!.save!.breakdown).toEqual(wizard.spellSaveDCBreakdown)
	})

	it('shows both numbers for the 5 spells that carry an attack roll and a save at once', () => {
		const [row] = spellActionRows([entry('Storm Sphere')], details, 5, [wizard], [])
		expect(row).toMatchObject({ attack: { bonus: 7 }, save: { dc: 15, abilities: ['strength'] } })
	})

	it('keeps both abilities of an either-or save', () => {
		const [row] = spellActionRows([entry('Transmute Rock')], details, 5, [wizard], [])
		expect(row!.save!.abilities).toEqual(['strength', 'dexterity'])
	})

	it("uses the feat's own attack bonus for a spell only a feat grants, and the class's for one the player picked", () => {
		const fromFeat = spellActionRows([entry('Fire Bolt', { chosen: false, featOrigins: ['Magic Initiate'] })], details, 5, [wizard], [magicInitiate])
		expect(fromFeat[0]).toMatchObject({ attack: { bonus: 4 } })
		const picked = spellActionRows([entry('Fire Bolt', { featOrigins: ['Magic Initiate'] })], details, 5, [wizard], [magicInitiate])
		expect(picked[0]).toMatchObject({ attack: { bonus: 7 } })
	})

	it('states why the number is missing rather than dropping the row when no caster can be attributed (D43)', () => {
		const [row] = spellActionRows([entry('Fireball')], details, 5, [], [])
		expect(row).toMatchObject({ name: 'Fireball', attack: null, save: null })
		expect(row!.unresolved).toContain('No spellcasting ability')
	})

	it('leaves a spell whose text was not found out of the table entirely', () => {
		expect(spellActionRows([entry('Spell Of Nothing')], details, 5, [wizard], [])).toEqual([])
	})

	it('carries the ritual and concentration flags and the formatted range', () => {
		const [row] = spellActionRows([entry('Fireball')], details, 5, [wizard], [])
		// The range string is whatever the Kouzla tab's own formatRange makes of the same field — only that it reaches the row is this module's business.
		expect(row).toMatchObject({ level: 3, ritual: false, concentration: false, range: expect.stringContaining('60') })
	})

	it('fills Damage from cantrip scaling, and a leveled spell from its tags at its own level (D206)', () => {
		const withTags = [...details.filter((d) => d.name !== 'Fireball'), fireball]
		const rows = spellActionRows([entry('Fire Bolt'), entry('Fireball')], withTags, 11, [wizard], [])
		expect(rows[0]!.damage).toEqual(['3d10 fire damage'])
		expect(rows[1]!.damage).toEqual(['8d6'])
	})
})

const higher = (tag: string) => [{ type: 'entries', name: 'Using a Higher-Level Spell Slot', entries: [`The damage increases by ${tag}.`] }]
const fireball = detail({
	name: 'Fireball',
	level: 3,
	savingThrow: ['dexterity'],
	entries: ['Each creature takes {@damage 8d6} Fire damage on a failed save.'],
	entriesHigherLevel: higher('{@scaledamage 8d6|3-9|1d6}'),
})

describe('leveledSpellDice (D206)', () => {
	it('Fireball merges the increment into the same die', () => {
		expect(leveledSpellDice(fireball, 3)).toEqual(['8d6'])
		expect(leveledSpellDice(fireball, 5)).toEqual(['10d6'])
	})

	it('Cure Wounds shows its {@dice} because it scales them, and is healing', () => {
		const cure = detail({ name: 'Cure Wounds', miscTags: ['HL'], entries: ['regains {@dice 2d8} plus your modifier.'], entriesHigherLevel: higher('{@scaledice 2d8|1-9|2d8}') })
		expect(leveledSpellDice(cure, 1)).toEqual(['2d8'])
		expect(leveledSpellDice(cure, 3)).toEqual(['6d8'])
		expect(isScaledHealing(cure)).toBe(true)
	})

	it('Heal: a flat base with no entry tag is its own line and adds flat', () => {
		const heal = detail({ name: 'Heal', level: 6, miscTags: ['HL'], entries: ['regains 70 Hit Points.'], entriesHigherLevel: higher('{@scaledice 70|6-9|10}') })
		expect(leveledSpellDice(heal, 6)).toEqual(['70'])
		expect(leveledSpellDice(heal, 7)).toEqual(['80'])
	})

	it("Melf's Acid Arrow scales both bases", () => {
		const arrow = detail({ name: "Melf's Acid Arrow", level: 2, entries: ['{@damage 4d4} Acid damage', 'and {@damage 2d4} Acid damage at the end'], entriesHigherLevel: higher('{@scaledamage 4d4;2d4|2-9|1d4}') })
		expect(leveledSpellDice(arrow, 2)).toEqual(['4d4', '2d4'])
		expect(leveledSpellDice(arrow, 3)).toEqual(['5d4', '3d4'])
	})

	it('Divine Smite leaves the Fiend/Undead die unscaled', () => {
		const smite = detail({ name: 'Divine Smite', entries: ['an extra {@damage 2d8} Radiant damage', 'increases by {@damage 1d8} if the target is a Fiend or an Undead'], entriesHigherLevel: higher('{@scaledamage 2d8|1-9|1d8}') })
		expect(leveledSpellDice(smite, 1)).toEqual(['2d8', '1d8'])
		expect(leveledSpellDice(smite, 2)).toEqual(['3d8', '1d8'])
	})

	it('Ice Storm after the D206 base correction', () => {
		const storm = detail({ name: 'Ice Storm', level: 4, entries: ['{@damage 2d10} Bludgeoning damage and {@damage 4d6} Cold damage'], entriesHigherLevel: higher('{@scaledamage 2d10|4-9|1d10}') })
		expect(leveledSpellDice(storm, 4)).toEqual(['2d10', '4d6'])
		expect(leveledSpellDice(storm, 5)).toEqual(['3d10', '4d6'])
	})

	it('two equal dice dealt by one hit are two lines, scaled or not (D478)', () => {
		const swarm = detail({ name: 'Meteor Swarm', level: 9, entries: ['taking {@damage 20d6} Fire damage and {@damage 20d6} Bludgeoning damage on a failed save'] })
		expect(leveledSpellDice(swarm, 9)).toEqual(['20d6', '20d6'])
		const strike = detail({ name: 'Flame Strike', level: 5, entries: ['taking {@damage 5d6} Fire damage and {@damage 5d6} Radiant damage'], entriesHigherLevel: higher('{@scaledamage 5d6|5-9|1d6}') })
		expect(leveledSpellDice(strike, 6)).toEqual(['6d6', '6d6'])
	})

	it('Magic Missile has no scale tag and stays the same at any level', () => {
		const missile = detail({ name: 'Magic Missile', entries: ['Each dart deals {@damage 1d4 + 1} Force damage.'], entriesHigherLevel: higher('one more dart') })
		expect(leveledSpellDice(missile, 1)).toEqual(['1d4 + 1'])
		expect(leveledSpellDice(missile, 4)).toEqual(['1d4 + 1'])
	})

	it('Enervation/Backlash/Wall of Light: the same dice named twice in entries scales to one line, not two (D207)', () => {
		const enervation = detail({ name: 'Enervation', entries: ['deals {@damage 4d8} Necrotic damage', 'you gain {@damage 4d8} temporary hit points'], entriesHigherLevel: higher('{@scaledamage 4d8|5-9|2d8}') })
		expect(leveledSpellDice(enervation, 5)).toEqual(['4d8'])
		expect(leveledSpellDice(enervation, 6)).toEqual(['6d8'])
	})

	it('Chaos Bolt keeps its mixed dice as one line; Disintegrate bumps the dice term of "10d6 + 40"; Spirit Shroud steps by its level list', () => {
		const bolt = detail({ name: 'Chaos Bolt', entries: ['{@damage 2d8 + 1d6} damage', 'roll the {@dice d8}s'], entriesHigherLevel: higher('{@scaledamage 2d8 + 1d6|1-9|1d6}') })
		expect(leveledSpellDice(bolt, 1)).toEqual(['2d8 + 1d6'])
		expect(leveledSpellDice(bolt, 2)).toEqual(['2d8 + 2d6'])
		const disintegrate = detail({ name: 'Disintegrate', level: 6, entries: ['{@damage 10d6 + 40} Force damage'], entriesHigherLevel: higher('{@scaledamage 10d6 + 40|6-9|3d6}') })
		expect(leveledSpellDice(disintegrate, 7)).toEqual(['13d6 + 40'])
		const shroud = detail({ name: 'Spirit Shroud', level: 3, entries: ['an extra {@damage 1d8}'], entriesHigherLevel: higher('{@scaledamage 1d8|3,5,7,9|1d8}') })
		expect([3, 4, 5, 9].map((level) => leveledSpellDice(shroud, level))).toEqual([['1d8'], ['1d8'], ['2d8'], ['4d8']])
	})
})

describe('cantripDamageAtLevel', () => {
	const booming: SpellScalingLevelDiceEntry[] = [
		{ label: 'thunder damage on hit', scaling: { '1': '1d8', '5': '2d8', '11': '3d8', '17': '4d8' } },
		{ label: 'thunder damage on moving', scaling: { '5': '1d8', '11': '2d8', '17': '3d8' } },
	]

	it('takes the highest threshold the character has reached', () => {
		expect(cantripDamageAtLevel([booming[0]!], 10)).toEqual(['2d8 thunder damage on hit'])
		expect(cantripDamageAtLevel([booming[0]!], 17)).toEqual(['4d8 thunder damage on hit'])
	})

	it('omits an entry whose lowest threshold is above the character level', () => {
		expect(cantripDamageAtLevel(booming, 4)).toEqual(['1d8 thunder damage on hit'])
		expect(cantripDamageAtLevel(booming, 5)).toEqual(['2d8 thunder damage on hit', '1d8 thunder damage on moving'])
	})
})

describe('cantripDamage', () => {
	it('falls back to the {@damage} dice and the one damage type when there is no scalingLevelDice (XPHB Eldritch Blast)', () => {
		const eldritchBlast = detail({ name: 'Eldritch Blast', level: 0, spellAttack: ['R'], damageInflict: ['force'], entries: ['On a hit, the target takes {@damage 1d10} Force damage.'] })
		expect(cantripDamage(eldritchBlast, 5)).toEqual(['1d10 Force'])
		const [row] = spellActionRows([entry('Eldritch Blast')], [eldritchBlast], 5, [{ ...wizard, className: 'Warlock' }], [])
		expect(row?.damage).toEqual(['1d10 Force'])
	})
})

describe('Elemental Affinity note (D473)', () => {
	it('names one damage roll of a spell that deals the chosen type', () => {
		expect(affinityNote({ damageInflict: ['cold', 'fire'] }, { damageType: 'fire', modifier: 4 })).toBe('+4 to one Fire damage roll')
		expect(affinityNote({ damageInflict: ['cold'] }, { damageType: 'fire', modifier: 4 })).toBeNull()
		expect(affinityNote({ damageInflict: ['fire'] }, { damageType: 'fire', modifier: 0 })).toBeNull()
		expect(affinityNote({ damageInflict: ['fire'] }, null)).toBeNull()
	})
})

describe('Agonizing Blast and beams (D372)', () => {
	const eldritchBlast = detail({ name: 'Eldritch Blast', level: 0, spellAttack: ['R'], damageInflict: ['force'], entries: ['On a hit, the target takes {@damage 1d10} Force damage.'] })
	const warlock = { ...wizard, className: 'Warlock', ability: 'charisma' as const, abilityModifier: 3 }

	it('adds the modifier to Eldritch Blast only', () => {
		expect(cantripDamage(eldritchBlast, 5, 3, true)).toEqual(['1d10 + 3 Force'])
		expect(cantripDamage(eldritchBlast, 5, 3)).toEqual(['1d10 Force'])
		const fireBolt = details[0]!
		const [row] = spellActionRows([entry('Fire Bolt')], [fireBolt], 5, [warlock], [], [], [], [], true)
		expect(row?.damage).toEqual(['2d10 fire damage'])
		const [blast] = spellActionRows([entry('Eldritch Blast')], [eldritchBlast], 5, [warlock], [], [], [], [], true)
		expect(blast?.damage).toEqual(['1d10 + 3 Force'])
		expect(blast?.notes).toBe('2 beams')
	})

	it('adds the modifier only on a row cast with the Warlock class numbers (D379)', () => {
		const [fromWizard] = spellActionRows([entry('Eldritch Blast')], [eldritchBlast], 5, [wizard], [], [], [], [], true)
		expect(fromWizard?.damage).toEqual(['1d10 Force'])
		expect(agonizingBlastFor(toCaster(warlock), true)).toBe(true)
		expect(agonizingBlastFor(toCaster(warlock), false)).toBe(false)
		expect(agonizingBlastFor(toCaster(wizard), true)).toBe(false)
		expect(agonizingBlastFor({ reason: 'unknown' }, true)).toBe(false)
	})

	it('reads the XPHB invocation from picks and item grants', () => {
		expect(hasAgonizingBlast([{ name: 'Agonizing Blast', source: 'XPHB' }])).toBe(true)
		expect(hasAgonizingBlast([{ name: 'Agonizing Blast' }])).toBe(true)
		expect(hasAgonizingBlast([{ name: 'Agonizing Blast', source: 'PHB' }])).toBe(false)
		expect(hasAgonizingBlast([{ name: 'Repelling Blast', source: 'XPHB' }])).toBe(false)
	})

	it('counts beams by character level', () => {
		expect([1, 4, 5, 10, 11, 16, 17, 20].map((level) => beamNote(eldritchBlast, level))).toEqual([null, null, '2 beams', '2 beams', '3 beams', '3 beams', '4 beams', '4 beams'])
		expect(beamNote({ name: 'Fire Bolt', source: 'XPHB' }, 17)).toBeNull()
	})
})

describe('spellcasting ability modifier in damage and healing (D361)', () => {
	const cleric: SpellcastingEntry = {
		className: 'Cleric',
		classSource: 'XPHB',
		ability: 'wisdom',
		abilityModifier: 3,
		spellAttackBonus: 5,
		spellAttackBreakdown: [
			{ source: 'wisdom modifier', amount: 3 },
			{ source: 'proficiency bonus', amount: 2 },
		],
		spellSaveDC: 13,
		spellSaveDCBreakdown: [],
	}
	const spiritualWeapon = detail({
		name: 'Spiritual Weapon',
		level: 2,
		spellAttack: ['M'],
		entries: ['the target takes Force damage equal to {@damage 1d8} plus your spellcasting ability modifier.'],
		entriesHigherLevel: higher('{@scaledamage 1d8|2-9|1d8}'),
	})

	it('toCaster carries the modifier field, not the breakdown text', () => {
		expect(toCaster({ ...cleric, spellAttackBreakdown: [] }).abilityModifier).toBe(3)
		const { abilityModifier: _omitted, ...withoutField } = cleric
		expect(toCaster(withoutField).abilityModifier).toBeNull()
	})

	it('adds it once after the scaled dice; 0 drops it, negative uses the sheet minus, unknown reads "mod"', () => {
		expect(leveledSpellDice(spiritualWeapon, 2, 3)).toEqual(['1d8 + 3'])
		expect(leveledSpellDice(spiritualWeapon, 3, 3)).toEqual(['2d8 + 3'])
		expect(leveledSpellDice(spiritualWeapon, 2, 0)).toEqual(['1d8'])
		expect(leveledSpellDice(spiritualWeapon, 2, -1)).toEqual(['1d8 − 1'])
		expect(leveledSpellDice(spiritualWeapon, 2, null)).toEqual(['1d8 + mod'])
		expect(withSpellcastingModifier('2d4', 4)).toBe('2d4 + 4')
	})

	it('only for the phrase right after the tag, "+" or "plus", markup stripped', () => {
		expect(diceTags(['{@damage 1d6} + your {@variantrule spellcasting ability|XPHB} modifier']).map((tag) => tag.plusModifier)).toEqual([true])
		expect(diceTags(['{@damage 1d6} Fire damage, plus your spellcasting ability modifier']).map((tag) => tag.plusModifier)).toEqual([false])
		expect(diceTags(['{@dice 1d4} plus your Wisdom modifier']).map((tag) => tag.plusModifier)).toEqual([false])
	})

	it('reaches the Actions row from the caster; an unresolved caster shows "+ mod"', () => {
		expect(spellActionRows([entry('Spiritual Weapon')], [spiritualWeapon], 5, [cleric], [])[0]!.damage).toEqual(['1d8 + 3'])
		expect(spellActionRows([entry('Spiritual Weapon')], [spiritualWeapon], 5, [], [])[0]!.damage).toEqual(['1d8 + mod'])
	})

	it('cantrips: the {@damage} fallback (Magic Stone) and the Green-Flame Blade placeholder', () => {
		const magicStone = detail({ name: 'Magic Stone', source: 'XGE', level: 0, spellAttack: ['R'], damageInflict: ['bludgeoning'], entries: ['deals bludgeoning damage equal to {@damage 1d6} + your spellcasting ability modifier'] })
		expect(cantripDamage(magicStone, 5, 3)).toEqual(['1d6 + 3 Bludgeoning'])
		const greenFlame: SpellScalingLevelDiceEntry[] = [
			{ label: 'fire damage', scaling: { '1': '0', '5': '1d8' } },
			{ label: 'fire damage to secondary creature', scaling: { '1': '{{spellcasting_mod}}', '5': '1d8 + {{spellcasting_mod}}' } },
		]
		expect(cantripDamageAtLevel(greenFlame, 1, 3)).toEqual(['3 fire damage to secondary creature'])
		expect(cantripDamageAtLevel(greenFlame, 5, 3)).toEqual(['1d8 fire damage', '1d8 + 3 fire damage to secondary creature'])
		expect(cantripDamageAtLevel(greenFlame, 5, 0)).toEqual(['1d8 fire damage', '1d8 fire damage to secondary creature'])
		expect(cantripDamageAtLevel(greenFlame, 5, null)).toEqual(['1d8 fire damage', '1d8 + mod fire damage to secondary creature'])
		expect(cantripDamageAtLevel([...greenFlame].reverse(), 5, 3)).toEqual(['1d8 fire damage', '1d8 + 3 fire damage to secondary creature'])
	})

	it('against data/spells.json: exactly the 16 spells, and every stripped "XdY plus your spellcasting ability modifier" is caught', () => {
		const spells = (JSON.parse(readFileSync('data/spells.json', 'utf8')) as { name: string; entries?: unknown }[])
		const caught = spells.filter((spell) => diceTags(spell.entries).some((tag) => tag.plusModifier)).map((spell) => spell.name)
		const prose = spells
			.filter((spell) => /\d+d\d+\s*(?:\+|plus)\s+your spellcasting ability modifier/i.test(JSON.stringify(spell.entries ?? []).replace(/\{@\w+\s+([^|}]*)[^}]*\}/g, '$1')))
			.map((spell) => spell.name)
		expect(caught).toEqual(prose)
		expect([...caught].sort()).toEqual([
			"Alustriel's Mooncloak",
			'Backlash',
			"Bigby's Hand",
			'Conjure Celestial',
			'Conjure Constructs',
			'Conjure Fey',
			'Cure Wounds',
			'Flame Blade',
			'Green-Flame Blade',
			'Healing Word',
			'Holy Star of Mystra',
			'Magic Stone',
			'Mass Cure Wounds',
			'Mass Healing Word',
			"Mordenkainen's Sword",
			'Spiritual Weapon',
		])
	})
})

describe('Potent Spellcasting (Cleric / Druid 7)', () => {
	const numbers = { abilityModifier: 3, spellAttackBonus: 6, spellAttackBreakdown: [], spellSaveDC: 14, spellSaveDCBreakdown: [] }
	const sacredFlame = { name: 'Sacred Flame', source: 'XPHB' }

	it('reaches the cantrips cast with that class only', () => {
		expect(cantripAddsModifier(toCaster({ ...numbers, className: 'Cleric', potentSpellcasting: true }), sacredFlame, false)).toBe(true)
		expect(cantripAddsModifier(toCaster({ ...numbers, className: 'Cleric' }), sacredFlame, true)).toBe(false)
	})

	it('goes on every dice line, not on a flat or already raised one', () => {
		const lines: { label: string; scaling: Record<string, string> }[] = [
			{ label: 'Necrotic damage', scaling: { '1': '1d8', '5': '2d8' } },
			{ label: 'fire damage', scaling: { '1': '{{spellcasting_mod}}' } },
		]
		expect(cantripDamageAtLevel(lines, 7, 3, true)).toEqual(['2d8 + 3 Necrotic damage', '3 fire damage'])
	})
})
