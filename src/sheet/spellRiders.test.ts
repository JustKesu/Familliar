import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { findSpellDetail, loadSpellDetails, type SpellDetail } from '../spells/spellDetailData'
import type { SheetSpellEntry } from './SpellList'
import { NO_SPELL_RIDERS, riderDice, riderNotes, riderRange, spellRiders, type SpellRiders } from './spellRiders'

// D479, checked against the real spells.
let details: SpellDetail[] = []
beforeAll(async () => {
	vi.stubGlobal('fetch', async (url: string) => new Response(readFileSync(join(process.cwd(), url.replace(/^\//, '')), 'utf8')))
	details = await loadSpellDetails()
})

const picked = (className: string) => ({ chosen: true, chosenBy: { className, classSource: 'XPHB' }, classOrigins: [], subclassOrigins: [] }) as unknown as SheetSpellEntry
const granted = (className: string) => ({ chosen: false, classOrigins: [], subclassOrigins: ['X'], subclassOwners: [{ className, classSource: 'XPHB' }] }) as unknown as SheetSpellEntry
const notes = (name: string, riders: Partial<SpellRiders>, slot: number | null = null, entry = picked('Wizard'), source = 'XPHB') => riderNotes(entry, findSpellDetail(details, name, source)!, { ...NO_SPELL_RIDERS, ...riders }, slot)

describe('riderNotes (D479)', () => {
	it('what an item adds to attack rolls stands at spells that roll one, not at saves or weapon attacks (D523)', () => {
		const riders = { attackNotes: ['Advantage'] }
		expect(notes('Fire Bolt', riders)).toEqual(['Advantage'])
		expect(notes('Fireball', riders, 3)).toEqual([])
		expect(notes('True Strike', riders)).toEqual([])
	})
	it('Disciple of Life: 2 plus the slot level, only from a slot and only on healing done when cast', () => {
		expect(notes('Cure Wounds', { discipleOfLife: true }, 3)).toEqual(['+5 HP to each creature healed this turn (Disciple of Life)'])
		expect(notes('Cure Wounds', { discipleOfLife: true })).toEqual([])
		for (const name of ['Aid', 'Goodberry', 'Revivify', 'Bless']) expect(notes(name, { discipleOfLife: true }, 3)).toEqual([])
	})

	it('Supreme Healing: only where dice restore Hit Points', () => {
		expect(notes('Healing Word', { supremeHealing: true })).toHaveLength(1)
		expect(notes('Regenerate', { supremeHealing: true })).toHaveLength(1)
		expect(notes('Heal', { supremeHealing: true })).toEqual([])
		expect(notes('Vampiric Touch', { supremeHealing: true })).toEqual([])
	})

	it('Empowered Evocation: Wizard Evocation spells with damage, cantrips too', () => {
		const riders = { empoweredEvocation: 5 }
		expect(notes('Fireball', riders, 3)).toEqual(['+5 to one damage roll (Empowered Evocation)'])
		expect(notes('Fire Bolt', riders)).toHaveLength(1)
		expect(notes('Blight', riders, 4)).toEqual([])
		expect(notes('Wall of Force', riders, 5)).toEqual([])
		expect(notes('Fireball', riders, 3, picked('Sorcerer'))).toEqual([])
	})

	it('Artificer subclasses: only Artificer spells, each with its own condition', () => {
		expect(notes('Cure Wounds', { alchemicalSavant: 4 }, 1, picked('Artificer'))).toEqual(['+4 to one healing roll (Alchemical Savant)'])
		expect(notes('Acid Splash', { alchemicalSavant: 4 }, null, picked('Artificer'))).toEqual(['+4 to one Acid damage roll (Alchemical Savant)'])
		expect(notes('Ray of Frost', { alchemicalSavant: 4 }, null, picked('Artificer'))).toEqual([])
		expect(notes('Fireball', { arcaneFirearm: true }, 3, granted('Artificer'))).toEqual(['+1d8 to one damage roll (Arcane Firearm)'])
		expect(notes('Fireball', { arcaneFirearm: true }, 3)).toEqual([])
		expect(notes('Alter Self', { arcaneFirearm: true }, 2, picked('Artificer'))).toEqual([])
		expect(notes('Guiding Bolt', { guidedPrecision: 4 }, 1, granted('Artificer'))).toHaveLength(1)
		expect(notes('Fire Bolt', { guidedPrecision: 4 }, null, picked('Artificer'))).toEqual([])
	})

	it('reads the features held and the right class modifier', () => {
		const features = [{ name: 'Empowered Evocation', kind: 'subclass' }, { name: 'Alchemical Savant', kind: 'subclass' }]
		expect(spellRiders(features, [{ className: 'Wizard', abilityModifier: 3 }, { className: 'Artificer', abilityModifier: 0 }], null)).toMatchObject({ empoweredEvocation: 3, alchemicalSavant: 1, discipleOfLife: false })
	})

	it('Radiant Soul and Enhanced Bond (D488): only the damage types and healing they name', () => {
		expect(notes('Fireball', { radiantSoul: 4 }, 3)).toHaveLength(1)
		expect(notes('Sacred Flame', { radiantSoul: 4 })).toHaveLength(1)
		expect(notes('Eldritch Blast', { radiantSoul: 4 })).toEqual([])
		expect(notes('Cure Wounds', { enhancedBond: true }, 1)).toHaveLength(1)
		expect(notes('Moonbeam', { enhancedBond: true }, 2)).toEqual([])
	})

	it('Foe Slayer turns only the die of Hunter\'s Mark into a d10', () => {
		const riders = { ...NO_SPELL_RIDERS, foeSlayer: true }
		expect(riderDice({ name: "Hunter's Mark" }, riders, ['1d6'])).toEqual(['1d10'])
		expect(riderDice({ name: 'Hex' }, riders, ['1d6'])).toEqual(['1d6'])
		expect(riderDice({ name: "Hunter's Mark" }, NO_SPELL_RIDERS, ['1d6'])).toEqual(['1d6'])
	})
})

describe('riderRange (D488)', () => {
	const casterOf = (className: string) => ({ attack: { bonus: 0, breakdown: [] }, save: { dc: 0, breakdown: [], abilities: [] }, abilityModifier: 0, className })
	const range = (name: string, riders: Partial<SpellRiders>, className = 'Wizard', level = 5, source = 'XPHB') =>
		riderRange(picked(className), findSpellDetail(details, name, source)!, casterOf(className), { ...NO_SPELL_RIDERS, ...riders }, level)

	it('Spell Sniper: attack-roll spells that reach at least 10 feet', () => {
		expect(range('Fire Bolt', { spellSniper: true })).toEqual({ range: '180 feet', notes: ['range +60 ft. (Spell Sniper)'] })
		for (const [name, own] of [['Shocking Grasp', 'Touch'], ['Fireball', '150 feet'], ['Fire Bolt', '120 feet']] as const) {
			expect(range(name, name === 'Fire Bolt' ? {} : { spellSniper: true })).toEqual({ range: own, notes: [] })
		}
		expect(range('Booming Blade', { spellSniper: true }, 'Wizard', 5, 'TCE').notes).toEqual([])
	})

	it('the other sources, each on its own spells', () => {
		expect(range('Minor Illusion', { improvedIllusions: true }).range).toBe('90 feet')
		expect(range('Invisibility', { improvedIllusions: true }).range).toBe('Touch')
		expect(range('Mage Hand', { telekinetic: true }).range).toBe('60 feet')
		expect(range('Guidance', { channeler: true }, 'Bard').range).toBe('60 feet')
		expect(range('Starry Wisp', { improvedElementalFury: true }, 'Druid', 15).range).toBe('360 feet')
		expect(range('Spare the Dying', { improvedElementalFury: true }, 'Druid', 17).range).toBe('420 feet')
		expect(range('Starry Wisp', { improvedElementalFury: true }, 'Bard', 15).range).toBe('60 feet')
		expect(range('Eldritch Blast', { eldritchSpear: 5, spellSniper: true }, 'Warlock').range).toBe('330 feet')
		expect(range('Eldritch Blast', { eldritchSpear: 5 }, 'Sorcerer').range).toBe('120 feet')
	})

	it('reads them from the features, feats and invocations held', () => {
		const held = { feats: [{ name: 'Spell Sniper' }], invocations: [{ name: 'Eldritch Spear' }], warlockLevel: 6 }
		const features = [{ name: 'Radiant Soul', kind: 'subclass' }, { name: 'Improved Elemental Fury', kind: 'class' }]
		expect(spellRiders(features, [{ className: 'Warlock', abilityModifier: 3 }, { className: 'Druid' }], null, held)).toMatchObject({ radiantSoul: 3, spellSniper: true, telekinetic: false, eldritchSpear: 6, improvedElementalFury: false })
		expect(spellRiders(features, [{ className: 'Druid', potentSpellcasting: true }], null).improvedElementalFury).toBe(true)
	})
})
