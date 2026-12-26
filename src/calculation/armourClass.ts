/*
 * Armour Class (build order step 7, slice b). A NEW file in this folder per
 * D47 — nothing from step 4 is rewritten to make room for it.
 *
 * Pure (D38): the equipped items are resolved against items.json by the
 * caller and handed in, and so is the list of alternative formulas the
 * character is eligible for (src/sheet/armourClassData.ts works those out).
 *
 * Two things the data does NOT say, so they are written here as rules:
 *  - the Dexterity cap per armour category (light uncapped, medium +2, heavy
 *    none). DATA.md, "Armour AC — the data won't tell you": there is no
 *    cap field, only the LA/MA/HA type code.
 *  - which formulas a Shield may be combined with. Each feature's own text
 *    says so (Barbarian "You can use a Shield and still gain this benefit",
 *    Monk "aren't wearing armor or wielding a Shield").
 */

import type { Ability } from '../abilities/abilityScores'
import type { Character } from '../storage/character'
import { ABILITY_ABBREVIATIONS } from './abilityAbbreviations'
import { computeAbilityScore } from './abilityScores'
import { characterFeats, type FeatEffectEntry } from './featEffects'
import { hasSubclass } from './featureGrants'
import { hasFightingStyle } from './fightingStyles'
import type { ItemAbilityGrant } from './itemAbilityScores'
import type { MagicBonus } from './magicBonus'
import { armourClassBonusOf, type NaturalArmour, naturalArmourOf } from './speciesNatural'
import { type Calculated, type Contribution, known, unknown } from './types'

export type ArmourCategory = 'light' | 'medium' | 'heavy'

/** The Dex cap is a PHB rule, not a data field (DATA.md, "Armour AC"). Infinity = uncapped, null = no Dexterity bonus at all. */
const DEX_CAP_BY_CATEGORY: Record<ArmourCategory, number | null> = { light: Infinity, medium: 2, heavy: null }

const CATEGORY_LABELS: Record<ArmourCategory, string> = { light: 'light armour', medium: 'medium armour', heavy: 'heavy armour' }

/** One equipped suit of armour, already resolved against items.json by the caller. */
export interface EquippedArmour {
	/** The suit as it is displayed — the magic bonus is part of the name ("Chain Mail +1"), computed once in magicBonus.ts. */
	name: string
	category: ArmourCategory
	/** The suit's base AC (items.json `ac`). The magic bonus is NOT in it — Dragon Scale Mail is `ac: 14` plus a separate `bonusAc` (slice e's survey). */
	ac: number
	/** items.json `strength`, parsed from its string form; null when the suit has no requirement. */
	strengthRequirement: number | null
	stealthDisadvantage: boolean
	/** The magic bonus, already reconciled against the player's own setting and attunement (slice e). Its own line in the breakdown, never folded into `ac`. */
	magicBonus: MagicBonus
}

/** An equipped shield. DATA.md: a shield's items.json `ac` is the BONUS it adds (always 2), never a finished Armour Class. */
export interface EquippedShield {
	name: string
	acBonus: number
	/** As EquippedArmour.magicBonus — an Arrow-Catching Shield's +2 is separate from the 2 every shield gives. */
	magicBonus: MagicBonus
}

/** What the character has in use, plus what could not be resolved or is owned but not worn. */
export interface EquippedGear {
	armour: EquippedArmour | null
	shield: EquippedShield | null
	/** D482: base Armour Classes items set while no armour is worn (Robe of the Archmagi, Barrier Tattoo). */
	itemBases?: { name: string; base: number; dexCap: number | null; withheldReason?: string }[]
	/** Equipped items whose (name, source) matched nothing in items.json (D43). */
	unresolved: { name: string; source: string }[]
	/** Names of armour the character owns but is not wearing — so a low AC has a stated reason rather than looking like a bug. */
	carriedArmourNotWorn: string[]
	/**
	 * Worn armour or a held shield that resolved fine but declares no Armour
	 * Class — a custom item whose player has not filled that field in yet (slice
	 * e2b). Without this the section reads "no armour equipped" while a suit is
	 * plainly on the character, which is literally true and reads as a bug: the
	 * item is named and the missing field stated instead (same principle as D43).
	 */
	incompleteArmour: { name: string; reason: string; kind: 'armour' | 'shield' }[]
	/** D494: the armour categories (and 'shield') the character has training with; absent = not known, so nothing is withheld. */
	training?: readonly string[]
}

