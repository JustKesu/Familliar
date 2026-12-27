/*
 * The Spells tab's sections, filters and cell texts (R7a, D189). Pure (D38)
 * over the combined spell list (SpellList.tsx), spells.json details and the
 * slot counts the sheet already computes.
 */

import { freeCastCounter } from '../calculation/freeCastResources'
import { compareText } from '../text/compareText'
import { resolveResourceName } from '../calculation/resources'
import type { FeatSpellcastingEntry, SpeciesSpellcastingEntry, SpellcastingEntry } from '../calculation/spellcasting'
import { formatSpeciesName } from '../species/speciesData'
import { alsoCastableWithSlot } from '../spells/alsoCastableWithSlot'
import { detailAtSlot, detailOfFreeCast } from '../spells/spellAtSlot'
import type { SpellDetail } from '../spells/spellDetailData'
import { findSpellDetail } from '../spells/spellDetailData'
import type { SpellUsage } from '../spells/subclassPreparedSpells'
import { spellEntryKey, type SheetSpellEntry, type SpellGrant } from './SpellList'
import {
	cantripDamage,
	casterFor,
	isScaledHealing,
	leveledSpellDice,
	rollNotes,
	rollsSpellAttack,
	type SpellActionAttack,
	type SpellActionSave,
	type SpellCaster,
} from './spellActionRowData'
import type { ItemSpell } from './itemSpellRows'
import { formatCastingTime, formatDuration, formatSpellUsage } from './spellFormatting'
import { matchesSearch } from '../text/searchText'

export const UNRESOLVED_SECTION = 'unresolved'
export type SpellSectionKey = number | typeof UNRESOLVED_SECTION

export interface SpellsTabRow {
	key: string
	entry: SheetSpellEntry
	detail: SpellDetail | undefined
	/** The spell's own level, set only when it stands in a pact section above that level. */
	badgeLevel: number | null
	castWithSlot: boolean
	/** D106: a chosen spell above what the character can cast now. */
	unavailable: boolean
	/** R14c2 (D219): set on a custom item's spell row — its own numbers and cast level, never the character's. */
	item?: { itemName: string; castLevel: number; caster: SpellCaster }
}

export interface SpellsTabSection {
	key: SpellSectionKey
	ordinarySlots: number
	pactSlots: number
	rows: SpellsTabRow[]
}

export type SpellsTabFilter = 'all' | 'concentration' | 'ritual' | number

function isPlainClassGrant(grant: SpellGrant): boolean {
	return (grant.origin === 'class' || grant.origin === 'subclass' || grant.origin === 'optionalFeature') && grant.usage === null
}

function isSlotless(grant: SpellGrant): boolean {
	return (grant.usage?.kind === 'onceFreePerLongRest' || grant.usage?.kind === 'atWill') && grant.usage.slotless === true
}

function keyOf(entry: SheetSpellEntry): string {
	return spellEntryKey(entry)
}

/** D189: with pact slots and no ordinary slots, slot casts up to the pact level stand in the pact level's section. */
function pactOnlyLevel(ordinarySlots: number[], pact: { count: number; slotLevel: number } | null): number | null {
	return pact !== null && pact.count > 0 && ordinarySlots.every((count) => count === 0) ? pact.slotLevel : null
}

