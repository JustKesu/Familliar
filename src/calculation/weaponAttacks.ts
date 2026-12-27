/*
 * Weapon attacks (build order step 7, slice c). A new file in this folder per
 * D47.
 *
 * Pure (D38): the held inventory rows are resolved against items.json by the
 * caller (src/sheet/weaponAttackData.ts) and handed in, together with the
 * weapon proficiency grants — which come from the shared
 * `weaponProficiencyGrantsFor`, so the Rogue/Monk prose rules and the feat
 * grants are not re-derived here.
 *
 * Which fields the item data actually carries was established by
 * scripts/investigate-weapon-attack-fields.js: 95 weapons, all with `dmg1`
 * and `dmgTypeFull`; `dmg2` on exactly the 42 Versatile ones; `range` on 33
 * (every type-R weapon and all 16 Thrown ones) as a plain "30/120" string.
 *
 * Three rules are written here rather than read, because no data field states
 * them (same situation as the Dex cap in armourClass.ts):
 *  - a ranged weapon attacks with Dexterity, a melee weapon with Strength,
 *    and a Finesse weapon with whichever the player prefers (PHB 2024,
 *    "Weapon Properties" / "Attack Rolls").
 *  - every character is proficient with their Unarmed Strike, whose damage is
 *    1 + Strength modifier, bludgeoning (PHB 2024, "Unarmed Strike").
 *  - a Monk (>= 1 level, signalled by a non-null Martial Arts die) may use
 *    Dexterity instead of Strength for the attack and damage rolls of Unarmed
 *    Strikes and Monk weapons when it is higher; a Monk weapon is Simple Melee
 *    or Light Martial Melee, read structurally, not from prose (D21/D77).
 */

import { ABILITIES, type Ability } from '../abilities/abilityScores'
import { invocationAttackGrants, TOTAL_ATTACKS_BY_FEATURE_NAME } from '../attacks/extraAttackData'
import { heldKenseiWeapons } from '../kensei/kensei'
import { featMasteryWeapons } from '../masteries/weaponMaster'
import { choiceNames, type Character, type WeaponGrip } from '../storage/character'
import { isProficientWithWeapon, type WeaponProficiencyGrant } from '../weapons/weaponProficiency'
import { computeAbilityScore } from './abilityScores'
import type { EquippedGear } from './armourClass'
import { characterFeats, type FeatEffectEntry } from './featEffects'
import { hasSubclass } from './featureGrants'
import { riderNotesFor, type AttackRider, type AttackTraits } from './featureValues'
import { hasFightingStyle } from './fightingStyles'
import type { ItemAbilityGrant } from './itemAbilityScores'
import type { MagicBonus } from './magicBonus'
import { computeProficiencyBonus } from './proficiencyBonus'
import { type NaturalWeapon, naturalWeaponOf, reachBonusOf, unarmedDamageTypeOf } from './speciesNatural'
import { type Calculated, type Contribution, known, unknown } from './types'

/** One items.json weapon, reduced to the fields an attack line needs. `weaponCategory`, `propertyFull` and `firearm` are also what `isProficientWithWeapon` matches on. */
export interface ResolvedWeapon {
	name: string
	source: string
	/** items.json `type`, first segment only — "R" is a ranged weapon, "M" a melee one. */
	typeCode?: string
	weaponCategory?: string
	/** The damage dice, e.g. "1d8". */
	dmg1?: string
	/** The two-handed dice of a Versatile weapon, e.g. "1d10". Present on exactly the Versatile weapons. */
	dmg2?: string
	dmgTypeFull?: string
	propertyFull?: string[]
	masteryFull?: string[]
	/** Verbatim from the data ("30/120") — thrown and ranged weapons only. */
	range?: string
	firearm?: boolean
	/** The "name|source" key of the ammunition item this weapon fires (items.json `ammoType`); absent on melee and Thrown weapons. */
	ammoType?: string
}

/** A weapon the character is holding, already looked up in the item data by the caller. */
export interface HeldWeapon {
	/** The INVENTORY ROW's key, not the item's: a +1 Longsword and a plain one are two rows and two attack lines (slice e). */
	key: string
	name: string
	source: string
	/** Null when the item data has no entry under this (name, source) — D43: the attack is still listed, with a note. */
	weapon: ResolvedWeapon | null
	/** The player's stored pick for a Finesse weapon or the pact weapon; null means the default (the highest option). */
	chosenAbility: Ability | null
	/** How the weapon is being held (slice b-fix). Only a Versatile weapon does anything with it; the caller defaults an absent grip to one-handed. */
	grip: WeaponGrip
	/** The magic bonus, already reconciled against the item's own and against attunement by the caller (slice e). */
	magicBonus: MagicBonus
	/** D401: the row the player marked as the pact weapon. */
	pactWeapon?: boolean
	/** D479: a magic item of the data, or a row the player gave a bonus. */
	magic?: boolean
	/** D486: the feature that lets this weapon use Intelligence in place of Strength or Dexterity. */
	intelligenceFrom?: string
	/** D504: a weapon a feature makes has no inventory row to store the player's Finesse pick on, so the higher ability is used. */
	noAbilityChoice?: true
	/** D486: lines shown after the weapon's own notes. */
	notes?: readonly string[]
	/**
	 * D520: a spell cast through the weapon, which sets the ability of both rolls and may add dice. D522: `enchants` = the spell lasts on
	 * the weapon instead, so its ability is only an option and the attacks stay ordinary ones.
	 */
	spell?: { name: string; ability: Ability; extraDice?: string; extraDamageType?: string; enchants?: true }
}

