/*
 * The item effects that are neither a flat bonus nor a damage response
 * (build order step 7, slice e2b; R14a2 added the movement modes and the other
 * senses): a walking speed adjustment and a darkvision
 * grant. Both land in the module that already owns the value — computeSpeed's
 * `adjustments` parameter and computeDarkvision's granted-senses parameter —
 * so nothing here computes anything; it only resolves rows.
 *
 * No fetch of its own: itemRefs is already loaded for the inventory section,
 * exactly as itemFlatBonusData.ts and damageResponseData.ts work.
 *
 * THE GATE IS ATTUNEMENT, and nothing else, which is slice h's rule unchanged:
 * an item that requires attunement contributes only while attuned, and shows as
 * a considered candidate with the reason when it does not (D76). There is no
 * "worn" concept for a cloak or a pair of boots in this app.
 *
 * A row that does not resolve is deliberately NOT announced here. Slice h
 * already names an attuned unreadable row on all six of its values, and
 * repeating it on speed and darkvision would say the same thing about the same
 * row twice (docs/REPORT.md).
 */

import { isAttuned } from '../calculation/attunement'
import { magicItemLabel } from '../calculation/magicBonus'
import type { GrantedDarkvision, GrantedSpeedMode, SpeedMinimum } from '../calculation/speciesTraits'
import type { GrantedSense } from './grantedSenses'
import type { Contribution } from '../calculation/types'
import { buildInventoryResolver, repeatCopyDetector, type ItemRef } from '../inventory/inventoryData'
import type { CharacterInventoryItem } from '../storage/character'

const NOT_ATTUNED = 'requires attunement and you are not attuned to it'
const SECOND_COPY = 'another copy of this item already counts'

function signed(amount: number): string {
	return amount >= 0 ? `+${amount}` : `-${Math.abs(amount)}`
}

/** One resolved row, with the name the rest of the sheet calls it by and whether attunement is holding its effect back. */
function* effectRows(
	inventory: readonly CharacterInventoryItem[],
	itemRefs: readonly ItemRef[],
): Generator<{ item: CharacterInventoryItem; ref: ItemRef; label: string; withheld: boolean }> {
	const resolve = buildInventoryResolver(itemRefs)
	for (const item of inventory) {
		const { ref } = resolve(item)
		if (!ref) continue
		yield { item, ref, label: magicItemLabel(ref.name, item.magicBonus ?? 0), withheld: ref.requiresAttunement === true && !isAttuned(item) }
	}
}

/**
 * The speed contributions the carried items make, in the shape computeSpeed's
 * `adjustments` parameter already takes — the same parameter the heavy-armour
 * Strength penalty arrives through (slice b). Quantity is ignored: a second
 * pair of boots in the pack is not a second ten feet.
 */
export function buildItemSpeedAdjustments(inventory: readonly CharacterInventoryItem[], itemRefs: readonly ItemRef[]): Contribution[] {
	const contributions: Contribution[] = []
	const isRepeatCopy = repeatCopyDetector()
	for (const { item, ref, label, withheld } of effectRows(inventory, itemRefs)) {
		if (ref.speedBonus === undefined || ref.speedBonus === 0) continue
		// D457: two rows of one item, a split stack for example, are still one bonus.
		const reason = withheld ? NOT_ATTUNED : isRepeatCopy(item) ? SECOND_COPY : null
		contributions.push(
			reason
				? { source: label, amount: 0, note: `considered (${signed(ref.speedBonus)} ft.) — not applied: ${reason}` }
				: { source: label, amount: ref.speedBonus },
		)
	}
	return contributions
}

/** D481: the walking speeds carried items do not let the character drop below. */
export function buildItemSpeedMinimums(inventory: readonly CharacterInventoryItem[], itemRefs: readonly ItemRef[]): SpeedMinimum[] {
	return [...effectRows(inventory, itemRefs)].flatMap(({ ref, label, withheld }) => (ref.minimumSpeed === undefined ? [] : [{ range: ref.minimumSpeed, name: label, ...(withheld ? { withheldReason: NOT_ATTUNED } : {}) }]))
}

/** D481: heavy armour's Speed penalty, turned into a note when a carried item (Boots of Striding and Springing) cancels it. */
export function armourPenaltyAfterItems(penalty: Contribution[], inventory: readonly CharacterInventoryItem[], itemRefs: readonly ItemRef[]): Contribution[] {
	const row = [...effectRows(inventory, itemRefs)].find(({ ref, withheld }) => ref.ignoresArmourSpeedPenalty === true && !withheld)
	return row ? penalty.map(({ source, amount }) => ({ source, amount: 0, note: `considered (${amount} ft.) — not applied: ${row.label}` })) : penalty
}

/** R14a2: the fixed fly / swim / climb speeds carried items grant, for computeSpeed's fourth parameter. */
export function buildItemSpeedModeGrants(inventory: readonly CharacterInventoryItem[], itemRefs: readonly ItemRef[]): GrantedSpeedMode[] {
	const grants: GrantedSpeedMode[] = []
	for (const { ref, label, withheld } of effectRows(inventory, itemRefs)) {
		for (const [mode, range] of [['fly', ref.flySpeed], ['swim', ref.swimSpeed], ['climb', ref.climbSpeed]] as const) {
			if (range === undefined || range <= 0) continue
			grants.push({ mode, range, name: label, ...(withheld ? { withheldReason: NOT_ATTUNED } : {}) })
		}
		for (const mode of ref.speedEqualToWalk ?? []) grants.push({ mode, range: 'walk', name: label, ...(withheld ? { withheldReason: NOT_ATTUNED } : {}) })
	}
	return grants
}

/**
 * R14a2: blindsight, tremorsense and truesight from carried items, in the shape
 * the Granted senses list already merges (largest range wins, every origin named).
 * Darkvision is not here: it reconciles with the species value instead.
 */
export function buildItemSenseGrants(inventory: readonly CharacterInventoryItem[], itemRefs: readonly ItemRef[]): GrantedSense[] {
	const grants: GrantedSense[] = []
	for (const { ref, label, withheld } of effectRows(inventory, itemRefs)) {
		for (const [senseType, range] of [['blindsight', ref.blindsight], ['tremorsense', ref.tremorsense], ['truesight', ref.truesight]] as const) {
			if (range === undefined || range <= 0) continue
			grants.push({ senseType, range, origin: 'item', name: label, ...(withheld ? { withheldReason: NOT_ATTUNED } : {}) })
		}
	}
	return grants
}

/**
 * The darkvision the carried items grant, as the senses path's own grant shape.
 * Darkvision does not stack — computeDarkvision takes the largest and lists
 * every other candidate — so an item's range is offered, not added.
 */
export function buildItemDarkvisionGrants(inventory: readonly CharacterInventoryItem[], itemRefs: readonly ItemRef[]): GrantedDarkvision[] {
	const grants: GrantedDarkvision[] = []
	for (const { ref, label, withheld } of effectRows(inventory, itemRefs)) {
		if (ref.darkvision === undefined || ref.darkvision <= 0) continue
		grants.push({ range: ref.darkvision, origin: 'item', name: label, ...(ref.darkvisionAdditive ? { additive: true as const } : {}), ...(withheld ? { withheldReason: NOT_ATTUNED } : {}) })
	}
	return grants
}
