/*
 * Build order step 8, slice 8d2: what does level N add?
 *
 * Every existing answer in this app is CUMULATIVE — "what does the character
 * have up to level N". The per-level answer is the difference between two such
 * calls, one at N and one at N-1, so no hand-written table of levels exists
 * here and none is needed (D101). Pure (D38): classes.json and the four
 * resolver files are passed in, nothing is fetched.
 *
 * No UI shape crosses this boundary: the result is counts, names and levels.
 * Mapping a step's answer onto the wizard's own visibility rules is slice 8d3's
 * job, and this module must stay testable without one.
 *
 * The D46 survey run before writing this
 * (scripts/investigate-closure-level-drift.js) asked whether
 * grantedClassFeaturesFrom's transitive closure can reach a feature whose own
 * `level` differs from the level of the feature that seeded it. It can: 45 of
 * 338 plain-text ref edges cross levels, every one of them DOWNWARD (a level-3
 * subclass wrapper such as Cleric's Order Domain pulling in its own level-1
 * features); none reaches upward. So "features new at level N" is NOT the
 * closure filtered to `level === N` — that would drop those 45 — and the
 * difference of two whole closures, keyed by feature id, is what this module
 * takes.
 *
 * A subclass is stripped from the N-1 side whenever the class chooses its
 * subclass at a level above N-1 (subclassLevelFor). Without that, a level-1
 * subclass feature of a subclass first taken at 3 would count as already held
 * at level 2, and every choice that subclass carries would silently vanish
 * from the level-3 answer.
 */

import { wildShapeLimits } from '../beasts/wildShapeData'
import { computeSpellCounts } from '../calculation/spellCounts'
import { classFeatureChoicesFrom, isArcanumChoice } from '../classFeatureChoices/classFeatureChoiceData'
import { WIZARD_STEPS, type WizardStep } from '../creation/wizardState'
import { loadDataFile } from '../dataLoader/dataLoader'
import { expertiseEligibilityFor } from '../expertise/expertiseData'
import { featAsiGrantsFor } from '../featAsi/featAsiData'
import { loadResolverData, type ResolverData } from '../featureResolver'
import { CLASS_FEATURE_LANGUAGE_GRANTS, classFeatureLanguageGrantsFor } from '../languages/classFeatureLanguages'
import { ELEGANT_COURTIER_LEVEL, hasElegantCourtier, kenseiSlotsFor } from '../kensei/kensei'
import { GENIE_SUBCLASS, isGenieClass } from '../genie/genie'
import { DIVINE_SOUL_SUBCLASS, isDivineSoulClass } from '../divineSoul/divineSoul'
import { CLASS_TOOL_CHOICE_GRANTS, classToolGrantsFor } from '../toolProficiencies/classToolChoices'
import { SUBCLASS_SKILL_GRANTS, subclassSkillChoiceCount, subclassSkillGrantOwner, subclassSkillGrantsFor } from '../classSkills/subclassSkillGrants'
import { grantsFightingStyleAt } from '../fightingStyle/fightingStyleData'
import { masteryCountFor } from '../masteries/masteryData'
import { classOptionalFeatureGrantsFor, optionalFeatureChoicesFor } from '../optionalFeatures/optionalFeatureData'
import { holdsSwappableOption, holdsSwappableSubclassOption, SWAPPABLE_STYLE_CLASS, SWAPPABLE_SUBCLASS_OPTION_TYPES, swappableFightingStyle } from '../optionalFeatures/optionSwap'
import { grantedClassFeaturesFrom } from '../sheet/grantedClassFeatures'
import { hasSpellbook } from '../sheet/manageSpellsData'
import { spellbookEntriesOwed } from '../creation/wizardSpellbook'
import { extractSpellCountClassData } from '../spells/spellCountClassData'
import { subclassSpellChoiceShape, unlockedSubclassSpellChoiceSlots } from '../spells/subclassSpellChoiceData'
import type { Character, CharacterClass } from '../storage/character'
import { subclassLevelFor } from '../subclass/subclassData'
import { multiclassPickShape, type MulticlassPickShape } from '../multiclass/multiclassPicks'
import { totalCharacterLevel } from '../calculation/characterLevel'
import { MAX_CHARACTER_LEVEL as MAX_LEVEL } from './levelUpSteps'

