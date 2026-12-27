/*
 * Feat/ASI slice (build order step 4a, D16/D19/D20). Confirmed via
 * scripts/investigate-feat-structured-fields.js and
 * scripts/investigate-feat-asi-eligibility.js:
 *
 * - Which levels grant a choice is NOT the flat 4/8/12/16/19 list the task
 *   brief assumed — it is per-class (Fighter also gets 6/14, Rogue also
 *   gets 10) and level 19 is a distinct class feature named "Epic Boon", not
 *   "Ability Score Improvement". Both feature names grant the SAME kind of
 *   choice (ASI or any feat the character qualifies for) — confirmed with
 *   the user against PHB 2024 text. The "EB" category on Epic Boon feats in
 *   the data reads like a restriction but ISN'T ONE (D19 still applies
 *   unfiltered) — it only names the feature's suggested pool. Anyone
 *   reading `featCategory`/category off this data in the future should not
 *   assume EB-tagged levels are feat-category-restricted.
 * - feats.json's `prerequisite` field is an array of ALTERNATIVES (OR
 *   across entries); within one entry every present key is AND'd; only
 *   `race` ever holds more than one alternative within a single entry (OR).
 * - `race` prerequisite values ("elf", "half-elf", "small race", ...) don't
 *   line up 1:1 with species.json names. Two indirections resolve it: (1)
 *   species.json's own `creatureTypeTags` field links a variant that renames
 *   itself (Deep Gnome -> "gnome", Sea Elf -> "elf") back to its family; (2)
 *   the `_versions`-style "Elf; Drow Lineage" naming carries both the family
 *   (before "; ") and the subrace key (first word after "; "). "half-elf"
 *   and "half-orc" never resolve — species.json has no such entries in the
 *   2024/allowed-source pool, so those prerequisite alternatives are always
 *   unmet (still shown, with a reason, per D19 — never silently dropped).
 * - Ability score values fed into prerequisite checks come from the
 *   calculation layer's computeAbilityScores, never a second sum computed
 *   here (D16/D17): the scores as they stand below the card's level, i.e.
 *   with every lower-level ASI/feat and the granted feats, without items
 *   (D253, featAsiLevels.ts).
 */

import type { Ability } from '../abilities/abilityScores'
import { ABILITY_ABBREVIATIONS, type AbilityAbbreviation } from '../calculation/abilityAbbreviations'
import { featProficiencyChoiceShape, type FeatEffectEntry, type FeatProficiencyChoiceShape } from '../calculation/featEffects'
import { loadDataFile } from '../dataLoader/dataLoader'
import { compareText } from '../text/compareText'
import { grantsFightingStyleAt } from '../fightingStyle/fightingStyleData'
import { FEATURE_LANGUAGE_TYPES } from '../languages/classFeatureLanguages'
import { loadLanguages, type LanguageEntry } from '../languages/languageData'
import { isNamedBlockFeat } from '../spells/featSpellChoiceData'
import { ANY_TOOL_CATEGORIES } from '../toolProficiencies/speciesToolChoices'
import { loadToolCategoryOptions } from '../toolProficiencies/toolProficiencyData'

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// ---------------------------------------------------------------------------
// 1. Which levels grant an ASI-or-feat choice, per class (class-features.json)
// ---------------------------------------------------------------------------

export type FeatAsiGrantKind = 'asi' | 'epicBoon'

export interface FeatAsiGrant {
	level: number
	kind: FeatAsiGrantKind
}

interface RawClassFeatureEntry {
	name: string
	className: string
	classSource: string
	level: number
}

function isRawClassFeatureEntry(value: unknown): value is RawClassFeatureEntry {
	if (!isRecord(value)) return false
	return (
		typeof value['name'] === 'string' &&
		typeof value['className'] === 'string' &&
		typeof value['classSource'] === 'string' &&
		typeof value['level'] === 'number'
	)
}

const GRANT_KIND_BY_FEATURE_NAME: Record<string, FeatAsiGrantKind> = {
	'Ability Score Improvement': 'asi',
	'Epic Boon': 'epicBoon',
}

