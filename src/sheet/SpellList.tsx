import { preparedSubclassGrants } from '../spells/alsoCastableWithSlot'
import type { ReactNode } from 'react'
import type { ResolverData } from '../featureResolver'
import { ResolvedEntries } from '../featureResolver'
import { formatSpeciesName } from '../species/speciesData'
import type { SpellDetail } from '../spells/spellDetailData'
import type { SpellUsage } from '../spells/subclassPreparedSpells'
import { formatAttackOrSave, formatCastingTime, formatComponents, formatDuration, formatRange, formatScalingLevelDice, formatSpellUsage, spellUsageKey } from './spellFormatting'

/*
 * The character's spells (build order step 6, slice d4, sheet items 3+4):
 * the player's chosen spells (Character.spellChoices) and the subclass's
 * always-prepared spells (subclassPreparedSpells.ts) shown TOGETHER, grouped
 * by spell level. A spell present in both is shown once with both sources
 * named (the "counted once, sources joined" spirit of D44's skill
 * provenance) — `chosen` and `subclassOrigins` are independent flags on the
 * same entry rather than two rows.
 *
 * R7a (D189): the rows are the Spells tab in CharacterSheet.tsx
 * (spellsTabData.ts); this module keeps the merge, the provenance label and
 * the expanded text.
 *
 * d5a adds feat-granted spells (featSpells.ts) as a third source, merged the
 * same way — `featOrigins` names the granting feat(s), distinct from
 * `subclassOrigins`'s "always prepared (subclass)" label per the user's
 * explicit "from feat (Feat Name)" wording.
 *
 * Step 6a's final slice adds chosen optional features (optionalFeatureSpells.ts)
 * as a fourth source — `optionalFeatureOrigins` names the granting option
 * (an Eldritch Invocation today). Two options CAN grant the same spell
 * (Invisibility, via One with Shadows and Shroud of Shadow), which is exactly
 * the overlap this merge already handles for the other three sources.
 *
 * The race slice adds species grants (raceSpells.ts) as a fifth source —
 * `speciesOrigins` names the species, and `unresolvedAbilityReasons` carries
 * the one thing no other source has: a grant whose spellcasting ability the
 * character has not chosen yet (33 of the 34 species entries), which is stated
 * on the spell rather than left as a missing actions-table row (D58).
 *
 * Slice d4 added `usages` — HOW a granted spell is cast (subclassPreparedSpells.ts's
 * `SpellUsage`), shown next to the provenance rather than replacing it. A list,
 * not a single value, for the same reason origins are lists: if two sources
 * grant the same spell with DIFFERENT usage terms, both survive rather than
 * one being picked arbitrarily (the D44 "counted once, sources joined" spirit
 * applied to usage instead of provenance) — deduped by `spellUsageKey` so the
 * SAME term from two sources doesn't print twice. No real case in the data
 * has two sources disagree on a spell's usage (docs/REPORT.md); the merge
 * still handles it rather than assuming it can't happen.
 */

export type SpellGrantOrigin = 'class' | 'subclass' | 'feat' | 'optionalFeature' | 'species' | 'item'

/** One source's grant of a spell, with its own usage term (D190) — the player's pick is `chosen`, not a grant. */
export interface SpellGrant {
	origin: SpellGrantOrigin
	originName: string
	usage: SpellUsage | null
	/** A2-1: a feat grant's feat instance (FeatInstance.key); two instances of one feat are two grants. */
	instanceKey?: string
}

export interface SpellClassRef {
	className: string
	classSource: string
}

