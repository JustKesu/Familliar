import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { attacksWithWeapon, leveledSpellDice, rollNotes, spellActionData } from '../sheet/spellActionRowData'
import { formatDuration, formatRange } from '../sheet/spellFormatting'
import { CHANGED_BY_SLOT, creaturesAtSlot, detailAtSlot, detailOfFreeCast } from './spellAtSlot'
import { findSpellDetail, loadSpellDetails, type SpellDetail } from './spellDetailData'

// D488, checked against the real spells.
let details: SpellDetail[] = []
beforeAll(async () => {
	vi.stubGlobal('fetch', async (url: string) => new Response(readFileSync(join(process.cwd(), url.replace(/^\//, '')), 'utf8')))
	details = await loadSpellDetails()
})

const spell = (name: string, source = 'XPHB') => findSpellDetail(details, name, source)!
const at = (name: string, slot: number, source = 'XPHB') => formatDuration(detailAtSlot(spell(name, source), slot).duration)

const plain = (entries: unknown) => JSON.stringify(entries).replace(/\{@\w+ ([^{}|]*)[^{}]*\}/g, '$1')

describe('detailAtSlot (D488)', () => {
	it('names every spell whose higher-slot text changes a duration, Concentration, a range, the number of hits or replaces the damage', () => {
		// Its duration grows with the casters of a Circle spell, not with the slot; Modify Memory's days are how old a memory may be.
		const elsewhere = ['Spellfire Storm', 'Modify Memory']
		const found = details.filter(
			(detail) =>
				detail.level > 0 &&
				/concentration|duration|range|lasts|\bhours?\b|\bdays?\b|more dart|additional (ray|blast)|damage increases to/i.test(plain(detail.entriesHigherLevel)) &&
				!elsewhere.includes(detail.name),
		)
		expect(found.length).toBeGreaterThan(10)
		expect(found.map((detail) => detail.name).filter((name) => !CHANGED_BY_SLOT.includes(name))).toEqual([])
		expect(CHANGED_BY_SLOT.filter((name) => !details.some((detail) => detail.name === name))).toEqual([])
	})

	it('Bestow Curse and Major Image stop needing Concentration', () => {
		expect([3, 4, 5, 7, 9].map((slot) => at('Bestow Curse', slot))).toEqual(['Concentration, up to 1 minute', 'Concentration, up to 10 minutes', '8 hours', '24 hours', 'Until dispelled'])
		expect([3, 4, 5].map((slot) => detailAtSlot(spell('Bestow Curse'), slot).concentration)).toEqual([true, true, false])
		expect([3, 4].map((slot) => detailAtSlot(spell('Major Image'), slot).concentration)).toEqual([true, false])
	})

	it('longer durations follow the text', () => {
		expect([1, 2, 3, 5].map((slot) => at('Hex', slot))).toEqual(['Concentration, up to 1 hour', 'Concentration, up to 4 hours', 'Concentration, up to 8 hours', 'Concentration, up to 24 hours'])
		expect([2, 3, 5].map((slot) => at("Hunter's Mark", slot))).toEqual(['Concentration, up to 1 hour', 'Concentration, up to 8 hours', 'Concentration, up to 24 hours'])
		expect([2, 3, 4].map((slot) => at('Animal Messenger', slot))).toEqual(['24 hours', '72 hours', '120 hours'])
		expect(at('Magic Circle', 5)).toBe('3 hours')
		expect(at('Dominate Person', 8)).toBe('Concentration, up to 8 hours')
		expect(at('Planar Binding', 8)).toBe('180 days')
		expect(at('Geas', 9)).toBe('Special')
		expect(formatRange(detailAtSlot(spell('Vortex Warp', 'SCC'), 4).range)).toBe('150 feet')
		expect(detailAtSlot(spell('Fireball'), 5)).toBe(spell('Fireball'))
	})

	it('Shadow Blade and Elemental Weapon replace their dice', () => {
		expect([2, 3, 5, 7].map((slot) => leveledSpellDice(spell('Shadow Blade', 'XGE'), slot))).toEqual([['2d8'], ['3d8'], ['4d8'], ['5d8']])
		expect([3, 4, 5, 7].map((slot) => leveledSpellDice(spell('Elemental Weapon'), slot))).toEqual([['1d4'], ['1d4'], ['2d4'], ['3d4']])
	})

	it('counts the darts, rays and blasts of one casting', () => {
		expect([1, 3].map((slot) => rollNotes(spell('Magic Missile'), 5, slot))).toEqual([['3 darts'], ['5 darts']])
		expect(rollNotes(spell('Scorching Ray'), 5, 3)).toEqual(['4 rays'])
		expect([1, 2].map((slot) => rollNotes(spell('Spellfire Flare', 'FRHoF'), 5, slot))).toEqual([[], ['2 blasts']])
	})

	it('says how many creatures a casting makes, or how strong a summoned one may be (D496)', () => {
		const note = (name: string, slot: number, source = 'XPHB') => rollNotes(spell(name, source), 5, slot)
		expect([3, 5].map((slot) => note('Animate Dead', slot))).toEqual([['1 creature'], ['5 creatures']])
		expect([6, 8].map((slot) => note('Create Undead', slot))).toEqual([['3 Ghouls'], ['5 Ghouls, or 2 Ghasts or Wights']])
		expect([5, 7].map((slot) => note('Danse Macabre', slot, 'XGE'))).toEqual([['up to 5 corpses'], ['up to 9 corpses']])
		expect([4, 6].map((slot) => note('Tiny Servant', slot, 'XGE'))).toEqual([['3 objects'], ['7 objects']])
		expect([3, 6, 9].map((slot) => note('Summon Lesser Demons', slot, 'XGE'))).toEqual([[], ['twice as many demons'], ['3 times as many demons']])
		expect(note('Infernal Calling', 6, 'XGE')).toEqual(['devil of CR 7 or lower'])
		expect(note('Summon Greater Demon', 4, 'XGE')).toEqual(['demon of CR 5 or lower'])
		expect([5, 7].map((slot) => note('Animate Objects', slot))).toEqual([[], ['Slam damage +2d4 (Medium or smaller), +2d6 (Large) or +2d12 (Huge)']])
		const found = details.filter((detail) => /additional (undead|corpses|objects)|reassert control|as many demons|challenge rating increases|creature's Slam/i.test(plain(detail.entriesHigherLevel)))
		expect(found).toHaveLength(8)
		expect(found.filter((detail) => creaturesAtSlot(detail, 9) === null)).toEqual([])
	})

	it('Second Skin casts Alter Self without Concentration, any other source with it', () => {
		expect(formatDuration(detailOfFreeCast(spell('Alter Self'), 'Second Skin').duration)).toBe('1 hour')
		expect(detailOfFreeCast(spell('Alter Self'), 'Other').concentration).toBe(true)
	})
})

describe('attack rolls the data gets wrong (D488)', () => {
	const caster = { attack: { bonus: 7, breakdown: [] }, save: { dc: 15, breakdown: [], abilities: [] }, abilityModifier: 4 }
	const row = (name: string, source = 'XPHB') => spellActionData('k', name, spell(name, source), () => caster, 5)

	it('Booming Blade and Green-Flame Blade attack with the weapon, not with the spell attack bonus', () => {
		for (const name of ['Booming Blade', 'Green-Flame Blade']) expect(row(name, 'TCE')).toMatchObject({ attack: null, save: null, notes: "uses your weapon's attack roll" })
	})

	it('every spell that attacks with the weapon used in the casting is known, True Strike included (D520)', () => {
		const attacking = details.filter((detail) => /attack with (it|the weapon used)\b/.test(plain(detail.entries)))
		expect(attacking.map((detail) => detail.name).sort()).toEqual(['Booming Blade', 'Green-Flame Blade', 'True Strike'])
		expect(attacking.every(attacksWithWeapon)).toBe(true)
		expect(row('True Strike')).toMatchObject({ attack: null, save: null, notes: 'one attack with the weapon you hold, using your spellcasting ability' })
	})

	it('Conjure Fey rolls to hit, Banishing Smite has a Charisma save', () => {
		expect(row('Conjure Fey')?.attack?.bonus).toBe(7)
		expect(row('Banishing Smite')?.save?.abilities).toEqual(['charisma'])
		expect(row('Symbol')?.save?.abilities).toEqual(['constitution', 'wisdom'])
	})
})
