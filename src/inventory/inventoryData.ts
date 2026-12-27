/*
 * The item file, reduced to what the inventory picker and the sheet's
 * item-resolution need: a name + source per entry (build order step 7, slice
 * a1), plus the gear fields slice b's equip control and Armour Class read
 * (type code, armour/weapon flags, ac, strength, stealth) and the weapon
 * fields slice c's attack lines read (category, damage, properties, mastery,
 * range). The whole file is
 * offered — magic items included (Daniel's decision) — so nothing is filtered
 * here beyond dropping malformed rows.
 *
 * Referenced items are identified by name + source, the same convention every
 * other stored pick in this project uses (CharacterSpellChoice,
 * CharacterWildShapeForms). A stored item whose (name, source) is absent from
 * this list is not dropped — the sheet shows it with a note (D43).
 */

import { ABILITIES, type Ability } from '../abilities/abilityScores'
import type { ItemAbilityEffect } from '../calculation/itemAbilityScores'
import { DAMAGE_TYPES } from '../calculation/damageResponses'
import { ALL_SKILLS } from '../classSkills/classSkillData'
import { CONDITION_NAMES, EXHAUSTION } from '../conditions/conditions'
import { loadDataFile } from '../dataLoader/dataLoader'
import { compareText } from '../text/compareText'
import { describeFeatChoiceDetailsError } from '../storage/validate'
import { ITEM_TEXT_EFFECTS, type ItemAttackersDisadvantage, type ItemBaseArmourClass, type ItemNote } from './itemTextEffects'
import type {
	CharacterInventoryItem,
	CustomArmourCategory,
	CustomBonusPassive,
	CustomItemBonus,
	CustomItemDefinition,
	CustomItemKind,
	CustomItemProficiency,
	CustomProficiencyArmor,
	CustomWeaponCategory,
	CustomWeaponRange,
	MagicItemBonus,
	WeaponGrip,
} from '../storage/character'

export interface ItemRef {
	name: string
	source: string
	/**
	 * items.json `type`, first segment only ("HA|XPHB" -> "HA"). DATA.md,
	 * "Identifying item kinds": the `armor`/`weapon` flags are carried by
	 * MUNDANE gear only, so the type code has to be read as well or all 61
	 * magic weapons and armours read as ordinary gear. Omitted when the item
	 * carries no `type` at all (258 of them do not).
	 */
	typeCode?: string
	/** items.json `armor` — mundane armour only, see typeCode. */
	armor?: boolean
	/** items.json `weapon` — mundane weapons only, see typeCode. */
	weapon?: boolean
	/** items.json `wondrous` (325 items) — DATA.md, "Item filter kinds (R10a)". */
	wondrous?: boolean
	/** items.json `staff` — the one marker of a staff; no type code exists for it (DATA.md, "Item filter kinds (R10a)"). */
	staff?: boolean
	/** items.json `rarity`, verbatim. "none" and "unknown" are the mundane values (DATA.md, "Item filter kinds (R10a)"). */
	rarity?: string
	/** Base AC for a suit of armour; for a shield this is the BONUS (always 2), never a total — DATA.md, "Identifying item kinds". */
	ac?: number
	/** Minimum Strength score for heavy armour, stored as a STRING ("13"/"15") — DATA.md, "Armour AC". Only HA entries carry it. */
	strength?: string
	/** True when wearing the armour gives disadvantage on Stealth checks. */
	stealth?: boolean
	/*
	 * The weapon fields slice c's attack lines read. Field presence measured by
	 * scripts/investigate-weapon-attack-fields.js over the 95 weapons: dmg1 and
	 * dmgTypeFull on all of them, dmg2 on exactly the 42 Versatile ones, range
	 * on 33 (every ranged weapon plus all 16 Thrown ones).
	 */
	/** "simple" or "martial" — what isProficientWithWeapon matches on. */
	weaponCategory?: string
	/** Damage dice, e.g. "1d8". */
	dmg1?: string
	/** Two-handed damage dice of a Versatile weapon, e.g. "1d10". */
	dmg2?: string
	/** Damage type in words, resolved by extraction (D34), e.g. "slashing". */
	dmgTypeFull?: string
	/** Weapon properties in words (D34), e.g. ["Versatile"]. */
	propertyFull?: string[]
	/** Weapon mastery properties in words (D34), e.g. ["Sap"]. */
	masteryFull?: string[]
	/** Normal/long range as the data writes it, e.g. "30/120". */
	range?: string
	/** items.json `firearm` — the Gunner feat's grant matches on it. */
	firearm?: boolean
	/**
	 * items.json `ammoType` on a weapon: the lowercase "name|source" key of the ONE
	 * ammunition item it fires ("arrow|xphb"). On 17 ranged weapons; the ammunition
	 * items carry no reciprocal field (scripts/investigate-ammo-pairing.js, DATA.md).
	 */
	ammoType?: string
	/**
	 * items.json `packContents` on an ammunition pack: `[{ item: "arrow|xphb",
	 * quantity: 20 }]` — `item` is the same key a weapon's `ammoType` names, so a
	 * pack links to what it holds structurally. Only well-formed entries are kept.
	 * 13 items carry it, 5 of them ammunition (Arrows (20), Bolts (20), …).
	 */
	packContents?: { item: string; quantity: number }[]
	/** Never in the data: what a class feature changes about this weapon, shown beside its attack (nimbleLancer.ts). */
	attackNote?: string
	/**
	 * True when items.json `reqAttune` says the item is attuned to before it
	 * works (slice d). 272 items carry the field: 174 as boolean `true`, 98 as a
	 * restriction sentence — and nothing states the requirement anywhere else
	 * (counted over data/items.json for slice d, docs/REPORT.md).
	 */
	requiresAttunement?: boolean
	/**
	 * The restriction sentence, verbatim as the data writes it ("by a
	 * spellcaster"), when `reqAttune` is a string. Shown to the player and never
	 * evaluated: deciding "by a creature of good alignment" means reading prose,
	 * which D21 keeps out of the app.
	 */
	attunementCondition?: string
	/**
	 * items.json `bonusWeapon`, parsed from its "+1" STRING form (slice e). One
	 * key covers both the attack roll and the damage roll: the survey found no
	 * item whose two differ, and `bonusWeaponAttack` does not occur at all
	 * (scripts/investigate-magic-bonuses.js). On 21 weapons and, deliberately
	 * unused here, on 8 items that are not weapons (Wraps of Unarmed Power).
	 */
	bonusWeapon?: number
	/**
	 * items.json `bonusAc`, parsed from its "+1" string form (slice e). NOT
	 * already included in `ac`: Dragon Scale Mail is `ac: 14` plus `bonusAc:
	 * "+1"`. Present on 11 suits, 3 shields and — deliberately unused here — 8
	 * wondrous items and 2 weapons.
	 */
	bonusAc?: number
	/*
	 * The five flat bonuses a WORN magic item carries (slice h), each parsed
	 * from the same "+N" string form. Every carrier of these five requires
	 * attunement — the slice's survey (scripts/investigate-worn-bonuses.js)
	 * found the only two unattunable carriers of any of the six bonus fields
	 * are a suit of armour and a shield carrying `bonusAc`, which reach Armour
	 * Class through the armour role instead (see wornAcBonusOf).
	 */
	/** On 6 items (Cloak of Protection, Ring of Protection, Robe of Stars, Rod of Alertness, Staff of Power, Stone of Good Luck). */
	bonusSavingThrow?: number
	/** On 30 items; 22 of them carry bonusSpellSaveDc with the same number. */
	bonusSpellAttack?: number
	/** On 23 items. */
	bonusSpellSaveDc?: number
	/** On 1 item (Stone of Good Luck). */
	bonusAbilityCheck?: number
	/** On 1 item (Ioun Stone of Mastery). Parsed but deliberately not applied — see src/calculation/itemFlatBonuses.ts. */
	bonusProficiencyBonus?: number
	/** On 1 item (Bracers of Archery). Applied by name, only to the two bows — see BRACERS_OF_ARCHERY in src/calculation/weaponAttacks.ts (D402). */
	bonusWeaponDamage?: number
	/** items.json `ability` (D221): `static` → set, the additive shape → add with the extractor's `abilityMax`. `from` (Deck of Many Things) is not read. */
	abilityEffects?: { ability: Ability; effect: ItemAbilityEffect }[]
	/** `ability.choose` — the player picks the ability (Book of Vile Darkness); not supported, only named. */
	abilityChoice?: true
	/**
	 * items.json `resist` / `immune` (slice f), each an array of lowercase
	 * damage-type strings. 54 items carry `resist` and 3 carry `immune`; no item
	 * carries the choice shape the 2 species and 1 feat use, and `vulnerable`
	 * occurs nowhere in the data at all
	 * (scripts/investigate-damage-responses.js). `conditionImmune` (1 item) is
	 * conditions, not damage, and is deliberately not read.
	 */
	resist?: string[]
	immune?: string[]
	/**
	 * The item's own description, exactly as items.json writes it (slice g).
	 * `entries` is the ONLY prose key on an item — no `fluff`, no
	 * `additionalEntries` (scripts/investigate-item-descriptions.js) — and 729
	 * of the 900 items carry one; the other 171 have no description at all,
	 * which is why this is optional rather than an empty array.
	 *
	 * Left as `unknown[]`: the array mixes strings with nested `entries`,
	 * `item`, `list`, `table` and `inset` objects, which is precisely the shape
	 * src/markup's <Entries> walks. Nothing here reads INTO it (D21).
	 */
	entries?: unknown[]
	/**
	 * The `{{item.detail1}}` / `{{item.detail2}}` fill-ins a shared `{#itemEntry}`
	 * description template reads (src/inventory/itemEntryResolver.ts) — the ring's
	 * gem ("pearl"), the dragon's colour ("black"), the scroll's creature type.
	 * Plain strings; carried only so the resolver can substitute them.
	 */
	detail1?: string
	detail2?: string
	/**
	 * items.json `value`, always a number in COPPER (on 382 of the 947 items, F-41).
	 * Shown as "Cost" in the item detail (InventoryTab) and copied by customItemFromRef;
	 * spending money on an item is a later slice.
	 */
	value?: number
	/** items.json `weight` in pounds, may be fractional (on 447 of the 947 items, F-41). Shown in the item detail only; carrying capacity is not computed (D368). */
	weight?: number
	/**
	 * Feet added to (or taken off) the walking speed, reaching computeSpeed
	 * through its `adjustments` parameter (slice e2b). extractItemRefs sets it
	 * for no item in items.json, so today only a custom definition fills it.
	 */
	speedBonus?: number
	/** Darkvision in feet, reaching computeDarkvision through the same senses path a feat's grant uses (slice e2b). Set by a custom definition or by ITEM_TEXT_EFFECTS (D482), as are the fields below. */
	darkvision?: number
	/** "If you already have Darkvision, its range increases by" the same number. */
	darkvisionAdditive?: true
	/** R14a2: fixed movement modes and senses in feet (itemEffectData.ts reads them). */
	flySpeed?: number
	swimSpeed?: number
	climbSpeed?: number
	blindsight?: number
	tremorsense?: number
	truesight?: number
	/** D482, set by ITEM_TEXT_EFFECTS only: movement modes "equal to your Speed", and a walking speed the item never lets drop below. */
	speedEqualToWalk?: ('fly' | 'swim' | 'climb')[]
	minimumSpeed?: number
	/** "Your Speed isn't reduced by you … wearing Heavy Armor." */
	ignoresArmourSpeedPenalty?: true
	baseArmourClass?: ItemBaseArmourClass
	/** Bonus to the attack and damage rolls of Unarmed Strikes. */
	unarmedBonus?: number
	unarmedNote?: string
	/** When a bonus the data states flatly holds only sometimes, the reason it is not counted (D76). */
	bonusConditions?: { armourClass?: string; savingThrow?: string }
	itemNotes?: ItemNote[]
	/** What the item gives Advantage on saving throws against, beyond conditions: "spells". */
	saveAdvantage?: string
	/** D523: the creatures the item gives Advantage on every attack roll against: "Elementals". */
	attackAdvantage?: string
	attackersDisadvantage?: ItemAttackersDisadvantage
	/** R14b (items.json has no `vulnerable`, and its one `conditionImmune` item works only while its charge lasts, so that field is not read). */
	vulnerable?: string[]
	conditionImmune?: string[]
	conditionAdvantage?: string[]
	customProficiencies?: CustomItemProficiency[]
	/**
	 * Set only on a ref built from a row's OWN definition (slice e2a) — the kind
	 * the player declared. It is what makes a custom item equippable, since the
	 * structural fields above are synthesised from the kind rather than read
	 * from a `type` string.
	 */
	customKind?: CustomItemKind
	/**
	 * R14a1: a custom definition's bonuses whose target items.json has no field
	 * for. The rest ride on bonusAc/bonusSavingThrow/… (customItemRef), so
	 * itemFlatBonusData.ts reads one field per target whatever the item.
	 */
	customBonuses?: CustomItemBonus[]
}