/** D479, Battle Smith 3 (Battle Ready): "When you attack with a magic weapon, you can use your Intelligence modifier, instead of your Strength or Dexterity modifier, for the attack and damage rolls." */
const ARCANE_EMPOWERMENT_REASON = 'Battle Ready'

function hasArcaneEmpowerment(character: Character): boolean {
	return character.classes.some((entry) => entry.className === 'Artificer' && entry.subclass === 'Battle Smith' && entry.level >= 3)
}

/** D402, XDMG Bracers of Archery: "you gain a +2 bonus to damage rolls made with such weapons" — "such" is the Longbow and Shortbow it grants proficiency with; the data has only the bare bonusWeaponDamage "+2". */
export const BRACERS_OF_ARCHERY = 'Bracers of Archery'
const BRACERS_BOWS = ['Longbow', 'Shortbow']

/** D401: the held invocations that change the marked pact weapon's attack line. */
export interface PactWeaponEffects {
	improvedPactWeapon: boolean
	lifedrinker: boolean
}

/** XPHB Lifedrinker: extra damage on a hit, not part of the modifier or the average. */
const LIFEDRINKER_DAMAGE = '1d6 Necrotic, Psychic, or Radiant'
const LIFEDRINKER_ROLL_NOTE = '+ 1d6 Lifedrinker (roll separately)'

/** D408, XGE Improved Pact Weapon: "You can use any shortbow, longbow, light crossbow, or heavy crossbow as your pact weapon"; XPHB Pact of the Blade alone allows a melee weapon only. */
const PACT_RANGED_WEAPONS = ['Shortbow', 'Longbow', 'Light Crossbow', 'Heavy Crossbow']

export function canBePactWeapon(weapon: { name: string; typeCode?: string }, improvedPactWeapon: boolean): boolean {
	if (weapon.typeCode !== RANGED_TYPE_CODE) return true
	return improvedPactWeapon && PACT_RANGED_WEAPONS.includes(weapon.name)
}

/** D477: a feature's replacement for the Unarmed Strike's normal damage; the best one is shown, the others are named in the breakdown. */
export interface UnarmedStrikeOption {
	source: string
	die: string
	/** Bardic Damage adds Dexterity and lets the attack roll use it too; the others stay with the strike's own ability. */
	dexterity?: true
	damageType?: string
	note?: string
}

/** XGE Dragon Hide, XPHB Tavern Brawler and Unarmed Fighting, College of Dance's Bardic Damage. */
export function unarmedStrikeOptions(character: Character, feats: readonly FeatEffectEntry[], bardicDie: string | null, gear: EquippedGear): UnarmedStrikeOption[] {
	const hasFeat = (name: string): boolean => characterFeats(character, feats).some((feat) => feat.name === name)
	const wielding = (character.inventory ?? []).some((item) => item.equipped === 'held')
	const dressed = gear.armour !== null || gear.shield !== null || gear.incompleteArmour.length > 0
	return [
		...(hasFightingStyle(character, feats, 'Unarmed Fighting')
			? [{ source: 'Unarmed Fighting', die: wielding ? '1d6' : '1d8', note: wielding ? '1d8 while holding no weapon or Shield' : '1d6 while holding a weapon or Shield' }]
			: []),
		...(hasFeat('Tavern Brawler') ? [{ source: 'Tavern Brawler', die: '1d4' }] : []),
		...(hasFeat('Dragon Hide') ? [{ source: 'Dragon Hide claws', die: '1d4', damageType: 'slashing' }] : []),
		...(bardicDie !== null && !dressed && hasSubclass(character, 'Bard', 'College of Dance', 3) ? [{ source: 'Bardic Damage', die: bardicDie, dexterity: true as const }] : []),
	]
}

/** XPHB Champion 3 and 15; the dice roller shows the d20 itself, so the range is stated on the row. */
function criticalRangeNote(character: Character): string | null {
	if (hasSubclass(character, 'Fighter', 'Champion', 15)) return 'Critical Hit on 18–20 (Superior Critical)'
	return hasSubclass(character, 'Fighter', 'Champion', 3) ? 'Critical Hit on 19–20 (Improved Critical)' : null
}

/** D482: what carried items add to every Unarmed Strike, a species' natural weapon included. */
export interface UnarmedItemBonus {
	contributions: Contribution[]
	notes: string[]
}

export interface AttackDamage {
	/** The dice expression, or null for an Unarmed Strike's flat 1. */
	dice: string | null
	modifier: number
	damageType: string
	/** Ready to print: "1d8 + 3 slashing". */
	text: string
	/** The grip the dice above came from, or null when the weapon is not Versatile and has no grip to choose. */
	grip: WeaponGrip | null
	breakdown: Contribution[]
	/** Extra dice printed after the damage type ("1d6 Necrotic, Psychic, or Radiant"); never in `modifier`. */
	extraDamage?: string
	/** D408: appended to the damage roll's result — the extra dice the roll button does not throw. */
	rollNote?: string
}

/**
 * One row of the actions table a later step builds. Its first five fields are
 * that table's columns (name, range, to-hit, damage, notes) in the shape it
 * will consume; `key` and `abilityChoice` are what the sheet needs to render
 * and change the Finesse pick.
 */
export interface WeaponAttack {
	/** The inventory row this came from ("Longsword|XPHB"), or UNARMED_STRIKE_KEY. */
	key: string
	name: string
	/** From the item's type code; null when the item data does not know the weapon (D43). */
	kind: 'melee' | 'ranged' | 'unarmed' | 'spell' | null
	/** Verbatim from the data ("30/120"); null for a weapon with no range field, i.e. plain melee. */
	range: string | null
	toHit: Calculated<number>
	damage: Calculated<AttackDamage>
	/** Mastery, the other weapon properties, and anything that went wrong — readable lines, no codes. */
	notes: string[]
	/** Non-null only for a Finesse weapon or the pact weapon (D417): which ability is being used and what the player may switch to. */
	abilityChoice: { using: Ability; options: Ability[]; isDefault: boolean } | null
	/** Copied from the weapon so the sheet can pair it with ammunition; absent for every weapon that fires none. */
	ammoType?: string
}

