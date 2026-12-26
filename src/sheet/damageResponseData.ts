/*
 * What the sheet has to fetch and resolve before
 * src/calculation/damageResponses.ts can produce the character's damage
 * responses (build order step 7, slice f). The collapsing and the precedence
 * rule stay there and stay pure (D38); this file only reads data.
 *
 * Four sources, which is the whole list this slice covers:
 *
 *   items.json                   `resist` / `immune` on a carried item
 *   species.json                 `resist` on the species entry
 *   feats.json                   `resist` on a chosen feat
 *   class-/subclass-features.json  the D70 hand table
 *                                (src/damageResponses/featureDamageResponses.ts)
 *
 * backgrounds.json carries nothing: all 33 were checked and none has any of
 * the three keys (scripts/investigate-damage-responses.js).
 *
 * ITEMS ARE GATED ON ATTUNEMENT, and on nothing else: an item that requires
 * attunement grants its resistance only while attuned, read through slice d's
 * plain `isAttuned` rather than a second copy of the rule. An item that does
 * not require attunement grants it while carried — there is no "equipped"
 * concept for a cloak or a tattoo in this app (equipSlotOf covers armour,
 * shields and weapons only).
 */

import { isAttuned } from '../calculation/attunement'
import type { DamageResponseGrant } from '../calculation/damageResponses'
import type { FeatEffectEntry } from '../calculation/featEffects'
import { chosenDamageType, DAMAGE_TYPE_NOT_CHOSEN, ENERGY_BOON_COUNT, ENERGY_BOON_NOT_CHOSEN, isEnergyBoon, type DamageTypeChoices } from '../damageResponses/damageTypeChoices'
import { FEAT_DAMAGE_RESPONSES, FEATURE_CONDITION_IMMUNITIES, featureDamageResponsesAmong } from '../damageResponses/featureDamageResponses'
import { loadDataFile } from '../dataLoader/dataLoader'
import { featInstances, loadBackgroundOriginFeat, type FeatRef } from '../featAsi/featInstances'
import { buildInventoryResolver, isConsumable, type ItemRef } from '../inventory/inventoryData'
import { magicItemLabel } from '../calculation/magicBonus'
import { LAND_NOT_CHOSEN_RESISTANCE } from '../land/land'
import type { Character, CharacterInventoryItem, CircleLand } from '../storage/character'
import type { ItemConditionGrant } from './itemProficiencyData'
import { featureNamesFor } from './weaponAttackData'

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * `resist`/`immune` as the data writes them, split into the plain damage types
 * and the one choice shape. The survey found exactly two element shapes, so an
 * element that is neither is dropped rather than guessed at.
 */
function readResponseField(value: unknown): { types: string[]; choices: string[][] } {
	const types: string[] = []
	const choices: string[][] = []
	if (!Array.isArray(value)) return { types, choices }
	for (const element of value) {
		if (typeof element === 'string') {
			types.push(element)
			continue
		}
		if (!isRecord(element)) continue
		const choose = element['choose']
		if (!isRecord(choose)) continue
		const from = choose['from']
		if (Array.isArray(from)) choices.push(from.filter((item): item is string => typeof item === 'string'))
	}
	return { types, choices }
}

/** One source's `resist` and `immune` fields, turned into grants. `sourceName` is what the sheet shows. */
function grantsFromEntry(entry: Record<string, unknown>, sourceName: string): DamageResponseGrant[] {
	const grants: DamageResponseGrant[] = []
	for (const [key, kind] of [
		['resist', 'resistance'],
		['immune', 'immunity'],
		['vulnerable', 'vulnerability'],
	] as const) {
		const { types, choices } = readResponseField(entry[key])
		if (types.length > 0) grants.push({ kind, sourceName, damageTypes: types })
		for (const choiceFrom of choices) {
			if (choiceFrom.length > 0) grants.push({ kind, sourceName, damageTypes: [], choiceFrom })
		}
	}
	return grants
}

