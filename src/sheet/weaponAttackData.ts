/*
 * What the sheet has to fetch and resolve before src/calculation/weaponAttacks.ts
 * can produce attack lines (build order step 7, slice c). The arithmetic and
 * the rules stay there and stay pure (D38); this file only reads data.
 *
 * Three things come out of the data files:
 *
 *   items.json          the held inventory rows, resolved to weapons
 *   classes.json        the weapon proficiency grants (via the shared
 *                       weaponProficiencyGrantsFor) and the Monk's Martial
 *                       Arts die
 *   class-features.json / subclass-features.json
 *                       the feature NAMES that carry an attack count (D70)
 *
 * The Martial Arts die is READ, not tabled: unlike the Extra Attack counts,
 * the Monk's class table has a real "Martial Arts" column whose cells are
 * `{"type":"dice","toRoll":[{"number":1,"faces":6}]}` — one row per level, four
 * distinct values (d6/d8/d10/d12). Established by
 * scripts/investigate-weapon-attack-fields.js, so D70's hand-table rule does
 * not apply here.
 */

import { isAttuned } from '../calculation/attunement'
import { resolveMagicBonus } from '../calculation/magicBonus'
import { itemWeaponGrants } from '../calculation/itemProficiencies'
import { computeProficiencies, extractFeatProficiencyEntries, type Proficiencies } from '../calculation/proficiencies'
import type { HeldWeapon, ResolvedWeapon } from '../calculation/weaponAttacks'
import { loadDataFile } from '../dataLoader/dataLoader'
import { featInstances, loadBackgroundOriginFeat } from '../featAsi/featInstances'
import { buildInventoryResolver, inventoryRowKey, isMagicItem, isWeapon, itemMagicBonusOf, loadItemRefs, type ItemRef } from '../inventory/inventoryData'
import type { Character, CharacterInventoryItem } from '../storage/character'
import {
	extractFeatWeaponProficiencyEntries,
	weaponProficiencyGrantsFor,
	type WeaponProficiencyGrant,
} from '../weapons/weaponProficiency'
import { buildFeatureReachTest } from './featureReach'
import { buildItemProficiencyGrants } from './itemProficiencyData'

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * The held rows of an inventory, in the shape computeWeaponAttacks takes. A
 * held row that resolves to something which is not a weapon (a Shield) is not
 * an attack and is skipped; a held row that resolves to nothing at all is kept
 * with `weapon: null` so the attack list names it (D43) rather than dropping it.
 *
 * A CUSTOM weapon (slice e2b) passes that test like any other: its definition
 * synthesises the same `typeCode`/`weaponCategory`/`dmg1`/`dmgTypeFull` fields a
 * real weapon carries (customItemRef), so proficiency, D77's ability rule and
 * D79's magic bonus all apply to it without a second code path here.
 */
export function buildHeldWeapons(inventory: CharacterInventoryItem[], itemRefs: ItemRef[]): HeldWeapon[] {
	const resolve = buildInventoryResolver(itemRefs)

	const held: HeldWeapon[] = []
	for (const [index, item] of inventory.entries()) {
		if (item.equipped !== 'held') continue
		const { ref } = resolve(item)
		if (ref && !isWeapon(ref)) continue
		held.push({
			// D453: two identical rows of a split stack (D188) are two weapons, so the inventory index keeps them apart.
			key: heldWeaponKey(item, index),
			name: item.name,
			source: item.source,
			weapon: ref ? toResolvedWeapon(ref) : null,
			chosenAbility: item.attackAbility ?? null,
			/* An absent grip is one-handed — the default the rules give, so nothing stored before slice b-fix changes die. */
			grip: item.grip ?? 'one-handed',
			/* Slice e. An unresolved row keeps whatever the player set on it (D43); nothing else about it can be known. */
			magicBonus: resolveMagicBonus({
				name: item.name,
				itemBonus: ref ? itemMagicBonusOf(ref) : null,
				playerBonus: item.magicBonus ?? null,
				requiresAttunement: ref?.requiresAttunement === true,
				attuned: isAttuned(item),
			}),
			...(item.pactWeapon ? { pactWeapon: true } : {}),
			...((ref && isMagicItem(ref)) || item.magicBonus ? { magic: true } : {}),
			...(ref?.attackNote ? { notes: [ref.attackNote] } : {}),
		})
	}
	return held
}