function isItemEntry(value: unknown): value is Record<string, unknown> & { name: string; source: string } {
	return (
		typeof value === 'object' &&
		value !== null &&
		typeof (value as { name?: unknown }).name === 'string' &&
		typeof (value as { source?: unknown }).source === 'string'
	)
}

/** Armour categories, in the order the Dex cap tightens. */
export type ArmourCategory = 'light' | 'medium' | 'heavy'

const ARMOUR_CATEGORY_BY_CODE: Record<string, ArmourCategory> = { LA: 'light', MA: 'medium', HA: 'heavy' }

const SHIELD_CODE = 'S'
/** 2014 melee/ranged weapon codes; a bare "M" is the 2014 entry and "M|XPHB" the 2024 one, but the first segment is the same either way (DATA.md, "Blank source means PHB"). */
const WEAPON_CODES = ['M', 'R']

/**
 * items.json `type` codes for things spent on use — a potion, a scroll, food or
 * drink. Read structurally, not from the name (D21): the survey for slice f-fix
 * found the 11 ungated resist/immune items that are consumables are all `P`, and
 * a homebrew "Scroll of Fire Resistance" should be caught the same way.
 */
const CONSUMABLE_CODES = ['P', 'SC', 'FD']

/** The five kinds a custom item can declare, in the order the create form offers them. */
export const CUSTOM_ITEM_KINDS: readonly CustomItemKind[] = ['weapon', 'armour', 'shield', 'worn', 'other']

/** The armour categories a custom suit can declare, in the order the Dexterity cap tightens (slice e2b). */
export const CUSTOM_ARMOUR_CATEGORIES: readonly CustomArmourCategory[] = ['light', 'medium', 'heavy']

/** D77's two rules, as a custom weapon declares them. */
export const CUSTOM_WEAPON_RANGES: readonly CustomWeaponRange[] = ['melee', 'ranged']

/** The two `weaponCategory` values a weapon proficiency grant can match. */
export const CUSTOM_WEAPON_CATEGORIES: readonly CustomWeaponCategory[] = ['simple', 'martial']

/** R14d (D220): the targets that reach the familiar in the Extras tab instead of the character. */
export const CUSTOM_FAMILIAR_BONUS_TARGETS = [
	'familiarArmourClass',
	'familiarMaxHitPoints',
	'familiarAttack',
	'familiarDamage',
	'familiarSavingThrows',
	'familiarWalkingSpeed',
] as const

export function isFamiliarBonusTarget(target: string): boolean {
	return (CUSTOM_FAMILIAR_BONUS_TARGETS as readonly string[]).includes(target)
}

/** The bonus targets that take no qualifier (R14a1). */
export const CUSTOM_BONUS_PLAIN_TARGETS = [
	'armourClass',
	'initiative',
	'maxHitPoints',
	'weaponAttack',
	'weaponDamage',
	'spellAttack',
	'spellSaveDc',
	'allSavingThrows',
	'allAbilityChecks',
	...CUSTOM_FAMILIAR_BONUS_TARGETS,
] as const

export const CUSTOM_BONUS_PASSIVES: readonly CustomBonusPassive[] = ['perception', 'investigation', 'insight']

/** R14b: the armour tokens a custom item can grant proficiency in, in the Proficiencies card's order. */
export const CUSTOM_PROFICIENCY_ARMOR: readonly CustomProficiencyArmor[] = ['light', 'medium', 'heavy', 'shield']

/** R14b: the conditions an item can grant immunity or save advantage for — the 14 kept conditions plus Exhaustion, alphabetical. */
export const CUSTOM_CONDITION_NAMES: readonly string[] = [...CONDITION_NAMES, EXHAUSTION].sort()

/** What makes two proficiency entries the same — a skill counts once whether or not it is expertise. */
export function customProficiencyKey(entry: CustomItemProficiency): string {
	switch (entry.kind) {
		case 'weaponCategory':
			return `weaponCategory:${entry.category}`
		case 'weapon':
			return `weapon:${entry.name}|${entry.source}`
		case 'armor':
			return `armor:${entry.armor}`
		case 'tool':
			return `tool:${entry.tool.toLowerCase()}`
		case 'language':
			return `language:${entry.language.toLowerCase()}`
		case 'savingThrow':
			return `savingThrow:${entry.ability}`
		case 'skill':
			return `skill:${entry.skill}`
	}
}

/** The targets items.json has its own field for; customItemRef writes them there so one reader serves both. */
const ITEM_DATA_BONUS_FIELDS = {
	armourClass: 'bonusAc',
	allSavingThrows: 'bonusSavingThrow',
	allAbilityChecks: 'bonusAbilityCheck',
	spellAttack: 'bonusSpellAttack',
	spellSaveDc: 'bonusSpellSaveDc',
} as const

