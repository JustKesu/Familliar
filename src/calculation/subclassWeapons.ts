import type { Ability } from '../abilities/abilityScores'
import type { Character } from '../storage/character'
import type { FeatEffectEntry } from './featEffects'
import { hasSubclass } from './featureGrants'
import { riderNotesFor, spellAttackTraits, type AttackRider } from './featureValues'
import type { ItemAbilityGrant } from './itemAbilityScores'
import { noMagicBonus } from './magicBonus'
import { computeAbilitySpellcasting } from './spellcasting'
import { type Contribution, known } from './types'
import { damageText, type HeldWeapon, type ResolvedWeapon, type WeaponAttack } from './weaponAttacks'

interface SubclassWeapon {
	className: string
	subclass: string
	/** Tells it from a species' natural weapon of the same name. */
	label?: string
	weapon: ResolvedWeapon
	magic?: true
	notes: readonly string[]
	/** Attacks the Attack action gives on top of its usual number (D519). */
	extraAttacks?: number
}

const RAGING = 'Only while your Rage is active, one form per Rage'

/** D504: weapons a subclass feature makes. TCE Form of the Beast stands in prose only; the Psychic Blade is also an item record nobody can own. */
export const SUBCLASS_WEAPONS: readonly SubclassWeapon[] = [
	{
		className: 'Rogue',
		subclass: 'Soulknife',
		weapon: { name: 'Psychic Blade', source: 'XPHB', typeCode: 'M', weaponCategory: 'simple', dmg1: '1d6', dmgTypeFull: 'psychic', propertyFull: ['Finesse', 'Thrown'], range: '60/120' },
		magic: true,
		// "you can use this property, and it doesn't count against the number of properties you can use with Weapon Mastery"
		notes: ['Mastery: Vex', 'A second blade as a Bonus Action deals 1d4 instead of 1d6'],
	},
	{
		className: 'Barbarian',
		subclass: 'Path of the Beast',
		label: 'Bite (Form of the Beast)',
		weapon: { name: 'Bite', source: 'TCE', typeCode: 'M', weaponCategory: 'simple', dmg1: '1d8', dmgTypeFull: 'piercing' },
		notes: [RAGING, 'Once on each of your turns, damage with it heals you by your Proficiency Bonus while you are below half your Hit Points'],
	},
	{
		className: 'Barbarian',
		subclass: 'Path of the Beast',
		label: 'Claws (Form of the Beast)',
		weapon: { name: 'Claws', source: 'TCE', typeCode: 'M', weaponCategory: 'simple', dmg1: '1d6', dmgTypeFull: 'slashing' },
		notes: [RAGING, 'Once on each of your turns, the Attack action with a claw gives one more claw attack'],
		extraAttacks: 1,
	},
	{
		className: 'Barbarian',
		subclass: 'Path of the Beast',
		label: 'Tail (Form of the Beast)',
		weapon: { name: 'Tail', source: 'TCE', typeCode: 'M', weaponCategory: 'simple', dmg1: '1d8', dmgTypeFull: 'piercing', propertyFull: ['Reach'] },
		notes: [RAGING],
	},
]

const subclassWeaponKey = (weapon: ResolvedWeapon): string => `subclass-weapon-${weapon.name}`

export function extraAttacksWith(attackKey: string): number {
	return SUBCLASS_WEAPONS.find(({ weapon }) => subclassWeaponKey(weapon) === attackKey)?.extraAttacks ?? 0
}

export function subclassWeapons(character: Character): HeldWeapon[] {
	return SUBCLASS_WEAPONS.filter(({ className, subclass }) => hasSubclass(character, className, subclass, 3)).map(({ label, weapon, magic, notes }) => ({
		key: subclassWeaponKey(weapon),
		name: weapon.name,
		source: weapon.source,
		weapon,
		chosenAbility: null,
		noAbilityChoice: true,
		grip: 'one-handed',
		magicBonus: noMagicBonus(label ?? weapon.name),
		...(magic ? { magic } : {}),
		notes,
	}))
}

interface SubclassSpellAttack {
	name: string
	className: string
	subclass: string
	ability: Ability
	melee: boolean
	range: string
	/** By the level in this class; `die` is the Martial Arts die of the Monk table. */
	dice: (level: number, die: string | null) => string | null
	addsModifier: boolean
	damageType: string
	extraDamage?: string
	notes: readonly string[]
	/** What it costs: one attack of the Attack action, the whole action, or a Bonus Action (D519). */
	uses: 'attack' | 'action' | 'bonus'
}