export interface SheetSpellEntry {
	name: string
	source: string
	chosen: boolean
	/** D325: the class whose pick this row is; a spell two classes chose is two rows. */
	chosenBy?: SpellClassRef
	/** D325: set on the second class's row of a spell, so the two rows key apart. */
	rowKey?: string
	/** D325: the classes owning the subclasses in subclassOrigins — a subclass grant casts with its own class. */
	subclassOwners?: SpellClassRef[]
	/** Subclass name(s) that grant this spell as always-prepared. Almost always 0 or 1 entry; a list only to cover a character with more than one subclass-granting class at once. */
	subclassOrigins: string[]
	/** D192: class(es) whose class record grants this spell as always-prepared (Ranger's Hunter's Mark). */
	classOrigins: string[]
	/** Feat name(s) that grant this spell (featSpells.ts, d5a). Almost always 0 or 1 entry. */
	featOrigins: string[]
	/** Optional-feature name(s) that grant this spell (optionalFeatureSpells.ts, step 6a). More than one is real — see the module comment. */
	optionalFeatureOrigins: string[]
	/** R14c1: invocations a custom item grants, as "Invocation — Item". Cast with a Warlock's numbers only (casterFor). */
	itemInvocationOrigins: string[]
	/** Species name(s) that grant this spell (raceSpells.ts). A character has one species, so 0 or 1 — a list only to keep the five sources one shape. */
	speciesOrigins: string[]
	/**
	 * Why this spell has no attack bonus / save DC yet, when a source granted it
	 * without a resolved spellcasting ability (raceSpells.ts's 33 choice-ability
	 * species; D204 a feat with no ability chosen). Shown next to the provenance so the gap is visible where the
	 * spell is, not only missing from the actions table (D58).
	 */
	unresolvedAbilityReasons: string[]
	/** How this spell is cast, from every contributing source (this task) — empty for an ordinary, silently-slot-cast spell. */
	usages: SpellUsage[]
	/** Every source grant, each usage tied to its source (D190); `usages` is these usages deduped. */
	grants: SpellGrant[]
}

/** False for a spell the subclass only casts for free (Circle of Dreams' Scrying, D503): a pick of it is still a pick. */
export function isPreparedBySubclass(entry: Pick<SheetSpellEntry, 'grants'>, subclassName: string): boolean {
	return preparedSubclassGrants(entry.grants.filter((grant) => grant.origin === 'subclass' && grant.originName === subclassName), subclassName).length > 0
}

/** `multiclass`: the character has 2+ classes, so a pick names its class (D325). */
export function provenanceLabel(entry: SheetSpellEntry, multiclass = false): string {
	const parts: string[] = []
	if (entry.chosen) parts.push(multiclass && entry.chosenBy ? `player pick (${entry.chosenBy.className})` : 'player pick')
	for (const className of entry.classOrigins) parts.push(`always prepared (${className})`)
	for (const subclassName of entry.subclassOrigins) parts.push(`${isPreparedBySubclass(entry, subclassName) ? 'always prepared' : 'from subclass'} (${subclassName})`)
	for (const featName of entry.featOrigins) parts.push(`from feat (${featName})`)
	for (const optionName of [...entry.optionalFeatureOrigins, ...entry.itemInvocationOrigins]) parts.push(`from invocation (${optionName})`)
	for (const speciesName of entry.speciesOrigins) parts.push(`from species (${formatSpeciesName(speciesName)})`)
	// R14c2: a custom item's own spell; an item's invocation is already named above.
	for (const grant of entry.grants) if (grant.origin === 'item' && !entry.itemInvocationOrigins.includes(grant.originName)) parts.push(`from item (${grant.originName})`)
	let label = parts.join('; ')
	if (entry.usages.length > 0) label += ` — ${entry.usages.map(formatSpellUsage).join('; ')}`
	for (const reason of entry.unresolvedAbilityReasons) label += ` — ${reason}`
	return label
}

function keyOf(name: string, source: string): string {
	return `${name.toLowerCase()}|${source.toUpperCase()}`
}

/** A row's identity on the Spells and Actions tabs. */
export function spellEntryKey(entry: Pick<SheetSpellEntry, 'name' | 'source' | 'rowKey'>): string {
	return entry.rowKey ?? keyOf(entry.name, entry.source)
}

function sameClass(a: SpellClassRef, b: SpellClassRef): boolean {
	return a.className === b.className && a.classSource === b.classSource
}

/** A class grant knows only the class name, so the source may be missing. */
type HolderRef = { className: string; classSource?: string }

function sameHolder(a: HolderRef, b: HolderRef): boolean {
	return a.className === b.className && (a.classSource === undefined || b.classSource === undefined || a.classSource === b.classSource)
}

/** The class a row belongs to (D331); undefined for a row only a feat, species or invocation holds. */
function holderOf(row: SheetSpellEntry): HolderRef | undefined {
	if (row.chosenBy) return row.chosenBy
	if (row.subclassOwners?.[0]) return row.subclassOwners[0]
	return row.classOrigins[0] ? { className: row.classOrigins[0] } : undefined
}

function emptyEntry(name: string, source: string, chosen: boolean): SheetSpellEntry {
	return { name, source, chosen, subclassOrigins: [], classOrigins: [], featOrigins: [], optionalFeatureOrigins: [], itemInvocationOrigins: [], speciesOrigins: [], usages: [], unresolvedAbilityReasons: [], grants: [] }
}