/**
 * The carried items' grants. A consumable's resistance never enters the applied
 * set from being carried — it applies only while the item is used, and using
 * items is step 9 (D76: shown as a considered candidate with the reason). An
 * item requiring attunement contributes only while attuned (same D76 treatment).
 * A row that does not resolve — absent from items.json, or a custom definition
 * too broken to read — cannot be known to grant anything, so it is named
 * with the problem stated rather than silently skipped (D43).
 *
 * The consumable check runs before the attunement one because it is the primary
 * reason a potion grants nothing; no consumable in the data requires attunement
 * anyway (scripts/investigate-consumable-resist.js), so the order never decides
 * an outcome.
 */
export function buildItemGrants(inventory: readonly CharacterInventoryItem[], itemRefs: readonly ItemRef[]): DamageResponseGrant[] {
	const resolve = buildInventoryResolver(itemRefs)
	const grants: DamageResponseGrant[] = []

	for (const item of inventory) {
		const { ref, problem } = resolve(item)
		if (!ref) {
			const reason = problem?.kind === 'malformed-custom' ? 'its custom definition cannot be read' : `not found in the item data (${item.source})`
			grants.push({
				kind: 'resistance',
				sourceName: magicItemLabel(item.name, item.magicBonus ?? 0),
				damageTypes: [],
				unresolvedReason: `${reason} — any resistance it grants is not counted`,
			})
			continue
		}
		/* R14b: a custom item's vulnerability or condition immunity is withheld and noted here exactly as its resistance is. */
		if (ref.resist === undefined && ref.immune === undefined && ref.vulnerable === undefined && ref.conditionImmune === undefined) continue

		const label = magicItemLabel(ref.name, item.magicBonus ?? 0)
		if (isConsumable(ref)) {
			grants.push({
				kind: 'resistance',
				sourceName: label,
				damageTypes: [],
				withheldReason: 'applies only while the item is used, and using items arrives in step 9',
			})
			continue
		}
		if (ref.requiresAttunement === true && !isAttuned(item)) {
			grants.push({
				kind: 'resistance',
				sourceName: label,
				damageTypes: [],
				withheldReason: 'requires attunement and you are not attuned to it',
			})
			continue
		}
		grants.push(...grantsFromEntry({ resist: ref.resist, immune: ref.immune, vulnerable: ref.vulnerable }, label))
	}
	return grants
}

/**
 * The species' own grant. Matched by name + source exactly, the same lookup
 * speciesTraits.ts uses. No parent fallback is needed: the three Genasi
 * variants that carry `resist` carry it themselves, and the concrete
 * ancestries are their own top-level entries — "Dragonborn (Red)" resolves to
 * `["fire"]`, while the bare "Dragonborn" entry is the `{choose}` shape and
 * becomes an unmade choice.
 */
export function buildSpeciesGrants(character: Character, parsedSpecies: unknown): DamageResponseGrant[] {
	if (!character.species) return []
	if (!Array.isArray(parsedSpecies)) throw new Error('species.json: expected a top-level array.')

	const entry = parsedSpecies.find((candidate) => isRecord(candidate) && candidate['name'] === character.species?.name && candidate['source'] === character.species?.source)
	if (!isRecord(entry)) {
		return [
			{
				kind: 'resistance',
				sourceName: character.species.name,
				damageTypes: [],
				unresolvedReason: `no species data for "${character.species.name}" (${character.species.source})`,
			},
		]
	}
	return grantsFromEntry(entry, character.species.name)
}

/** The grants of the character's feats (featInstances, D156). Boon of Energy Resistance carries the choice shape and reads the stored picks (D474). */
export function buildFeatGrants(character: Character, parsedFeats: unknown, backgroundOriginFeat: FeatRef | null): DamageResponseGrant[] {
	const chosen = featInstances(character, backgroundOriginFeat)
	if (chosen.length === 0) return []
	if (!Array.isArray(parsedFeats)) throw new Error('feats.json: expected a top-level array.')

	const grants: DamageResponseGrant[] = []
	for (const choice of chosen) {
		const entry = parsedFeats.find((candidate) => isRecord(candidate) && candidate['name'] === choice.name && candidate['source'] === choice.source)
		if (!isRecord(entry)) {
			grants.push({ kind: 'resistance', sourceName: choice.name, damageTypes: [], unresolvedReason: `no feat data for "${choice.name}" (${choice.source})` })
			continue
		}
		if (isEnergyBoon(choice)) {
			const picked = character.play?.energyResistances ?? []
			if (picked.length > 0) grants.push({ kind: 'resistance', sourceName: choice.name, damageTypes: picked })
			if (picked.length < ENERGY_BOON_COUNT) grants.push({ kind: 'resistance', sourceName: choice.name, damageTypes: [], withheldReason: ENERGY_BOON_NOT_CHOSEN })
			continue
		}
		const structured = grantsFromEntry(entry, choice.name)
			grants.push(...structured)
			// A feat with a structured field is already covered; the hand table never doubles it.
			if (structured.length > 0) continue
			for (const hand of FEAT_DAMAGE_RESPONSES.filter((candidate) => candidate.feat === choice.name)) {
				grants.push({ kind: hand.kind, sourceName: choice.name, damageTypes: hand.damageTypes, ...(hand.condition !== undefined ? { condition: hand.condition } : {}) })
			}
	}
	return grants
}