function buildSections<R extends SpellsTabRow>(
	ordinarySlots: number[],
	pact: { count: number; slotLevel: number } | null,
	placed: { key: SpellSectionKey; row: R }[],
): (Omit<SpellsTabSection, 'rows'> & { rows: R[] })[] {
	const sections = new Map<SpellSectionKey, Omit<SpellsTabSection, 'rows'> & { rows: R[] }>()
	const section = (key: SpellSectionKey) => {
		let found = sections.get(key)
		if (!found) {
			const level = typeof key === 'number' ? key : 0
			found = {
				key,
				ordinarySlots: level > 0 ? (ordinarySlots[level - 1] ?? 0) : 0,
				pactSlots: pact !== null && level > 0 && pact.slotLevel === level ? pact.count : 0,
				rows: [],
			}
			sections.set(key, found)
		}
		return found
	}

	ordinarySlots.forEach((count, index) => {
		if (count > 0) section(index + 1)
	})
	if (pact !== null && pact.count > 0) section(pact.slotLevel)
	for (const { key, row } of placed) section(key).rows.push(row)

	// D207: unbadged rows first (by name), then badged rows by badge level ascending, then by name.
	for (const found of sections.values())
		found.rows.sort((a, b) => (a.badgeLevel ?? -1) - (b.badgeLevel ?? -1) || compareText(a.entry.name, b.entry.name) || compareText(a.key, b.key))
	return [...sections.values()].sort((a, b) => {
		if (a.key === UNRESOLVED_SECTION) return 1
		if (b.key === UNRESOLVED_SECTION) return -1
		return a.key - b.key
	})
}

// --- R7b rows: CAST / USE / label (D190) --------------------------------------

export type CastPool = 'ordinary' | 'pact'

export const CAST_POOL_NAME: Record<CastPool, string> = { ordinary: 'a spell slot', pact: 'a Pact Magic slot' }
export const CAST_POOL_EMPTY: Record<CastPool, string> = { ordinary: 'No spell slots left', pact: 'No Pact Magic slots left' }

export type SpellRowAction =
	/** D326: the pools the section offers; two render as Slot and Pact, none as a disabled CAST. */
	| { kind: 'cast'; pools: CastPool[] }
	| { kind: 'use'; grant: SpellGrant; counterKey: string; cost: number; max: number | null; label: string }
	| { kind: 'label'; label: string }

export interface SpellsTabActionRow extends SpellsTabRow {
	action: SpellRowAction
}

export type SpellsTabActionSection = Omit<SpellsTabSection, 'rows'> & { rows: SpellsTabActionRow[] }

function usageCounterLabel(usage: SpellUsage): string {
	if (usage.kind !== 'resource') return shortUsageLabel(usage)
	const initials = resolveResourceName(usage.resourceName)
		.split(/\s+/)
		.map((word) => word.charAt(0).toUpperCase())
		.join('')
	return `${usage.cost} ${initials}`
}

/**
 * One section per level that has a spell or a slot, cantrips first, Unresolved last.
 * Each spell expands into a
 * CAST row (chosen, a plain class grant, or a grant from a source that is also
 * slot-castable — only with any spell slots), one USE row per counted grant, and a
 * label row only when it has neither. CAST follows D189's pact placement; USE and
 * label rows stay in the spell's own level (D190).
 */
