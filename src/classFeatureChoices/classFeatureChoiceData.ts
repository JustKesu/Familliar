/*
 * The class features whose own text carries a "pick one version of this
 * feature" choice (D21): Cleric's Divine Order (1), Druid's Primal Order (1)
 * and Elemental Fury (7).
 *
 * Two structural tests select them, so no feature is named in code here.
 * A class feature qualifies when its `options` node
 *   1. carries a `count` — without one the node is a plain container for
 *      sub-parts the character receives ALL of, not a choice
 *      (scripts/investigate-options-count.js: 9 of the 20 options nodes in
 *      the data carry a count, 11 do not); and
 *   2. holds nothing but `refClassFeature` pointers — a counted node of
 *      `refOptionalfeature` pointers is an optionalfeatureProgression list
 *      (Sorcerer Metamagic, Warlock Eldritch Invocations) that
 *      ClassOptionalFeaturePicker already owns, and building a second picker
 *      over it would duplicate that step.
 * scripts/investigate-class-feature-choice-kind.js confirms the two tests
 * select exactly these three, with no mixed-kind node to break them.
 */

import { loadDataFile } from '../dataLoader/dataLoader'
import { loadResolverData, resolveRef, type ResolverData } from '../featureResolver'
import { extractClassSpellList } from '../spells/classSpellListData'
import { compareText } from '../text/compareText'
// Type-only: this module still fetches nothing on anyone's behalf (D38).
import type { CharacterClassFeatureChoice } from '../storage/character'

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * D463 manual table: features that offer "one of the following options of your choice" while their node carries no
 * `count`, so the structural test above misses them and rule 3 of D87 would grant every option.
 */
const UNMARKED_CHOICES: ReadonlySet<string> = new Set(['Blessed Strikes|Cleric|XPHB'])

export function isUnmarkedChoice(featureName: string, className: string, classSource: string): boolean {
	return UNMARKED_CHOICES.has(`${featureName}|${className}|${classSource}`)
}

/** D463 (PHB 2024): Mystic Arcanum gives one Warlock spell of this level at each of these Warlock levels. */
export const MYSTIC_ARCANUM = 'Mystic Arcanum'
const ARCANUM_SPELL_LEVELS: Readonly<Record<number, number>> = { 11: 6, 13: 7, 15: 8, 17: 9 }

function arcanumSpellLevel(featureName: unknown, className: string, classSource: string, level: number): number | null {
	return featureName === MYSTIC_ARCANUM && className === 'Warlock' && classSource === 'XPHB' ? (ARCANUM_SPELL_LEVELS[level] ?? null) : null
}

/** The stored name says the spell level: one class's choices are told apart by featureName alone. */
export function arcanumFeatureName(spellLevel: number): string {
	return `${MYSTIC_ARCANUM} (level ${spellLevel} spell)`
}

export function isArcanumChoice(choice: { featureName: string }): boolean {
	return choice.featureName.startsWith(`${MYSTIC_ARCANUM} (`)
}

/** One alternative the player may pick, with the text of the feature it points at (D51 resolves it; D43 keeps an unresolved one visible). */
export interface ClassFeatureChoiceOption {
	uid: string
	name: string
	/** Set for a spell option only: the stored pick then names the spell's source too. */
	source?: string
	entries: unknown[]
	found: boolean
}

export interface ClassFeatureChoice {
	featureName: string
	className: string
	classSource: string
	/** D22 — the level the FEATURE is granted at, stored with the pick so a level 8 character can tell its level 1 choice from its level 7 one. */
	grantedAtLevel: number
	count: number
	options: ClassFeatureChoiceOption[]
	/** The parent feature's own text — the Features tab's row for it (D184), since D87 rule 3 keeps the parent out of the granted list. */
	featureEntries?: unknown[]
	/** D463: set for a Mystic Arcanum choice, whose options are the Warlock spells of this level. */
	spellLevel?: number
}

/** The refs of an UNMARKED_CHOICES feature: the first nested list holding nothing but class feature pointers. */
function findRefList(node: unknown): string[] | null {
	const children = Array.isArray(node) ? node : isRecord(node) ? (Array.isArray(node['entries']) ? node['entries'] : []) : []
	const uids = children.map(classFeatureRefUid)
	if (uids.length > 0 && uids.every((uid): uid is string => uid !== null)) return uids
	for (const child of children) {
		const found = findRefList(child)
		if (found) return found
	}
	return null
}

