import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { riderNotesFor, spellAttackTraits, type AttackTraits } from '../calculation/featureValues'
import { extractSpellDetails } from '../spells/spellDetailData'
import { spellActionData } from './spellActionRowData'
import { WEAPON_SPELL_RIDERS, weaponSpellRiders, withSpellRiders } from './weaponSpellRiders'

const plain = (node: unknown): string => {
	let text = JSON.stringify(node ?? [])
	while (/\{@\w+ [^{}]*\}/.test(text)) text = text.replace(/\{@\w+ ([^{}|]*)[^{}]*\}/g, '$1')
	return text
}
const details = extractSpellDetails(JSON.parse(readFileSync(join(process.cwd(), 'data', 'spells.json'), 'utf8')))
const spells = details.map((detail) => ({ name: detail.name, text: plain([detail.entries, detail.entriesHigherLevel]) }))

const sword: AttackTraits = { unarmed: false, melee: true, ranged: false, finesse: false, strength: true, ability: 'strength', magic: false }
const bow: AttackTraits = { ...sword, melee: false, ranged: true, strength: false, ability: 'dexterity', ammunition: 'arrow|xphb' }
const fist: AttackTraits = { ...sword, unarmed: true }
const notes = (names: string[], attack: AttackTraits, foeSlayer = false, maxSlot = 9) => riderNotesFor(attack, weaponSpellRiders(names, { foeSlayer, maxSlot }))