export const UNARMED_STRIKE_KEY = 'unarmed-strike'

const FINESSE = 'Finesse'
const LIGHT = 'Light'
const VERSATILE = 'Versatile'
const THROWN = 'Thrown'
const HEAVY = 'Heavy'
const TWO_HANDED = 'Two-Handed'
const GREAT_WEAPON_ROLL_NOTE = 'Great Weapon Fighting: count each 1 or 2 on a die as a 3'
const RANGED_TYPE_CODE = 'R'
const MELEE_TYPE_CODE = 'M'

/** Named in the breakdown when Dexterity is used because of the Monk's Martial Arts, not because of Finesse or a ranged weapon (D77). */
const MARTIAL_ARTS_REASON = 'Martial Arts'
/** XPHB Pact of the Blade: "you can use your Charisma modifier for the attack and damage rolls instead of Strength or Dexterity" (D417). */
const PACT_OF_THE_BLADE_REASON = 'Pact of the Blade'

function abilityLabel(ability: Ability, reason?: string): string {
	return reason ? `${ability} modifier (${reason})` : `${ability} modifier`
}

function signed(amount: number): string {
	return amount >= 0 ? `+ ${amount}` : `- ${Math.abs(amount)}`
}

export function damageText(dice: string | null, modifier: number, damageType: string): string {
	// A8: a flat 1 (Unarmed Strike, Blowgun) + a modifier is shown as the sum, never below 0.
	const withModifier = dice === null || /^\d+$/.test(dice) ? String(Math.max(0, Number(dice ?? 1) + modifier)) : modifier === 0 ? dice : `${dice} ${signed(modifier)}`
	return damageType ? `${withModifier} ${damageType}` : withModifier
}

function hasProperty(weapon: ResolvedWeapon, property: string): boolean {
	return (weapon.propertyFull ?? []).includes(property)
}

/**
 * A Monk weapon, read structurally per D21/D77: a Simple Melee weapon, or a
 * Martial Melee weapon with the Light property. Melee is the type code "M"
 * (docs/DATA.md). Never taken from the feature's prose.
 */
export function isMonkWeapon(weapon: ResolvedWeapon, kenseiWeapons: readonly string[]): boolean {
	// D344, XGE: "Weapons of the chosen types are monk weapons for you."
	if (kenseiWeapons.includes(weapon.name)) return true
	if (weapon.typeCode !== MELEE_TYPE_CODE) return false
	if (weapon.weaponCategory === 'simple') return true
	if (weapon.weaponCategory === 'martial') return hasProperty(weapon, LIGHT)
	return false
}

/**
 * Which ability the attack uses, and why.
 *
 *  - A Finesse weapon defaults to whichever of Strength and Dexterity is
 *    higher and keeps its player-switchable selector — a Finesse Monk weapon
 *    (Dagger, Shortsword) is still a Finesse weapon.
 *  - Otherwise, when the character has Martial Arts and the weapon is a Monk
 *    weapon, the rules (not the player) pick the higher of Strength and
 *    Dexterity: no selector, because there is no choice to make (D77). An
 *    explicit stored pick still wins over that default.
 *  - Every other weapon has no choice at all: melee Strength, ranged Dexterity.
 *  - The pact weapon adds Charisma to whatever the above allows and always
 *    gets the selector, defaulting to the highest option (D417). A stored pick
 *    outside the options (Charisma after the mark moved) is ignored.
 *
 * `reason` is set when Dexterity is used because of Martial Arts or Charisma
 * because of the pact, so the breakdown can say why (D40).
 */
function abilityFor(
	weapon: ResolvedWeapon,
	modifiers: Record<Ability, number>,
	chosen: Ability | null,
	monkWeapon: boolean,
	pactWeapon: boolean,
): { using: Ability; choice: WeaponAttack['abilityChoice']; reason: string | null } {
	const higher: Ability = modifiers.dexterity > modifiers.strength ? 'dexterity' : 'strength'
	// D453: Martial Arts lets Dexterity replace Strength, never the reverse, so a ranged Kensei weapon stays on Dexterity.
	const strOrDexAllowed = hasProperty(weapon, FINESSE) || (monkWeapon && weapon.typeCode !== RANGED_TYPE_CODE)

	if (pactWeapon) {
		const base: Ability[] = strOrDexAllowed ? ['strength', 'dexterity'] : [weapon.typeCode === RANGED_TYPE_CODE ? 'dexterity' : 'strength']
		const options: Ability[] = [...base, 'charisma']
		const valid = chosen !== null && options.includes(chosen)
		const using = valid ? chosen : options.reduce((best, option) => (modifiers[option] > modifiers[best] ? option : best))
		const reason = using === 'charisma' ? PACT_OF_THE_BLADE_REASON : monkWeapon && using === 'dexterity' && !hasProperty(weapon, FINESSE) && weapon.typeCode !== RANGED_TYPE_CODE ? MARTIAL_ARTS_REASON : null
		return { using, choice: { using, options, isDefault: !valid }, reason }
	}

	const strOrDex = chosen === 'strength' || chosen === 'dexterity' ? chosen : null
	if (hasProperty(weapon, FINESSE)) {
		const using = strOrDex ?? higher
		return { using, choice: { using, options: ['strength', 'dexterity'], isDefault: strOrDex === null }, reason: null }
	}

	if (monkWeapon && weapon.typeCode !== RANGED_TYPE_CODE) {
		const using = strOrDex ?? higher
		return { using, choice: null, reason: using === 'dexterity' ? MARTIAL_ARTS_REASON : null }
	}

	return { using: weapon.typeCode === RANGED_TYPE_CODE ? 'dexterity' : 'strength', choice: null, reason: null }
}