/** What makes two bonuses the same target — the target plus its ability, skill or passive. */
export function customBonusKey(bonus: CustomItemBonus): string {
	if (bonus.target === 'savingThrow') return `savingThrow:${bonus.ability}`
	if (bonus.target === 'skill') return `skill:${bonus.skill}`
	if (bonus.target === 'passive') return `passive:${bonus.passive}`
	return bonus.target
}

/**
 * Where each kind goes when equipped. 'worn' (a cloak, a ring) and 'other' get
 * no slot at all, matching the real items they stand for: equipSlotOf offers no
 * control on a Cloak of Protection either, because a worn wondrous item is
 * gated on attunement and nothing else (slice h).
 */
const CUSTOM_KIND_SLOT: Record<CustomItemKind, 'worn' | 'held' | null> = {
	weapon: 'held',
	armour: 'worn',
	shield: 'held',
	worn: null,
	other: null,
}

/** True when the item is used up on use, so any resistance it carries applies only while it is being used, not while it sits in the pack. */
export function isConsumable(ref: ItemRef): boolean {
	return ref.typeCode !== undefined && CONSUMABLE_CODES.includes(ref.typeCode)
}

/** The armour category of a suit of armour, read from the type code first (the `armor` flag misses every magic piece). Null for anything that isn't a suit of armour. */
export function armourCategoryOf(ref: ItemRef): ArmourCategory | null {
	return ref.typeCode === undefined ? null : (ARMOUR_CATEGORY_BY_CODE[ref.typeCode] ?? null)
}

export function isShield(ref: ItemRef): boolean {
	return ref.typeCode === SHIELD_CODE
}

export function isWeapon(ref: ItemRef): boolean {
	if (ref.weapon === true || (ref.typeCode !== undefined && WEAPON_CODES.includes(ref.typeCode))) return true
	// D482: Staff, Wooden Staff and the Wand of Orcus are filed as a focus or a wand, but carry a weapon's own numbers.
	return ref.customKind === undefined && ref.weaponCategory !== undefined && ref.dmg1 !== undefined
}

/** R10a: the Add Items type pills, in the order shown. */
export const ITEM_FILTER_KINDS = ['Armor', 'Weapon', 'Potion', 'Ring', 'Rod', 'Scroll', 'Staff', 'Wand', 'Wondrous', 'Other gear'] as const
export type ItemFilterKind = (typeof ITEM_FILTER_KINDS)[number]

const FILTER_KIND_BY_CODE: Record<string, ItemFilterKind> = { P: 'Potion', RG: 'Ring', RD: 'Rod', SC: 'Scroll', WD: 'Wand' }

/**
 * Every pill the item answers to; an item can be in several (a magic staff is
 * also a Weapon). Staff and Wondrous have no type code, only flags (DATA.md,
 * "Item filter kinds (R10a)"). 'Other gear' is whatever matched none.
 */
export function itemFilterKindsOf(ref: ItemRef): ItemFilterKind[] {
	const kinds: ItemFilterKind[] = []
	if (armourCategoryOf(ref) !== null || ref.armor === true || isShield(ref)) kinds.push('Armor')
	if (isWeapon(ref)) kinds.push('Weapon')
	const byCode = ref.typeCode === undefined ? undefined : FILTER_KIND_BY_CODE[ref.typeCode]
	if (byCode) kinds.push(byCode)
	if (ref.staff === true) kinds.push('Staff')
	if (ref.wondrous === true) kinds.push('Wondrous')
	if (kinds.length === 0) kinds.push('Other gear')
	return ITEM_FILTER_KINDS.filter((kind) => kinds.includes(kind))
}

/** DATA.md, "Item filter kinds (R10a)": rarity "unknown" is on 3 mundane SCC consumables, so it counts as mundane with "none". */
export function isMagicItem(ref: ItemRef): boolean {
	return ref.rarity !== undefined && ref.rarity !== 'none' && ref.rarity !== 'unknown'
}

/**
 * Which slot this item occupies when equipped, or null when it is not
 * equippable at all. Armour is worn; a shield or a weapon is held. Worn
 * wondrous items (cloaks, rings) are deliberately not here — attunement and
 * magic bonuses are later slices of step 7.
 */
export function equipSlotOf(ref: ItemRef): 'worn' | 'held' | null {
	// A custom item declares its kind instead of carrying the structural fields the predicates below read (slice e2a).
	if (ref.customKind !== undefined) return CUSTOM_KIND_SLOT[ref.customKind]
	if (armourCategoryOf(ref) !== null || ref.armor === true) return 'worn'
	if (isShield(ref) || isWeapon(ref)) return 'held'
	return null
}

/** propertyFull's own spelling for the two properties that decide hand occupancy; nothing in the data carries both (this slice's survey). */
const TWO_HANDED_PROPERTY = 'Two-Handed'
const VERSATILE_PROPERTY = 'Versatile'
export const AMMUNITION_PROPERTY = 'Ammunition'

/** D509: every other property in the data; itemTextEffects.test.ts checks that the list is complete. */
export const CUSTOM_WEAPON_PROPERTIES: readonly string[] = [AMMUNITION_PROPERTY, 'Burst Fire', 'Finesse', 'Heavy', 'Light', 'Loading', 'Reach', 'Reload', 'Thrown']

function hasWeaponProperty(ref: ItemRef, property: string): boolean {
	return (ref.propertyFull ?? []).includes(property)
}

/** A weapon that can be held in one hand or two, for a bigger damage die (`dmg2`). 42 of the 95 weapons. */
export function isVersatileWeapon(ref: ItemRef): boolean {
	return isWeapon(ref) && hasWeaponProperty(ref, VERSATILE_PROPERTY)
}

/**
 * How many of the two hands this item occupies while held, or null when it is
 * not held-slot gear at all. PHB 2024's weapon properties, in the only place
 * the app needs them as a number: a shield or an ordinary weapon takes one
 * hand, a Two-Handed weapon takes both, and a Versatile weapon takes whichever
 * the player chose.
 *
 * A CUSTOM weapon reaches the same rule through `propertyFull`, built from the
 * definition's own `twoHanded`/`versatile` flags (customWeaponProperties)
 * — one hand unless the player declared otherwise, same as a real item.
 */
export function handsRequiredOf(ref: ItemRef, grip: WeaponGrip | undefined): number | null {
	if (equipSlotOf(ref) !== 'held') return null
	if (isShield(ref)) return 1
	if (hasWeaponProperty(ref, TWO_HANDED_PROPERTY)) return 2
	if (isVersatileWeapon(ref) && grip === 'two-handed') return 2
	return 1
}

/** Stable key for an item reference — also the SearchableOptionList option key. */
export function itemKey(ref: ItemRef): string {
	return `${ref.name}|${ref.source}`
}

/**
 * The item's own numeric bonus in the role slice e applies it: a weapon's
 * attack/damage bonus, or a suit's or shield's Armour Class bonus. Null for
 * everything else — including the wondrous items that carry `bonusAc`
 * (Cloak of Protection, Bracers of Defense) and `bonusWeapon` (Wraps of
 * Unarmed Power), which are not gear this slice puts a number on, and the two
 * weapons carrying `bonusAc` (Staff of Power, Quarterstaff of the Acrobat).
 */
export function itemMagicBonusOf(ref: ItemRef): number | null {
	if (isWeapon(ref)) return ref.bonusWeapon ?? null
	if (armourCategoryOf(ref) !== null || ref.armor === true || isShield(ref)) return ref.bonusConditions?.armourClass ? null : (ref.bonusAc ?? null)
	return null
}

/**
 * The `bonusAc` that lands on the CHARACTER rather than on a suit of armour or
 * a shield (slice h): the 8 wondrous items (Cloak of Protection, Bracers of
 * Defense, Ioun Stone of Protection…) and the 2 staves slice e left out. Null
 * for armour and shields, whose `bonusAc` armourClass.ts already applies
 * through itemMagicBonusOf — reading it here too would count it twice. A conditional
 * one (Arrow-Catching Shield) is not applied there, so it is named here instead.
 */
export function wornAcBonusOf(ref: ItemRef): number | null {
	if (!ref.bonusConditions?.armourClass && (armourCategoryOf(ref) !== null || ref.armor === true || isShield(ref))) return null
	return ref.bonusAc ?? null
}

/**
 * What makes two inventory lines the SAME line. Rows merge — quantities add —
 * only when every per-row fact matches, so a +1 Longsword and a plain
 * Longsword stay two rows and neither of them silently loses its state.
 *
 * The set is every field the row carries beyond its identity and count:
 * `magicBonus` (slice e), `equipped` (b), `grip` (b-fix), `attackAbility` (c),
 * `attuned` (d) and the whole custom definition (e2a). Merging on identity
 * alone would drop six of them — and two custom items are BOTH named by the
 * same (name, "Custom") pair, so without the definition itself in the key a
 * scarf and a magic scarf of the same name would collapse into one row.
 */