export type AcFormulaKey = 'barbarian-unarmored-defense' | 'monk-unarmored-defense' | 'draconic-resilience' | 'dance-unarmored-defense' | 'genies-splendor' | 'dragon-hide' | 'mage-armor'

interface AcFormula {
	label: string
	base: number
	abilities: Ability[]
	/** The feature's own text decides this; see the module comment. */
	shieldAllowed: boolean
	/**
	 * Set when the app can see the character HAS the effect but not that it is
	 * ACTIVE. Such a formula is listed in the breakdown as considered and never
	 * wins — Daniel's decision this session for Mage Armor: a prepared spell is
	 * not a cast one, and casting is play tracking (build order step 9).
	 */
	notAppliedReason?: string
}

export const AC_FORMULAS: Record<AcFormulaKey, AcFormula> = {
	'barbarian-unarmored-defense': {
		label: 'Unarmored Defense (Barbarian)',
		base: 10,
		abilities: ['dexterity', 'constitution'],
		shieldAllowed: true,
	},
	'monk-unarmored-defense': {
		label: 'Unarmored Defense (Monk)',
		base: 10,
		abilities: ['dexterity', 'wisdom'],
		shieldAllowed: false,
	},
	'draconic-resilience': {
		label: 'Draconic Resilience',
		base: 10,
		abilities: ['dexterity', 'charisma'],
		shieldAllowed: true,
	},
	'dance-unarmored-defense': {
		label: 'Unarmored Defense (College of Dance)',
		base: 10,
		abilities: ['dexterity', 'charisma'],
		shieldAllowed: false,
	},
	'genies-splendor': {
		label: "Genie's Splendor",
		base: 10,
		abilities: ['dexterity', 'charisma'],
		shieldAllowed: true,
	},
	// XGE feat: "you can calculate your AC as 13 + your Dexterity modifier. You can use a shield and still gain this benefit."
	'dragon-hide': {
		label: 'Dragon Hide',
		base: 13,
		abilities: ['dexterity'],
		shieldAllowed: true,
	},
	'mage-armor': {
		label: 'Mage Armor',
		base: 13,
		abilities: ['dexterity'],
		shieldAllowed: true,
		notAppliedReason: 'only while the spell is cast, which this app does not track yet',
	},
}

export interface ArmourClassValue {
	value: number
	/**
	 * Non-empty when an equipped item could not be found in the item data
	 * (D43). The number is still computed from everything that did resolve —
	 * the caller must show that it is incomplete and which item is missing.
	 */
	incomplete: string[]
	/** Equipped armour that imposes disadvantage on Stealth checks. Displayed only; nothing computes with it. */
	stealthDisadvantage: string[]
	/** One sentence per worn item that declares no Armour Class — see EquippedGear.incompleteArmour. */
	armourNotSet: string[]
	/** D494: one sentence per worn suit or held shield the character has no training with. */
	untrained: string[]
}

/** One way of arriving at an Armour Class, before the shield is added. */
interface Candidate {
	label: string
	total: number
	/** The rows that make this candidate's own total, used only if it wins. */
	rows: Contribution[]
	/** How the candidate reads in a losing row: "10 + Dex + Con = 15". */
	formula: string
	notAppliedReason?: string
}

function naturalArmourCandidate(natural: NaturalArmour, dexterity: number): Candidate {
	const rows: Contribution[] = [{ source: natural.label, amount: natural.base, note: natural.note }]
	if (natural.addsDexterity) rows.push({ source: 'dexterity modifier', amount: dexterity })
	const total = rows.reduce((sum, row) => sum + row.amount, 0)
	return { label: natural.label, total, rows, formula: natural.addsDexterity ? `${natural.base} + Dex = ${total}` : `${natural.base} = ${total}` }
}