/** Every ASI-or-feat grant the class has by `level` (inclusive), sorted ascending. Empty if none. */
export function featAsiGrantsFor(
	parsedClassFeatures: unknown,
	className: string,
	classSource: string,
	level: number,
): FeatAsiGrant[] {
	if (!Array.isArray(parsedClassFeatures)) {
		throw new Error('class-features.json: expected a top-level array.')
	}
	return parsedClassFeatures
		.filter(
			(candidate): candidate is RawClassFeatureEntry =>
				isRawClassFeatureEntry(candidate) &&
				candidate.className === className &&
				candidate.classSource === classSource &&
				candidate.level <= level &&
				Object.prototype.hasOwnProperty.call(GRANT_KIND_BY_FEATURE_NAME, candidate.name),
		)
		.map((f) => ({ level: f.level, kind: GRANT_KIND_BY_FEATURE_NAME[f.name] }))
		.sort((a, b) => a.level - b.level)
}

export async function loadFeatAsiGrants(className: string, classSource: string, level: number): Promise<FeatAsiGrant[]> {
	const parsed = await loadDataFile('data/class-features.json')
	return featAsiGrantsFor(parsed, className, classSource, level)
}

// ---------------------------------------------------------------------------
// 2. ASI increases and the level-20 cap (D20)
// ---------------------------------------------------------------------------

export const ABILITY_SCORE_CAP = 20

export type AbilityIncreaseMap = Partial<Record<Ability, number>>

/** Structurally valid shapes only: +2 to exactly one ability, or +1 to exactly two different abilities. */
export function isValidAbilityIncrease(increases: AbilityIncreaseMap): boolean {
	const entries = Object.entries(increases)
	if (entries.length === 1) return entries[0][1] === 2
	if (entries.length === 2) return entries.every(([, amount]) => amount === 1)
	return false
}

export const ABILITY_LABEL: Record<Ability, string> = {
	strength: 'Strength',
	dexterity: 'Dexterity',
	constitution: 'Constitution',
	intelligence: 'Intelligence',
	wisdom: 'Wisdom',
	charisma: 'Charisma',
}

/** True if applying `increases` on top of `currentScores` would push any ability above `cap`. */
export function exceedsAbilityScoreCap(currentScores: Partial<Record<Ability, number>>, increases: AbilityIncreaseMap, cap: number = ABILITY_SCORE_CAP): boolean {
	return Object.entries(increases).some(([ability, amount]) => {
		const current = currentScores[ability as Ability] ?? 0
		return current + (amount ?? 0) > cap
	})
}

/** F-3: the ceiling a feat's own ability bonus may reach — feats.json carries `max: 30` on the Epic Boons, none on the rest (20). */
export function featAbilityCap(feat: FeatEntry): number {
	return feat.ability?.[0]?.max ?? ABILITY_SCORE_CAP
}

// ---------------------------------------------------------------------------
// 3. The feat list, excluding "Ability Score Improvement" itself (point 5 —
//    that choice is the step before, not a feat.json entry to offer again)
// ---------------------------------------------------------------------------

export interface RawFeatPrerequisiteEntry {
	level?: number
	ability?: Partial<Record<AbilityAbbreviation, number>>[]
	feature?: string[]
	race?: { name: string; subrace?: string; displayEntry?: string }[]
	spellcasting2020?: boolean
	proficiency?: { weapon?: string; armor?: string }[]
	feat?: string[]
	featCategory?: string[]
	exclusiveFeatCategory?: string[]
	campaign?: string[]
	otherSummary?: { entry: string }
}

/** One feats.json `ability` array entry: either a fixed bonus (key = ability abbreviation) or a choice among named abilities. Only `choose` is read — fixed-bonus entries need no ability picker (D-ASI-ability). */
export interface RawFeatAbilityEntry {
	choose?: { from: AbilityAbbreviation[] }
	/** The ability maximum the bonus may reach; 30 on every Epic Boon, absent elsewhere. */
	max?: number
}

export interface FeatEntry {
	name: string
	source: string
	category: string
	prerequisite?: RawFeatPrerequisiteEntry[]
	ability?: RawFeatAbilityEntry[]
	/** feats.json's own flag; only 7 feats carry it, always `true`. */
	repeatable?: boolean
	additionalSpells?: unknown
	/** The feat's rule text, as feats.json has it. */
	entries?: unknown[]
	/** `[{"light": true, "shield": true}]` — read for a later feat's proficiency prerequisite (D501). */
	armorProficiencies?: Record<string, boolean>[]
	weaponProficiencies?: Record<string, boolean>[]
}