export function inventoryRowKey(item: CharacterInventoryItem): string {
	return [
		item.name,
		item.source,
		item.magicBonus ?? '',
		item.equipped ?? '',
		item.grip ?? '',
		item.attackAbility ?? '',
		item.attuned ? 'attuned' : '',
		item.pactWeapon ? 'pact' : '',
		customDefinitionKey(item.custom),
	].join('|')
}

/**
 * A custom definition reduced to one comparable string. The keys are SORTED so
 * two equal definitions cannot differ by key order alone — which also means the
 * key covers every field the definition grows, rather than a list that has to
 * be extended each time (slice e2b added eleven).
 */
export function customDefinitionKey(custom: CustomItemDefinition | undefined): string {
	if (custom === undefined) return ''
	// An array replacer would also filter the nested keys, so bonuses and the like are sorted level by level instead.
	return JSON.stringify(custom, (_key, value: unknown) => (isRecord(value) ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]])) : value))
}

/** D456: two rows are copies of one item — the same name and source, or the same custom definition. */
export function isSameItem(a: CharacterInventoryItem, b: CharacterInventoryItem): boolean {
	return a.name === b.name && a.source === b.source && customDefinitionKey(a.custom) === customDefinitionKey(b.custom)
}

/** D457: copies of one item never add up. Ask only about rows that would count; true means an earlier one already did. */
export function repeatCopyDetector(): (item: CharacterInventoryItem) => boolean {
	const counted: CharacterInventoryItem[] = []
	return (item) => {
		if (counted.some((other) => isSameItem(other, item))) return true
		counted.push(item)
		return false
	}
}

/** items.json writes every bonus as a "+1"/"+2" string, never a number (this slice's survey). Anything else is dropped rather than guessed at. */
function bonusField<K extends string>(entry: Record<string, unknown>, key: K): Partial<Record<K, number>> {
	const value = entry[key]
	if (typeof value !== 'string' || !/^[+-]\d+$/.test(value)) return {}
	return { [key]: Number.parseInt(value, 10) } as Record<K, number>
}

function stringField<K extends string>(entry: Record<string, unknown>, key: K): Partial<Record<K, string>> {
	const value = entry[key]
	return typeof value === 'string' ? ({ [key]: value } as Record<K, string>) : {}
}

/** Keeps only the plain damage-type strings: an object element is the `{choose:{from}}` shape, which no ITEM uses and which this field cannot represent. */
function damageTypeArrayField<K extends string>(entry: Record<string, unknown>, key: K): Partial<Record<K, string[]>> {
	const value = entry[key]
	if (!Array.isArray(value)) return {}
	const types = value.filter((item): item is string => typeof item === 'string')
	return types.length > 0 ? ({ [key]: types } as Record<K, string[]>) : {}
}

function stringArrayField<K extends string>(entry: Record<string, unknown>, key: K): Partial<Record<K, string[]>> {
	const value = entry[key]
	return Array.isArray(value) ? ({ [key]: value.filter((item): item is string => typeof item === 'string') } as Record<K, string[]>) : {}
}

function packContentsField(entry: Record<string, unknown>): Pick<ItemRef, 'packContents'> {
	const value = entry['packContents']
	if (!Array.isArray(value)) return {}
	const contents = value.flatMap((part) => {
		if (typeof part !== 'object' || part === null) return []
		const { item, quantity } = part as { item?: unknown; quantity?: unknown }
		return typeof item === 'string' && typeof quantity === 'number' ? [{ item, quantity }] : []
	})
	return contents.length > 0 ? { packContents: contents } : {}
}

/** The inventory with one row's quantity replaced — the single edit behind both the Inventář field and the Akce ammo button. */
export function withQuantity(inventory: readonly CharacterInventoryItem[], index: number, quantity: number): CharacterInventoryItem[] {
	return inventory.map((item, i) => (i === index ? { ...item, quantity } : item))
}

/**
 * D188: one item of a stack split off into its own row, placed right after the
 * stack, so a stack of Daggers can put one in each hand. A row of one (or none)
 * is returned as it is. `index` is where the split-off row now sits.
 */
export function splitOneOff(inventory: readonly CharacterInventoryItem[], index: number): { inventory: CharacterInventoryItem[]; index: number } {
	const row = inventory[index]
	if (row.quantity <= 1) return { inventory: [...inventory], index }
	// D408: the pact weapon mark stays on the stack, so at most one row ever holds it (D401). D456: so do attunement and spent uses.
	const { pactWeapon: _mark, attuned: _attuned, spellUses: _spent, ...splitOff } = row
	return {
		inventory: [...inventory.slice(0, index), { ...row, quantity: row.quantity - 1 }, { ...splitOff, quantity: 1 }, ...inventory.slice(index + 1)],
		index: index + 1,
	}
}

/**
 * D188: the rows at `indices`, just put down, each joining another row they now
 * match exactly (a Dagger back on its stack). A row with no match stays put.
 * Only these rows merge — identical rows the player keeps apart are left alone.
 */
export function returnToStack(inventory: readonly CharacterInventoryItem[], indices: Iterable<number>): CharacterInventoryItem[] {
	let result = [...inventory]
	// Descending, so removing a row never shifts one still to be processed.
	for (const index of [...indices].sort((a, b) => b - a)) {
		const row = result[index]
		const key = inventoryRowKey(row)
		let target = result.findIndex((other, i) => i !== index && inventoryRowKey(other) === key)
		// D456: a split-off copy carries no attunement, so it still has to find the attuned stack it came from.
		if (target === -1) target = result.findIndex((other, i) => i !== index && inventoryRowKey({ ...other, attuned: row.attuned }) === key)
		if (target === -1) continue
		result = result.flatMap((other, i) => (i === index ? [] : i === target ? [mergedStack(other, row)] : [other]))
	}
	return result
}