describe('weaponSpellRiders (D524)', () => {
	it('names every spell whose text changes the later attacks of its caster', () => {
		// Attacks made by the casting itself (D520), smites cast after the hit, Shillelagh with its own line (D522), Chaos Bolt's own
		// damage, and Elemental Bane, which asks for a damage type and not for an attack.
		const elsewhere = ['Booming Blade', 'Green-Flame Blade', 'True Strike', 'Shillelagh', 'Chaos Bolt', 'Elemental Bane']
		const smite = / Smite$/
		const found = spells.filter(({ text }) =>
			/extra \d*d?\d+ (\w+ )?damage|\d+d\d+ extra damage|bonus to attack rolls|adds? 1d4 to the attack roll|your spellcasting ability( modifier)?(, instead| instead| for the attack)/i.test(text),
		)
		expect(found.map(({ name }) => name).filter((name) => !WEAPON_SPELL_RIDERS.includes(name) && !elsewhere.includes(name) && !smite.test(name))).toEqual([])
		expect(WEAPON_SPELL_RIDERS.filter((name) => !found.some((spell) => spell.name === name))).toEqual([])
	})

	it('every die it names stands in the text of the spell', () => {
		for (const name of WEAPON_SPELL_RIDERS) {
			const dice = [sword, bow, fist].flatMap((attack) => notes([name], attack)).join(' ').match(/\d+d\d+/g) ?? []
			const text = spells.find((spell) => spell.name === name)?.text ?? ''
			expect(dice.filter((die) => !text.includes(die)), name).toEqual([])
		}
	})

	it('joins the spells into one note', () => {
		expect(notes(['Hex', 'Divine Favor', 'Fireball'], sword)).toEqual(['If cast (not included): Divine Favor +1d4 radiant; Hex +1d6 necrotic against the cursed target'])
		expect(notes(['Fireball'], sword)).toEqual([])
	})

	it('a weapon spell skips the Unarmed Strike, Magic Weapon a magic weapon', () => {
		expect(notes(['Divine Favor', 'Magic Weapon', 'Elemental Weapon'], fist)).toEqual([])
		expect(notes(['Magic Weapon', 'Elemental Weapon'], { ...sword, magic: true })).toEqual([])
		expect(notes(['Magic Weapon'], sword)[0]).toContain('Magic Weapon +1 to hit and damage')
		expect(notes(['Hex'], fist)).toHaveLength(1)
	})

	it('Flame Arrows needs arrows or bolts, Fount of Moonlight a melee attack', () => {
		expect([bow, { ...bow, ammunition: 'needle|xphb' }, sword].map((attack) => notes(['Flame Arrows'], attack).length)).toEqual([1, 0, 0])
		expect([sword, fist, bow].map((attack) => notes(['Fount of Moonlight'], attack).length)).toEqual([1, 1, 0])
	})

	it('Guardian of Nature names the form that helps the attack', () => {
		expect(notes(['Guardian of Nature'], sword)[0]).toContain('Advantage and +1d6 force as Primal Beast')
		expect(notes(['Guardian of Nature'], bow)[0]).toContain('Advantage as Great Tree')
	})

	it('names only the slots the character has', () => {
		const note = (name: string, maxSlot: number, attack = sword) => notes([name], attack, false, maxSlot)[0]?.replace('If cast (not included): ', '')
		expect([2, 4, 6].map((slot) => note('Magic Weapon', slot))).toEqual([
			'Magic Weapon +1 to hit and damage',
			'Magic Weapon +1 to hit and damage (+2 from slot 3)',
			'Magic Weapon +1 to hit and damage (+2 from slot 3, +3 from slot 6)',
		])
		expect([4, 5].map((slot) => note('Spirit Shroud', slot)?.includes('per two slot levels'))).toEqual([false, true])
		expect([1, 2].map((slot) => note('Absorb Elements', slot)?.includes('per slot level'))).toEqual([false, true])
		expect([4, 5].map((slot) => note('Bestow Curse', slot, spellAttackTraits(true, 'charisma', true)) === undefined)).toEqual([true, false])
	})

	it("Hunter's Mark is a d10 with Foe Slayer", () => {
		expect(notes(["Hunter's Mark"], bow, true)[0]).toContain('+1d10 force')
	})

	describe('spell attacks (D525)', () => {
		const ranged = spellAttackTraits(false, 'charisma', false)
		const melee = spellAttackTraits(true, 'charisma', false)
		const named = (attack: AttackTraits) => WEAPON_SPELL_RIDERS.filter((name) => notes([name], attack).length > 0)

		it('name only the spells that ask for any attack, or for a melee one', () => {
			const any = ['Hex', "Hunter's Mark", 'Bestow Curse', 'Bless', 'Spirit Shroud', 'Conjure Minor Elementals']
			expect(named(ranged)).toEqual(any)
			expect(named(melee)).toEqual([...any, 'Fount of Moonlight', 'Absorb Elements'])
		})

		it('Great Tree gives Advantage to a Wisdom spell attack, Primal Beast nothing', () => {
			expect(notes(['Guardian of Nature'], spellAttackTraits(true, 'wisdom', false))).toEqual(['If cast (not included): Guardian of Nature Advantage as Great Tree'])
		})

		it('a spell that needs Concentration names only what runs without it', () => {
			expect(named(spellAttackTraits(true, 'charisma', true))).toEqual(['Bestow Curse', 'Absorb Elements'])
			expect(notes(['Bestow Curse'], spellAttackTraits(false, 'charisma', true))[0]).toContain('cast it from slot 5')
			const free = details.filter((detail) => WEAPON_SPELL_RIDERS.includes(detail.name) && (!detail.concentration || JSON.stringify(detail.entriesHigherLevel).includes("doesn't require {@status Concentration")))
			for (const name of ['Bestow Curse', 'Absorb Elements']) expect(free.map((detail) => detail.name)).toContain(name)
			expect(free.map((detail) => detail.name).filter((name) => named(ranged).includes(name) || named(melee).includes(name)).sort()).toEqual(['Absorb Elements', 'Bestow Curse'])
		})

		it('stand on the row of a spell attack, not on a save or a weapon cantrip', () => {
			const row = (name: string) => withSpellRiders(spellActionData(name, name, details.find((detail) => detail.name === name)!, () => ({ reason: 'none' }), 5)!, weaponSpellRiders(['Hex'], { foeSlayer: false, maxSlot: 9 })).notes ?? ''
			expect(row('Eldritch Blast')).toMatch(/2 beams.* · If cast \(not included\): Hex \+1d6 necrotic/)
			expect(['Fireball', 'Booming Blade', 'Witch Bolt'].filter((name) => row(name).includes('Hex'))).toEqual([])
		})
	})
})