function isRawFeatEntry(value: unknown): value is FeatEntry {
	if (!isRecord(value)) return false
	return typeof value['name'] === 'string' && typeof value['source'] === 'string' && typeof value['category'] === 'string'
}

/**
 * D23-style "which entries to hide" rule, kept in this one spot so it's easy
 * to revisit. Hides:
 *  - the three pre-selected "Magic Initiate; Cleric/Druid/Wizard" variants
 *    (XPHB) — base Magic Initiate's own class-list choice (d5b-2,
 *    MagicInitiateSubPicker) replaces them, offering the same three lists
 *    through one feat entry instead of three.
 *  - Boon of Siberys (EFA) — deferred; its additionalSpells is 13 full named
 *    alternatives (one per dragonmark) the player must pick ONE of, a
 *    distinct picker shape not built in this slice (see docs/REPORT.md).
 *  - Strixhaven Mascot (SCC) — extracted, familiar form deferred (D199/D200).
 *    Strixhaven Initiate is unhidden by D200.
 *  - Cold Caster (FRHoF) — two unnamed alternative additionalSpells blocks, one
 *    with a Wizard-cantrip filter; no picker covers that shape (D201).
 */
const HIDDEN_FEAT_KEYS = new Set([
	'Magic Initiate; Cleric|XPHB',
	'Magic Initiate; Druid|XPHB',
	'Magic Initiate; Wizard|XPHB',
	'Boon of Siberys|EFA',
	'Strixhaven Mascot|SCC',
	'Cold Caster|FRHoF',
])

/** Every feats.json entry except "Ability Score Improvement" (offered as its own ASI-vs-feat step, not a list entry) and HIDDEN_FEAT_KEYS. */
export function extractSelectableFeats(parsed: unknown): FeatEntry[] {
	if (!Array.isArray(parsed)) {
		throw new Error('feats.json: expected a top-level array.')
	}
	return parsed
		.filter(isRawFeatEntry)
		.filter((f) => f.name !== 'Ability Score Improvement')
		.filter((f) => !HIDDEN_FEAT_KEYS.has(`${f.name}|${f.source}`))
}

// ---------------------------------------------------------------------------
// 3b. Base Magic Initiate (slice d5b-2): class-list choice + its options
// ---------------------------------------------------------------------------

export const MAGIC_INITIATE_FEAT_NAME = 'Magic Initiate'
export const MAGIC_INITIATE_FEAT_SOURCE = 'XPHB'

/** True only for base Magic Initiate itself — never the (now-hidden) "; Class" variants, which don't reach the feat list at all. */
export function isMagicInitiateFeat(feat: { name: string; source: string }): boolean {
	return feat.name === MAGIC_INITIATE_FEAT_NAME && feat.source === MAGIC_INITIATE_FEAT_SOURCE
}

/**
 * The three class lists base Magic Initiate lets the player choose from —
 * feats.json's own named alternatives ("Cleric Spells"/"Druid Spells"/"Wizard
 * Spells"), confirmed via scripts/investigate-magic-initiate-shape.js. All
 * three read the class's spell list via classSpellListData.ts (slice c);
 * nothing here re-parses additionalSpells at runtime.
 */
export const MAGIC_INITIATE_CLASS_OPTIONS: { className: string; classSource: string }[] = [
	{ className: 'Cleric', classSource: 'XPHB' },
	{ className: 'Druid', classSource: 'XPHB' },
	{ className: 'Wizard', classSource: 'XPHB' },
]

/** Magic Initiate's own ability choice (additionalSpells `{"ability":{"choose":["int","wis","cha"]}}`, identical across all three class lists) — narrower than the half-feat ABILITIES list. */
export const MAGIC_INITIATE_ABILITY_OPTIONS: Ability[] = ['intelligence', 'wisdom', 'charisma']

/** Base Magic Initiate and the three "Magic Initiate; <Class>" entries backgrounds grant share one pick shape. */
export function isMagicInitiateFamily(feat: { name: string; source: string }): boolean {
	return feat.source === MAGIC_INITIATE_FEAT_SOURCE && (feat.name === MAGIC_INITIATE_FEAT_NAME || feat.name.startsWith(`${MAGIC_INITIATE_FEAT_NAME}; `))
}

