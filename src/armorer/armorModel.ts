import type { EquippedGear } from '../calculation/armourClass'
import { noMagicBonus } from '../calculation/magicBonus'
import type { Contribution } from '../calculation/types'
import type { HeldWeapon, ResolvedWeapon } from '../calculation/weaponAttacks'
import type { ArmorModel, Character, CharacterClass } from '../storage/character'

export const ARMOR_MODEL_NOT_CHOSEN = 'Choose your armor model to get its special weapon'
export const ARMOR_NOT_WORN = 'Wear armor to use the model and its special weapon'

export function isArmorerClass(cls: { className: string; classSource: string; subclass: string | null }): boolean {
	return cls.className === 'Artificer' && cls.classSource === 'EFA' && cls.subclass === 'Armorer'
}

export function hasArmorModel(classes: readonly CharacterClass[]): boolean {
	return classes.some((cls) => isArmorerClass(cls) && cls.level >= 3)
}

const wearsArmor = (gear: EquippedGear): boolean => gear.armour !== null || gear.incompleteArmour.some((item) => item.kind === 'armour')

/** The chosen model while armour is worn. The app takes the worn suit for the Arcane Armor once a model is chosen (D486). */
export function activeArmorModel(character: Character, gear: EquippedGear): ArmorModel | null {
	return hasArmorModel(character.classes) && wearsArmor(gear) ? (character.play?.armorModel ?? null) : null
}

interface ModelWeapon {
	weapon: ResolvedWeapon
	/** Perfected Armor, Artificer 15. */
	perfectedDice: string
	note: string
}

/** Hand table, EFA Armor Model: the weapons stand in prose only (DATA.md). */
const MODEL_WEAPONS: Record<ArmorModel, ModelWeapon> = {
	Dreadnaught: {
		weapon: { name: 'Force Demolisher', source: 'EFA', typeCode: 'M', weaponCategory: 'simple', dmg1: '1d10', dmgTypeFull: 'force', propertyFull: ['Reach'] },
		perfectedDice: '2d6',
		note: 'On a hit, push or pull a creature at least one size smaller than you up to 10 ft.',
	},
	Guardian: {
		weapon: { name: 'Thunder Pulse', source: 'EFA', typeCode: 'M', weaponCategory: 'simple', dmg1: '1d8', dmgTypeFull: 'thunder' },
		perfectedDice: '1d10',
		note: 'A creature hit has Disadvantage on attack rolls against others than you until your next turn',
	},
	Infiltrator: {
		weapon: { name: 'Lightning Launcher', source: 'EFA', typeCode: 'R', weaponCategory: 'simple', dmg1: '1d6', dmgTypeFull: 'lightning', range: '90/300' },
		perfectedDice: '2d6',
		note: 'Once on each of your turns, a hit deals an extra 1d6 lightning (roll separately)',
	},
}

/** The model's special weapon as a held weapon, so it gets the attack line of any other; null without a model or armour. */
export function armorModelWeapon(character: Character, gear: EquippedGear): HeldWeapon | null {
	const model = activeArmorModel(character, gear)
	if (!model) return null
	const level = character.classes.find(isArmorerClass)!.level
	const { weapon, perfectedDice, note } = MODEL_WEAPONS[model]
	const magicBonus = noMagicBonus(weapon.name)
	return {
		key: `armor-model-${model}`,
		name: weapon.name,
		source: weapon.source,
		weapon: level >= 15 ? { ...weapon, dmg1: perfectedDice } : weapon,
		chosenAbility: null,
		grip: 'one-handed',
		// Improved Arsenal, Artificer 9: "+1 bonus to attack and damage rolls made with the special weapon".
		magicBonus: level >= 9 ? { ...magicBonus, applied: 1, contributions: [{ source: 'Improved Arsenal', amount: 1 }] } : magicBonus,
		// "you can add your Intelligence modifier, instead of your Strength or Dexterity modifier".
		intelligenceFrom: 'Armor Model',
		notes: [note],
	}
}

/** Infiltrator's Powered Steps: "Your Speed increases by 5 feet." */
export function armorModelSpeed(character: Character, gear: EquippedGear): Contribution[] {
	return activeArmorModel(character, gear) === 'Infiltrator' ? [{ source: 'Powered Steps', amount: 5 }] : []
}

/** Infiltrator's Dampening Field: its Advantage on Stealth cancels the armour's Disadvantage. */
export function gearInArmorModel(character: Character, gear: EquippedGear): EquippedGear {
	return gear.armour && activeArmorModel(character, gear) === 'Infiltrator' ? { ...gear, armour: { ...gear.armour, stealthDisadvantage: false } } : gear
}
