import { describe, expect, it } from 'vitest'
import { noMagicBonus } from '../calculation/magicBonus'
import { computeWeaponAttacks, type HeldWeapon } from '../calculation/weaponAttacks'
import type { SpellDetail } from '../spells/spellDetailData'
import type { Character } from '../storage/character'
import type { SpellCaster } from './spellActionRowData'
import { trueStrikeWeapons } from './trueStrike'

const detail = { name: 'True Strike', source: 'XPHB', level: 0, entries: [], scalingLevelDice: [{ label: 'extra Radiant damage', scaling: { '5': '1d6', '11': '2d6', '17': '3d6' } }] } as unknown as SpellDetail
const caster = (ability: 'intelligence' | 'wisdom' | 'charisma', abilityModifier: number): SpellCaster => ({ attack: { bonus: 0, breakdown: [] }, save: { dc: 0, breakdown: [], abilities: [] }, ability, abilityModifier })
const greataxe: HeldWeapon = {
	key: 'axe',
	name: 'Greataxe',
	source: 'XPHB',
	weapon: { name: 'Greataxe', source: 'XPHB', typeCode: 'M', weaponCategory: 'martial', dmg1: '1d12', dmgTypeFull: 'slashing', propertyFull: ['Heavy', 'Two-Handed'] },
	chosenAbility: null,
	grip: 'one-handed',
	magicBonus: noMagicBonus('Greataxe'),
}
const character = {
	classes: [{ className: 'Fighter', classSource: 'XPHB', subclass: null, level: 5 }],
	abilityScores: { method: 'standardArray', scores: { strength: 10, dexterity: 10, constitution: 10, intelligence: 16, wisdom: 14, charisma: 8 } },
	grantedFeats: [{ origin: 'manual', id: '0', name: 'Great Weapon Master', source: 'XPHB' }],
} as unknown as Character

describe('trueStrikeWeapons (D520)', () => {
	it('needs proficiency, or the pact with the weapon', () => {
		const lines = (held: HeldWeapon) => trueStrikeWeapons([held], [], false, [{ detail, caster: caster('charisma', 3) }], 5)
		expect(lines(greataxe)).toEqual([])
		expect(lines({ ...greataxe, pactWeapon: true })).toHaveLength(1)
	})

	it('takes the best of several sources and leaves out one whose ability is not known', () => {
		const sources = [{ detail, caster: caster('wisdom', 2) }, { detail, caster: caster('intelligence', 3) }, { detail, caster: { reason: 'not chosen' } }]
		const [line] = trueStrikeWeapons([{ ...greataxe, pactWeapon: true }], [], false, sources, 4)
		expect(line!.spell).toEqual({ name: 'True Strike', ability: 'intelligence' })
		expect(trueStrikeWeapons([{ ...greataxe, pactWeapon: true }], [], false, [sources[2]!], 4)).toEqual([])
	})

	it('rolls with the spellcasting ability; Great Weapon Master stays with the Attack action', () => {
		const pact = { ...greataxe, pactWeapon: true }
		const lines = trueStrikeWeapons([pact], [], false, [{ detail, caster: caster('intelligence', 3) }], 11)
		const [plain, strike] = computeWeaponAttacks(character, [pact, ...lines], [])
		expect(strike!.name).toBe('True Strike (Greataxe)')
		expect(strike!.toHit).toMatchObject({ status: 'known', value: 6 })
		expect(strike!.damage).toMatchObject({ value: { text: '1d12 + 3 slashing + 2d6 Radiant', extraDamage: '2d6 Radiant', rollNote: '+ 2d6 True Strike (roll separately)' } })
		expect(plain!.notes.join()).toContain('Great Weapon Master')
		expect(strike!.notes.join()).not.toContain('Great Weapon Master')
	})
})