export function heldWeaponKey(item: CharacterInventoryItem, index: number): string {
	return `${inventoryRowKey(item)}#${index}`
}

function toResolvedWeapon(ref: ItemRef): ResolvedWeapon {
	return {
		name: ref.name,
		source: ref.source,
		// A staff filed as a focus and a wand wielded as a mace (isWeapon) are melee weapons.
		...(ref.typeCode !== undefined ? { typeCode: ref.typeCode === 'R' ? 'R' : 'M' } : {}),
		...(ref.weaponCategory !== undefined ? { weaponCategory: ref.weaponCategory } : {}),
		...(ref.dmg1 !== undefined ? { dmg1: ref.dmg1 } : {}),
		...(ref.dmg2 !== undefined ? { dmg2: ref.dmg2 } : {}),
		...(ref.dmgTypeFull !== undefined ? { dmgTypeFull: ref.dmgTypeFull } : {}),
		...(ref.propertyFull !== undefined ? { propertyFull: ref.propertyFull } : {}),
		...(ref.masteryFull !== undefined ? { masteryFull: ref.masteryFull } : {}),
		...(ref.range !== undefined ? { range: ref.range } : {}),
		...(ref.firearm !== undefined ? { firearm: ref.firearm } : {}),
		...(ref.ammoType !== undefined ? { ammoType: ref.ammoType } : {}),
	}
}

/** One cell of a class table, when it holds a die: `{"type":"dice","toRoll":[{"number":1,"faces":6}]}` -> "1d6". Null for any other cell shape. */
export function formatTableDice(cell: unknown): string | null {
	if (!isRecord(cell) || cell['type'] !== 'dice') return null
	const toRoll = cell['toRoll']
	if (!Array.isArray(toRoll) || toRoll.length === 0) return null
	const parts = toRoll.filter(isRecord).filter((roll) => typeof roll['number'] === 'number' && typeof roll['faces'] === 'number')
	if (parts.length === 0) return null
	return parts.map((roll) => `${roll['number'] as number}d${roll['faces'] as number}`).join(' + ')
}

/**
 * The Martial Arts die at the character's Monk level, or null when they have
 * no class carrying such a column. Pure; loadWeaponAttackData does the fetch.
 */
export function martialArtsDieFrom(character: Character, parsedClasses: unknown): string | null {
	return classTableDieFrom(character, parsedClasses, 'martial arts')
}

/** The die in the first class table column whose label contains `columnLabel`, at the character's level in that class. */
function classTableDieFrom(character: Character, parsedClasses: unknown, columnLabel: string): string | null {
	if (!Array.isArray(parsedClasses)) throw new Error('classes.json: expected a top-level array.')

	for (const characterClass of character.classes) {
		const entry = parsedClasses.find(
			(candidate) =>
				isRecord(candidate) && candidate['entryType'] === 'class' && candidate['name'] === characterClass.className && candidate['source'] === characterClass.classSource,
		)
		if (!isRecord(entry) || !Array.isArray(entry['classTableGroups'])) continue

		for (const group of entry['classTableGroups']) {
			if (!isRecord(group) || !Array.isArray(group['colLabels']) || !Array.isArray(group['rows'])) continue
			const column = group['colLabels'].findIndex((label) => typeof label === 'string' && label.toLowerCase().includes(columnLabel))
			if (column === -1) continue
			const row = group['rows'][characterClass.level - 1]
			const die = Array.isArray(row) ? formatTableDice(row[column]) : null
			if (die) return die
		}
	}
	return null
}