/** The D70 table's grants, for the class and subclass features the character has reached. */
export function buildFeatureGrants(featureNames: readonly string[], land?: CircleLand, choices?: DamageTypeChoices): DamageResponseGrant[] {
	return featureDamageResponsesAmong(featureNames).map((entry) => {
		const sourceName = `${entry.feature} (${entry.origin})`
		if (entry.chosenType) {
			const type = chosenDamageType(entry.feature, choices)
			if (type === null) return { kind: entry.kind, sourceName, damageTypes: [], withheldReason: DAMAGE_TYPE_NOT_CHOSEN }
			return { kind: entry.kind, sourceName, damageTypes: [type], ...(entry.condition !== undefined ? { condition: entry.condition } : {}) }
		}
		return {
			kind: entry.kind,
			sourceName,
			damageTypes: entry.damageTypesByLand ? (land ? entry.damageTypesByLand[land] : []) : entry.damageTypes,
			...(entry.condition !== undefined ? { condition: entry.condition } : {}),
			...(entry.damageTypesByLand && !land ? { withheldReason: LAND_NOT_CHOSEN_RESISTANCE } : {}),
		}
	})
}

/** The condition immunities of the reached features, in the shape the items' own grants have. */
export function buildFeatureConditionGrants(featureNames: readonly string[]): ItemConditionGrant[] {
	return FEATURE_CONDITION_IMMUNITIES.filter((entry) => featureNames.includes(entry.feature)).flatMap((entry) =>
		entry.conditions.map((condition) => ({ sourceName: `${entry.feature} (${entry.origin})`, kind: 'immune' as const, condition, ...(entry.onlyWhile !== undefined ? { onlyWhile: entry.onlyWhile } : {}) })),
	)
}

/** The condition immunities of the character's feats, from feats.json's own `conditionImmune` (Boon of Poison Mastery, Boon of Terror). */
export function buildFeatConditionGrants(chosen: readonly FeatRef[], feats: readonly FeatEffectEntry[]): ItemConditionGrant[] {
	return chosen.flatMap((ref) => {
		const entry = feats.find((feat) => feat.name === ref.name && feat.source === ref.source)
		// The data writes conditions in lowercase, the sheet capitalised.
		return (entry?.conditionImmune ?? []).map((condition) => ({ sourceName: ref.name, kind: 'immune' as const, condition: condition.charAt(0).toUpperCase() + condition.slice(1) }))
	})
}

/** Everything but the items — those need itemRefs, which the sheet already holds for the inventory section. */
export interface DamageResponseData {
	speciesGrants: DamageResponseGrant[]
	featGrants: DamageResponseGrant[]
	featureGrants: DamageResponseGrant[]
}

export async function loadDamageResponseData(character: Character): Promise<DamageResponseData> {
	const [species, feats, classFeatures, subclassFeatures, classes, backgroundOriginFeat] = await Promise.all([
		loadDataFile('data/species.json'),
		loadDataFile('data/feats.json'),
		loadDataFile('data/class-features.json'),
		loadDataFile('data/subclass-features.json'),
		loadDataFile('data/classes.json'),
		loadBackgroundOriginFeat(character.background),
	])
	return {
		speciesGrants: buildSpeciesGrants(character, species),
		featGrants: buildFeatGrants(character, feats, backgroundOriginFeat),
		featureGrants: buildFeatureGrants(featureNamesFor(character, classFeatures, subclassFeatures, classes), character.play?.circleLand, character.play?.damageTypeChoices),
	}
}