/** D456: the higher spent count per spell wins, so merging never gives a use back without a rest. */
function mergedStack(stack: CharacterInventoryItem, row: CharacterInventoryItem): CharacterInventoryItem {
	const spellUses = { ...stack.spellUses }
	for (const [spell, spent] of Object.entries(row.spellUses ?? {})) spellUses[spell] = Math.max(spent, spellUses[spell] ?? 0)
	return {
		...stack,
		quantity: stack.quantity + row.quantity,
		...(row.attuned ? { attuned: true as const } : {}),
		...(Object.keys(spellUses).length > 0 ? { spellUses } : {}),
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function abilityOf(key: string): Ability | undefined {
	return key.length === 3 ? ABILITIES.find((ability) => ability.startsWith(key)) : undefined
}

function abilityFields(raw: unknown, max: unknown): Pick<ItemRef, 'abilityEffects' | 'abilityChoice'> {
	if (!isRecord(raw)) return {}
	if (raw['choose'] !== undefined) return { abilityChoice: true }
	const effects: { ability: Ability; effect: ItemAbilityEffect }[] = []
	const statics = raw['static']
	if (isRecord(statics)) {
		for (const [key, score] of Object.entries(statics)) {
			const ability = abilityOf(key)
			if (ability && typeof score === 'number') effects.push({ ability, effect: { kind: 'set', score } })
		}
	} else if (raw['from'] === undefined && typeof max === 'number') {
		for (const [key, amount] of Object.entries(raw)) {
			const ability = abilityOf(key)
			if (ability && typeof amount === 'number') effects.push({ ability, effect: { kind: 'add', amount, max } })
		}
	}
	return effects.length > 0 ? { abilityEffects: effects } : {}
}

export function extractItemRefs(parsed: unknown): ItemRef[] {
	if (!Array.isArray(parsed)) {
		throw new Error('items.json: expected a top-level array.')
	}
	return parsed
		.filter(isItemEntry)
		.map((entry) => {
			const type = entry['type']
			const ac = entry['ac']
			const strength = entry['strength']
			const reqAttune = entry['reqAttune']
			const entries = entry['entries']
			const value = entry['value']
			const weight = entry['weight']
			return {
				name: entry.name,
				source: entry.source,
				...(typeof type === 'string' ? { typeCode: type.split('|')[0] } : {}),
				...(entry['armor'] === true ? { armor: true } : {}),
				...(entry['weapon'] === true ? { weapon: true } : {}),
				...(entry['wondrous'] === true ? { wondrous: true } : {}),
				...(entry['staff'] === true ? { staff: true } : {}),
				...stringField(entry, 'rarity'),
				...(typeof ac === 'number' ? { ac } : {}),
				...(typeof strength === 'string' ? { strength } : {}),
				...(typeof value === 'number' ? { value } : {}),
				...(typeof weight === 'number' ? { weight } : {}),
				...(entry['stealth'] === true ? { stealth: true } : {}),
				...stringField(entry, 'weaponCategory'),
				...stringField(entry, 'dmg1'),
				...stringField(entry, 'dmg2'),
				...stringField(entry, 'dmgTypeFull'),
				...stringArrayField(entry, 'propertyFull'),
				...stringArrayField(entry, 'masteryFull'),
				...stringField(entry, 'range'),
				...(entry['firearm'] === true ? { firearm: true } : {}),
				...stringField(entry, 'ammoType'),
				...packContentsField(entry),
				...bonusField(entry, 'bonusWeapon'),
				...bonusField(entry, 'bonusAc'),
				...bonusField(entry, 'bonusSavingThrow'),
				...bonusField(entry, 'bonusSpellAttack'),
				...bonusField(entry, 'bonusSpellSaveDc'),
				...bonusField(entry, 'bonusAbilityCheck'),
				...bonusField(entry, 'bonusProficiencyBonus'),
				...bonusField(entry, 'bonusWeaponDamage'),
				...abilityFields(entry['ability'], entry['abilityMax']),
				...damageTypeArrayField(entry, 'resist'),
				...damageTypeArrayField(entry, 'immune'),
				...stringField(entry, 'detail1'),
				...stringField(entry, 'detail2'),
				...(reqAttune === true || typeof reqAttune === 'string' ? { requiresAttunement: true } : {}),
				...(typeof reqAttune === 'string' ? { attunementCondition: reqAttune } : {}),
				// An empty array is the same thing as no description, so it is not carried through as one.
				...(Array.isArray(entries) && entries.length > 0 ? { entries } : {}),
				...ITEM_TEXT_EFFECTS[entry.name],
			}
		})
		.sort((a, b) => compareText(a.name, b.name) || compareText(a.source, b.source))
}

/** By the parsed file: the sheet asks again after every inventory change (D514). */
const extractedItemRefs = new WeakMap<object, ItemRef[]>()

export async function loadItemRefs(): Promise<ItemRef[]> {
	const parsed = await loadDataFile('data/items.json')
	const known = extractedItemRefs.get(parsed as object)
	if (known) return known
	const refs = extractItemRefs(parsed)
	extractedItemRefs.set(parsed as object, refs)
	return refs
}

/*
 * Custom items (build order step 7, slice e2a).
 *
 * A custom item is defined on its own inventory row and resolves to an ItemRef
 * exactly like a real one, so every consumer below this line — Armour Class,
 * the attacks section, damage responses, the flat bonuses, the sheet's own
 * rows — needs no knowledge that the item is homebrew. The ref carries ONLY
 * the fields this slice defines: nothing that would make a calculation produce
 * a number the definition cannot back up (slice e2b adds those).
 */

/** Blank lines separate paragraphs. Each one becomes its own entry, so free text renders like a real item's `entries` rather than as one wall. */
function descriptionEntries(description: string): string[] {
	return description
		.split(/\r?\n\s*\r?\n/)
		.map((paragraph) => paragraph.trim())
		.filter((paragraph) => paragraph.length > 0)
}

/** The type code each armour category is filed under in items.json, so a custom suit reads through armourCategoryOf like any other. */
const ARMOUR_CODE_BY_CATEGORY: Record<CustomArmourCategory, string> = { light: 'LA', medium: 'MA', heavy: 'HA' }

/**
 * The structural fields a custom item's KIND stands in for (slice e2b). A real
 * item says what it is with a `type` code; a custom one says it with `kind`
 * plus the two fields that refine it, and this is where the two meet — so
 * isWeapon, armourCategoryOf, isShield, itemMagicBonusOf and wornAcBonusOf all
 * work on a custom ref without knowing it is one.
 *
 * A weapon with no declared range is melee: D77's default, and the alternative
 * is a weapon that is not a weapon at all. Armour is the opposite case — an
 * absent category is left absent, because guessing 'light' would silently
 * hand the character an uncapped Dexterity bonus, and an error upward is the
 * one D76 rules out. The sheet names such a suit instead (armourClass.ts).
 */
function customStructuralFields(custom: CustomItemDefinition): Partial<ItemRef> {
	switch (custom.kind) {
		case 'weapon':
			return {
				typeCode: custom.weaponRange === 'ranged' ? 'R' : 'M',
				...(custom.weaponCategory !== undefined ? { weaponCategory: custom.weaponCategory } : {}),
				...(custom.damageDice !== undefined && custom.damageDice !== '' ? { dmg1: custom.damageDice } : {}),
				...(custom.damageType !== undefined && custom.damageType !== '' ? { dmgTypeFull: custom.damageType } : {}),
				...customWeaponProperties(custom),
			}
		case 'armour':
			return {
				...(custom.armourCategory !== undefined ? { typeCode: ARMOUR_CODE_BY_CATEGORY[custom.armourCategory] } : {}),
				...(typeof custom.armourClass === 'number' ? { ac: custom.armourClass } : {}),
				...customArmourPenalties(custom),
			}
		case 'shield':
			// DATA.md: a shield's `ac` is the bonus it adds, never a finished Armour Class.
			return { typeCode: SHIELD_CODE, ...(typeof custom.armourClass === 'number' ? { ac: custom.armourClass } : {}), ...customArmourPenalties(custom) }
		default:
			return {}
	}
}

/**
 * The two weapon properties that decide hand cost (fix slice, see hands.ts):
 * a real weapon carries them in `propertyFull`, handsRequiredOf's only source,
 * so a custom weapon has to land in the same array or it always costs one
 * hand regardless of what the player declared. A Versatile weapon's second
 * die (`dmg2`) rides along — without it the grip control has nothing to
 * switch to (isVersatileWeapon reads `propertyFull` alone to decide whether
 * to offer the control at all).
 */
function customWeaponProperties(custom: CustomItemDefinition): Partial<ItemRef> {
	const propertyFull = [...(custom.weaponProperties ?? [])]
	if (custom.twoHanded === true) propertyFull.push(TWO_HANDED_PROPERTY)
	if (custom.versatile === true) propertyFull.push(VERSATILE_PROPERTY)
	return {
		...(propertyFull.length > 0 ? { propertyFull: propertyFull.sort(compareText) } : {}),
		...(custom.weaponDistance !== undefined && custom.weaponDistance !== '' ? { range: custom.weaponDistance } : {}),
		...(custom.ammoType !== undefined && propertyFull.includes(AMMUNITION_PROPERTY) ? { ammoType: custom.ammoType } : {}),
		...(custom.versatile === true && custom.damageDice2 !== undefined && custom.damageDice2 !== '' ? { dmg2: custom.damageDice2 } : {}),
	}
}

/**
 * The two penalties a suit or shield can carry (slice e2c), written in
 * items.json's own spelling so armourClassData.ts reads them with no custom
 * branch: `strength` is a STRING in the data (DATA.md, "Armour AC"), so the
 * definition's number becomes one here.
 */
function customArmourPenalties(custom: CustomItemDefinition): Partial<ItemRef> {
	return {
		...(custom.stealthDisadvantage === true ? { stealth: true } : {}),
		...(typeof custom.strengthRequirement === 'number' ? { strength: String(custom.strengthRequirement) } : {}),
	}
}

/** A numeric field carried through only when it is a number that changes something — a declared 0 is the same as declaring nothing. */
function customNumber<K extends string>(value: number | undefined, key: K): Partial<Record<K, number>> {
	return typeof value === 'number' && value !== 0 ? ({ [key]: value } as Record<K, number>) : {}
}

function customDamageTypes<K extends string>(value: string[] | undefined, key: K): Partial<Record<K, string[]>> {
	if (!Array.isArray(value)) return {}
	const types = value.filter((entry): entry is string => typeof entry === 'string' && entry !== '')
	return types.length > 0 ? ({ [key]: types } as Record<K, string[]>) : {}
}

/** The ref a custom definition resolves to. `source` comes from the row so the ref and the row agree on what to call the thing (D43 messages read both). */
export function customItemRef(custom: CustomItemDefinition, source: string): ItemRef {
	const entries = custom.description === undefined ? [] : descriptionEntries(custom.description)
	return {
		name: custom.name,
		source,
		customKind: custom.kind,
		...customStructuralFields(custom),
		...(typeof custom.valueCopper === 'number' ? { value: custom.valueCopper } : {}),
		...(custom.requiresAttunement === true ? { requiresAttunement: true } : {}),
		...(custom.attunementCondition !== undefined && custom.attunementCondition !== '' ? { attunementCondition: custom.attunementCondition } : {}),
		...customDamageTypes(custom.resist, 'resist'),
		...customDamageTypes(custom.immune, 'immune'),
		...customDamageTypes(custom.vulnerable, 'vulnerable'),
		...customDamageTypes(custom.conditionImmune, 'conditionImmune'),
		...customDamageTypes(custom.conditionAdvantage, 'conditionAdvantage'),
		...(custom.proficiencies !== undefined && custom.proficiencies.length > 0 ? { customProficiencies: custom.proficiencies } : {}),
		...customNumber(custom.speedBonus, 'speedBonus'),
		...customNumber(custom.darkvision, 'darkvision'),
		...customNumber(custom.flySpeed, 'flySpeed'),
		...customNumber(custom.swimSpeed, 'swimSpeed'),
		...customNumber(custom.climbSpeed, 'climbSpeed'),
		...customNumber(custom.blindsight, 'blindsight'),
		...customNumber(custom.tremorsense, 'tremorsense'),
		...customNumber(custom.truesight, 'truesight'),
		...customBonusFields(custom.bonuses ?? []),
		...(entries.length > 0 ? { entries } : {}),
	}
}

/**
 * The five targets items.json also has land on the same ItemRef keys its own
 * bonuses use, so itemFlatBonusData.ts reads them with no second branch.
 * `bonusAc` on an armour- or shield-kind item is that suit's magic bonus rather
 * than a worn bonus, exactly as Dragon Scale Mail's is (itemMagicBonusOf /
 * wornAcBonusOf make that split, not this function).
 */
function customBonusFields(bonuses: readonly CustomItemBonus[]): Partial<ItemRef> {
	const fields: Partial<Record<(typeof ITEM_DATA_BONUS_FIELDS)[keyof typeof ITEM_DATA_BONUS_FIELDS], number>> = {}
	const customBonuses: CustomItemBonus[] = []
	for (const bonus of bonuses) {
		if (bonus.amount === 0) continue
		if (bonus.target in ITEM_DATA_BONUS_FIELDS) fields[ITEM_DATA_BONUS_FIELDS[bonus.target as keyof typeof ITEM_DATA_BONUS_FIELDS]] = bonus.amount
		else customBonuses.push(bonus)
	}
	return { ...fields, ...(customBonuses.length > 0 ? { customBonuses } : {}) }
}

/** What is wrong with a definition's `bonuses`, or null (R14a1). Each rule is one CustomItemBonus promises. */
function describeCustomBonusesProblem(value: unknown): string | null {
	if (!Array.isArray(value)) return 'its bonuses must be a list'
	const seen = new Set<string>()
	for (const entry of value) {
		if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return 'each of its bonuses must be an object'
		const bonus = entry as Record<string, unknown>
		const target = bonus['target']
		if (target === 'savingThrow') {
			if (!ABILITIES.includes(bonus['ability'] as (typeof ABILITIES)[number])) return `its saving throw bonus names an unknown ability "${String(bonus['ability'])}"`
		} else if (target === 'skill') {
			if (!ALL_SKILLS.includes(bonus['skill'] as (typeof ALL_SKILLS)[number])) return `its skill bonus names an unknown skill "${String(bonus['skill'])}"`
		} else if (target === 'passive') {
			if (!CUSTOM_BONUS_PASSIVES.includes(bonus['passive'] as CustomBonusPassive)) return `its passive bonus names an unknown passive "${String(bonus['passive'])}"`
		} else if (!CUSTOM_BONUS_PLAIN_TARGETS.includes(target as (typeof CUSTOM_BONUS_PLAIN_TARGETS)[number])) {
			return `its bonus target "${String(target)}" is not one the app knows`
		}
		const key = customBonusKey(bonus as unknown as CustomItemBonus)
		const amount = bonus['amount']
		if (typeof amount !== 'number' || !Number.isInteger(amount) || amount === 0) return `its ${key} bonus must be a whole number other than zero`
		if (bonus['perLevel'] !== undefined && ((target !== 'maxHitPoints' && target !== 'familiarMaxHitPoints') || bonus['perLevel'] !== true)) return `its ${key} bonus cannot be per level — only a max HP bonus can, and only as true`
		if (seen.has(key)) return `its ${key} bonus is listed more than once`
		seen.add(key)
	}
	return null
}

/**
 * What is wrong with a stored custom definition, or null when it is usable.
 * Takes `unknown` on purpose: the storage layer lets the field through
 * unchecked so a broken definition can be SHOWN rather than take the character
 * down with it (D43), which makes this the only place its shape is proved.
 */
export function describeCustomItemProblem(custom: unknown): string | null {
	if (typeof custom !== 'object' || custom === null || Array.isArray(custom)) return 'the definition is not an object'
	const record = custom as Record<string, unknown>
	if (typeof record['name'] !== 'string' || record['name'].trim() === '') return 'it has no name'
	if (typeof record['kind'] !== 'string' || !CUSTOM_ITEM_KINDS.includes(record['kind'] as CustomItemKind)) {
		return `its kind "${String(record['kind'])}" is not one of ${CUSTOM_ITEM_KINDS.join(', ')}`
	}
	const value = record['valueCopper']
	if (value !== undefined && (typeof value !== 'number' || !Number.isInteger(value) || value < 0)) {
		return 'its value must be a whole number of copper pieces, not below zero'
	}
	if (record['requiresAttunement'] !== undefined && record['requiresAttunement'] !== true) return 'its attunement requirement must be true when present'
	if (record['attunementCondition'] !== undefined && typeof record['attunementCondition'] !== 'string') return 'its attunement condition must be text'
	if (record['description'] !== undefined && typeof record['description'] !== 'string') return 'its description must be text'

	/* Slice e2b's computed fields. Each one feeds a number, so a wrong shape here would reach a breakdown rather than a paragraph. */
	for (const key of NUMERIC_CUSTOM_FIELDS) {
		const value = record[key]
		if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value))) return `its ${key} must be a number`
	}
	for (const key of POSITIVE_INTEGER_CUSTOM_FIELDS) {
		const value = record[key]
		if (value !== undefined && (typeof value !== 'number' || !Number.isInteger(value) || value <= 0)) return `its ${key} must be a whole number of feet above zero`
	}
	const armourClass = record['armourClass']
	if (armourClass !== undefined && (typeof armourClass !== 'number' || !Number.isInteger(armourClass) || armourClass < 0)) {
		return 'its armour class must be a whole number, not below zero'
	}
	const category = record['armourCategory']
	if (category !== undefined && !CUSTOM_ARMOUR_CATEGORIES.includes(category as CustomArmourCategory)) {
		return `its armour category "${String(category)}" is not one of ${CUSTOM_ARMOUR_CATEGORIES.join(', ')}`
	}
	if (record['stealthDisadvantage'] !== undefined && record['stealthDisadvantage'] !== true) return 'its Stealth disadvantage must be true when present'
	const strengthRequirement = record['strengthRequirement']
	if (strengthRequirement !== undefined && (typeof strengthRequirement !== 'number' || !Number.isInteger(strengthRequirement) || strengthRequirement < 0)) {
		return 'its Strength requirement must be a whole number, not below zero'
	}
	const range = record['weaponRange']
	if (range !== undefined && !CUSTOM_WEAPON_RANGES.includes(range as CustomWeaponRange)) {
		return `its weapon range "${String(range)}" is not one of ${CUSTOM_WEAPON_RANGES.join(', ')}`
	}
	const weaponCategory = record['weaponCategory']
	if (weaponCategory !== undefined && !CUSTOM_WEAPON_CATEGORIES.includes(weaponCategory as CustomWeaponCategory)) {
		return `its weapon category "${String(weaponCategory)}" is not one of ${CUSTOM_WEAPON_CATEGORIES.join(', ')}`
	}
	if (record['damageDice'] !== undefined && typeof record['damageDice'] !== 'string') return 'its damage dice must be text'
	if (record['damageType'] !== undefined && typeof record['damageType'] !== 'string') return 'its damage type must be text'
	if (record['twoHanded'] !== undefined && record['twoHanded'] !== true) return 'its two-handed flag must be true when present'
	if (record['versatile'] !== undefined && record['versatile'] !== true) return 'its versatile flag must be true when present'
	if (record['damageDice2'] !== undefined && typeof record['damageDice2'] !== 'string') return 'its second damage dice must be text'
	const properties = record['weaponProperties']
	if (properties !== undefined) {
		if (!Array.isArray(properties)) return 'its weapon properties must be a list'
		const unknownProperty = properties.find((entry) => !CUSTOM_WEAPON_PROPERTIES.includes(entry as string))
		if (unknownProperty !== undefined) return `its weapon property "${String(unknownProperty)}" is not one of ${CUSTOM_WEAPON_PROPERTIES.join(', ')}`
		if (new Set(properties).size !== properties.length) return 'its weapon properties list the same property more than once'
	}
	if (record['weaponDistance'] !== undefined && typeof record['weaponDistance'] !== 'string') return 'its range in feet must be text'
	if (record['ammoType'] !== undefined && typeof record['ammoType'] !== 'string') return 'its ammunition must be text'
	for (const key of ['resist', 'immune'] as const) {
		const value = record[key]
		if (value === undefined) continue
		if (!Array.isArray(value) || value.some((entry) => typeof entry !== 'string')) return `its ${key} must be a list of damage types`
	}
	if (record['bonuses'] !== undefined) {
		const problem = describeCustomBonusesProblem(record['bonuses'])
		if (problem !== null) return problem
	}
	if (record['abilityScores'] !== undefined) {
		const problem = describeCustomAbilityScoresProblem(record['abilityScores'])
		if (problem !== null) return problem
	}
	return describeCustomDefenceProblem(record)
}