/** XPHB Martial Arts: "while you are unarmed or wielding only Monk weapons and you aren't wearing armor or wielding a Shield." Null = its benefits apply. */
function martialArtsBlockedBy(gear: EquippedGear | null, held: readonly HeldWeapon[], kenseiWeapons: readonly string[]): string | null {
	const nameOf = (kind: 'armour' | 'shield'): string | undefined => gear?.[kind]?.name ?? gear?.incompleteArmour.find((entry) => entry.kind === kind)?.name
	const armour = nameOf('armour')
	if (armour) return `wearing ${armour}`
	const shield = nameOf('shield')
	if (shield) return `wielding ${shield}`
	const other = held.find((row) => row.weapon !== null && !isMonkWeapon(row.weapon, kenseiWeapons))
	return other ? `wielding ${other.magicBonus.label}, not a Monk weapon` : null
}

/** PHB 2024, Heavy: Disadvantage on attack rolls below 13 Strength (melee) or 13 Dexterity (ranged). */
const HEAVY_MINIMUM = 13

function heavyNote(weapon: ResolvedWeapon, scores: Partial<Record<Ability, number>>): string | null {
	if (!hasProperty(weapon, HEAVY)) return null
	const ability: Ability = weapon.typeCode === RANGED_TYPE_CODE ? 'dexterity' : 'strength'
	const score = scores[ability]
	return score !== undefined && score < HEAVY_MINIMUM ? `Disadvantage on attack rolls: Heavy needs ${ability === 'strength' ? 'Strength' : 'Dexterity'} ${HEAVY_MINIMUM}, you have ${score}` : null
}

/** R5a (D181): a weapon's mastery property applies only to a weapon kind the character has mastered (Character.masteries stores bare weapon names, D97). D495: Weapon Master's pick counts "provided you have proficiency with it". */
function notesFor(weapon: ResolvedWeapon, proficient: boolean, mastered: boolean): string[] {
	const notes: string[] = []
	const mastery = weapon.masteryFull ?? []
	if (mastery.length > 0 && mastered) notes.push(`Mastery: ${mastery.join(', ')}`)
	const properties = weapon.propertyFull ?? []
	if (properties.length > 0) notes.push(`Properties: ${properties.join(', ')}`)
	if (!proficient) notes.push('Not proficient — no proficiency bonus on the attack roll')
	return notes
}

function toHitFor(
	weapon: ResolvedWeapon,
	using: Ability,
	modifiers: Record<Ability, number>,
	proficiencyBonus: Calculated<number>,
	proficient: boolean,
	abilityReason: string | null,
	magicBonus: MagicBonus,
	itemBonuses: readonly Contribution[],
	proficiencyNote: string | null = null,
): Calculated<number> {
	if (proficiencyBonus.status === 'unknown') return unknown(proficiencyBonus.reason)
	const breakdown: Contribution[] = [{ source: abilityLabel(using, abilityReason ?? undefined), amount: modifiers[using] }]
	breakdown.push(
		proficient
			? { source: 'proficiency bonus', amount: proficiencyBonus.value, ...(proficiencyNote ? { note: proficiencyNote } : {}) }
			: { source: 'proficiency bonus', amount: 0, note: `not proficient with ${weapon.name}` },
	)
	// Slice e: the magic bonus reaches the attack roll AND the damage roll, as its own line in each.
	breakdown.push(...magicBonus.contributions)
	breakdown.push(...itemBonuses)
	return known(
		breakdown.reduce((sum, row) => sum + row.amount, 0),
		breakdown,
	)
}

export function averageOf(dice: string): number {
	const match = /^(\d+)(?:d(\d+))?$/.exec(dice.trim())
	if (!match) return 0
	return match[2] === undefined ? Number(match[1]) : (Number(match[1]) * (Number(match[2]) + 1)) / 2
}

function damageFor(
	weapon: ResolvedWeapon,
	using: Ability,
	modifiers: Record<Ability, number>,
	abilityReason: string | null,
	magicBonus: MagicBonus,
	grip: WeaponGrip,
	itemBonuses: readonly Contribution[],
	/** Set only for a Monk weapon in a Monk's hands (A3). */
	martialArtsDie: string | null = null,
): AttackDamage {
	/*
	 * PHB 2024, "Versatile": the weapon's damage die follows the hand it is held
	 * in — dmg1 in one, dmg2 in two. A weapon without the property has one die
	 * whatever the row happens to store.
	 */
	const versatile = hasProperty(weapon, VERSATILE)
	const weaponDice = (versatile && grip === 'two-handed' ? weapon.dmg2 : undefined) ?? weapon.dmg1 ?? null
	// PHB 2024 Martial Arts: a Monk weapon may roll the Martial Arts die in place of its own; the larger is shown.
	const useMartialArts = martialArtsDie !== null && weaponDice !== null && averageOf(martialArtsDie) > averageOf(weaponDice)
	const dice = useMartialArts ? martialArtsDie : weaponDice
	const modifier = modifiers[using] + magicBonus.applied + itemBonuses.reduce((sum, row) => sum + row.amount, 0)
	const damageType = weapon.dmgTypeFull ?? ''
	const breakdown: Contribution[] = useMartialArts
		? [{ source: 'Martial Arts die', amount: 0, note: `${martialArtsDie} (in place of ${weaponDice})` }]
		: [{ source: `${weapon.name} damage dice`, amount: 0, note: dice ?? '1' }]
	breakdown.push({ source: abilityLabel(using, abilityReason ?? undefined), amount: modifiers[using] })
	breakdown.push(...magicBonus.contributions)
	breakdown.push(...itemBonuses)
	// SPEC section B: damage takes the ability modifier and no proficiency bonus.
	if (versatile) breakdown.push({ source: 'Versatile', amount: 0, note: grip === 'two-handed' ? 'held in two hands' : 'held in one hand' })
	return { dice, modifier, damageType, text: damageText(dice, modifier, damageType), grip: versatile ? grip : null, breakdown }
}