function abilityAbbreviation(ability: Ability): string {
	const code = ABILITY_ABBREVIATIONS[ability]
	return code.charAt(0).toUpperCase() + code.slice(1)
}

function armourCandidate(armour: EquippedArmour, dexterity: number, mediumArmorMaster: boolean): Candidate {
	// XPHB Medium Armor Master: "you can add 3, rather than 2 to your AC if you have a Dexterity score of 16 or higher."
	const raisedCap = mediumArmorMaster && armour.category === 'medium' && dexterity >= 3
	const cap = raisedCap ? 3 : DEX_CAP_BY_CATEGORY[armour.category]
	const rows: Contribution[] = [{ source: `${armour.name} (${CATEGORY_LABELS[armour.category]})`, amount: armour.ac }]

	if (cap === null) {
		rows.push({ source: 'dexterity modifier', amount: 0, note: `${CATEGORY_LABELS[armour.category]} allows no Dexterity bonus` })
	} else if (dexterity > cap) {
		rows.push({ source: 'dexterity modifier', amount: cap, note: `capped at +${cap} by ${CATEGORY_LABELS[armour.category]}${raisedCap ? ' with Medium Armor Master' : ''}` })
	} else {
		rows.push({ source: 'dexterity modifier', amount: dexterity, ...(raisedCap ? { note: 'up to +3 with Medium Armor Master' } : {}) })
	}
	// Slice e: the magic bonus is its own named line, never added into the suit's base AC.
	rows.push(...armour.magicBonus.contributions)

	const total = rows.reduce((sum, row) => sum + row.amount, 0)
	const magic = armour.magicBonus.applied === 0 ? '' : ` + ${armour.magicBonus.applied}`
	return { label: armour.name, total, rows, formula: `${armour.ac} + Dex${magic} = ${total}` }
}

/** "Bone Plate is equipped, but its Armour Class is not set" — the one wording, used by the breakdown note and by the section's own line. */
export function describeIncompleteArmour(entry: { name: string; reason: string }): string {
	return `${entry.name} is equipped, but ${entry.reason}`
}

function unarmouredCandidate(dexterity: number, carriedArmourNotWorn: string[], incompleteArmour: EquippedGear['incompleteArmour']): Candidate {
	/*
	 * A worn suit that contributes nothing is NOT "no armour equipped": it is an
	 * unfinished custom item, and saying so is the difference between a number a
	 * player can fix and one that reads as a bug (slice e2b).
	 */
	const note =
		incompleteArmour.length > 0
			? incompleteArmour.map(describeIncompleteArmour).join('; ')
			: carriedArmourNotWorn.length > 0
				? `no armour equipped — ${carriedArmourNotWorn.join(', ')} ${carriedArmourNotWorn.length === 1 ? 'is' : 'are'} carried but not worn`
				: 'no armour equipped'
	return {
		label: 'unarmoured',
		total: 10 + dexterity,
		rows: [
			{ source: 'armour', amount: 0, note },
			{ source: 'unarmoured base', amount: 10 },
			{ source: 'dexterity modifier', amount: dexterity },
		],
		formula: `10 + Dex = ${10 + dexterity}`,
	}
}

function formulaCandidate(key: AcFormulaKey, modifiers: Record<Ability, number>): Candidate {
	const formula = AC_FORMULAS[key]
	const rows: Contribution[] = [
		{ source: `${formula.label} base`, amount: formula.base },
		...formula.abilities.map((ability) => ({ source: `${ability} modifier`, amount: modifiers[ability] })),
	]
	const total = rows.reduce((sum, row) => sum + row.amount, 0)
	return {
		label: formula.label,
		total,
		rows,
		formula: `${formula.base} + ${formula.abilities.map(abilityAbbreviation).join(' + ')} = ${total}`,
		...(formula.notAppliedReason ? { notAppliedReason: formula.notAppliedReason } : {}),
	}
}

