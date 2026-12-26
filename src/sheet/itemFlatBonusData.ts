/*
 * The inventory rows resolved into the grants
 * src/calculation/itemFlatBonuses.ts consumes (build order step 7, slice h).
 * The arithmetic and the breakdown wording stay there and stay pure (D38);
 * this file only reads item data.
 *
 * No fetch of its own: itemRefs is already loaded for the inventory section,
 * exactly as buildItemGrants (damageResponseData.ts) works.
 */

import { isAttuned } from '../calculation/attunement'
import { BROAD_FLAT_BONUS_TARGETS, flatBonusContributions, type FlatBonusTarget, type ItemFlatBonusGrant } from '../calculation/itemFlatBonuses'
import { magicItemLabel } from '../calculation/magicBonus'
import type { Contribution } from '../calculation/types'
import { BRACERS_OF_ARCHERY, type UnarmedItemBonus } from '../calculation/weaponAttacks'
import { buildInventoryResolver, armourCategoryOf, customBonusKey, equipSlotOf, isFamiliarBonusTarget, isShield, repeatCopyDetector, wornAcBonusOf, type ItemRef } from '../inventory/inventoryData'
import type { CharacterInventoryItem } from '../storage/character'

/** Which items.json field feeds which value. `bonusAc` is read through wornAcBonusOf so an armour's or shield's own bonus is not counted twice (slice e already applies it). */
const FIELD_TARGETS: readonly { read: (ref: ItemRef) => number | null; target: FlatBonusTarget; condition?: 'armourClass' | 'savingThrow' }[] = [
	{ read: wornAcBonusOf, target: 'armourClass', condition: 'armourClass' },
	{ read: (ref) => ref.bonusSavingThrow ?? null, target: 'savingThrow', condition: 'savingThrow' },
	{ read: (ref) => ref.bonusSpellAttack ?? null, target: 'spellAttack' },
	{ read: (ref) => ref.bonusSpellSaveDc ?? null, target: 'spellSaveDc' },
	{ read: (ref) => ref.bonusAbilityCheck ?? null, target: 'abilityCheck' },
	{ read: (ref) => ref.bonusProficiencyBonus ?? null, target: 'proficiencyBonus' },
]

const NOT_ATTUNED = 'requires attunement and you are not attuned to it'
const SECOND_COPY = 'another copy of this item already counts'

/** D478, XDMG: "+2 bonus to Armor Class if you are wearing no armor and using no Shield"; the condition is prose only and no other item has it. */
export const BRACERS_OF_DEFENSE = 'Bracers of Defense'

function wornArmourOrShield(inventory: readonly CharacterInventoryItem[], resolve: ReturnType<typeof buildInventoryResolver>): string | null {
	for (const item of inventory) {
		const { ref } = resolve(item)
		if (!ref || !item.equipped) continue
		if (((armourCategoryOf(ref) !== null || ref.customKind === 'armour') && item.equipped === 'worn') || isShield(ref) || ref.customKind === 'shield') return magicItemLabel(ref.name, item.magicBonus ?? 0)
	}
	return null
}

/* D403: each item's text limits its bonus to one class's spells ("spell attack rolls and saving throw DCs of your warlock spells"), D70-style table by exact name. */
const ALL_PURPOSE_TOOL = ['Artificer']
const ARCANE_GRIMOIRE = ['Wizard']
const BLOODWELL_VIAL = ['Sorcerer']
const MOON_SICKLE = ['Druid', 'Ranger']
const BARD = ['Bard']
const ROD_OF_THE_PACT_KEEPER = ['Warlock']
export const CLASS_LIMITED_SPELL_BONUS: Readonly<Record<string, readonly string[]>> = {
	'+1 All-Purpose Tool': ALL_PURPOSE_TOOL,
	'+2 All-Purpose Tool': ALL_PURPOSE_TOOL,
	'+3 All-Purpose Tool': ALL_PURPOSE_TOOL,
	'+1 Arcane Grimoire': ARCANE_GRIMOIRE,
	'+2 Arcane Grimoire': ARCANE_GRIMOIRE,
	'+3 Arcane Grimoire': ARCANE_GRIMOIRE,
	'+1 Bloodwell Vial': BLOODWELL_VIAL,
	'+2 Bloodwell Vial': BLOODWELL_VIAL,
	'+3 Bloodwell Vial': BLOODWELL_VIAL,
	'+1 Moon Sickle': MOON_SICKLE,
	'+2 Moon Sickle': MOON_SICKLE,
	'+3 Moon Sickle': MOON_SICKLE,
	"+1 Rhythm-Maker's Drum": BARD,
	"+2 Rhythm-Maker's Drum": BARD,
	"+3 Rhythm-Maker's Drum": BARD,
	"Reveler's Concertina": BARD,
	'+1 Rod of the Pact Keeper': ROD_OF_THE_PACT_KEEPER,
	'+2 Rod of the Pact Keeper': ROD_OF_THE_PACT_KEEPER,
	'+3 Rod of the Pact Keeper': ROD_OF_THE_PACT_KEEPER,
}

/**
 * Every worn item's flat bonuses. Quantity is ignored on purpose — a second
 * Cloak of Protection in the pack is not a second +1.
 *
 * D43: a row that does not resolve — absent from items.json, or a custom
 * definition too broken to read (slice e2a) — is announced only when it is ATTUNED. An
 * unattuned row would contribute nothing even if it did resolve, so naming it
 * on every value would be noise rather than a warning; an attuned one is a
 * deliberate act by the player whose effect the app genuinely cannot see, and
 * since the missing entry could have carried any bonus it is named on every
 * broad target (a single save or skill already shows the all-saves/all-checks line).
 */