const isScore = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 30

/** What is wrong with a definition's `abilityScores`, or null (R14e2). */
function describeCustomAbilityScoresProblem(value: unknown): string | null {
	if (!Array.isArray(value)) return 'its ability scores must be a list'
	const seen = new Set<string>()
	for (const item of value) {
		if (typeof item !== 'object' || item === null || Array.isArray(item)) return 'each of its ability scores must be an object'
		const entry = item as Record<string, unknown>
		const ability = entry['ability']
		if (!ABILITIES.includes(ability as (typeof ABILITIES)[number])) return `its ability score names an unknown ability "${String(ability)}"`
		if (entry['kind'] === 'set') {
			if (!isScore(entry['value'])) return `its ${String(ability)} score must be set to a whole number from 1 to 30`
		} else if (entry['kind'] === 'add') {
			const amount = entry['amount']
			if (typeof amount !== 'number' || !Number.isInteger(amount) || amount === 0) return `its ${String(ability)} increase must be a whole number other than zero`
			if (!isScore(entry['max'])) return `its ${String(ability)} maximum must be a whole number from 1 to 30`
		} else {
			return `its ${String(ability)} score kind "${String(entry['kind'])}" is not set or add`
		}
		if (seen.has(ability as string)) return `its ${String(ability)} score is listed more than once`
		seen.add(ability as string)
	}
	return null
}