/** A "Magic Initiate; <Class>" variant's class list is fixed by the feat itself. */
export function magicInitiateFixedClass(feat: { name: string }): { className: string; classSource: string } | null {
	return MAGIC_INITIATE_CLASS_OPTIONS.find((option) => feat.name === `${MAGIC_INITIATE_FEAT_NAME}; ${option.className}`) ?? null
}

/** A feat's proficiency choice with its pools resolved (task A3); null for a feat missing from feats.json. */
export interface FeatProficiencyChoice {
	shape: FeatProficiencyChoiceShape
	/** Every tool the feat offers, before anything the character holds is removed. */
	toolOptions: string[]
	languages: LanguageEntry[]
	/** D204: featSpellcastingAbilityOptions. */
	spellcastingAbilityOptions: Ability[] | null
}

export async function loadFeatProficiencyChoice(name: string, source: string): Promise<FeatProficiencyChoice | null> {
	const parsed = await loadDataFile('data/feats.json')
	const entry = Array.isArray(parsed) ? parsed.find((feat) => isRecord(feat) && feat['name'] === name && feat['source'] === source) : undefined
	if (!entry) return null
	const shape = featProficiencyChoiceShape(entry as FeatEffectEntry)
	const categories = shape.skillsOrTools > 0 ? ANY_TOOL_CATEGORIES : (shape.tools?.categories ?? [])
	const only = shape.tools?.only?.map((tool) => tool.toLowerCase()) ?? null
	const [toolLists, languages] = await Promise.all([Promise.all(categories.map(loadToolCategoryOptions)), shape.languages > 0 ? loadLanguages(FEATURE_LANGUAGE_TYPES) : []])
	const toolOptions = toolLists
		.flat()
		.filter((tool) => !only || only.includes(tool.toLowerCase()))
		.sort(compareText)
	return { shape, toolOptions, languages, spellcastingAbilityOptions: featSpellcastingAbilityOptions(entry as FeatEffectEntry) }
}

export async function loadFeats(): Promise<FeatEntry[]> {
	const parsed = await loadDataFile('data/feats.json')
	return extractSelectableFeats(parsed)
}

/**
 * The named abilities a half-feat's +1 can go to, or null when the feat has
 * a fixed bonus (13 feats) or no `ability` field at all. Every choice-shaped
 * feat is +1 to exactly one ability from a 2-6 name list — confirmed via
 * scripts/investigate-feat-ability-choice-shape.js (68 non-ASI feats; none
 * mix a fixed entry with a choice, none carry more than one ability-array
 * entry). Ability Score Improvement itself is excluded from the picker
 * (extractSelectableFeats) so its own two-choose shape never reaches here.
 */
export function featAbilityChoiceOptions(feat: FeatEntry): Ability[] | null {
	const entry = feat.ability?.[0]
	if (!entry?.choose) return null
	return entry.choose.from.map((abbr) => ABBREV_TO_ABILITY[abbr])
}

const isEldritchAdept = (feat: { name: string; source: string }): boolean => feat.name === 'Eldritch Adept' && feat.source === 'TCE'

/**
 * D204: a selectable feat whose `additionalSpells` chooses the spellcasting
 * ability while the feat itself has no ability choice (5 Dark Gifts, 12 marks).
 * Magic Initiate and named-block feats ask for it through their own UI.
 */
export function featSpellcastingAbilityOptions(feat: { name: string; source: string; ability?: unknown; additionalSpells?: unknown }): Ability[] | null {
	if (HIDDEN_FEAT_KEYS.has(`${feat.name}|${feat.source}`) || isMagicInitiateFamily(feat) || isNamedBlockFeat(feat)) return null
	// D502: "Your spellcasting ability for the invocation is Intelligence, Wisdom, or Charisma" stands only in the text.
	if (isEldritchAdept(feat)) return [...MAGIC_INITIATE_ABILITY_OPTIONS]
	if (Array.isArray(feat.ability) && feat.ability.some((entry) => isRecord(entry) && 'choose' in entry)) return null
	if (!Array.isArray(feat.additionalSpells)) return null
	for (const entry of feat.additionalSpells) {
		const ability = isRecord(entry) ? entry['ability'] : undefined
		if (isRecord(ability) && Array.isArray(ability['choose'])) return (ability['choose'] as AbilityAbbreviation[]).map((abbr) => ABBREV_TO_ABILITY[abbr])
	}
	return null
}

