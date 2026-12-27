/*
 * The inventory rows resolved into the list-shaped grants a custom item can
 * carry (R14b, D217): proficiencies, and immunity / save advantage against
 * conditions. The arithmetic stays in src/calculation/itemProficiencies.ts.
 *
 * Gated as buildItemGrants (damageResponseData.ts) is: an item that requires
 * attunement contributes only while attuned, and an unattuned one still yields
 * its grants, marked withheld, so a caller can show the D76 line or skip them.
 * A row that does not resolve yields nothing; buildItemGrants already names it.
 */

import { isAttuned } from '../calculation/attunement'
import type { ItemProficiencyGrant } from '../calculation/itemProficiencies'
import { magicItemLabel } from '../calculation/magicBonus'
import { armourCategoryOf, buildInventoryResolver, CUSTOM_CONDITION_NAMES, isShield, type ItemRef } from '../inventory/inventoryData'
import type { CharacterInventoryItem } from '../storage/character'

const NOT_ATTUNED = 'requires attunement and you are not attuned to it'

function resolvedWithLabel(inventory: readonly CharacterInventoryItem[], itemRefs: readonly ItemRef[]): { item: CharacterInventoryItem; ref: ItemRef; label: string; withheldReason?: string }[] {
	const resolve = buildInventoryResolver(itemRefs)
	return inventory.flatMap((item) => {
		const { ref } = resolve(item)
		if (!ref) return []
		const withheld = ref.requiresAttunement === true && !isAttuned(item)
		return [{ item, ref, label: magicItemLabel(ref.name, item.magicBonus ?? 0), ...(withheld ? { withheldReason: NOT_ATTUNED } : {}) }]
	})
}

export function buildItemProficiencyGrants(inventory: readonly CharacterInventoryItem[], itemRefs: readonly ItemRef[]): ItemProficiencyGrant[] {
	return resolvedWithLabel(inventory, itemRefs).flatMap(({ ref, label, withheldReason }) =>
		(ref.customProficiencies ?? []).map((proficiency) => ({ sourceName: label, proficiency, ...(withheldReason !== undefined ? { withheldReason } : {}) })),
	)
}

/** One condition an item gives immunity or save advantage for. */
export interface ItemConditionGrant {
	sourceName: string
	kind: 'immune' | 'advantage'
	condition: string
	withheldReason?: string
	/** Set when the grant holds only in a state the sheet cannot see; it never counts as applied (D76). */
	onlyWhile?: string
}

export function buildItemConditionGrants(inventory: readonly CharacterInventoryItem[], itemRefs: readonly ItemRef[]): ItemConditionGrant[] {
	return resolvedWithLabel(inventory, itemRefs).flatMap(({ ref, label, withheldReason }) => {
		const extra = withheldReason !== undefined ? { withheldReason } : {}
		return [
			...(ref.conditionImmune ?? []).map((condition) => ({ sourceName: label, kind: 'immune' as const, condition, ...extra })),
			...(ref.conditionAdvantage ?? []).map((condition) => ({ sourceName: label, kind: 'advantage' as const, condition, ...extra })),
		]
	})
}

/** Armour in the pack and a shield on the back protect nobody; their texts say "while wearing" and "while holding" (D518). */
const isPutAway = (item: CharacterInventoryItem, ref: ItemRef): boolean => (isShield(ref) && item.equipped !== 'held') || (armourCategoryOf(ref) !== null && item.equipped !== 'worn')

/** D482: "Advantage on saving throws against spells (Mantle of Spell Resistance)" — attuned items only, one line each. */
export function itemSaveAdvantageLines(inventory: readonly CharacterInventoryItem[], itemRefs: readonly ItemRef[]): string[] {
	return [...new Set(resolvedWithLabel(inventory, itemRefs).flatMap(({ item, ref, label, withheldReason }) => (ref.saveAdvantage && withheldReason === undefined && !isPutAway(item, ref) ? [`Advantage on saving throws against ${ref.saveAdvantage} (${label})`] : [])))]
}

/** D523: one note per kind of creature, for every attack roll of the character; two rings against the same kind share it. Short, since it stands on every attack row. */
export function itemAttackAdvantageNotes(inventory: readonly CharacterInventoryItem[], itemRefs: readonly ItemRef[]): string[] {
	const sources = new Map<string, Set<string>>()
	for (const { ref, withheldReason } of resolvedWithLabel(inventory, itemRefs)) {
		if (ref.attackAdvantage && withheldReason === undefined) sources.set(ref.attackAdvantage, (sources.get(ref.attackAdvantage) ?? new Set()).add(ref.name.replace(/ \([^)]*\)$/, '')))
	}
	return [...sources].map(([against, names]) => `Advantage against ${against} (${[...names].join(', ')})`)
}

/** D526: the items that hamper attackers, for the Armour Class drawer (`target` "you") and the DM's fight ("this NPC"). Same gates as the save lines. */
export function itemAttackersDisadvantageLines(inventory: readonly CharacterInventoryItem[], itemRefs: readonly ItemRef[], target: string): string[] {
	const lines = resolvedWithLabel(inventory, itemRefs).flatMap(({ item, ref, withheldReason }) => {
		if (!ref.attackersDisadvantage || withheldReason !== undefined || isPutAway(item, ref)) return []
		const { rolls, limit } = ref.attackersDisadvantage
		return [`Disadvantage on ${rolls} against ${target} (${ref.name.replace(/ \([^)]*\)$/, '')})${limit ? `, ${limit}` : ''}`]
	})
	return [...new Set(lines)]
}

/** "Advantage on saving throws against Charmed, Frightened (Ring of X)" — one line per item, applied grants only. Text only, no roll changes. */
export function conditionAdvantageLines(grants: readonly ItemConditionGrant[]): string[] {
	const bySource = new Map<string, Set<string>>()
	for (const grant of grants) {
		if (grant.kind !== 'advantage' || grant.withheldReason !== undefined) continue
		bySource.set(grant.sourceName, (bySource.get(grant.sourceName) ?? new Set()).add(grant.condition))
	}
	return [...bySource].map(([source, conditions]) => `Advantage on saving throws against ${CUSTOM_CONDITION_NAMES.filter((name) => conditions.has(name)).join(', ')} (${source})`)
}

/** The applied grants of one kind collapsed to one entry per condition, alphabetical, naming every item that grants it. */
export function conditionsGranted(grants: readonly ItemConditionGrant[], kind: ItemConditionGrant['kind']): { condition: string; sources: string[] }[] {
	const byCondition = new Map<string, string[]>()
	for (const grant of grants) {
		if (grant.kind !== kind || grant.withheldReason !== undefined || grant.onlyWhile !== undefined) continue
		const sources = byCondition.get(grant.condition) ?? []
		if (!sources.includes(grant.sourceName)) sources.push(grant.sourceName)
		byCondition.set(grant.condition, sources)
	}
	return CUSTOM_CONDITION_NAMES.flatMap((condition) => (byCondition.has(condition) ? [{ condition, sources: byCondition.get(condition) ?? [] }] : []))
}