/** What a feature's text offers to choose from, or null when it offers no choice of class features. */
function offeredRefs(feature: Record<string, unknown>, className: string, classSource: string): { count: number; uids: string[] } | null {
	if (isUnmarkedChoice(String(feature['name']), className, classSource)) {
		const uids = findRefList(feature['entries'])
		return uids && { count: 1, uids }
	}
	const node = findOptionsNode(feature['entries'])
	const count = node?.['count']
	const entries = node?.['entries']
	if (typeof count !== 'number' || !Array.isArray(entries) || entries.length === 0) return null
	const uids = entries.map(classFeatureRefUid)
	return uids.every((uid): uid is string => uid !== null) ? { count, uids } : null
}

function findOptionsNode(node: unknown): Record<string, unknown> | null {
	if (Array.isArray(node)) {
		for (const child of node) {
			const found = findOptionsNode(child)
			if (found) return found
		}
		return null
	}
	if (!isRecord(node)) return null
	if (node['type'] === 'options') return node
	for (const key of Object.keys(node)) {
		const found = findOptionsNode(node[key])
		if (found) return found
	}
	return null
}

/** A ref node's uid lives in a field named after the kind — `refClassFeature` carries it in `classFeature` (scanRefs.ts's REF_FIELD encodes the same mapping). */
function classFeatureRefUid(entry: unknown): string | null {
	if (!isRecord(entry) || entry['type'] !== 'refClassFeature') return null
	const uid = entry['classFeature']
	return typeof uid === 'string' && uid !== '' ? uid : null
}

/**
 * Pure (D38): every file this reads is passed in. `classFeatures` is
 * class-features.json, `resolverData` the four files a ref* may point into, `spells`
 * spells.json — needed only for the options of a Mystic Arcanum choice, empty without it.
 */
export function classFeatureChoicesFrom(
	classFeatures: unknown,
	resolverData: ResolverData,
	className: string,
	classSource: string,
	level: number,
	spells: unknown = null,
): ClassFeatureChoice[] {
	if (!Array.isArray(classFeatures)) return []

	const choices: ClassFeatureChoice[] = []
	for (const feature of classFeatures) {
		if (!isRecord(feature)) continue
		if (feature['className'] !== className || feature['classSource'] !== classSource) continue

		const grantedAtLevel = feature['level']
		if (typeof grantedAtLevel !== 'number' || grantedAtLevel > level) continue

		const spellLevel = arcanumSpellLevel(feature['name'], className, classSource, grantedAtLevel)
		if (spellLevel !== null) {
			choices.push({
				featureName: arcanumFeatureName(spellLevel),
				className,
				classSource,
				grantedAtLevel,
				count: 1,
				options: arcanumOptions(spells, className, classSource, spellLevel),
				spellLevel,
			})
			continue
		}

		const offered = offeredRefs(feature, className, classSource)
		if (!offered) continue

		const featureName = feature['name']
		if (typeof featureName !== 'string') continue

		choices.push({
			featureName,
			className,
			classSource,
			grantedAtLevel,
			count: offered.count,
			options: offered.uids.map((uid) => {
				const resolved = resolveRef({ kind: 'classFeature', uid }, resolverData)
				// D43: an unresolved target still shows under its uid's own name rather than vanishing from the list.
				return resolved
					? { uid, name: resolved.name, entries: resolved.entries, found: true }
					: { uid, name: uid.split('|')[0], entries: [], found: false }
			}),
			featureEntries: Array.isArray(feature['entries']) ? feature['entries'] : [],
		})
	}

	return choices.sort((a, b) => a.grantedAtLevel - b.grantedAtLevel || compareText(a.featureName, b.featureName))
}

function arcanumOptions(spells: unknown, className: string, classSource: string, spellLevel: number): ClassFeatureChoiceOption[] {
	if (!Array.isArray(spells)) return []
	return extractClassSpellList(spells, className, classSource)
		.filter((spell) => spell.level === spellLevel)
		.map((spell) => {
			const raw: unknown = spells.find((entry) => isRecord(entry) && entry['name'] === spell.name && entry['source'] === spell.source)
			const entries = isRecord(raw) && Array.isArray(raw['entries']) ? raw['entries'] : null
			return { uid: `${spell.name}|${spell.source}`, name: spell.name, source: spell.source, entries: entries ?? [], found: entries !== null }
		})
		.sort((a, b) => compareText(a.name, b.name))
}

/** spells.json only for a Warlock high enough to have an arcanum. */
async function loadArcanumSpells(classes: readonly { className: string; classSource: string; level: number }[]): Promise<unknown> {
	return classes.some((entry) => entry.className === 'Warlock' && entry.classSource === 'XPHB' && entry.level >= 11) ? loadDataFile('data/spells.json') : null
}