/** `${name}|${source}` keys for every feat that needs an ability choice — what the wizard step's completion check tests against. */
export function featsRequiringAbilityChoice(feats: FeatEntry[]): Set<string> {
	const keys = new Set<string>()
	for (const feat of feats) {
		// D502: Eldritch Adept may wait like its invocation; characters saved before the choice existed would be stuck in Edit.
		if (isEldritchAdept(feat)) continue
		if (featAbilityChoiceOptions(feat) !== null || featSpellcastingAbilityOptions(feat) !== null) keys.add(`${feat.name}|${feat.source}`)
	}
	return keys
}

// ---------------------------------------------------------------------------
// 4. Species lookup for the `race` prerequisite shape
// ---------------------------------------------------------------------------

export interface SpeciesPrereqInfo {
	/** A single confirmed size letter, or null when the species offers an unresolved size choice (23 species, see speciesTraits.ts) or wasn't found. */
	size: string | null
	/** species.json's own creatureTypeTags, lowercased — links a renamed variant back to its family (Deep Gnome -> "gnome", Sea Elf -> "elf"). */
	raceTags: string[]
}

interface RawSpeciesPrereqEntry {
	name: string
	source: string
	size?: unknown[]
	creatureTypeTags?: unknown[]
}

function isRawSpeciesPrereqEntry(value: unknown): value is RawSpeciesPrereqEntry {
	if (!isRecord(value)) return false
	return typeof value['name'] === 'string' && typeof value['source'] === 'string'
}

export function speciesPrereqInfoFor(parsedSpecies: unknown, name: string, source: string): SpeciesPrereqInfo | null {
	if (!Array.isArray(parsedSpecies)) {
		throw new Error('species.json: expected a top-level array.')
	}
	const entry = parsedSpecies.find(
		(candidate): candidate is RawSpeciesPrereqEntry =>
			isRawSpeciesPrereqEntry(candidate) && candidate.name === name && candidate.source === source,
	)
	if (!entry) return null
	const size = Array.isArray(entry.size) && entry.size.length === 1 && typeof entry.size[0] === 'string' ? entry.size[0] : null
	const raceTags = Array.isArray(entry.creatureTypeTags) ? entry.creatureTypeTags.filter((t): t is string => typeof t === 'string').map((t) => t.toLowerCase()) : []
	return { size, raceTags }
}

export async function loadSpeciesPrereqInfo(name: string, source: string): Promise<SpeciesPrereqInfo | null> {
	const parsed = await loadDataFile('data/species.json')
	return speciesPrereqInfoFor(parsed, name, source)
}

// ---------------------------------------------------------------------------
// 5. Class lookup for the `proficiency` and `spellcasting2020` shapes
// ---------------------------------------------------------------------------

export interface ClassPrereqInfo {
	armorProficiencies: string[]
	weaponProficiencies: string[]
	hasSpellcasting: boolean
}

interface RawClassPrereqEntry {
	name: string
	source: string
	classFeatures?: unknown
	spellcastingAbility?: unknown
	startingProficiencies?: { armor?: unknown; weapons?: unknown }
}

function isRawClassPrereqEntry(value: unknown): value is RawClassPrereqEntry {
	if (!isRecord(value)) return false
	return typeof value['name'] === 'string' && typeof value['source'] === 'string'
}

function toStringArray(value: unknown): string[] {
	return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
}

/**
 * D413: a held subclass with its own Spellcasting (Eldritch Knight, Arcane Trickster) counts too. D46: Path of the
 * Ancestral Guardian carries spellcastingAbility but no casterProgression and has no Spellcasting feature.
 */
function subclassHasSpellcasting(parsedClasses: unknown[], className: string, classSource: string, subclass: string): boolean {
	return parsedClasses.some(
		(candidate) =>
			isRecord(candidate) &&
			candidate['entryType'] === 'subclass' &&
			candidate['name'] === subclass &&
			candidate['className'] === className &&
			candidate['classSource'] === classSource &&
			candidate['spellcastingAbility'] !== undefined &&
			candidate['casterProgression'] !== undefined,
	)
}

