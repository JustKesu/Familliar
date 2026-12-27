import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Character } from '../storage/character'
import { plainText } from './resources'
import { SUBCLASS_SPELL_ATTACKS, SUBCLASS_WEAPONS, subclassSpellAttacks, subclassWeapons } from './subclassWeapons'
import { computeWeaponAttacks, type WeaponAttack } from './weaponAttacks'

const read = (name: string) => JSON.parse(readFileSync(`data/${name}.json`, 'utf8')) as Record<string, unknown>[]

const hero = (className: string, subclass: string, level: number, scores: Partial<Record<string, number>> = {}): Character => ({
	id: 'a',
	name: 'a',
	classes: [{ className, classSource: 'XPHB', subclass, level }],
	abilityScores: { method: 'roll', scores: { strength: 10, dexterity: 16, constitution: 10, intelligence: 10, wisdom: 18, charisma: 14, ...scores } } as Character['abilityScores'],
})
const SIMPLE = [{ source: { kind: 'class' as const, name: 'x' }, categories: ['simple'], items: [], properties: [] }] as unknown as Parameters<typeof computeWeaponAttacks>[2]
const damage = (attack: WeaponAttack | undefined) => (attack?.damage.status === 'known' ? attack.damage.value.text : null)
const toHit = (attack: WeaponAttack | undefined) => (attack?.toHit.status === 'known' ? attack.toHit.value : null)

describe('subclassWeapons (D504)', () => {
	it('the Psychic Blade is the item record of the data', () => {
		const item = read('items').find((entry) => entry['name'] === 'Psychic Blade' && entry['source'] === 'XPHB')!
		const { typeCode, ...weapon } = SUBCLASS_WEAPONS[0].weapon
		expect(item).toMatchObject({ ...weapon, type: typeCode, masteryFull: ['Vex'] })
	})

	it('a Soulknife attacks with it by the higher of Strength and Dexterity, with no selector it could not store', () => {
		const rogue = hero('Rogue', 'Soulknife', 5)
		const blade = computeWeaponAttacks(rogue, subclassWeapons(rogue), SIMPLE).find((attack) => attack.name === 'Psychic Blade')
		expect(damage(blade)).toBe('1d6 + 3 psychic')
		expect(blade?.abilityChoice).toBeNull()
		expect(blade?.notes).toContain('Mastery: Vex')
		expect(subclassWeapons(hero('Rogue', 'Soulknife', 2))).toEqual([])
		expect(subclassWeapons(hero('Rogue', 'Thief', 5))).toEqual([])
	})

	it('the Beast has its three forms, on Strength', () => {
		const beast = hero('Barbarian', 'Path of the Beast', 3, { strength: 16 })
		const attacks = computeWeaponAttacks(beast, subclassWeapons(beast), SIMPLE)
		expect(attacks.slice(0, 3).map((attack) => [attack.name, damage(attack)])).toEqual([
			['Bite (Form of the Beast)', '1d8 + 3 piercing'],
			['Claws (Form of the Beast)', '1d6 + 3 slashing'],
			['Tail (Form of the Beast)', '1d8 + 3 piercing'],
		])
	})

	it('the Astral Self strikes with Wisdom, force damage and the Martial Arts die', () => {
		const monk = hero('Monk', 'Way of the Astral Self', 5)
		const arms = computeWeaponAttacks(monk, [], SIMPLE, [], '1d8').find((attack) => attack.name === 'Astral Arms')
		expect([damage(arms), toHit(arms)]).toEqual(['1d8 + 4 force', 7])
		expect(computeWeaponAttacks(hero('Monk', 'Way of Mercy', 5), [], SIMPLE, [], '1d8').some((attack) => attack.name === 'Astral Arms')).toBe(false)
	})
})

describe('subclassSpellAttacks (D504)', () => {
	it.each([
		['Monk', 'Way of the Sun Soul', 5, '1d8 + 3 radiant', 6],
		['Monk', 'Way of the Aether', 5, '1d8 + 4 force', 7],
		['Bard', 'College of Mercantile', 5, '1d12 thunder + 1 bludgeoning', 5],
		['Bard', 'College of Mercantile', 6, '2d12 thunder + 1 bludgeoning', 5],
		['Bard', 'College of Mercantile', 14, '3d12 thunder + 1 bludgeoning', 7],
		['Druid', 'Circle of the Stars', 9, '1d8 + 4 radiant', 8],
		['Druid', 'Circle of the Stars', 10, '2d8 + 4 radiant', 8],
		['Warlock', 'The Fathomless', 3, '1d8 cold', 4],
		['Warlock', 'The Fathomless', 10, '2d8 cold', 6],
	])('%s %s %i: %s, +%i', (className, subclass, level, text, bonus) => {
		const attacks = subclassSpellAttacks(hero(className, subclass, level), className === 'Monk' ? '1d8' : null)
		expect(attacks.map((attack) => [damage(attack), toHit(attack), attack.kind])).toEqual([[text, bonus, 'spell']])
	})

	it('uses the level in its own class', () => {
		const bard = hero('Bard', 'College of Mercantile', 5)
		const mixed = { ...bard, classes: [...bard.classes, { className: 'Fighter', classSource: 'XPHB', subclass: null, level: 10 }] }
		expect(damage(subclassSpellAttacks(mixed, null)[0])).toBe('1d12 thunder + 1 bludgeoning')
	})

	it('names the riders that apply, melee as its own note says (D525)', () => {
		const riders = [{ note: 'melee rider', applies: (attack: { melee: boolean }) => attack.melee }]
		const noted = (className: string, subclass: string) => subclassSpellAttacks(hero(className, subclass, 5), '1d8', [], [], [], riders)[0]!.notes.includes('melee rider')
		expect([noted('Monk', 'Way of the Aether'), noted('Monk', 'Way of the Sun Soul')]).toEqual([true, false])
		for (const row of SUBCLASS_SPELL_ATTACKS) expect(row.notes[0]!.startsWith(row.melee ? 'Melee' : 'Ranged'), row.name).toBe(true)
	})

	it('every name is a subclass of the data and its text gives the attack', () => {
		const subclasses = read('classes').filter((entry) => entry['entryType'] === 'subclass')
		const features = read('subclass-features')
		for (const row of [...SUBCLASS_SPELL_ATTACKS, ...SUBCLASS_WEAPONS]) {
			const entry = subclasses.find((candidate) => candidate['name'] === row.subclass && candidate['className'] === row.className && candidate['classSource'] === 'XPHB')
			expect(entry, row.subclass).toBeDefined()
			if (!('ability' in row)) continue
			const text = features.filter((feature) => feature['subclassShortName'] === entry!['shortName'] && feature['name'] === row.name.replace(' (Starry Form)', '')).map((feature) => plainText(feature['entries']).join(' ')).join(' ')
			expect(text).toMatch(/spell attack/)
			expect(text).toMatch(new RegExp(row.damageType, 'i'))
		}
	})
})
