import type { EquippedArmour, EquippedGear, EquippedShield } from './armourClass'
import type { GrantedSpeedMode } from './speciesTraits'
import type { Contribution } from './types'

/*
 * A4 (D70 hand table, XPHB text): class features and feats that raise the walking
 * speed, keyed by the feature's own name. Unarmored Movement's amount is the Monk
 * table's "Unarmored Movement" column, read by the caller; the others are fixed.
 */
type SpeedCondition = 'noArmourNoShield' | 'notHeavyArmour' | 'none'

const SPEED_FEATURES: readonly { name: string; amount: number | 'table'; condition: SpeedCondition }[] = [
	// "Your speed increases by 10 feet while you aren't wearing armor or wielding a Shield." (the bonus grows with the table column)
	{ name: 'Unarmored Movement', amount: 'table', condition: 'noArmourNoShield' },
	// "Your speed increases by 10 feet while you aren't wearing Heavy armor."
	{ name: 'Fast Movement', amount: 10, condition: 'notHeavyArmour' },
	// "Your Speed increases by 10 feet while you aren't wearing Heavy armor."
	{ name: 'Roving', amount: 10, condition: 'notHeavyArmour' },
	// Speedy feat: "Your Speed increases by 10 feet."
	{ name: 'Speedy', amount: 10, condition: 'none' },
	{ name: 'Boon of Speed', amount: 30, condition: 'none' },
	{ name: 'Mark of Passage', amount: 5, condition: 'none' },
	{ name: 'Squat Nimbleness', amount: 5, condition: 'none' },
	// Paladin Oath of Glory 7, Rogue Scout 9, Ranger Rocborne 7.
	{ name: 'Aura of Alacrity', amount: 10, condition: 'none' },
	{ name: 'Superior Mobility', amount: 10, condition: 'none' },
	{ name: 'Windswept', amount: 5, condition: 'none' },
]

/** D477: always-on movement modes. Those of a chosen form, a rest-long choice or an active state stay text. */
const SPEED_MODE_FEATURES: readonly GrantedSpeedMode[] = [
	{ name: 'Second-Story Work', mode: 'climb', range: 'walk' },
	{ name: 'Athlete', mode: 'climb', range: 'walk' },
	{ name: 'Aquatic Affinity', mode: 'swim', range: 'walk' },
	{ name: 'Gift of the Depths', mode: 'swim', range: 'walk' },
	// Heavy armor stops only Roving's +10 ft., not these two (XPHB).
	{ name: 'Roving', mode: 'climb', range: 'walk' },
	{ name: 'Roving', mode: 'swim', range: 'walk' },
	// XGE Storm Sorcery 18: "a magical flying speed of 60 feet."
	{ name: 'Wind Soul', mode: 'fly', range: 60 },
]

/** `names`: the class features, feats and invocations the character has. */
export function featureSpeedModes(names: readonly string[]): GrantedSpeedMode[] {
	return SPEED_MODE_FEATURES.filter((entry) => names.includes(entry.name))
}

function blockedBy(condition: SpeedCondition, armour: EquippedArmour | null, shield: EquippedShield | null, incomplete: EquippedGear['incompleteArmour']): string | null {
	if (condition === 'noArmourNoShield') {
		if (armour) return `not while wearing ${armour.name}`
		if (shield) return `not while wielding ${shield.name}`
		// D449: a custom suit or shield with no numbers yet is still worn.
		if (incomplete.length > 0) return `not while ${incomplete[0].kind === 'armour' ? 'wearing' : 'wielding'} ${incomplete[0].name}`
	}
	if (condition === 'notHeavyArmour' && armour?.category === 'heavy') return `not while wearing ${armour.name} (heavy armour)`
	return null
}

/** Speed rows for `featureNames` (class features and feats the character has), worn gear judged the way computeArmourClass judges it. */
export function featureSpeedAdjustments(
	featureNames: readonly string[],
	unarmoredMovement: number | null,
	armour: EquippedArmour | null,
	shield: EquippedShield | null,
	incomplete: EquippedGear['incompleteArmour'] = [],
): Contribution[] {
	const rows: Contribution[] = []
	for (const feature of SPEED_FEATURES) {
		if (!featureNames.includes(feature.name)) continue
		const amount = feature.amount === 'table' ? (unarmoredMovement ?? 0) : feature.amount
		if (amount <= 0) continue
		const blocked = blockedBy(feature.condition, armour, shield, incomplete)
		rows.push(blocked ? { source: feature.name, amount: 0, note: `considered (+${amount} ft.) — not applied: ${blocked}` } : { source: feature.name, amount })
	}
	return rows
}