/** Records the grant, and adds `usage` to `entry.usages` unless it's absent or already present (by `spellUsageKey`) — an ordinary grant (undefined/null) leaves that list untouched. */
function mergeUsage(entry: SheetSpellEntry, origin: SpellGrantOrigin, originName: string, usage: SpellUsage | null | undefined, instanceKey?: string): void {
	const grantKey = usage ? spellUsageKey(usage) : 'slot'
	if (!entry.grants.some((g) => g.origin === origin && g.originName === originName && g.instanceKey === instanceKey && (g.usage ? spellUsageKey(g.usage) : 'slot') === grantKey)) {
		entry.grants.push({ origin, originName, usage: usage ?? null, ...(instanceKey === undefined ? {} : { instanceKey }) })
	}
	if (!usage) return
	const key = spellUsageKey(usage)
	if (!entry.usages.some((u) => spellUsageKey(u) === key)) entry.usages.push(usage)
}

/** Merges the player's chosen spells, every class's subclass always-prepared spells, fixed feat-granted spells (d5a), chosen-optional-feature grants (step 6a) and species grants (raceSpells.ts) into one list, counting an overlap once (D44 spirit). */
export function combineSpellEntries(
	spellChoices: { className?: string; classSource?: string; spells: { name: string; source: string }[] }[],
	subclassAlwaysPrepared: { subclassName: string; className?: string; classSource?: string; spells: { name: string; source: string; usage?: SpellUsage | null }[] }[],
	featGrantedSpells: { featName: string; featInstance?: string; name: string; source: string; usage?: SpellUsage | null; unresolvedAbilityReason?: string }[] = [],
	optionalFeatureGrantedSpells: { optionName: string; name: string; source: string; usage?: SpellUsage | null; itemName?: string }[] = [],
	raceGrantedSpells: { speciesName: string; name: string; source: string; usage?: SpellUsage | null; unresolvedAbilityReason?: string }[] = [],
	classAlwaysPrepared: { className: string; spells: { name: string; source: string; usage?: SpellUsage | null }[] }[] = [],
): SheetSpellEntry[] {
	const all: SheetSpellEntry[] = []
	const byKey = new Map<string, SheetSpellEntry[]>()
	const rowsOf = (key: string) => byKey.get(key) ?? []
	const addRow = (key: string, row: SheetSpellEntry): SheetSpellEntry => {
		all.push(row)
		byKey.set(key, [...rowsOf(key), row])
		return row
	}
	// The row a source without its own class (feat, species, invocation) joins: the first one, as before.
	const baseRow = (key: string, name: string, source: string) => rowsOf(key)[0] ?? addRow(key, emptyEntry(name, source, false))
	// D331: a class holding the spell (pick, class grant, subclass grant) has its own row; the rows of one spell key apart by class.
	const grantRow = (key: string, name: string, source: string, holder: HolderRef | undefined) => {
		const rows = rowsOf(key)
		const exact = holder && rows.find((row) => holderOf(row) !== undefined && sameHolder(holderOf(row)!, holder))
		const open = rows.find((row) => holderOf(row) === undefined)
		if (exact || open) return (exact || open)!
		if (rows.length === 0) return addRow(key, emptyEntry(name, source, false))
		return addRow(key, { ...emptyEntry(name, source, false), rowKey: `${key}|${holder?.className ?? ''}|grant` })
	}

	for (const group of classAlwaysPrepared) {
		for (const spell of group.spells) {
			const key = keyOf(spell.name, spell.source)
			const entry = grantRow(key, spell.name, spell.source, { className: group.className })
			if (!entry.classOrigins.includes(group.className)) entry.classOrigins.push(group.className)
			mergeUsage(entry, 'class', group.className, spell.usage)
		}
	}

	for (const choice of spellChoices) {
		const chooser = choice.className !== undefined && choice.classSource !== undefined ? { className: choice.className, classSource: choice.classSource } : undefined
		for (const spell of choice.spells) {
			const key = keyOf(spell.name, spell.source)
			const rows = rowsOf(key)
			if (rows.some((row) => row.chosen && (!chooser || !row.chosenBy || sameClass(row.chosenBy, chooser)))) continue
			const open = rows.find((row) => !row.chosen && (!chooser || holderOf(row) === undefined || sameHolder(holderOf(row)!, chooser)))
			if (open) {
				open.chosen = true
				if (chooser) open.chosenBy = chooser
			} else if (rows.length === 0) {
				addRow(key, { ...emptyEntry(spell.name, spell.source, true), ...(chooser ? { chosenBy: chooser } : {}) })
			} else {
				// D325/D331: a pick of another class than the row's holder is a pick-only row of its own.
				addRow(key, { ...emptyEntry(spell.name, spell.source, true), ...(chooser ? { chosenBy: chooser } : {}), rowKey: `${key}|${chooser?.className ?? ''}|${chooser?.classSource ?? ''}` })
			}
		}
	}

	for (const group of subclassAlwaysPrepared) {
		const owner = group.className !== undefined && group.classSource !== undefined ? { className: group.className, classSource: group.classSource } : undefined
		for (const spell of group.spells) {
			const key = keyOf(spell.name, spell.source)
			const entry = grantRow(key, spell.name, spell.source, owner)
			if (!entry.subclassOrigins.includes(group.subclassName)) entry.subclassOrigins.push(group.subclassName)
			if (owner && !(entry.subclassOwners ?? []).some((known) => sameClass(known, owner))) entry.subclassOwners = [...(entry.subclassOwners ?? []), owner]
			mergeUsage(entry, 'subclass', group.subclassName, spell.usage)
		}
	}

	for (const spell of featGrantedSpells) {
		const key = keyOf(spell.name, spell.source)
		const entry = baseRow(key, spell.name, spell.source)
		if (!entry.featOrigins.includes(spell.featName)) entry.featOrigins.push(spell.featName)
		mergeUsage(entry, 'feat', spell.featName, spell.usage, spell.featInstance)
		if (spell.unresolvedAbilityReason && !entry.unresolvedAbilityReasons.includes(spell.unresolvedAbilityReason)) {
			entry.unresolvedAbilityReasons.push(spell.unresolvedAbilityReason)
		}
	}

	for (const spell of optionalFeatureGrantedSpells) {
		const key = keyOf(spell.name, spell.source)
		const entry = baseRow(key, spell.name, spell.source)
		const originName = spell.itemName === undefined ? spell.optionName : `${spell.optionName} — ${spell.itemName}`
		const origins = spell.itemName === undefined ? entry.optionalFeatureOrigins : entry.itemInvocationOrigins
		if (!origins.includes(originName)) origins.push(originName)
		mergeUsage(entry, spell.itemName === undefined ? 'optionalFeature' : 'item', originName, spell.usage)
	}

	for (const spell of raceGrantedSpells) {
		const key = keyOf(spell.name, spell.source)
		const entry = baseRow(key, spell.name, spell.source)
		if (!entry.speciesOrigins.includes(spell.speciesName)) entry.speciesOrigins.push(spell.speciesName)
		mergeUsage(entry, 'species', spell.speciesName, spell.usage)
		// A spell the player ALSO picked, or that a class source grants, already has numbers — the species' unmade ability choice is not a gap there.
		if (spell.unresolvedAbilityReason && !entry.unresolvedAbilityReasons.includes(spell.unresolvedAbilityReason)) {
			entry.unresolvedAbilityReasons.push(spell.unresolvedAbilityReason)
		}
	}

	return all
}