/**
 * 'adds'    — the step collects something new at this level; `count` says how much.
 * 'none'    — the step exists at this level but its cumulative total is unchanged.
 * 'never'   — the step can never add anything after character creation.
 * 'unknown' — D43: the data needed could not be read. Never collapsed into 'none'.
 */
export type LevelGainStatus = 'adds' | 'none' | 'never' | 'unknown'

/** One contributor to a step's count, named as the data names it. */
export interface LevelGainPart {
	name: string
	count: number
}

export interface LevelGain {
	status: LevelGainStatus
	/** How many new picks the step asks for at this level. 0 for every status but 'adds'. */
	count: number
	/** What made up `count` — empty unless status is 'adds'. */
	parts: LevelGainPart[]
	/** Why the answer is 'never' or 'unknown'. Absent for 'adds' and 'none'. */
	reason?: string
	/** D177: on the languages step's 'unknown', the subclasses whose choice at this level would owe a pick. */
	owingSubclasses?: readonly string[]
	/** D345: a held option of this step may be replaced at this level, so the step is walked even at 'none'. */
	swappable?: boolean
}

/** A class or subclass feature the character gains at this level. No wizard step collects these; they are what the level grants outright. */
export interface NewFeature {
	id: string
	name: string
	/** The feature's own `level` field, which is NOT always the level it arrives at — see the module comment. */
	level: number
	kind: 'class' | 'subclass'
}

/** D328: the class that takes the new level — one the character has, or a new one at class level 1. */
export interface LevelUpClass {
	className: string
	classSource: string
}