const isNonEmptyText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''

/** What is wrong with a definition's `proficiencies`, or null (R14b). */
function describeCustomProficienciesProblem(value: unknown): string | null {
	if (!Array.isArray(value)) return 'its proficiencies must be a list'
	const seen = new Set<string>()
	for (const item of value) {
		if (typeof item !== 'object' || item === null || Array.isArray(item)) return 'each of its proficiencies must be an object'
		const entry = item as Record<string, unknown>
		const kind = entry['kind']
		if (kind === 'weaponCategory') {
			if (!CUSTOM_WEAPON_CATEGORIES.includes(entry['category'] as CustomWeaponCategory)) return `its weapon category proficiency names an unknown category "${String(entry['category'])}"`
		} else if (kind === 'weapon') {
			if (!isNonEmptyText(entry['name']) || !isNonEmptyText(entry['source'])) return 'its weapon proficiency needs a weapon name and source'
		} else if (kind === 'armor') {
			if (!CUSTOM_PROFICIENCY_ARMOR.includes(entry['armor'] as CustomProficiencyArmor)) return `its armor proficiency names an unknown armor "${String(entry['armor'])}"`
		} else if (kind === 'tool') {
			if (!isNonEmptyText(entry['tool'])) return 'its tool proficiency needs a tool name'
		} else if (kind === 'language') {
			if (!isNonEmptyText(entry['language'])) return 'its language proficiency needs a language name'
		} else if (kind === 'savingThrow') {
			if (!ABILITIES.includes(entry['ability'] as (typeof ABILITIES)[number])) return `its saving throw proficiency names an unknown ability "${String(entry['ability'])}"`
		} else if (kind === 'skill') {
			if (!ALL_SKILLS.includes(entry['skill'] as (typeof ALL_SKILLS)[number])) return `its skill proficiency names an unknown skill "${String(entry['skill'])}"`
		} else {
			return `its proficiency kind "${String(kind)}" is not one the app knows`
		}
		if (entry['expertise'] !== undefined && (kind !== 'skill' || entry['expertise'] !== true)) return 'only a skill proficiency can be expertise, and only as true'
		const key = customProficiencyKey(entry as unknown as CustomItemProficiency)
		if (seen.has(key)) return `its ${key} proficiency is listed more than once`
		seen.add(key)
	}
	return null
}

/** R14b: the proficiency list, vulnerabilities and the two condition lists. Each list holds each value at most once. */
function describeCustomDefenceProblem(record: Record<string, unknown>): string | null {
	if (record['proficiencies'] !== undefined) {
		const problem = describeCustomProficienciesProblem(record['proficiencies'])
		if (problem !== null) return problem
	}
	const lists = [
		{ key: 'vulnerable', known: DAMAGE_TYPES, what: 'damage type' },
		{ key: 'conditionImmune', known: CUSTOM_CONDITION_NAMES, what: 'condition' },
		{ key: 'conditionAdvantage', known: CUSTOM_CONDITION_NAMES, what: 'condition' },
	] as const
	for (const { key, known, what } of lists) {
		const value = record[key]
		if (value === undefined) continue
		if (!Array.isArray(value)) return `its ${key} must be a list of ${what}s`
		const unknownEntry = value.find((entry) => typeof entry !== 'string' || !known.includes(entry))
		if (unknownEntry !== undefined) return `its ${key} names an unknown ${what} "${String(unknownEntry)}"`
		if (new Set(value).size !== value.length) return `its ${key} lists the same ${what} more than once`
	}
	return describeCustomGrantsProblem(record)
}

/** R14c1: `feats` (with their sub-choices, checked as grantedFeats' are) and `invocations`, each name|source at most once per list. */
function describeCustomGrantsProblem(record: Record<string, unknown>): string | null {
	for (const key of ['feats', 'invocations'] as const) {
		const value = record[key]
		if (value === undefined) continue
		const what = key === 'feats' ? 'feat' : 'invocation'
		if (!Array.isArray(value)) return `its ${key} must be a list`
		const seen = new Set<string>()
		for (const item of value) {
			if (typeof item !== 'object' || item === null || Array.isArray(item)) return `each of its ${key} must be an object`
			const entry = item as Record<string, unknown>
			if (!isNonEmptyText(entry['name']) || !isNonEmptyText(entry['source'])) return `each of its ${key} needs a name and source`
			const id = `${entry['name']}|${entry['source']}`.toLowerCase()
			if (seen.has(id)) return `its ${what} ${entry['name']} is listed more than once`
			seen.add(id)
			if (key === 'feats') {
				const detailsError = describeFeatChoiceDetailsError(entry)
				if (detailsError) return `its feat ${entry['name']}: ${detailsError}`
			}
		}
	}
	return describeCustomSpellsProblem(record['spells'])
}

const isWholeNumber = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value)

/** R14c2 (D219): `spells`. Whether a castLevel is at or above the spell's own level needs spells.json, so the sheet decides that. */
function describeCustomSpellsProblem(value: unknown): string | null {
	if (value === undefined) return null
	if (!Array.isArray(value)) return 'its spells must be a list'
	const seen = new Set<string>()
	for (const item of value) {
		if (typeof item !== 'object' || item === null || Array.isArray(item)) return 'each of its spells must be an object'
		const entry = item as Record<string, unknown>
		if (!isNonEmptyText(entry['name']) || !isNonEmptyText(entry['source'])) return 'each of its spells needs a name and source'
		const name = entry['name']
		const id = `${name}|${entry['source']}`.toLowerCase()
		if (seen.has(id)) return `its spell ${name} is listed more than once`
		seen.add(id)
		const uses = entry['uses'] as Record<string, unknown> | null | undefined
		if (typeof uses !== 'object' || uses === null) return `its spell ${name} needs its uses`
		if (uses['kind'] === 'perLongRest' || uses['kind'] === 'perShortRest') {
			if (!isWholeNumber(uses['count']) || uses['count'] < 1) return `its spell ${name} must have a whole number of uses of at least 1`
		} else if (uses['kind'] !== 'atWill') return `its spell ${name} has uses "${String(uses['kind'])}" the app does not know`
		const castLevel = entry['castLevel']
		if (castLevel !== undefined && (!isWholeNumber(castLevel) || castLevel < 1 || castLevel > 9)) return `its spell ${name} must be cast at a level from 1 to 9`
		const caster = entry['caster'] as Record<string, unknown> | null | undefined
		if (typeof caster !== 'object' || caster === null) return `its spell ${name} needs its DC and attack`
		if (caster['kind'] === 'own') {
			if (!['int', 'wis', 'cha'].includes(caster['ability'] as string)) return `its spell ${name} names an unknown spellcasting ability "${String(caster['ability'])}"`
		} else if (caster['kind'] === 'fixed') {
			for (const key of ['saveDc', 'attackBonus'] as const) {
				if (caster[key] !== undefined && !isWholeNumber(caster[key])) return `its spell ${name} must have a whole number ${key === 'saveDc' ? 'save DC' : 'attack bonus'}`
			}
		} else return `its spell ${name} has a DC and attack kind "${String(caster['kind'])}" the app does not know`
	}
	return null
}