/** `classFeatures` distinguishes a base class entry from a subclass entry sharing the same name (see classes.json). */
export function classPrereqInfoFor(parsedClasses: unknown, className: string, classSource: string, subclass: string | null = null): ClassPrereqInfo | null {
	if (!Array.isArray(parsedClasses)) {
		throw new Error('classes.json: expected a top-level array.')
	}
	const entry = parsedClasses.find(
		(candidate): candidate is RawClassPrereqEntry =>
			isRawClassPrereqEntry(candidate) && candidate.name === className && candidate.source === classSource && candidate.classFeatures !== undefined,
	)
	if (!entry) return null
	return {
		armorProficiencies: toStringArray(entry.startingProficiencies?.armor),
		weaponProficiencies: toStringArray(entry.startingProficiencies?.weapons),
		hasSpellcasting: entry.spellcastingAbility !== undefined || (subclass !== null && subclassHasSpellcasting(parsedClasses, className, classSource, subclass)),
	}
}

export async function loadClassPrereqInfo(className: string, classSource: string, subclass: string | null = null): Promise<ClassPrereqInfo | null> {
	const parsed = await loadDataFile('data/classes.json')
	return classPrereqInfoFor(parsed, className, classSource, subclass)
}

/** Whether the class grants the "Fighting Style" class feature by `level` — reuses D12's existing lookup rather than a second one. */
export async function loadHasFightingStyleFeature(className: string, classSource: string, level: number): Promise<boolean> {
	const parsed = await loadDataFile('data/class-features.json')
	const grantLevel = grantsFightingStyleAt(parsed, className, classSource)
	return grantLevel !== null && grantLevel <= level
}

// ---------------------------------------------------------------------------
// 6. Prerequisite evaluation
// ---------------------------------------------------------------------------

export interface ChosenFeatRef {
	name: string
	source: string
	category: string
	/** D501: Lightly Armored's armor opens Moderately Armored, Martial Weapon Training opens Fighting Initiate. */
	armorProficiencies?: string[]
	weaponProficiencies?: string[]
}

/** Everything a prerequisite entry might need to check, already resolved by the caller (D38-style: pure function, data passed in). */
export interface PrerequisiteContext {
	characterLevel: number
	/** Ability scores from the calculation layer — see module doc for what they include. */
	abilityScores: Partial<Record<Ability, number>>
	hasFightingStyleFeature: boolean
	hasSpellcasting: boolean
	armorProficiencies: string[]
	weaponProficiencies: string[]
	speciesName: string | null
	speciesRaceTags: string[]
	speciesSize: string | null
	/** Feats already chosen at earlier levels in this same wizard session, in level order. */
	chosenFeats: ChosenFeatRef[]
}

export interface PrerequisiteResult {
	eligible: boolean
	/** One line per unmet alternative — empty when eligible. Always shown, never a silent hide (D19). */
	reasons: string[]
}

const ABBREV_TO_ABILITY: Record<AbilityAbbreviation, Ability> = Object.fromEntries(
	(Object.entries(ABILITY_ABBREVIATIONS) as [Ability, AbilityAbbreviation][]).map(([full, abbr]) => [abbr, full]),
) as Record<AbilityAbbreviation, Ability>

export const ABILITY_FULL_NAME: Record<AbilityAbbreviation, string> = {
	str: 'Strength',
	dex: 'Dexterity',
	con: 'Constitution',
	int: 'Intelligence',
	wis: 'Wisdom',
	cha: 'Charisma',
}

/** "Elf; Drow Lineage" -> "Elf"; "Dragonborn (Red)" -> "Dragonborn"; anything else -> itself. */
function speciesBaseName(speciesName: string): string {
	const semi = speciesName.indexOf(';')
	if (semi !== -1) return speciesName.slice(0, semi).trim()
	const paren = speciesName.indexOf('(')
	if (paren !== -1) return speciesName.slice(0, paren).trim()
	return speciesName
}

/** "Elf; Drow Lineage" -> "drow"; "Elf" -> null (no subrace named). */
function speciesSubraceKey(speciesName: string): string | null {
	const semi = speciesName.indexOf(';')
	if (semi === -1) return null
	const variant = speciesName.slice(semi + 1).trim()
	const firstWord = variant.split(' ')[0]
	return firstWord ? firstWord.toLowerCase() : null
}

function matchesRace(race: { name: string; subrace?: string }, ctx: PrerequisiteContext): boolean {
	if (!ctx.speciesName) return false
	if (race.name === 'small race') return ctx.speciesSize === 'S'
	const base = speciesBaseName(ctx.speciesName).toLowerCase()
	const matchesFamily = base === race.name || ctx.speciesRaceTags.includes(race.name)
	if (!matchesFamily) return false
	if (!race.subrace) return true
	return speciesSubraceKey(ctx.speciesName) === race.subrace.toLowerCase()
}