export function spellsTabActionSections({
	entries,
	details,
	ordinarySlots,
	pact,
	unavailableAboveLevel,
	unavailableAboveFor,
	resourceMaxima,
	itemSpells = [],
}: {
	entries: SheetSpellEntry[]
	details: SpellDetail[]
	/** Index 0 = level 1. */
	ordinarySlots: number[]
	pact: { count: number; slotLevel: number } | null
	unavailableAboveLevel?: number
	/** D325: the cap of the class that chose the entry; takes precedence over unavailableAboveLevel. */
	unavailableAboveFor?: (entry: SheetSpellEntry) => number | undefined
	/** The sheet's known resource maxima, free-cast counters included. */
	resourceMaxima: ReadonlyMap<string, number>
	/** D219: one row each, in its cast level's section with the spell's own level as the badge (as R8 upcasts); never a CAST row. */
	itemSpells?: readonly ItemSpell[]
}): SpellsTabActionSection[] {
	const pactLevel = pactOnlyLevel(ordinarySlots, pact)
	const hasSlots = ordinarySlots.some((count) => count > 0) || (pact?.count ?? 0) > 0
	const poolsAt = (level: number): CastPool[] => [
		...((ordinarySlots[level - 1] ?? 0) > 0 ? (['ordinary'] as const) : []),
		...(pact !== null && pact.count > 0 && pact.slotLevel === level ? (['pact'] as const) : []),
	]
	const castAction = (level: number): SpellRowAction => ({ kind: 'cast', pools: poolsAt(level) })
	const placed: { key: SpellSectionKey; row: SpellsTabActionRow }[] = []

	for (const entry of entries) {
		const detail = findSpellDetail(details, entry.name, entry.source)
		const spellKey = keyOf(entry)
		const above = unavailableAboveFor ? unavailableAboveFor(entry) : unavailableAboveLevel
		const unavailable = entry.chosen && detail !== undefined && above !== undefined && detail.level > above
		const base = { entry, detail, badgeLevel: null, castWithSlot: false, unavailable }
		const labelRow = (key: SpellSectionKey, label: string) =>
			placed.push({ key, row: { ...base, key: `${spellKey}#label`, action: { kind: 'label', label } } })

		if (!detail) {
			labelRow(UNRESOLVED_SECTION, entry.usages.map(shortUsageLabel).join(' · '))
			continue
		}
		if (detail.level === 0) {
			labelRow(0, 'At will')
			continue
		}

		const cast = hasSlots && (entry.chosen || entry.grants.some((grant) => isPlainClassGrant(grant) || (!isSlotless(grant) && alsoCastableWithSlot(grant.originName))))
		if (cast) {
			const inPact = pactLevel !== null && detail.level <= pactLevel
			const castLevel = inPact ? pactLevel : detail.level
			placed.push({
				key: castLevel,
				row: { ...base, detail: detailAtSlot(detail, castLevel), key: `${spellKey}#cast`, badgeLevel: inPact && detail.level !== pactLevel ? detail.level : null, castWithSlot: true, action: castAction(castLevel) },
			})
			// R8b/D207: an ordinary-slot CAST spell with higher-level text gets one more CAST row per higher section with slots — D326: the pact section too.
			if (!inPact && !unavailable && detail.entriesHigherLevel.length > 0) {
				for (let level = detail.level + 1; level <= 9; level++) {
					const pools = poolsAt(level)
					if (pools.length === 0) continue
					placed.push({
						key: level,
						row: { ...base, detail: detailAtSlot(detail, level), key: `${spellKey}#cast@${level}`, badgeLevel: detail.level, castWithSlot: true, action: { kind: 'cast', pools } },
					})
				}
			}
			// D327: with no slot of its own level, the pact section is the only place it can be cast; D207's loop already covers spells with higher-level text.
			if (!inPact && !unavailable && detail.entriesHigherLevel.length === 0 && poolsAt(detail.level).length === 0 && pact !== null && pact.count > 0 && pact.slotLevel > detail.level) {
				placed.push({
					key: pact.slotLevel,
					row: { ...base, key: `${spellKey}#cast@${pact.slotLevel}`, badgeLevel: detail.level, castWithSlot: true, action: { kind: 'cast', pools: ['pact'] } },
				})
			}
		}

		const counterKeys = new Set<string>()
		for (const grant of entry.grants) {
			const counter = freeCastCounter(entry, grant)
			if (!counter || !grant.usage || counterKeys.has(counter.key)) continue
			counterKeys.add(counter.key)
			placed.push({
				key: detail.level,
				row: {
					...base,
					detail: detailOfFreeCast(detail, grant.originName),
					unavailable: false,
					key: `${spellKey}#use:${counter.key}`,
					action: { kind: 'use', grant, counterKey: counter.key, cost: counter.cost, max: resourceMaxima.get(counter.key) ?? null, label: usageCounterLabel(grant.usage) },
				},
			})
		}

		if (!cast && counterKeys.size === 0) labelRow(detail.level, entry.usages.map(shortUsageLabel).join(' · '))
		// D425: an at-will grant has no counter, so beside a CAST or USE row it still needs its own row (Spell Mastery on a prepared pick).
		else if (entry.usages.some((usage) => usage.kind === 'atWill')) labelRow(detail.level, shortUsageLabel({ kind: 'atWill' }))
	}
	for (const spell of itemSpells) {
		const { entry, detail, usage, castLevel } = spell
		const level = detail?.level ?? 0
		placed.push({
			key: detail ? castLevel : UNRESOLVED_SECTION,
			row: {
				entry,
				detail: detail && detailAtSlot(detail, castLevel),
				badgeLevel: castLevel > level ? level : null,
				castWithSlot: false,
				unavailable: false,
				item: { itemName: spell.grant.itemName, castLevel, caster: spell.caster },
				key: `${keyOf(entry)}#${spell.key}`,
				action:
					spell.max === null
						? { kind: 'label', label: shortUsageLabel(usage) }
						: { kind: 'use', grant: entry.grants[0]!, counterKey: spell.key, cost: 1, max: spell.max, label: shortUsageLabel(usage) },
			},
		})
	}
	return buildSections(ordinarySlots, pact, placed)
}