/** Every field of the definition that must be a number when present. Listed once so the check cannot fall behind the type. */
const NUMERIC_CUSTOM_FIELDS = ['speedBonus', 'darkvision'] as const

/** R14a2: a fixed mode speed or sense range of zero or below means nothing, so it is refused rather than silently ignored. */
const POSITIVE_INTEGER_CUSTOM_FIELDS = ['flySpeed', 'swimSpeed', 'climbSpeed', 'blindsight', 'tremorsense', 'truesight'] as const

/** Why a row could not be resolved. The two kinds are separated because only the first is independent of whether items.json has loaded yet. */
export interface InventoryRowProblem {
	kind: 'malformed-custom' | 'not-in-item-data'
	message: string
}

export interface ResolvedInventoryRow {
	ref: ItemRef | null
	/** Null when the row resolved; otherwise the D43 note to show beside it. */
	problem: InventoryRowProblem | null
}

/** A dozen consumers build a resolver over the same list on every render of the sheet (D514). */
const itemRefsByKey = new WeakMap<readonly ItemRef[], ReadonlyMap<string, ItemRef>>()

export type InventoryResolver = (item: CharacterInventoryItem) => ResolvedInventoryRow

/**
 * The ONE place an inventory row becomes an item. Every consumer builds one of
 * these instead of indexing items.json itself, so a custom row cannot be
 * missed by a call site that predates it.
 */
export function buildInventoryResolver(itemRefs: readonly ItemRef[]): InventoryResolver {
	const byKey = itemRefsByKey.get(itemRefs) ?? new Map(itemRefs.map((ref) => [itemKey(ref), ref]))
	itemRefsByKey.set(itemRefs, byKey)
	return (item) => {
		if (item.custom !== undefined) {
			const problem = describeCustomItemProblem(item.custom)
			if (problem !== null) {
				return { ref: null, problem: { kind: 'malformed-custom', message: `Custom item "${item.name}" cannot be read: ${problem}.` } }
			}
			return { ref: customItemRef(item.custom, item.source), problem: null }
		}
		const ref = byKey.get(itemKey(item))
		if (ref) return { ref, problem: null }
		return { ref: null, problem: { kind: 'not-in-item-data', message: `Item data not found for "${item.name}" (${item.source}).` } }
	}
}

/** D456: the +N a copy carries on its row (`magicBonus` holds 1 to 3; any other value becomes definition bonuses). */
export function copiedMagicBonusOf(ref: ItemRef): MagicItemBonus | null {
	return ref.bonusWeapon === 1 || ref.bonusWeapon === 2 || ref.bonusWeapon === 3 ? ref.bonusWeapon : null
}

/**
 * A definition seeded from an existing item — the copy route, which is how a
 * player makes "chain mail that does not hamper stealth" without retyping
 * every field.
 *
 * The kind is derived from the same structural predicates the equip control
 * reads. 'worn' is never derived: nothing in items.json separates a cloak from
 * a coil of rope, so a wondrous item copies as 'other' and the player changes
 * it if they mean to wear it. The description copies the PLAIN paragraphs of
 * the item's text; its nested lists and tables are structure this field cannot
 * hold, and are left behind rather than flattened into something the player
 * would have to repair.
 *
 * Slice e2b: the computed fields copy too, so a suit copied from Chain Mail
 * really is 16 heavy and a sword copied from a Longsword really does 1d8
 * slashing. Slice e2c added the Stealth disadvantage and the Strength
 * requirement, so a copy of Chain Mail starts out hampering Stealth and
 * demanding Strength 13. The fix slice added the two hand properties and the
 * Versatile second die, so a Greatsword copies in as Two-Handed and a Longsword
 * copies in Versatile with its 1d10 intact — each switched off deliberately
 * rather than lost by accident.
 */
export function customItemFromRef(ref: ItemRef): CustomItemDefinition {
	// The item's own +N is not part of the definition; see copiedMagicBonusOf.
	const paragraphs = (ref.entries ?? []).filter((entry): entry is string => typeof entry === 'string')
	const category = armourCategoryOf(ref)
	const strengthRequirement = ref.strength === undefined ? Number.NaN : Number.parseInt(ref.strength, 10)
	const kind: CustomItemKind = isWeapon(ref) ? 'weapon' : isShield(ref) ? 'shield' : category !== null || ref.armor === true ? 'armour' : 'other'
	/* The AC bonus copies into the target that lands where the ORIGINAL's did — a cloak's on the character, a suit's on the suit. */
	const bonuses = (Object.entries(ITEM_DATA_BONUS_FIELDS) as [keyof typeof ITEM_DATA_BONUS_FIELDS, (typeof ITEM_DATA_BONUS_FIELDS)[keyof typeof ITEM_DATA_BONUS_FIELDS]][]).flatMap(
		([target, field]): CustomItemBonus[] => {
			const amount = ref[field]
			// A bonus that holds only sometimes would turn into a permanent one in the copy.
			if ((target === 'armourClass' && ref.bonusConditions?.armourClass) || (target === 'allSavingThrows' && ref.bonusConditions?.savingThrow)) return []
			return typeof amount === 'number' && amount !== 0 ? [{ target, amount }] : []
		},
	)
	if (ref.bonusWeapon && copiedMagicBonusOf(ref) === null) {
		bonuses.push({ target: 'weaponAttack', amount: ref.bonusWeapon }, { target: 'weaponDamage', amount: ref.bonusWeapon })
	}
	bonuses.push(...(ref.customBonuses ?? []))
	const weaponProperties = (ref.propertyFull ?? []).filter((property) => CUSTOM_WEAPON_PROPERTIES.includes(property))
	return {
		name: ref.name,
		kind,
		// One Sling Bullet costs a fraction of a copper piece, which a definition cannot hold; no price beats a wrong one.
		...(Number.isInteger(ref.value) ? { valueCopper: ref.value } : {}),
		...(ref.requiresAttunement === true ? { requiresAttunement: true as const } : {}),
		...(ref.attunementCondition !== undefined ? { attunementCondition: ref.attunementCondition } : {}),
		...(kind === 'weapon'
			? {
					...(ref.dmg1 !== undefined ? { damageDice: ref.dmg1 } : {}),
					...(ref.dmgTypeFull !== undefined ? { damageType: ref.dmgTypeFull } : {}),
					weaponRange: ref.typeCode === 'R' ? ('ranged' as const) : ('melee' as const),
					...(ref.weaponCategory === 'simple' || ref.weaponCategory === 'martial' ? { weaponCategory: ref.weaponCategory } : {}),
					...(hasWeaponProperty(ref, TWO_HANDED_PROPERTY) ? { twoHanded: true as const } : {}),
					...(hasWeaponProperty(ref, VERSATILE_PROPERTY) ? { versatile: true as const } : {}),
					...(ref.dmg2 !== undefined ? { damageDice2: ref.dmg2 } : {}),
					...(weaponProperties.length > 0 ? { weaponProperties } : {}),
					...(ref.range !== undefined ? { weaponDistance: ref.range } : {}),
					...(ref.ammoType !== undefined ? { ammoType: ref.ammoType } : {}),
				}
			: {}),
		...((kind === 'armour' || kind === 'shield') && typeof ref.ac === 'number' ? { armourClass: ref.ac } : {}),
		...(kind === 'armour' && category !== null ? { armourCategory: category } : {}),
		...(kind === 'armour' || kind === 'shield'
			? {
					...(ref.stealth === true ? { stealthDisadvantage: true as const } : {}),
					...(Number.isFinite(strengthRequirement) ? { strengthRequirement } : {}),
				}
			: {}),
		...(ref.resist !== undefined ? { resist: [...ref.resist] } : {}),
		...(ref.immune !== undefined ? { immune: [...ref.immune] } : {}),
		...(ref.conditionImmune !== undefined ? { conditionImmune: [...ref.conditionImmune] } : {}),
		...(ref.conditionAdvantage !== undefined ? { conditionAdvantage: [...ref.conditionAdvantage] } : {}),
		...(ref.customProficiencies !== undefined ? { proficiencies: [...ref.customProficiencies] } : {}),
		...customNumber(ref.darkvision, 'darkvision'),
		...customNumber(ref.swimSpeed, 'swimSpeed'),
		...customNumber(ref.blindsight, 'blindsight'),
		...customNumber(ref.truesight, 'truesight'),
		...(bonuses.length > 0 ? { bonuses } : {}),
		...(paragraphs.length > 0 ? { description: paragraphs.join('\n\n') } : {}),
	}
}