/**
 * The attack lines for everything the character is holding, plus the Unarmed
 * Strike every character always has. Held rows the item data does not know are
 * kept and named (D43) rather than dropped — the note says the attack could
 * not be worked out.
 *
 * `monkDie` (e.g. "1d6") replaces the Unarmed Strike's flat 1 when the
 * character is a Monk; the caller reads it from the Monk's class table.
 */
export function computeWeaponAttacks(
	character: Character,
	held: HeldWeapon[],
	grants: WeaponProficiencyGrant[],
	feats: FeatEffectEntry[] = [],
	monkDie: string | null = null,
	/** R14a1: a custom item's bonus to every weapon attack's to-hit / damage — never the Unarmed Strike (D216). */
	itemBonuses: { attack: readonly Contribution[]; damage: readonly Contribution[] } = { attack: [], damage: [] },
	itemAbilityGrants: readonly ItemAbilityGrant[] = [],
	pactEffects: PactWeaponEffects = { improvedPactWeapon: false, lifedrinker: false },
	/** D402: the attuned Bracers of Archery' damage line, empty otherwise; applied to the two bows only. */
	bracers: readonly Contribution[] = [],
	unarmedOptions: readonly UnarmedStrikeOption[] = [],
	unarmedItems: UnarmedItemBonus = { contributions: [], notes: [] },
	/** Worn armour and the held shield, which switch Martial Arts off; null = not known. */
	gear: EquippedGear | null = null,
	/** D505: extra dice of class features, named in the notes of the attacks they can ride on. */
	riders: readonly AttackRider[] = [],
): WeaponAttack[] {
	const riderNotes = (attack: AttackTraits): string[] => riderNotesFor(attack, riders)
	const abilities: Ability[] = ['strength', 'dexterity']
	const modifiers = {} as Record<Ability, number>
	const scores: Partial<Record<Ability, number>> = {}
	let scoresUnknown: string | null = null
	for (const ability of abilities) {
		const result = computeAbilityScore(ability, character, feats, itemAbilityGrants)
		if (result.status === 'unknown') {
			scoresUnknown = result.reason
			modifiers[ability] = 0
		} else {
			modifiers[ability] = result.value.modifier
			scores[ability] = result.value.score
		}
	}
	// D417: only the pact weapon reads Charisma, so an unknown Charisma removes that option rather than every attack line.
	const charisma = computeAbilityScore('charisma', character, feats, itemAbilityGrants)
	modifiers.charisma = charisma.status === 'known' ? charisma.value.modifier : 0
	const intelligence = computeAbilityScore('intelligence', character, feats, itemAbilityGrants)
	modifiers.intelligence = intelligence.status === 'known' ? intelligence.value.modifier : 0
	const wisdom = computeAbilityScore('wisdom', character, feats, itemAbilityGrants)
	modifiers.wisdom = wisdom.status === 'known' ? wisdom.value.modifier : 0
	const arcaneEmpowerment = hasArcaneEmpowerment(character)
	const proficiencyBonus = computeProficiencyBonus(character.classes)
	const masteredKinds = new Set(choiceNames(character.masteries))
	const featMasteredKinds = new Set(featMasteryWeapons(characterFeats(character, feats)))
	const kenseiWeapons = heldKenseiWeapons(character.classes, character.kenseiWeapons).map((pick) => pick.name)
	const martialArtsOff = monkDie === null ? null : martialArtsBlockedBy(gear, held, kenseiWeapons)
	// A non-null die means Martial Arts applies, so the ability clause and the die never disagree (D77).
	const martialArtsDie = martialArtsOff === null ? monkDie : null
	const hasMartialArts = martialArtsDie !== null
	const martialArtsOffNotes = martialArtsOff === null ? [] : [`Martial Arts does not apply: ${martialArtsOff}`]
	const archery = hasFightingStyle(character, feats, 'Archery')
	const dueling = hasFightingStyle(character, feats, 'Dueling')
	const greatWeaponFighting = hasFightingStyle(character, feats, 'Great Weapon Fighting')
	const greatWeaponMaster = characterFeats(character, feats).some((feat) => feat.name === 'Great Weapon Master')
	const thrownWeaponFighting = hasFightingStyle(character, feats, 'Thrown Weapon Fighting')

	const attacks: WeaponAttack[] = held.map((row) => {
		const key = row.key
		if (!row.weapon) {
			// D43: a row the item data does not know still renders, named with the bonus it carries and with the problem stated.
			const reason = `"${row.magicBonus.label}" (${row.source}) is held but was not found in the item data.`
			return { key, name: row.magicBonus.label, kind: null, range: null, toHit: unknown(reason), damage: unknown(reason), notes: [reason], abilityChoice: null }
		}

		const weapon = row.weapon
		// D408: a ranged row marked before the rule (or after losing Improved Pact Weapon) is not a pact weapon.
		const pactWeapon = row.pactWeapon === true && canBePactWeapon(weapon, pactEffects.improvedPactWeapon)
		const grantedProficiency = isProficientWithWeapon(weapon, grants)
		// D421, XPHB Pact of the Blade: "You have proficiency with it while you wield it."
		const proficient = grantedProficiency || pactWeapon
		const proficiencyNote = !grantedProficiency && pactWeapon ? PACT_OF_THE_BLADE_REASON : null
		const monkWeapon = hasMartialArts && isMonkWeapon(weapon, kenseiWeapons)
		const usual = abilityFor(weapon, modifiers, row.chosenAbility, monkWeapon, pactWeapon && charisma.status === 'known')
		// D479: taken only when higher, so there is nothing to choose and nothing to store.
		const intelligenceReason = row.intelligenceFrom ?? (row.magic === true && arcaneEmpowerment ? ARCANE_EMPOWERMENT_REASON : null)
		const empowered = intelligenceReason !== null && intelligence.status === 'known' && modifiers.intelligence > modifiers[usual.using]
		const own = empowered ? { using: 'intelligence' as const, choice: null, reason: intelligenceReason } : usual
		const spellAbility = row.spell && (!row.spell.enchants || modifiers[row.spell.ability] > modifiers[own.using]) ? { using: row.spell.ability, choice: null, reason: row.spell.name } : null
		const { using, choice, reason } = spellAbility ?? (row.spell ? { ...own, choice: null } : own)
		/*
		 * Every weapon in items.json carries `dmg1`; only a custom one can be a
		 * weapon with no dice on it (slice e2b). The attack line is still worth
		 * having — the to-hit is real — but the damage says it is not set rather
		 * than printing the "1" damageText would fall back to.
		 */
		const noDice = weapon.dmg1 === undefined ? `${row.magicBonus.label} has no damage dice set, so its damage cannot be worked out.` : null
		// XPHB Archery: "+2 bonus to attack rolls you make with Ranged weapons." Dueling and Thrown Weapon Fighting hang on how the weapon is held or used, so they are named, not counted (D76).
		const styleAttack: Contribution[] = archery && weapon.typeCode === RANGED_TYPE_CODE ? [{ source: 'Archery (Fighting Style)', amount: 2 }] : []
		const styleDamage: Contribution[] = [
			...(dueling && weapon.typeCode === MELEE_TYPE_CODE
				? [{ source: 'Dueling (Fighting Style)', amount: 0, note: 'considered (+2) — not included: only while it is your one weapon, held in one hand' }]
				: []),
			...(thrownWeaponFighting && hasProperty(weapon, THROWN)
				? [{ source: 'Thrown Weapon Fighting (Fighting Style)', amount: 0, note: 'considered (+2) — not included: only on a ranged attack made by throwing it' }]
				: []),
		]
		// XPHB: the style asks for a melee weapon held in two hands; the feat for a Heavy weapon and the Attack action on your own turn (D76).
		const greatWeaponStyle = greatWeaponFighting && weapon.typeCode === MELEE_TYPE_CODE && (hasProperty(weapon, TWO_HANDED) || (hasProperty(weapon, VERSATILE) && row.grip === 'two-handed'))
		if (greatWeaponStyle) styleDamage.push({ source: 'Great Weapon Fighting (Fighting Style)', amount: 0, note: 'count each 1 or 2 on a damage die as a 3 — not included in the roll' })
		// D520: casting a spell is not the Attack action.
		const heavyMaster = greatWeaponMaster && (!row.spell || row.spell.enchants === true) && hasProperty(weapon, HEAVY)
		if (heavyMaster && proficiencyBonus.status === 'known') {
			styleDamage.push({ source: 'Great Weapon Master', amount: 0, note: `considered (+${proficiencyBonus.value}) — not included: only on a hit as part of the Attack action on your turn` })
		}
		// XGE Improved Pact Weapon: "+1 bonus to its attack and damage rolls, unless it is a magic weapon that already has a bonus to those rolls."
		const improved: Contribution[] =
			pactWeapon && pactEffects.improvedPactWeapon
				? [
						// D453: a withheld bonus (unattuned) is no bonus, so the invocation's +1 applies.
						row.magicBonus.applied !== 0
							? { source: 'Improved Pact Weapon', amount: 0, note: `considered (+1) — not applied: ${row.magicBonus.label} already has a magic bonus` }
							: { source: 'Improved Pact Weapon', amount: 1 },
					]
				: []
		const damage = damageFor(weapon, using, modifiers, reason, row.magicBonus, row.grip, [...itemBonuses.damage, ...(BRACERS_BOWS.includes(weapon.name) && weapon.source === 'XPHB' ? bracers : []), ...styleDamage, ...improved], monkWeapon ? martialArtsDie : null)
		if (greatWeaponStyle) damage.rollNote = GREAT_WEAPON_ROLL_NOTE
		if (pactWeapon && pactEffects.lifedrinker) {
			damage.extraDamage = LIFEDRINKER_DAMAGE
			damage.rollNote = damage.rollNote ? `${LIFEDRINKER_ROLL_NOTE} · ${damage.rollNote}` : LIFEDRINKER_ROLL_NOTE
			damage.text = `${damage.text} + ${LIFEDRINKER_DAMAGE}`
			damage.breakdown.push({ source: 'Lifedrinker', amount: 0, note: `+ ${LIFEDRINKER_DAMAGE}, once per turn — not in the average` })
		}
		if (row.spell?.extraDice) {
			const extra = `${row.spell.extraDice} ${row.spell.extraDamageType}`
			const rollNote = `+ ${row.spell.extraDice} ${row.spell.name} (roll separately)`
			damage.extraDamage = damage.extraDamage ? `${extra} + ${damage.extraDamage}` : extra
			damage.rollNote = damage.rollNote ? `${rollNote} · ${damage.rollNote}` : rollNote
			damage.text = `${damage.text} + ${extra}`
			damage.breakdown.push({ source: row.spell.name, amount: 0, note: `+ ${extra} — not in the roll` })
		}
		const heavy = heavyNote(weapon, scores)
		// D508: beside the attack like Rage (D505), because the breakdown is one click too far at the table.
		const masterNotes = heavyMaster && proficiencyBonus.status === 'known' ? [`Great Weapon Master: +${proficiencyBonus.value} damage (Attack action on your turn, not included)`] : []
		const offNotes = isMonkWeapon(weapon, kenseiWeapons) ? martialArtsOffNotes : []
		return {
			key,
			name: row.spell ? `${row.spell.name} (${row.magicBonus.label})` : row.magicBonus.label,
			kind: weapon.typeCode === RANGED_TYPE_CODE ? 'ranged' : 'melee',
			range: weapon.range ?? null,
			toHit: scoresUnknown ? unknown(scoresUnknown) : toHitFor(weapon, using, modifiers, proficiencyBonus, proficient, reason, row.magicBonus, [...styleAttack, ...itemBonuses.attack, ...improved], proficiencyNote),
			damage: scoresUnknown ? unknown(scoresUnknown) : noDice ? unknown(noDice) : known(damage, damage.breakdown),
			notes: [...notesFor(weapon, proficient, masteredKinds.has(weapon.name) || (proficient && featMasteredKinds.has(weapon.name))), ...(heavy ? [heavy] : []), ...offNotes, ...(row.notes ?? []), ...riderNotes({ unarmed: false, melee: weapon.typeCode === MELEE_TYPE_CODE, ranged: weapon.typeCode === RANGED_TYPE_CODE, finesse: hasProperty(weapon, FINESSE), strength: using === 'strength', ability: using, magic: row.magic === true, ...(weapon.ammoType !== undefined ? { ammunition: weapon.ammoType } : {}) }), ...masterNotes, ...(noDice ? [noDice] : [])],
			abilityChoice: row.noAbilityChoice ? null : choice,
			...(weapon.ammoType !== undefined ? { ammoType: weapon.ammoType } : {}),
		}
	})

	const unarmedBonus: UnarmedItemBonus = { ...unarmedItems, notes: [...martialArtsOffNotes, ...unarmedItems.notes] }
	attacks.push(unarmedStrike(modifiers, proficiencyBonus, martialArtsDie, scoresUnknown, unarmedDamageTypeOf(character.species), null, unarmedOptions, unarmedBonus))
	// D358: a species' natural weapon is its own row beside the plain Unarmed Strike.
	const natural = naturalWeaponOf(character.species)
	if (natural) attacks.push(unarmedStrike(modifiers, proficiencyBonus, martialArtsDie, scoresUnknown, natural.damageType, natural, [], unarmedBonus))
	if (hasSubclass(character, 'Monk', 'Way of the Astral Self', 3)) attacks.push(unarmedStrike(modifiers, proficiencyBonus, martialArtsDie, scoresUnknown, ASTRAL_ARMS.damageType, ASTRAL_ARMS, [], unarmedBonus))
	for (const attack of attacks) {
		if (attack.kind !== 'unarmed') continue
		const source = attack.toHit.status === 'known' ? attack.toHit.breakdown[0]?.source : undefined
		const ability = ABILITIES.find((entry) => source?.startsWith(abilityLabel(entry)))
		attack.notes.push(...riderNotes({ unarmed: true, melee: true, ranged: false, finesse: false, strength: source === abilityLabel('strength'), ...(ability ? { ability } : {}) }))
	}
	const critical = criticalRangeNote(character)
	const reach = reachBonusOf(character.species)
	return attacks.map((attack) => ({
		...attack,
		notes: [...attack.notes, ...(critical && attack.kind !== null ? [critical] : []), ...(reach && (attack.kind === 'melee' || attack.kind === 'unarmed') ? [`Reach +${reach.amount} ft. on your turn (${reach.trait})`] : [])],
	}))
}