export function buildBracersOfArcheryBonus(inventory: readonly CharacterInventoryItem[], itemRefs: readonly ItemRef[]): Contribution[] {
	const resolve = buildInventoryResolver(itemRefs)
	for (const item of inventory) {
		const { ref } = resolve(item)
		if (ref?.name === BRACERS_OF_ARCHERY && ref.bonusWeaponDamage && isAttuned(item)) return [{ source: BRACERS_OF_ARCHERY, amount: ref.bonusWeaponDamage }]
	}
	return []
}

/** D482: the Wraps of Unarmed Power and the Eldritch Claw Tattoo, for the Unarmed Strike's attack and damage rolls. */
export function buildUnarmedItemBonus(inventory: readonly CharacterInventoryItem[], itemRefs: readonly ItemRef[]): UnarmedItemBonus {
	const resolve = buildInventoryResolver(itemRefs)
	const isRepeatCopy = repeatCopyDetector()
	const bonus: UnarmedItemBonus = { contributions: [], notes: [] }
	for (const item of inventory) {
		const { ref } = resolve(item)
		if (!ref?.unarmedBonus) continue
		const withheld = ref.requiresAttunement === true && !isAttuned(item) ? NOT_ATTUNED : isRepeatCopy(item) ? SECOND_COPY : null
		if (withheld) bonus.contributions.push({ source: ref.name, amount: 0, note: `considered (+${ref.unarmedBonus}) — not applied: ${withheld}` })
		else {
			bonus.contributions.push({ source: ref.name, amount: ref.unarmedBonus })
			if (ref.unarmedNote) bonus.notes.push(ref.unarmedNote)
		}
	}
	return bonus
}

/** D483: what still raises a saving throw at 0 Hit Points. Unconscious drops whatever is held, so a staff or a shield is out. */
export function buildDeathSaveBonuses(inventory: readonly CharacterInventoryItem[], itemRefs: readonly ItemRef[]): Contribution[] {
	const resolve = buildInventoryResolver(itemRefs)
	const worn = inventory.filter((item) => {
		const { ref } = resolve(item)
		return !ref || equipSlotOf(ref) !== 'held'
	})
	return flatBonusContributions('savingThrow', buildItemFlatBonusGrants(worn, itemRefs))
}

export function buildItemFlatBonusGrants(inventory: readonly CharacterInventoryItem[], itemRefs: readonly ItemRef[]): ItemFlatBonusGrant[] {
	const resolve = buildInventoryResolver(itemRefs)
	const grants: ItemFlatBonusGrant[] = []
	const isRepeatCopy = repeatCopyDetector()
	const protection = wornArmourOrShield(inventory, resolve)

	for (const item of inventory) {
		const { ref, problem } = resolve(item)
		if (!ref) {
			if (!isAttuned(item)) continue
			const name = magicItemLabel(item.name, item.magicBonus ?? 0)
			const reason =
				problem?.kind === 'malformed-custom'
					? 'attuned but its custom definition cannot be read'
					: `attuned but not found in the item data (${item.source})`
			for (const target of BROAD_FLAT_BONUS_TARGETS) {
				grants.push({
					sourceName: name,
					target,
					amount: 0,
					unresolvedReason: `${reason} — any flat bonus it grants is not counted`,
				})
			}
			continue
		}

		const label = magicItemLabel(ref.name, item.magicBonus ?? 0)
		const withheld = ref.requiresAttunement === true && !isAttuned(item) ? NOT_ATTUNED : isRepeatCopy(item) ? SECOND_COPY : ref.name === BRACERS_OF_DEFENSE && protection !== null ? `not available while using ${protection}` : null
		const onlyForClasses = CLASS_LIMITED_SPELL_BONUS[ref.name]
		for (const { read, target, condition } of FIELD_TARGETS) {
			const amount = read(ref)
			if (amount === null || amount === 0) continue
			const limited = onlyForClasses && (target === 'spellAttack' || target === 'spellSaveDc') ? { onlyForClasses } : {}
			const reason = withheld ?? (condition && ref.bonusConditions?.[condition])
			grants.push({ sourceName: label, target, amount, ...(reason ? { withheldReason: reason } : {}), ...limited })
		}
		for (const { target, note } of ref.itemNotes ?? []) {
			const reason = withheld ?? (isShield(ref) && item.equipped !== 'held' ? 'you are not holding it' : null)
			grants.push({ sourceName: label, target, amount: 0, note, ...(reason ? { withheldReason: reason } : {}) })
		}
		/* R14a1: customItemRef keeps only the targets items.json has no field for here; the key's spelling is FlatBonusTarget's, apart from the unqualified ones. */
		for (const bonus of ref.customBonuses ?? []) {
			if (isFamiliarBonusTarget(bonus.target)) continue // R14d: reaches the familiar, not the character (familiarItemBonuses.ts)
			grants.push({
				sourceName: label,
				target: customBonusKey(bonus) as FlatBonusTarget,
				amount: bonus.amount,
				...(bonus.target === 'maxHitPoints' && bonus.perLevel === true ? { perLevel: true as const } : {}),
				...(withheld ? { withheldReason: withheld } : {}),
			})
		}
	}
	return grants
}