function describeRaceAlternatives(race: { name: string; subrace?: string; displayEntry?: string }[]): string {
	return race.map((r) => r.displayEntry ?? (r.subrace ? `${r.subrace} ${r.name}` : r.name)).join(' or ')
}

/** Evaluates one prerequisite entry (every present key AND'd). Returns the unmet reason, or null if the entry is fully satisfied. */
function evaluateEntry(entry: RawFeatPrerequisiteEntry, ctx: PrerequisiteContext): string | null {
	// otherSummary never combines with another key in the data (2 feats, both Fighting-Style-timing prose)
	// — shown verbatim rather than folded into the "Requires ..." list below.
	if (entry.otherSummary) return entry.otherSummary.entry

	const failures: string[] = []

	if (entry.level !== undefined && ctx.characterLevel < entry.level) {
		failures.push(`character level ${entry.level}`)
	}
	if (entry.ability) {
		for (const abilityReq of entry.ability) {
			for (const [abbr, min] of Object.entries(abilityReq) as [AbilityAbbreviation, number][]) {
				const score = ctx.abilityScores[ABBREV_TO_ABILITY[abbr]]
				if (score === undefined || score < min) failures.push(`${ABILITY_FULL_NAME[abbr]} ${min}+`)
			}
		}
	}
	// Only "Fighting Style" occurs as a `feature` prerequisite value (confirmed, scripts/investigate-feat-structured-fields.js).
	if (entry.feature?.includes('Fighting Style') && !ctx.hasFightingStyleFeature) {
		failures.push('the Fighting Style feature')
	}
	if (entry.race && !entry.race.some((r) => matchesRace(r, ctx))) {
		failures.push(`species: ${describeRaceAlternatives(entry.race)}`)
	}
	if (entry.spellcasting2020 && !ctx.hasSpellcasting) {
		failures.push('a spellcasting class')
	}
	if (entry.proficiency) {
		const weapons = [...ctx.weaponProficiencies, ...ctx.chosenFeats.flatMap((feat) => feat.weaponProficiencies ?? [])]
		const armor = [...ctx.armorProficiencies, ...ctx.chosenFeats.flatMap((feat) => feat.armorProficiencies ?? [])]
		for (const p of entry.proficiency) {
			if (p.weapon && !weapons.includes(p.weapon)) failures.push(`proficiency with ${p.weapon} weapons`)
			if (p.armor && !armor.includes(p.armor)) failures.push(`proficiency with ${p.armor} armor`)
		}
	}
	if (entry.feat) {
		for (const featRef of entry.feat) {
			const [name, source] = featRef.split('|')
			const has = ctx.chosenFeats.some(
				(f) => f.name.toLowerCase() === name.toLowerCase() && (!source || f.source.toLowerCase() === source.toLowerCase()),
			)
			if (!has) failures.push(`the feat "${name}"`)
		}
	}
	if (entry.featCategory) {
		for (const cat of entry.featCategory) {
			if (!ctx.chosenFeats.some((f) => f.category === cat)) failures.push(cat in FEAT_CATEGORY_LABELS ? `a ${FEAT_CATEGORY_LABELS[cat]} feat` : `a feat from category ${cat}`)
		}
	}
	const conflicts: string[] = []
	if (entry.exclusiveFeatCategory) {
		for (const cat of entry.exclusiveFeatCategory) {
			if (ctx.chosenFeats.some((f) => f.category === cat)) conflicts.push(cat in FEAT_CATEGORY_LABELS ? `Already has a ${FEAT_CATEGORY_LABELS[cat]}.` : `Already has a feat from category ${cat}.`)
		}
	}
	// D194: `campaign` is never unmet — the app tracks no campaign; the picker shows it as a note (featCampaignNote).

	const parts = [...(failures.length > 0 ? [`Requires ${failures.join(', ')}.`] : []), ...conflicts]
	return parts.length > 0 ? parts.join(' ') : null
}

/**
 * D19: the feat list is never filtered by category — every feat is offered,
 * ineligible ones say why. `feat.prerequisite` (when present) is an array of
 * alternatives; the feat is eligible if ANY one alternative is fully met.
 */