/** D504, TCE Arms of the Astral Self: "can use your Wisdom modifier in place of your Strength or Dexterity modifier", "damage type is force", reach 5 ft. greater on your turn. */
const ASTRAL_ARMS: NaturalWeapon & { wisdom: true } = {
	name: 'Astral Arms',
	die: '1',
	damageType: 'force',
	note: 'Only while the arms are summoned (1 Focus Point, 10 minutes); reach +5 ft. on your turn',
	wisdom: true,
}

/**
 * PHB 2024: an Unarmed Strike is always available and everyone is proficient
 * with it; its damage is 1 + Strength modifier, bludgeoning. A Monk's Martial
 * Arts die replaces that 1 — the die is a real column of the Monk class table
 * (scripts/investigate-weapon-attack-fields.js), so it is read, not tabled.
 *
 * Martial Arts also lets a Monk use Dexterity for the Unarmed Strike's attack
 * and damage rolls when it is higher (D77). A non-null die is the same signal
 * slice c uses, so the die and the ability clause never disagree.
 */
function unarmedStrike(
	modifiers: Record<Ability, number>,
	proficiencyBonus: Calculated<number>,
	martialArtsDie: string | null,
	scoresUnknown: string | null,
	damageType = 'bludgeoning',
	/** Set for a species' natural weapon: its own name and die, which a Monk replaces with the larger Martial Arts die (D358). */
	natural: (NaturalWeapon & { wisdom?: true }) | null = null,
	options: readonly UnarmedStrikeOption[] = [],
	items: UnarmedItemBonus = { contributions: [], notes: [] },
): WeaponAttack {
	const name = natural?.name ?? 'Unarmed Strike'
	const key = natural ? `natural-weapon-${natural.name}` : UNARMED_STRIKE_KEY
	const notes: string[] = martialArtsDie ? [`Martial Arts die (Monk): ${martialArtsDie}`] : []
	if (natural?.note) notes.push(natural.note)
	notes.push(...items.notes)
	if (scoresUnknown) return { key, name, kind: 'unarmed', range: null, toHit: unknown(scoresUnknown), damage: unknown(scoresUnknown), notes, abilityChoice: null }
	if (proficiencyBonus.status === 'unknown') {
		return { key, name, kind: 'unarmed', range: null, toHit: unknown(proficiencyBonus.reason), damage: unknown(proficiencyBonus.reason), notes, abilityChoice: null }
	}
	const beatsNatural = martialArtsDie !== null && (natural === null || averageOf(martialArtsDie) > averageOf(natural.die))
	const hasMartialArts = martialArtsDie !== null
	const physical: Ability = hasMartialArts && modifiers.dexterity > modifiers.strength ? 'dexterity' : 'strength'
	const using: Ability = natural?.wisdom && modifiers.wisdom > modifiers[physical] ? 'wisdom' : physical
	const reason = using === 'wisdom' ? natural?.name : using === 'dexterity' ? MARTIAL_ARTS_REASON : undefined

	const worth = (dice: string | null, ability: Ability): number => (dice ? averageOf(dice) : 1) + modifiers[ability]
	const damageAbilityOf = (entry: UnarmedStrikeOption): Ability => (entry.dexterity ? 'dexterity' : using)
	let option: UnarmedStrikeOption | null = null
	let best = worth(martialArtsDie, using)
	for (const entry of options) {
		const value = worth(entry.die, damageAbilityOf(entry))
		if (value > best) [option, best] = [entry, value]
	}
	const useMartialArts = beatsNatural && option === null
	const die = option ? option.die : useMartialArts ? martialArtsDie : (natural?.die ?? null)
	const damageAbility = option ? damageAbilityOf(option) : using
	const damageReason = option?.dexterity ? option.source : reason
	// "You can use Dexterity instead of Strength for the attack rolls" holds whichever damage is dealt.
	const dexterityAttack = options.find((entry) => entry.dexterity)
	const attackAbility: Ability = dexterityAttack && modifiers.dexterity > modifiers[using] ? 'dexterity' : using
	const attackReason = attackAbility === using ? reason : dexterityAttack?.source
	const dealtType = option?.damageType ?? damageType

	const toHitBreakdown: Contribution[] = [
		{ source: abilityLabel(attackAbility, attackReason), amount: modifiers[attackAbility] },
		{ source: 'proficiency bonus', amount: proficiencyBonus.value },
		...items.contributions,
	]
	const damageModifier = modifiers[damageAbility] + items.contributions.reduce((sum, row) => sum + row.amount, 0)
	const damageBreakdown: Contribution[] = [
		{
			source: option ? option.source : useMartialArts ? 'Martial Arts die' : natural ? `${name} damage die` : 'unarmed strike base',
			amount: 0,
			note: useMartialArts && natural ? `${die} (in place of ${natural.die})` : option?.note ? `${die} (${option.note})` : (die ?? '1'),
		},
		{ source: abilityLabel(damageAbility, damageReason), amount: modifiers[damageAbility] },
		...items.contributions,
	]
	for (const entry of options) if (entry !== option) damageBreakdown.push({ source: entry.source, amount: 0, note: `considered (${entry.die}) — not applied: the damage shown is at least as high` })
	if (!die && 1 + damageModifier < 0) damageBreakdown.push({ source: 'minimum damage', amount: 0, note: 'damage is never below 0' })
	const damage: AttackDamage = {
		dice: die,
		modifier: damageModifier,
		damageType: dealtType,
		text: damageText(die, damageModifier, dealtType),
		grip: null,
		breakdown: damageBreakdown,
	}
	return {
		key,
		name,
		kind: 'unarmed',
		range: null,
		toHit: known(
			toHitBreakdown.reduce((sum, row) => sum + row.amount, 0),
			toHitBreakdown,
		),
		damage: known(damage, damageBreakdown),
		notes,
		abilityChoice: null,
	}
}

