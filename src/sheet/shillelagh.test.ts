import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { noMagicBonus } from '../calculation/magicBonus'
import { computeWeaponAttacks, type HeldWeapon, type ResolvedWeapon } from '../calculation/weaponAttacks'
import { extractSpellDetails } from '../spells/spellDetailData'
import type { Character } from '../storage/character'
import { isClubOrQuarterstaff, shillelaghWeapons } from './shillelagh'
import type { SpellCaster } from './spellActionRowData'

const readData = (file: string): Record<string, unknown>[] => JSON.parse(readFileSync(join(process.cwd(), 'data', file), 'utf8'))
const detail = extractSpellDetails(readData('spells.json')).find((spell) => spell.name === 'Shillelagh')!
const wisdom: SpellCaster = { attack: { bonus: 0, breakdown: [] }, save: { dc: 0, breakdown: [], abilities: [] }, ability: 'wisdom', abilityModifier: 3 }

const staff: HeldWeapon = {
	key: 'staff',
	name: 'Quarterstaff',
	source: 'XPHB',
	weapon: { name: 'Quarterstaff', source: 'XPHB', typeCode: 'M', weaponCategory: 'simple', dmg1: '1d6', dmg2: '1d8', dmgTypeFull: 'bludgeoning', propertyFull: ['Versatile'] },
	chosenAbility: null,
	grip: 'two-handed',
	magicBonus: noMagicBonus('Quarterstaff'),
}
const characterWith = (strength: number) =>
	({
		classes: [{ className: 'Druid', classSource: 'XPHB', subclass: null, level: 5 }],
		abilityScores: { method: 'standardArray', scores: { strength, dexterity: 10, constitution: 10, intelligence: 10, wisdom: 16, charisma: 8 } },
	}) as unknown as Character
const damageAt = (level: number, held = staff, strength = 10) => {
	const attack = computeWeaponAttacks(characterWith(strength), shillelaghWeapons([held], [{ detail, caster: wisdom }], level), [])[0]!
	return attack.damage.status === 'known' ? attack.damage.value.text : null
}

describe('shillelaghWeapons (D522)', () => {
	it('the die follows the character level and is the same in one hand and in two', () => {
		expect([1, 5, 11, 17].map((level) => damageAt(level))).toEqual(['1d8 + 3 bludgeoning', '1d10 + 3 bludgeoning', '1d12 + 3 bludgeoning', '2d6 + 3 bludgeoning'])
		expect(damageAt(5, { ...staff, grip: 'one-handed' })).toBe('1d10 + 3 bludgeoning')
	})

	it('keeps Strength when it is higher', () => {
		expect(damageAt(5, staff, 20)).toBe('1d10 + 5 bludgeoning')
	})

	it('gives no line without a known ability', () => {
		expect(shillelaghWeapons([staff], [{ detail, caster: { reason: 'not chosen' } }], 5)).toEqual([])
	})

	it('knows every club and staff in the item data and nothing else', () => {
		const resolved = readData('items.json')
			.filter((item) => item['weaponCategory'] !== undefined && item['dmg1'] !== undefined)
			.map((item) => ({ item, weapon: { ...item, typeCode: String(item['type']).split('|')[0] === 'R' ? 'R' : 'M' } as unknown as ResolvedWeapon }))
		const expected = resolved.filter(({ item }) => /^(club|quarterstaff)\|/i.test(String(item['baseItem'])) || /^(Club|Quarterstaff)$/.test(String(item['name'])) || /\bStaff\b/.test(String(item['name'])))
		expect(expected.length).toBeGreaterThan(30)
		expect(resolved.filter(({ weapon }) => isClubOrQuarterstaff(weapon)).map(({ item }) => item['name'])).toEqual(expected.map(({ item }) => item['name']))
	})
})