/** A spell's text as the Spells tab shows it — also the Actions tab's expanded spell row (R5c). */
export function SpellDetailBody({ detail, resolverData }: { detail: SpellDetail; resolverData: ResolverData }): ReactNode {
	const attackOrSave = formatAttackOrSave(detail.spellAttack, detail.savingThrow)
	return (
		<>
			<dl className="spell-list__detail">
				<dt>Casting Time</dt>
				<dd>{formatCastingTime(detail.time)}</dd>
				<dt>Range</dt>
				<dd>{formatRange(detail.range)}</dd>
				<dt>Components</dt>
				<dd>{formatComponents(detail.components)}</dd>
				<dt>Duration</dt>
				<dd>{formatDuration(detail.duration)}</dd>
				{attackOrSave && (
					<>
						<dt>Attack/Save</dt>
						<dd>{attackOrSave}</dd>
					</>
				)}
				<dt>Source</dt>
				<dd>{detail.source}</dd>
			</dl>
			<ResolvedEntries entries={detail.entries} data={resolverData} />
			{detail.entriesHigherLevel.length > 0 && (
				<div className="spell-list__higher-level">
					<strong>At Higher Levels</strong>
					<ResolvedEntries entries={detail.entriesHigherLevel} data={resolverData} />
				</div>
			)}
			{detail.scalingLevelDice.length > 0 && (
				<div className="spell-list__scaling">
					<strong>Cantrip scaling</strong>
					<ul>
						{formatScalingLevelDice(detail.scalingLevelDice).map((line) => (
							<li key={line}>{line}</li>
						))}
					</ul>
				</div>
			)}
		</>
	)
}