/** D504: spell attacks a subclass feature gives without casting a spell; all stand in prose only. */
export const SUBCLASS_SPELL_ATTACKS: readonly SubclassSpellAttack[] = [
	{
		name: 'Radiant Sun Bolt',
		className: 'Monk',
		subclass: 'Way of the Sun Soul',
		ability: 'dexterity',
		melee: false,
		range: '30',
		dice: (_level, die) => die,
		addsModifier: true,
		damageType: 'radiant',
		uses: 'attack',
		notes: ['Ranged spell attack, usable for any attack of the Attack action', '1 Focus Point: two more as a Bonus Action'],
	},
	{
		name: 'Spirit Strike',
		className: 'Monk',
		subclass: 'Way of the Aether',
		ability: 'wisdom',
		melee: true,
		range: '30',
		dice: (_level, die) => die,
		addsModifier: true,
		damageType: 'force',
		uses: 'attack',
		notes: ['Melee spell attack in place of an Unarmed Strike'],
	},
	{
		name: 'Magic Coin',
		className: 'Bard',
		subclass: 'College of Mercantile',
		ability: 'charisma',
		melee: false,
		range: '60',
		dice: (level) => (level >= 14 ? '3d12' : level >= 6 ? '2d12' : '1d12'),
		addsModifier: false,
		damageType: 'thunder',
		extraDamage: '1 bludgeoning',
		uses: 'action',
		notes: ['Ranged spell attack, a Magic action'],
	},
	{
		name: 'Archer (Starry Form)',
		className: 'Druid',
		subclass: 'Circle of the Stars',
		ability: 'wisdom',
		melee: false,
		range: '60',
		dice: (level) => (level >= 10 ? '2d8' : '1d8'),
		addsModifier: true,
		damageType: 'radiant',
		uses: 'bonus',
		notes: ['Ranged spell attack, a Bonus Action, only while the Archer constellation is active'],
	},
	{
		name: 'Tentacle of the Deeps',
		className: 'Warlock',
		subclass: 'The Fathomless',
		ability: 'charisma',
		melee: true,
		range: '60',
		dice: (level) => (level >= 10 ? '2d8' : '1d8'),
		addsModifier: false,
		damageType: 'cold',
		uses: 'bonus',
		notes: ['Melee spell attack against a creature within 10 ft. of the tentacle, a Bonus Action', 'A creature hit has its Speed reduced by 10 ft. until your next turn'],
	},
]

const spellAttackKey = (name: string): string => `subclass-attack-${name}`

export function subclassSpellAttackUses(attackKey: string): SubclassSpellAttack['uses'] | undefined {
	return SUBCLASS_SPELL_ATTACKS.find(({ name }) => spellAttackKey(name) === attackKey)?.uses
}

export function subclassSpellAttacks(
	character: Character,
	martialArtsDie: string | null,
	feats: FeatEffectEntry[] = [],
	itemBonuses: Contribution[] = [],
	itemAbilityGrants: readonly ItemAbilityGrant[] = [],
	/** D525: spells that would strengthen these attacks. */
	riders: readonly AttackRider[] = [],
): WeaponAttack[] {
	return SUBCLASS_SPELL_ATTACKS.filter(({ className, subclass }) => hasSubclass(character, className, subclass, 3)).flatMap((row): WeaponAttack[] => {
		const level = character.classes.find((cls) => cls.className === row.className)!.level
		const dice = row.dice(level, martialArtsDie)
		// The Monk table is still loading.
		if (dice === null) return []
		const base = { key: spellAttackKey(row.name), name: row.name, kind: 'spell' as const, range: row.range, notes: [...row.notes, ...riderNotesFor(spellAttackTraits(row.melee, row.ability, false), riders)], abilityChoice: null }
		const numbers = computeAbilitySpellcasting(character, row.ability, feats, itemBonuses, [], itemAbilityGrants, row.className)
		if (numbers.status === 'unknown') return [{ ...base, toHit: numbers, damage: numbers }]
		const { spellAttackBonus, spellAttackBreakdown } = numbers.value
		const modifier = row.addsModifier ? (spellAttackBreakdown[0]?.amount ?? 0) : 0
		const breakdown: Contribution[] = [
			{ source: `${row.name} damage dice`, amount: 0, note: dice },
			...(row.addsModifier ? [{ source: `${row.ability} modifier`, amount: modifier }] : []),
			...(row.extraDamage ? [{ source: row.name, amount: 0, note: `+ ${row.extraDamage}, not in the roll` }] : []),
		]
		const text = damageText(dice, modifier, row.damageType)
		return [
			{
				...base,
				toHit: known(spellAttackBonus, spellAttackBreakdown),
				damage: known(
					{
						dice,
						modifier,
						damageType: row.damageType,
						text: row.extraDamage ? `${text} + ${row.extraDamage}` : text,
						grip: null,
						breakdown,
						...(row.extraDamage ? { extraDamage: row.extraDamage, rollNote: `+ ${row.extraDamage}` } : {}),
					},
					breakdown,
				),
			},
		]
	})
}
