import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { findSpellDetail, loadSpellDetails, type SpellDetail } from '../spells/spellDetailData'
import type { SheetSpellEntry } from './SpellList'
import { NO_SPELL_RIDERS, riderNotes, spellRiders, type SpellRiders } from './spellRiders'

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
})