/**
 * The alternative formulas do NOT stack: a character eligible for more than
 * one uses the single best result. Every candidate the character was eligible
 * for still appears in the breakdown — the winner with its real rows, each
 * loser as a zero-amount note saying what it would have given and why it did
 * not apply (D60's mechanism, the same way darkvision reconciles its sources).
 */
export function computeArmourClass(
	character: Character,
	gear: EquippedGear,
	formulaKeys: AcFormulaKey[] = [],
	feats: FeatEffectEntry[] = [],
	/** Slice h: `bonusAc` from a worn magic item (Cloak of Protection, Ring of Protection). It adds to whichever candidate won, an Unarmored Defense included — not to the armour. */
	wornItemBonuses: Contribution[] = [],
	itemAbilityGrants: readonly ItemAbilityGrant[] = [],
): Calculated<ArmourClassValue> {
	const abilities: Ability[] = ['dexterity', 'constitution', 'wisdom', 'charisma']
	const modifiers = {} as Record<Ability, number>
	for (const ability of abilities) {
		const result = computeAbilityScore(ability, character, feats, itemAbilityGrants)
		if (result.status === 'unknown') return unknown(result.reason)
		modifiers[ability] = result.value.modifier
	}

	const hasFeat = (name: string): boolean => characterFeats(character, feats).some((feat) => feat.name === name)
	const candidates: Candidate[] = [
		gear.armour ? armourCandidate(gear.armour, modifiers.dexterity, hasFeat('Medium Armor Master')) : unarmouredCandidate(modifiers.dexterity, gear.carriedArmourNotWorn, gear.incompleteArmour),
	]
	// Every alternative formula in the data requires that no armour be worn; a Shield is ruled out by some of them only.
	// An ineligible formula is still listed, so a Barbarian in chain mail can see why Unarmored Defense did not apply.
	// D449: a worn custom suit or shield with no numbers yet is still worn armour or a wielded shield.
	const wornArmourName = gear.armour?.name ?? gear.incompleteArmour.find((entry) => entry.kind === 'armour')?.name
	const shieldName = gear.shield?.name ?? gear.incompleteArmour.find((entry) => entry.kind === 'shield')?.name
	for (const key of [...formulaKeys, ...(hasFeat('Dragon Hide') ? (['dragon-hide'] as const) : [])]) {
		const candidate = formulaCandidate(key, modifiers)
		if (wornArmourName) candidate.notAppliedReason = `not available while wearing ${wornArmourName}`
		else if (shieldName && !AC_FORMULAS[key].shieldAllowed) candidate.notAppliedReason = `not available while wielding ${shieldName}`
		candidates.push(candidate)
	}

	for (const item of gear.itemBases ?? []) {
		const dexterity = item.dexCap === null ? 0 : Math.min(item.dexCap, modifiers.dexterity)
		const total = item.base + dexterity
		const reason = item.withheldReason ?? (wornArmourName ? `not available while wearing ${wornArmourName}` : undefined)
		candidates.push({
			label: item.name,
			total,
			rows: [
				{ source: `${item.name} base`, amount: item.base },
				...(item.dexCap === null ? [] : [{ source: 'dexterity modifier', amount: dexterity, ...(modifiers.dexterity > dexterity ? { note: `capped at +${item.dexCap} by ${item.name}` } : {}) }]),
			],
			formula: item.dexCap === null ? `${item.base}` : `${item.base} + Dex = ${total}`,
			...(reason ? { notAppliedReason: reason } : {}),
		})
	}

	// D357: natural armour competes with worn armour and the formulas; the best one wins.
	const natural = naturalArmourOf(character.species)
	if (natural) candidates.push(naturalArmourCandidate(natural, modifiers.dexterity))

	const applicable = candidates.filter((candidate) => candidate.notAppliedReason === undefined)
	let winner = applicable[0]
	for (const candidate of applicable) if (candidate.total > winner.total) winner = candidate

	const breakdown: Contribution[] = []
	for (const item of gear.unresolved) {
		// D43: an equipped item the item data does not know must not vanish from the calculation without saying so.
		breakdown.push({ source: `${item.name} (${item.source})`, amount: 0, note: 'equipped but not found in the item data — this Armour Class is incomplete' })
	}
	breakdown.push(...winner.rows)
	for (const candidate of candidates) {
		if (candidate === winner) continue
		const reason = candidate.notAppliedReason ?? `${winner.label} gives ${winner.total}`
		breakdown.push({ source: candidate.label, amount: 0, note: `considered (${candidate.formula}) — not applied: ${reason}` })
	}
	const untrained: string[] = []
	if (gear.armour && gear.training && !gear.training.includes(gear.armour.category)) {
		untrained.push(`No training with ${CATEGORY_LABELS[gear.armour.category]} (${gear.armour.name}): Disadvantage on every D20 Test that involves Strength or Dexterity, and you can't cast spells`)
	}
	if (gear.shield && gear.training && !gear.training.includes('shield')) {
		// XPHB Armor Training: "If you use a Shield and lack training with it, you don't gain its AC bonus."
		const withheld = gear.shield.acBonus + gear.shield.magicBonus.applied
		breakdown.push({ source: gear.shield.name, amount: 0, note: `considered (+${withheld}) — not applied: no training with Shields` })
		untrained.push(`No training with Shields: ${gear.shield.name} gives no Armour Class bonus`)
	} else if (gear.shield) {
		breakdown.push({ source: gear.shield.name, amount: gear.shield.acBonus })
		breakdown.push(...gear.shield.magicBonus.contributions)
	}
	// XPHB Defense: "While you're wearing Light, Medium, or Heavy armor, you gain a +1 bonus to Armor Class."
	if (natural?.forbidsArmour && gear.armour) {
		breakdown.push({ source: `${gear.armour.name} worn`, amount: 0, note: `warning: by the rules a ${character.species?.name} cannot wear armor` })
	}
	// D359: it follows the suit being worn, not the winning candidate - natural armour can win over a suit that is still worn.
	if (wornArmourName && hasFightingStyle(character, feats, 'Defense')) breakdown.push({ source: 'Defense (Fighting Style)', amount: 1 })
	// XGE Forge Domain 6: "While wearing heavy armor, you gain a +1 bonus to AC."
	if (gear.armour?.category === 'heavy' && hasSubclass(character, 'Cleric', 'Forge Domain', 6)) breakdown.push({ source: 'Soul of the Forge', amount: 1 })
	const speciesBonus = armourClassBonusOf(character.species)
	if (speciesBonus) breakdown.push(speciesBonus)
	breakdown.push(...wornItemBonuses)

	const value = breakdown.reduce((sum, row) => sum + row.amount, 0)
	return known(
		{
			value,
			incomplete: gear.unresolved.map((item) => `${item.name} (${item.source})`),
			// Steel Hawk 7, Steel Grace: "wearing armor doesn't impose disadvantage on your Dexterity (Stealth) checks."
			stealthDisadvantage: gear.armour?.stealthDisadvantage && !hasSubclass(character, 'Fighter', 'Steel Hawk', 7) ? [gear.armour.name] : [],
			armourNotSet: gear.incompleteArmour.map(describeIncompleteArmour),
			untrained,
		},
		breakdown,
	)
}

/**
 * Heavy armour worn without the Strength score it calls for costs 10 feet of
 * speed (PHB 2024). Returned as speed contributions rather than applied here,
 * so the reduction shows up in the breakdown of the number it actually
 * changes — computeSpeed's (speciesTraits.ts).
 */
export function armourSpeedPenalty(
	character: Character,
	armour: EquippedArmour | null,
	feats: FeatEffectEntry[] = [],
	itemAbilityGrants: readonly ItemAbilityGrant[] = [],
): Contribution[] {
	if (!armour || armour.category !== 'heavy' || armour.strengthRequirement === null) return []

	const strength = computeAbilityScore('strength', character, feats, itemAbilityGrants)
	if (strength.status === 'unknown') return []
	if (strength.value.score >= armour.strengthRequirement) return []

	return [
		{
			source: `${armour.name} (Strength ${armour.strengthRequirement} required, you have ${strength.value.score})`,
			amount: -10,
		},
	]
}