/**
 * How many attacks the Attack action gives. The count lives in the feature's
 * NAME and nowhere else (D70), so `totalAttacksAmong` looks it up in
 * src/attacks/extraAttackData.ts's table. The features replace each other
 * rather than stacking — a Fighter at 11 holds both "Extra Attack" and "Two
 * Extra Attacks" — so the loser is a zero-amount note saying what it would
 * have given (D60's mechanism, the same way armourClass.ts reconciles its
 * formulas). Thirsting/Devouring Blade compete the same way; the number
 * includes them although they cover the pact weapon only (D363).
 */
export function computeAttacksPerAction(featureNames: readonly string[], invocationNames: readonly string[] = []): Calculated<number> {
	const granting = [
		...featureNames
			.map((name) => ({ name, total: TOTAL_ATTACKS_BY_FEATURE_NAME[name] }))
			.filter((entry): entry is { name: string; total: number } => entry.total !== undefined),
		...invocationAttackGrants(invocationNames).map((entry) => ({ ...entry, name: `${entry.name} (pact weapon only)` })),
	]

	const total = Math.max(1, ...granting.map((entry) => entry.total))
	const winner = granting.find((entry) => entry.total === total)

	const breakdown: Contribution[] = [{ source: 'the Attack action', amount: 1 }]
	if (winner) breakdown.push({ source: winner.name, amount: winner.total - 1 })
	for (const entry of granting) {
		if (entry === winner) continue
		breakdown.push({ source: entry.name, amount: 0, note: `considered (${entry.total} attacks) — not applied: ${winner?.name} gives ${total}` })
	}
	return known(total, breakdown)
}