/** class-features.json is read straight off ResolverData — loadResolverData already fetches it, so there is no second request to make (D39). */
export async function loadClassFeatureChoices(className: string, classSource: string, level: number): Promise<ClassFeatureChoice[]> {
	const [resolverData, spells] = await Promise.all([loadResolverData(), loadArcanumSpells([{ className, classSource, level }])])
	return classFeatureChoicesFrom(resolverData.classFeatures, resolverData, className, classSource, level, spells)
}

/**
 * Whether every granted choice has as many picks as its own `count` — the
 * class step's completion gate. Lives here rather than in the picker so the
 * gate and the UI evaluate the same function, the same way
 * areClassOptionalFeaturesComplete sits in optionalFeatureData.ts.
 */
export function areClassFeatureChoicesComplete(choices: ClassFeatureChoice[], value: CharacterClassFeatureChoice[]): boolean {
	return choices.every((choice) => value.filter((entry) => entry.featureName === choice.featureName).length === choice.count)
}

/** A stored pick joined to the text of the option it names — what the sheet displays. */
export interface ChosenClassFeatureChoice {
	featureName: string
	className: string
	grantedAtLevel: number
	optionName: string
	entries: unknown[]
	found: boolean
	/** The parent feature's text; empty when the class no longer offers the choice. */
	featureEntries: unknown[]
	/** D463: the class offers this choice and nothing is stored for it (a character made before the choice existed). */
	unchosen?: true
}

/**
 * Joins the character's stored picks to the offered options, so the option's
 * TEXT is re-derived rather than duplicated into storage — the pick records
 * only which option was chosen (see CharacterClassFeatureChoice).
 *
 * A pick naming an option the class no longer offers (level lowered, data
 * changed) is kept with `found: false` rather than dropped: D43 — the sheet
 * says the text is missing instead of quietly showing one fewer feature.
 */
export function chosenClassFeatureChoicesFrom(character: ChoiceBearingCharacter, resolverData: ResolverData, spells: unknown = null): ChosenClassFeatureChoice[] {
	const stored = character.classFeatureChoices ?? []
	if (stored.length === 0) return []

	return stored.map((pick) => {
		const characterClass = character.classes.find((entry) => entry.className === pick.className && entry.classSource === pick.classSource)
		const offered = characterClass
			? classFeatureChoicesFrom(resolverData.classFeatures, resolverData, pick.className, pick.classSource, characterClass.level, spells).find(
					(choice) => choice.featureName === pick.featureName,
				)
			: undefined
		const option = offered?.options.find((candidate) => candidate.name === pick.optionName && (pick.optionSource === undefined || candidate.source === pick.optionSource))
		return {
			featureName: pick.featureName,
			className: pick.className,
			grantedAtLevel: pick.grantedAtLevel,
			optionName: pick.optionName,
			entries: option?.entries ?? [],
			found: option?.found ?? false,
			featureEntries: offered?.featureEntries ?? [],
		}
	})
}

/** The subset of Character this join needs — the sheet's own Character satisfies it structurally. */
interface ChoiceBearingCharacter {
	classes: { className: string; classSource: string; level: number }[]
	classFeatureChoices?: CharacterClassFeatureChoice[]
}

export async function loadChosenClassFeatureChoices(character: ChoiceBearingCharacter): Promise<ChosenClassFeatureChoice[]> {
	const [resolverData, spells] = await Promise.all([loadResolverData(), loadArcanumSpells(character.classes)])
	return [...chosenClassFeatureChoicesFrom(character, resolverData, spells), ...unchosenClassFeatureChoicesFrom(character, resolverData)]
}

/** D463: the choices the character's levels offer and nothing is stored for, so the sheet can say so (D43). */
export function unchosenClassFeatureChoicesFrom(character: ChoiceBearingCharacter, resolverData: ResolverData): ChosenClassFeatureChoice[] {
	const stored = character.classFeatureChoices ?? []
	return character.classes.flatMap(({ className, classSource, level }) =>
		classFeatureChoicesFrom(resolverData.classFeatures, resolverData, className, classSource, level)
			.filter((choice) => !stored.some((pick) => pick.className === className && pick.classSource === classSource && pick.featureName === choice.featureName))
			.map((choice) => ({
				featureName: choice.featureName,
				className,
				grantedAtLevel: choice.grantedAtLevel,
				optionName: 'Not chosen yet',
				entries: [],
				found: false,
				featureEntries: choice.featureEntries ?? [],
				unchosen: true as const,
			})),
	)
}