/** A USE row casts with its own grant's source, a CAST or label row like the Actions tab (casterFor, D315). */
export function spellsTabRowCaster(
	row: SpellsTabActionRow,
	classEntries: SpellcastingEntry[],
	featEntries: FeatSpellcastingEntry[],
	speciesEntries: SpeciesSpellcastingEntry[],
	subclassEntries: SpellcastingEntry[] = [],
): SpellCaster {
	if (row.item) return row.item.caster
	return casterFor(row.entry, classEntries, featEntries, speciesEntries, row.action.kind === 'use' ? row.action.grant : null, subclassEntries)
}

/** The Hit / DC cell: null for a spell with neither an attack roll nor a save (D43: an unresolved caster says why instead of a number). */
export function rowHitDc(
	detail: SpellDetail,
	caster: SpellCaster,
): { attack: SpellActionAttack | null; save: SpellActionSave | null; unresolved: string | null } | null {
	const hasAttack = rollsSpellAttack(detail)
	const saveAbilities = detail.savingThrow ?? []
	if (!hasAttack && saveAbilities.length === 0) return null
	if ('reason' in caster) return { attack: null, save: null, unresolved: caster.reason }
	return { attack: hasAttack ? caster.attack : null, save: saveAbilities.length > 0 ? { ...caster.save, abilities: saveAbilities } : null, unresolved: null }
}

/** Search (name contains, any case) and the single-select pill combine; a level pill picks a section. */
export function filterSpellsTabSections<S extends { key: SpellSectionKey; rows: SpellsTabRow[] }>(sections: S[], filter: SpellsTabFilter, search: string): S[] {
	const searching = search.trim() !== ''
	return sections
		.filter((section) => typeof filter !== 'number' || section.key === filter)
		.map((section) => ({
			...section,
			rows: section.rows.filter(
				(row) =>
					(filter !== 'concentration' || row.detail?.concentration === true) &&
					(filter !== 'ritual' || row.detail?.ritual === true) &&
					matchesSearch(row.entry.name, search),
			),
		}))
		.filter((section) => section.rows.length > 0 || (!searching && (filter === 'all' || filter === section.key)))
}

export function ordinalLevel(level: number): string {
	const suffix = level === 1 ? 'st' : level === 2 ? 'nd' : level === 3 ? 'rd' : 'th'
	return `${level}${suffix}`
}

export function sectionLabel(key: SpellSectionKey): string {
	if (key === UNRESOLVED_SECTION) return 'Unresolved'
	return key === 0 ? 'Cantrips' : `${ordinalLevel(key)} Level`
}