export interface LevelGains {
	/** The character level the level up reaches. */
	level: number
	/** D328: the target class's own level after it — what every class-keyed grant is read at. */
	classLevel: number
	className: string
	classSource: string
	/**
	 * Non-null when the whole question cannot be answered (no class, a level
	 * above 20, a class missing from classes.json). Every step then carries
	 * 'unknown' with this same reason and `newFeatures` is empty — never a zero
	 * that reads like "adds nothing".
	 */
	unresolved: string | null
	newFeatures: NewFeature[]
	steps: Record<WizardStep, LevelGain>
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function adds(parts: LevelGainPart[]): LevelGain {
	const kept = parts.filter((part) => part.count > 0)
	const count = kept.reduce((total, part) => total + part.count, 0)
	return count > 0 ? { status: 'adds', count, parts: kept } : { status: 'none', count: 0, parts: [] }
}

function never(reason: string): LevelGain {
	return { status: 'never', count: 0, parts: [], reason }
}

function unknownGain(reason: string): LevelGain {
	return { status: 'unknown', count: 0, parts: [], reason }
}

function everyStep(gain: LevelGain): Record<WizardStep, LevelGain> {
	return Object.fromEntries(WIZARD_STEPS.map((step) => [step, gain])) as Record<WizardStep, LevelGain>
}

interface ClassEntryFields {
	subclassTitle: string | null
}

function findClassEntry(parsedClasses: unknown[], className: string, classSource: string): ClassEntryFields | null {
	const entry = parsedClasses.find(
		(candidate) => isRecord(candidate) && candidate['entryType'] === 'class' && candidate['name'] === className && candidate['source'] === classSource,
	)
	if (!isRecord(entry)) return null
	return { subclassTitle: typeof entry['subclassTitle'] === 'string' ? entry['subclassTitle'] : null }
}

/** The stored subclass NAME resolved back to its classes.json entry — storage keeps no source, and every count below needs one. */
function findSubclassSource(parsedClasses: unknown[], className: string, classSource: string, subclassName: string): string | null {
	const entry = parsedClasses.find(
		(candidate) =>
			isRecord(candidate) &&
			candidate['entryType'] === 'subclass' &&
			candidate['className'] === className &&
			candidate['classSource'] === classSource &&
			typeof candidate['name'] === 'string' &&
			candidate['name'].toLowerCase() === subclassName.toLowerCase(),
	)
	if (!isRecord(entry)) return null
	return typeof entry['source'] === 'string' ? entry['source'] : null
}

/**
 * The character with `target` at class level `level` (0 = without it): the
 * subclass present only once the class actually chooses one. Other classes and
 * everything else are carried unchanged — a choice already recorded is a fact
 * about the character, not a guess about a level.
 */
function characterAtLevel(character: Character, target: CharacterClass, level: number, subclassGrantLevel: number | null): Character {
	const keepSubclass = subclassGrantLevel === null || level >= subclassGrantLevel
	const atLevel = { ...target, level, subclass: keepSubclass ? target.subclass : null }
	const held = character.classes.includes(target)
	const classes = held
		? character.classes.flatMap((entry) => (entry !== target ? [entry] : level > 0 ? [atLevel] : []))
		: level > 0
			? [...character.classes, atLevel]
			: character.classes
	return { ...character, classes }
}

/** The subclass in force at `level`, or null before the class chooses one. */
function subclassAtLevel(
	name: string | null,
	level: number,
	subclassGrantLevel: number | null,
	subclassSource: string | null,
): { name: string; source: string } | null {
	if (!name || subclassSource === null) return null
	if (subclassGrantLevel !== null && level < subclassGrantLevel) return null
	return { name, source: subclassSource }
}

/**
 * What the wizard's every step collects at `level` that it did not already
 * collect at `level - 1`, plus the features the level grants outright.
 *
 * `parsedClasses` is classes.json; `resolverData` carries class-features.json,
 * subclass-features.json, optional-features.json and feats.json.
 */
export function levelGainsFor(
	stored: Character,
	target: LevelUpClass,
	parsedClasses: unknown,
	resolverData: ResolverData,
	chosenSubclass: string | null = null,
): LevelGains {
	if (!Array.isArray(parsedClasses)) throw new Error('classes.json: expected a top-level array.')

	const { className, classSource } = target
	const isTarget = (entry: CharacterClass) => entry.className === className && entry.classSource === classSource
	// D411: the subclass the Class step chose at this level is read as if already held.
	const character = chosenSubclass === null ? stored : { ...stored, classes: stored.classes.map((entry) => (isTarget(entry) ? { ...entry, subclass: chosenSubclass } : entry)) }
	const held = character.classes.find(isTarget)
	const level = totalCharacterLevel(character.classes) + 1
	const classLevel = (held?.level ?? 0) + 1
	const header = { level, classLevel, className, classSource }

	const blocked = unresolvedReason(character, target, level, classLevel, parsedClasses)
	if (blocked !== null) {
		return { ...header, unresolved: blocked, newFeatures: [], steps: everyStep(unknownGain(blocked)) }
	}

	// D328: a class the character does not have yet joins at class level 1.
	const characterClass: CharacterClass = held ?? { className, classSource, subclass: chosenSubclass, level: 0 }
	const isNewClass = held === undefined
	const previous = classLevel - 1
	const classEntry = findClassEntry(parsedClasses, className, classSource)
	const subclassGrantLevel = subclassLevelFor(parsedClasses, resolverData.classFeatures, className, classSource)
	const subclassSource = characterClass.subclass ? findSubclassSource(parsedClasses, className, classSource, characterClass.subclass) : null
	const subclassUnreadable = characterClass.subclass !== null && subclassSource === null

	const now = characterAtLevel(character, characterClass, classLevel, subclassGrantLevel)
	const before = characterAtLevel(character, characterClass, previous, subclassGrantLevel)

	return {
		...header,
		unresolved: null,
		newFeatures: newFeaturesBetween(before, now, parsedClasses, resolverData),
		steps: {
			class: withClassStepSwap(
				classStepGain(
					characterClass,
					classLevel,
					previous,
					parsedClasses,
					resolverData,
					{ subclassGrantLevel, subclassSource, subclassUnreadable },
					classEntry?.subclassTitle ?? null,
				),
				character,
				characterClass,
				resolverData,
			),
			species: never('A species, its variant, its skills and its spellcasting ability are all chosen at creation; nothing in species.json is keyed to character level.'),
			background: never('A background, its ability-bonus distribution and its tool proficiency are all chosen at creation.'),
			expertise: expertiseStepGain(resolverData, className, classSource, classLevel, previous),
			// D172: the creation picks never grow; a class feature's free picks (Deft Explorer at Ranger 2) arrive with its level.
			languages: languagesStepGain(className, classSource, classLevel, subclassGrantLevel, characterClass.subclass, isNewClass, parsedClasses, heldToolNames(character), character.genieKind === undefined, character.divineSoulAffinity === undefined),
			abilities: never('Ability scores are set at creation. A later level raises them only through the featAsi step, never through this one.'),
			spells: spellsStepGain(before, now, parsedClasses, classLevel, previous, {
				subclassGrantLevel,
				subclassSource,
				subclassUnreadable,
				className,
				classSource,
				subclassName: characterClass.subclass,
			}),
			classOptionalFeatures: classOptionalFeaturesStepGain(parsedClasses, className, classSource, classLevel, previous, character),
			featAsi: featAsiStepGain(resolverData, className, classSource, classLevel),
			hitPoints: hitPointsStepGain(level),
			equipment: never('Starting equipment is a one-time grant taken at creation (D100); the inventory after that is play state the sheet edits.'),
			review: never('The review step collects nothing at any level — it is where the save happens.'),
		},
	}
}

/** D176: the tools a `replaces` grant counts as already held — the same ones wizardToolGrants reads, so the step is walked exactly when it has a slot. */
function heldToolNames(character: Character): string[] {
	return [
		...(character.background?.toolProficiency ? [character.background.toolProficiency] : []),
		...(character.toolChoices ?? []).filter((choice) => choice.grantedBy !== 'artificerSubclass').map((choice) => choice.name),
	]
}

/**
 * D172: the creation picks never grow; a class feature's free picks (Deft Explorer at Ranger 2) arrive with its level.
 * D174: so do the class tool picks — and a subclass's (Battle Master at 3), which the stored character cannot show yet
 * while the subclass is still to be chosen at this very level, so that case is walked as unknown rather than skipped.
 */
function languagesStepGain(
	className: string,
	classSource: string,
	level: number,
	subclassGrantLevel: number | null,
	subclass: string | null,
	isNewClass: boolean,
	parsedClasses: unknown[],
	heldTools: readonly string[],
	genieKindMissing: boolean,
	affinityMissing: boolean,
): LevelGain {
	const start = { className, classSource, level, subclass }
	// D328: a class's own (non-subclass) tool picks are its starting proficiencies (D170), which a class joined later never gets.
	const toolGrants = classToolGrantsFor([start], heldTools).filter((grant) => !isNewClass || grant.subclass !== undefined)
	let multiclass: MulticlassPickShape | null = null
	if (isNewClass) {
		try {
			multiclass = multiclassPickShape(parsedClasses, className, classSource)
		} catch (error) {
			return unknownGain(error instanceof Error ? error.message : String(error))
		}
	}
	const parts: LevelGainPart[] = [
		// D330: the multiclass skill/tool pick of multiclassing.proficienciesGained.
		{ name: `${className} multiclass skill`, count: multiclass?.skills?.count ?? 0 },
		{ name: `${className} multiclass instrument`, count: multiclass?.tools?.count ?? 0 },
		...classFeatureLanguageGrantsFor([start]).flatMap((grant) => (grant.choice && grant.level === level ? [{ name: grant.featureName, count: grant.choice.count }] : [])),
		...toolGrants.flatMap((grant) => (grant.level === level ? [{ name: `${grant.owner} tool`, count: grant.count }] : [])),
		...subclassSkillGrantsFor([start]).flatMap((grant) => (grant.choice && grant.level === level ? [{ name: `${subclassSkillGrantOwner(grant)} skill`, count: subclassSkillChoiceCount(grant) }] : [])),
		// D344: Kensei's 6/11/17 weapon; level 3's pair rides on the Kensei tool grant's subclass pending below.
		{ name: 'Kensei weapon', count: kenseiSlotsFor([start]).filter((slot) => slot.level === level).length },
		{ name: 'Elegant Courtier save (only if Wisdom saves are already proficient)', count: level === ELEGANT_COURTIER_LEVEL && hasElegantCourtier([start]) ? 1 : 0 },
		// D408: a Genie stored before GN-1 has no kind; any level up asks for it.
		{ name: 'Genie kind (not chosen yet)', count: genieKindMissing && isGenieClass(start) ? 1 : 0 },
		// D460: likewise a Divine Soul stored with no affinity.
		{ name: 'Divine Soul affinity (not chosen yet)', count: affinityMissing && isDivineSoulClass(start) ? 1 : 0 },
	]
	const gain = adds(parts)
	if (gain.status === 'adds' || subclass !== null || subclassGrantLevel !== level) return gain
	// D176: the language picks too (Mastermind); an Artificer subclass's pick is owed only for a tool already held. D177: and the skill picks.
	const pending = [
		...CLASS_TOOL_CHOICE_GRANTS.filter((grant) => grant.className === className && grant.classSource === classSource).map((grant) => ({ ...grant, conditional: grant.replaces !== undefined })),
		...CLASS_FEATURE_LANGUAGE_GRANTS.filter((grant) => grant.choice && grant.className === className && classSource === 'XPHB').map((grant) => ({ ...grant, conditional: false })),
		...SUBCLASS_SKILL_GRANTS.filter((grant) => grant.choice && grant.className === className && classSource === 'XPHB').map((grant) => ({ ...grant, conditional: false })),
		// D407: The Genie's kind is picked on the languages step, like the Elegant Courtier save.
		...(className === 'Warlock' && classSource === 'XPHB' ? [{ subclass: GENIE_SUBCLASS, level, conditional: false }] : []),
		...(className === 'Sorcerer' && classSource === 'XPHB' ? [{ subclass: DIVINE_SOUL_SUBCLASS, level, conditional: false }] : []),
	].filter((grant) => grant.subclass && grant.level === level)
	if (pending.length === 0) return gain
	const names = [...new Set(pending.map((grant) => (grant.conditional ? `${grant.subclass} (only for a subclass tool already held)` : grant.subclass)))]
	return {
		...unknownGain(`The subclass is chosen at this level, and ${names.join(' / ')} grants a tool, language, skill, genie kind or affinity pick.`),
		owingSubclasses: [...new Set(pending.flatMap((grant) => (grant.subclass ? [grant.subclass] : [])))],
	}
}

function unresolvedReason(character: Character, target: LevelUpClass, level: number, classLevel: number, parsedClasses: unknown[]): string | null {
	if (character.classes.length === 0) return 'This character has no class.'
	if (level > MAX_LEVEL) return `Level ${level} is above the highest character level (${MAX_LEVEL}).`
	if (classLevel > MAX_LEVEL) return `${target.className} level ${classLevel} is above the highest class level (${MAX_LEVEL}).`
	const { className, classSource } = target
	if (findClassEntry(parsedClasses, className, classSource) === null) {
		return `No entry for class "${className}" (${classSource}) in classes.json.`
	}
	return null
}

function newFeaturesBetween(before: Character, now: Character, parsedClasses: unknown, resolverData: ResolverData): NewFeature[] {
	const held = new Set(grantedClassFeaturesFrom(before, parsedClasses, resolverData).map((feature) => feature.id))
	return grantedClassFeaturesFrom(now, parsedClasses, resolverData)
		.filter((feature) => !held.has(feature.id))
		.map(({ id, name, level, kind }) => ({ id, name, level, kind }))
}

/** Where in the class's own progression a subclass sits, and whether the stored one could be read at all. */
interface SubclassContext {
	subclassGrantLevel: number | null
	subclassSource: string | null
	subclassUnreadable: boolean
}

/**
 * The class step carries six different collections (D13, D21, D97): the
 * subclass itself, a fighting style, weapon masteries, the subclass's own
 * optionalfeatureProgression picks, the D21 class-feature choices, and a
 * Druid's Wild Shape forms. Class SKILLS are not among them — the class grants
 * its skill proficiencies once, at level 1.
 */
function classStepGain(
	characterClass: CharacterClass,
	level: number,
	previous: number,
	parsedClasses: unknown[],
	resolverData: ResolverData,
	context: SubclassContext,
	subclassTitle: string | null,
): LevelGain {
	const { className, classSource } = characterClass

	if (context.subclassGrantLevel === null) {
		return unknownGain(`Cannot tell at which level "${className}" (${classSource}) chooses a subclass: no subclassTitle on the class, or no class feature of that name.`)
	}
	if (context.subclassUnreadable) {
		return unknownGain(`Subclass "${characterClass.subclass}" is not in classes.json, so nothing it grants at level ${level} can be counted.`)
	}

	const parts: LevelGainPart[] = []

	if (context.subclassGrantLevel === level) parts.push({ name: subclassTitle ?? 'Subclass', count: 1 })

	if (grantsFightingStyleAt(resolverData.classFeatures, className, classSource) === level) {
		parts.push({ name: 'Fighting Style', count: 1 })
	}

	// masteryCountFor is null both for a class without Weapon Mastery and for a level below the grant — both are "no picks", and the class itself was found above.
	const masteryNow = masteryCountFor(parsedClasses, className, classSource, level) ?? 0
	const masteryBefore = masteryCountFor(parsedClasses, className, classSource, previous) ?? 0
	parts.push({ name: 'Weapon Mastery', count: masteryNow - masteryBefore })

	const subclassName = characterClass.subclass
	const formsNow = wildShapeLimits(className, level, subclassName)?.knownForms ?? 0
	const formsBefore = wildShapeLimits(className, previous, subclassName)?.knownForms ?? 0
	parts.push({ name: 'Wild Shape', count: formsNow - formsBefore })

	for (const choice of classFeatureChoicesFrom(resolverData.classFeatures, resolverData, className, classSource, level)) {
		if (choice.grantedAtLevel === level) parts.push({ name: choice.featureName, count: choice.count })
	}

	parts.push(subclassOptionalFeaturePart(characterClass, level, previous, parsedClasses, resolverData, context))

	return adds(parts)
}

/** The subclass's OWN optionalfeatureProgression (Battle Master maneuvers, Rune Knight runes) — the class's own progressions are the classOptionalFeatures step instead. */
function subclassOptionalFeaturePart(
	characterClass: CharacterClass,
	level: number,
	previous: number,
	parsedClasses: unknown[],
	resolverData: ResolverData,
	context: SubclassContext,
): LevelGainPart {
	const { className, classSource } = characterClass
	const countAt = (at: number): number => {
		const subclass = subclassAtLevel(characterClass.subclass, at, context.subclassGrantLevel, context.subclassSource)
		if (!subclass) return 0
		return (
			optionalFeatureChoicesFor(
				parsedClasses,
				resolverData.optionalFeatures,
				resolverData.feats,
				className,
				classSource,
				subclass.name,
				subclass.source,
				at,
			)?.count ?? 0
		)
	}
	return { name: characterClass.subclass ?? 'Subclass options', count: countAt(level) - countAt(previous) }
}

function expertiseStepGain(resolverData: ResolverData, className: string, classSource: string, level: number, previous: number): LevelGain {
	const countAt = (at: number): number => expertiseEligibilityFor(resolverData.classFeatures, className, classSource, at)?.count ?? 0
	return adds([{ name: 'Expertise', count: countAt(level) - countAt(previous) }])
}

interface SpellsContext extends SubclassContext {
	className: string
	classSource: string
	subclassName: string | null
}

function spellsStepGain(
	before: Character,
	now: Character,
	parsedClasses: unknown,
	level: number,
	previous: number,
	context: SpellsContext,
): LevelGain {
	if (context.subclassUnreadable) {
		return unknownGain(`Subclass "${context.subclassName}" is not in classes.json, so its spell choices at level ${level} cannot be counted.`)
	}

	const classData = extractSpellCountClassData(parsedClasses)
	const countsNow = computeSpellCounts(now, classData)
	// D328: a class joined at this level had no counts before; computeSpellCounts refuses a character with no class at all.
	const countsBefore = before.classes.length > 0 ? computeSpellCounts(before, classData) : ({ status: 'known', value: [] } as const)
	if (countsNow.status === 'unknown') return unknownGain(countsNow.reason)
	if (countsBefore.status === 'unknown') return unknownGain(countsBefore.reason)

	// D328: only the target class's own counts — the other classes are the same on both sides.
	const sum = (entries: readonly { className: string; classSource: string; cantripCount: number; leveledSpellCount: number }[], field: 'cantripCount' | 'leveledSpellCount'): number =>
		entries.filter((entry) => entry.className === context.className && entry.classSource === context.classSource).reduce((total, entry) => total + entry[field], 0)

	const parts: LevelGainPart[] = [
		{ name: 'Cantrips', count: sum(countsNow.value, 'cantripCount') - sum(countsBefore.value, 'cantripCount') },
		{ name: 'Leveled spells', count: sum(countsNow.value, 'leveledSpellCount') - sum(countsBefore.value, 'leveledSpellCount') },
		// D423: every Wizard level writes spells in the book, even one that prepares no more.
		{ name: 'Spellbook spells', count: hasSpellbook(context.className, context.classSource) ? (spellbookEntriesOwed('levelUp', level) ?? 0) : 0 },
	]

	const subclass = subclassAtLevel(context.subclassName, level, context.subclassGrantLevel, context.subclassSource)
	if (subclass) {
		const shape = subclassSpellChoiceShape(parsedClasses, subclass.name, subclass.source, context.className, context.classSource)
		const slotsNow = unlockedSubclassSpellChoiceSlots(shape, level).length
		// The same shape read at the earlier level, but only where the subclass was already held.
		const heldBefore = subclassAtLevel(context.subclassName, previous, context.subclassGrantLevel, context.subclassSource) !== null
		const slotsBefore = heldBefore ? unlockedSubclassSpellChoiceSlots(shape, previous).length : 0
		parts.push({ name: `${subclass.name} spell choices`, count: slotsNow - slotsBefore })
	}

	return adds(parts)
}

/** D345 (F-20b): the Fighter's own style, rune or maneuver can be replaced at any Fighter level up, so the class step is walked even when it adds nothing. */
function withClassStepSwap(gain: LevelGain, character: Character, characterClass: CharacterClass, resolverData: ResolverData): LevelGain {
	const { className, classSource, level } = characterClass
	// D463: an arcanum can be replaced at any Warlock level, and a choice an earlier level still owes is asked for.
	const picks = (character.classFeatureChoices ?? []).filter((pick) => pick.className === className && pick.classSource === classSource)
	const owed = classFeatureChoicesFrom(resolverData.classFeatures, resolverData, className, classSource, level).some((choice) => !picks.some((pick) => pick.featureName === choice.featureName))
	if (owed || picks.some(isArcanumChoice)) return { ...gain, swappable: true }
	if (characterClass.className !== SWAPPABLE_STYLE_CLASS || characterClass.level === 0) return gain
	const holdsStyle = swappableFightingStyle(character.fightingStyles, characterClass) !== undefined
	const holdsOption = SWAPPABLE_SUBCLASS_OPTION_TYPES.some((featureType) => holdsSwappableSubclassOption(character.optionalFeatureChoices, featureType))
	return holdsStyle || holdsOption ? { ...gain, swappable: true } : gain
}

function classOptionalFeaturesStepGain(parsedClasses: unknown[], className: string, classSource: string, level: number, previous: number, character: Character): LevelGain {
	const grantsBefore = classOptionalFeatureGrantsFor(parsedClasses, className, classSource, previous)
	const gain = adds(
		classOptionalFeatureGrantsFor(parsedClasses, className, classSource, level).map((grant) => ({
			name: grant.name ?? grant.featureType,
			count: grant.count - (grantsBefore.find((earlier) => earlier.featureType === grant.featureType)?.count ?? 0),
		})),
	)
	const swappable = grantsBefore.some((grant) => holdsSwappableOption(character.optionalFeatureChoices, grant.featureType))
	return swappable ? { ...gain, swappable } : gain
}

/** D16/D19: which levels grant an ASI-or-feat choice is per-class, so the grants at exactly this level are read from the data rather than tested against 4/8/12/16/19. */
function featAsiStepGain(resolverData: ResolverData, className: string, classSource: string, level: number): LevelGain {
	return adds(
		featAsiGrantsFor(resolverData.classFeatures, className, classSource, level)
			.filter((grant) => grant.level === level)
			.map((grant) => ({ name: grant.kind === 'epicBoon' ? 'Epic Boon' : 'Ability Score Improvement', count: 1 })),
	)
}

/** D92: level 1 is always the hit die maximum and is never asked for; every level from 2 up needs exactly one recorded roll-or-average. */
function hitPointsStepGain(level: number): LevelGain {
	return adds([{ name: 'Hit points', count: level >= 2 ? 1 : 0 }])
}

/** Fetches classes.json and the four resolver files and returns levelGainsFor's result. */
export async function loadLevelGainsFor(character: Character, target: LevelUpClass, chosenSubclass: string | null = null): Promise<LevelGains> {
	const [classes, resolverData] = await Promise.all([loadDataFile('data/classes.json'), loadResolverData()])
	return levelGainsFor(character, target, classes, resolverData, chosenSubclass)
}