/** "Ravenloft campaign" for a feat whose prerequisite names a campaign (D194), else null. */
export function featCampaignNote(feat: FeatEntry): string | null {
	const campaigns = [...new Set((feat.prerequisite ?? []).flatMap((entry) => entry.campaign ?? []))]
	return campaigns.length > 0 ? `${campaigns.join('/')} campaign` : null
}

export function evaluateFeatPrerequisites(feat: FeatEntry, ctx: PrerequisiteContext): PrerequisiteResult {
	if (!feat.prerequisite || feat.prerequisite.length === 0) return { eligible: true, reasons: [] }

	const reasons = feat.prerequisite.map((entry) => evaluateEntry(entry, ctx)).filter((r): r is string => r !== null)
	const eligible = reasons.length < feat.prerequisite.length
	return { eligible, reasons: eligible ? [] : reasons }
}

const ABILITY_SCORE_REQUIREMENT = new RegExp(`(${Object.values(ABILITY_FULL_NAME).join('|')}) (\\d+)\\+`, 'g')

/** W18: the unmet reasons, short: "needs STR 13 or needs DEX 13", "already has a Dark Gift". Alternatives are OR'd. */
export function unmetPrerequisiteText(result: PrerequisiteResult): string {
	return result.reasons
		.map((reason) =>
			reason
				.replace(/\.$/, '')
				.split('. ')
				.map((part) => part.replace(/^Requires /, 'needs ').replace(/^Already /, 'already '))
				.join(', ')
				.replace(ABILITY_SCORE_REQUIREMENT, (_, name: string, score: string) => {
					const abbreviation = (Object.keys(ABILITY_FULL_NAME) as AbilityAbbreviation[]).find((key) => ABILITY_FULL_NAME[key] === name)!
					return `${abbreviation.toUpperCase()} ${score}`
				}),
		)
		.join(' or ')
}

export const FEAT_CATEGORY_LABELS: Record<string, string> = { O: 'Origin', G: 'General', FS: 'Fighting Style', EB: 'Epic Boon', DG: 'Dark Gift', D: 'Dragonmark', 'FS:P': 'Fighting Style (Paladin)', 'FS:R': 'Fighting Style (Ranger)' }

export const featCategoryLabel = (code: string): string => FEAT_CATEGORY_LABELS[code] ?? code

export interface FeatOffer {
	feat: FeatEntry
	result: PrerequisiteResult
	/** A non-repeatable feat the character already has. */
	held: boolean
}

export const featRefKey = (feat: { name: string; source: string }): string => `${feat.name}|${feat.source}`.toLowerCase()

/** D255: the same feat name from two books is one feat for "already taken". */
export const sameFeatName = (a: { name: string }, b: { name: string }): boolean => a.name.toLowerCase() === b.name.toLowerCase()

/** The categories of `chosen`, looked up in `feats`, as the feat/category prerequisites read them. */
export function chosenFeatRefs(feats: readonly FeatEntry[], chosen: readonly { name: string; source: string }[]): ChosenFeatRef[] {
	const granted = (rows: Record<string, boolean>[] | undefined) => (rows ?? []).flatMap((row) => Object.keys(row).filter((key) => row[key]))
	return chosen.map((feat) => {
		const entry = feats.find((candidate) => featRefKey(candidate) === featRefKey(feat))
		return {
			name: feat.name,
			source: feat.source,
			category: entry?.category ?? '',
			armorProficiencies: granted(entry?.armorProficiencies),
			weaponProficiencies: granted(entry?.weaponProficiencies),
		}
	})
}

/** Every feat with its prerequisite result (Manage Feats and the wizard's ASI / Feat step). `chosen` feeds the feat/category prerequisites; it defaults to `held`. */
export function featOffers(
	feats: readonly FeatEntry[],
	held: readonly { name: string; source: string }[],
	ctx: Omit<PrerequisiteContext, 'chosenFeats'>,
	chosen: readonly { name: string; source: string }[] = held,
): FeatOffer[] {
	const heldNames = new Set(held.map((feat) => feat.name.toLowerCase()))
	const chosenFeats = chosenFeatRefs(feats, chosen)
	return feats.map((feat) => ({ feat, result: evaluateFeatPrerequisites(feat, { ...ctx, chosenFeats }), held: !feat.repeatable && heldNames.has(feat.name.toLowerCase()) }))
}