export function shortUsageLabel(usage: SpellUsage): string {
	switch (usage.kind) {
		case 'atWill':
			return 'At will'
		case 'onceFreePerLongRest':
			return '1/LR'
		case 'onceFreePerShortOrLongRest':
			return '1/SR'
		case 'freePerLongRestByAbility':
			return `${usage.ability.toUpperCase()}/LR`
		case 'freePerLongRestByProficiencyBonus':
			return 'PB/LR'
		case 'ritual':
			return 'Ritual'
		case 'resource':
			return `${usage.cost} ${usage.resourceName}`
		case 'noSlot':
			return 'No slot'
		case 'perLongRest':
			return `${usage.count}/LR`
		case 'perShortRest':
			return `${usage.count}/SR`
	}
}

function capitalise(word: string): string {
	return word.charAt(0).toUpperCase() + word.slice(1)
}

/**
 * The Effect column: a cantrip's structured dice at the character's level
 * alone; a leveled spell's dice at `castLevel` (D206) above its damage types,
 * else conditions, or "Healing".
 */
export function spellEffect(
	detail: SpellDetail,
	characterLevel: number,
	castLevel = detail.level,
	abilityModifier: number | null = null,
	addModifier = false,
): { dice: string[]; text: string | null } | null {
	if (detail.level === 0) {
		const dice = cantripDamage(detail, characterLevel, abilityModifier, addModifier)
		if (dice.length > 0) return { dice, text: null }
	}
	const dice = detail.level === 0 ? [] : leveledSpellDice(detail, castLevel, abilityModifier)
	const names = detail.damageInflict.length > 0 ? detail.damageInflict : detail.conditionInflict
	const text = isScaledHealing(detail) ? 'Healing' : names.length > 0 ? names.map(capitalise).join(', ') : null
	return dice.length > 0 || text !== null ? { dice, text } : null
}

/** Without the reaction trigger — the expanded text carries it. */
export function shortCastingTime(detail: SpellDetail): string {
	return formatCastingTime(detail.time.map((time) => ({ ...time, condition: undefined })))
}

/** Usage terms · "V, S, M" · duration without the concentration prefix (the subtitle names it). A CAST row spends a slot, so the no-slot usage terms belong to the USE row only. */
export function spellNotes(entry: SheetSpellEntry, detail: SpellDetail, withUsage = true, characterLevel = 1, extraNotes: string[] = [], castLevel = detail.level): string {
	const components = detail.components
	const letters = components ? [components.v && 'V', components.s && 'S', components.m && 'M'].filter(Boolean).join(', ') : ''
	const duration = formatDuration(detail.duration.map((d) => ({ ...d, concentration: false })))
	return [...rollNotes(detail, characterLevel, castLevel), ...extraNotes, ...(withUsage ? entry.usages.map(formatSpellUsage) : []), letters, duration].filter((part) => part !== '').join(' · ')
}

/** Short sources plus the flags; the chosen source is the casting class when there is exactly one. */
export function spellSubtitle(row: SpellsTabRow & { action?: SpellRowAction }, castingClassName: string | null, multiclass = false): string {
	const { entry, detail } = row
	// D191: a USE row names the one source it spends, not every source of the spell.
	const parts =
		row.action?.kind === 'use'
			? [row.action.grant.origin === 'species' ? formatSpeciesName(row.action.grant.originName) : row.action.grant.originName]
			: row.item
				? [row.item.itemName]
				: [
					...(entry.chosen ? [castingClassName ?? (multiclass ? entry.chosenBy?.className : undefined) ?? 'Chosen'] : []),
					...entry.classOrigins,
						...entry.subclassOrigins,
					...entry.featOrigins,
					...entry.optionalFeatureOrigins,
					...entry.speciesOrigins.map((name) => formatSpeciesName(name)),
				]
	if (detail?.concentration) parts.push('Concentration')
	if (detail?.ritual) parts.push('Ritual')
	if (row.unavailable) parts.push('Unavailable at this level')
	return [...new Set(parts)].join(' · ')
}