/** A4: the Monk table's "Unarmored Movement" bonus (a `bonusSpeed` cell) at the character's level in that class, or null. */
export function unarmoredMovementFrom(character: Character, parsedClasses: unknown): number | null {
	if (!Array.isArray(parsedClasses)) throw new Error('classes.json: expected a top-level array.')
	for (const characterClass of character.classes) {
		const entry = parsedClasses.find(
			(candidate) =>
				isRecord(candidate) && candidate['entryType'] === 'class' && candidate['name'] === characterClass.className && candidate['source'] === characterClass.classSource,
		)
		if (!isRecord(entry) || !Array.isArray(entry['classTableGroups'])) continue
		for (const group of entry['classTableGroups']) {
			if (!isRecord(group) || !Array.isArray(group['colLabels']) || !Array.isArray(group['rows'])) continue
			const column = group['colLabels'].findIndex((label) => label === 'Unarmored Movement')
			const row = column === -1 ? undefined : group['rows'][characterClass.level - 1]
			const cell = Array.isArray(row) ? row[column] : undefined
			if (isRecord(cell) && cell['type'] === 'bonusSpeed' && typeof cell['value'] === 'number') return cell['value']
		}
	}
	return null
}

interface RawFeature {
	name: string
	className: string
	classSource: string
	level: number
	subclassShortName?: string
	subclassSource?: string
}

function isRawFeature(value: unknown): value is RawFeature {
	return (
		isRecord(value) &&
		typeof value['name'] === 'string' &&
		typeof value['className'] === 'string' &&
		typeof value['classSource'] === 'string' &&
		typeof value['level'] === 'number'
	)
}

function asFeatureArray(parsed: unknown, file: string): RawFeature[] {
	if (!Array.isArray(parsed)) throw new Error(`${file}: expected a top-level array.`)
	return parsed.filter(isRawFeature)
}

/**
 * Every class and subclass feature the character has reached, by name.
 * Deduplicated: a name reached through two classes would otherwise be listed
 * twice in the attacks-per-action breakdown. Both files are read because Extra
 * Attack arrives as a class feature for five classes and as a SUBCLASS feature
 * for Armorer, Battle Smith, Swords, Valor and Bladesinging
 * (src/attacks/extraAttackData.ts).
 */
export function featureNamesFor(character: Character, parsedClassFeatures: unknown, parsedSubclassFeatures: unknown, parsedClasses: unknown): string[] {
	const classFeatures = asFeatureArray(parsedClassFeatures, 'class-features.json')
	const subclassFeatures = asFeatureArray(parsedSubclassFeatures, 'subclass-features.json')
	const reached = buildFeatureReachTest(character, parsedClasses)

	const names = new Set<string>()
	for (const feature of [...classFeatures, ...subclassFeatures]) {
		if (reached(feature)) names.add(feature.name)
	}
	return [...names]
}

export interface WeaponAttackData {
	grants: WeaponProficiencyGrant[]
	martialArtsDie: string | null
	/** The Bard table's Bardic Inspiration die; null without a Bard level. */
	bardicDie: string | null
	/** A4: the Monk table's Unarmored Movement bonus; null without a Monk level. */
	unarmoredMovement: number | null
	/** Feature names, for computeAttacksPerAction. */
	featureNames: string[]
	/** The Proficiencies card (D170) — here because it reads the same three sources. */
	proficiencies: Proficiencies
}

/** One fetch of each file the attacks section needs; the loader caches per path (D39), so classes.json is shared with the rest of the sheet. */
export async function loadWeaponAttackData(character: Character): Promise<WeaponAttackData> {
	const [classes, feats, classFeatures, subclassFeatures, backgroundOriginFeat] = await Promise.all([
		loadDataFile('data/classes.json'),
		loadDataFile('data/feats.json'),
		loadDataFile('data/class-features.json'),
		loadDataFile('data/subclass-features.json'),
		loadBackgroundOriginFeat(character.background),
	])
	const itemGrants = buildItemProficiencyGrants(character.inventory ?? [], character.inventory?.length ? await loadItemRefs() : [])
	return {
		grants: [...weaponProficiencyGrantsFor(character, classes, extractFeatWeaponProficiencyEntries(feats), backgroundOriginFeat), ...itemWeaponGrants(itemGrants)],
		martialArtsDie: martialArtsDieFrom(character, classes),
		bardicDie: classTableDieFrom(character, classes, 'bardic die'),
		unarmoredMovement: unarmoredMovementFrom(character, classes),
		featureNames: featureNamesFor(character, classFeatures, subclassFeatures, classes),
		proficiencies: computeProficiencies(character, classes, featInstances(character, backgroundOriginFeat), extractFeatProficiencyEntries(feats), itemGrants),
	}
}
