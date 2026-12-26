import type { WizardData } from '../creation/wizardState'
import { isArcanumChoice } from '../classFeatureChoices/classFeatureChoiceData'
import { lostCopies, SWAPPABLE_CLASS_OPTION_TYPES, SWAPPABLE_SUBCLASS_OPTION_TYPES, swappableFightingStyle } from '../optionalFeatures/optionSwap'
import { choiceNames, fightingStyleFor, type Character, type CharacterOptionalFeatureChoice, type FeatAsiChoice } from '../storage/character'

/**
 * D108/D110: the class-step, expertise, feat/ASI and class-optional-feature
 * picks a character already carries when a level up starts. A level up may
 * add to these, never remove or change them. Wild Shape forms and spells are
 * absent on purpose — D104/D106 let the player swap those at any time.
 */
export interface HeldPicks {
	subclass: string | null
	fightingStyle: string | null
	/** D346 rule 3: the Fighter's own tagged style, the only one a level up may replace; null otherwise. */
	swappableFightingStyle: string | null
	classSkills: readonly string[]
	masteries: readonly string[]
	expertiseSkills: readonly string[]
	/** The subclass's own optionalfeatureProgression picks (Battle Master maneuvers). */
	subclassOptionalFeatures: readonly string[]
	/** Feature names of the D21 "pick one version" choices already made. */
	classFeatureChoices: readonly string[]
	/** D16/D19/D20 ASI-or-feat choices already made, one per grant level. */
	featAsiChoices: readonly FeatAsiChoice[]
	/** The CLASS's own optionalfeatureProgression picks (D64 — Sorcerer Metamagic, Warlock Eldritch Invocations), one entry per featureType. The subclass's own progression is excluded — that one lives in `subclassOptionalFeatures`. */
	classOptionalFeatureChoices: readonly CharacterOptionalFeatureChoice[]
}

/** D329: the class a level up raises; `featureTypes` are its own optionalfeatureProgression codes, absent for a single class. */
export interface ActiveClass {
	className: string
	classSource: string
	featureTypes?: readonly string[]
}

const sameClass = (entry: { className: string; classSource: string }, active: ActiveClass | undefined): boolean =>
	active === undefined || (entry.className === active.className && entry.classSource === active.classSource)

/** `subclassFeatureType` tells the subclass's optional-feature entry apart from the class's own — storage carries no other marker. */
export function heldPicksFrom(character: Character, subclassFeatureType: string | null, active?: ActiveClass): HeldPicks {
	const characterClass = active ? character.classes.find((entry) => sameClass(entry, active)) : character.classes[0]
	return {
		subclass: characterClass?.subclass ?? null,
		// D330: a class being entered has no style yet, not the unassigned one.
		fightingStyle: active && !characterClass ? null : (fightingStyleFor(character.fightingStyles, characterClass)?.name ?? null),
		swappableFightingStyle: swappableFightingStyle(character.fightingStyles, characterClass)?.name ?? null,
		classSkills: character.classSkills ?? [],
		masteries: choiceNames(character.masteries),
		expertiseSkills: choiceNames(character.expertiseSkills),
		subclassOptionalFeatures:
			subclassFeatureType === null
				? []
				: choiceNames(character.optionalFeatureChoices?.find((entry) => entry.featureType === subclassFeatureType)?.choices),
		classFeatureChoices: (character.classFeatureChoices ?? []).filter((choice) => sameClass(choice, active)).map((choice) => choice.featureName),
		featAsiChoices: character.featAsiChoices ?? [],
		classOptionalFeatureChoices: (character.optionalFeatureChoices ?? []).filter(
			(entry) => entry.featureType !== subclassFeatureType && (active?.featureTypes === undefined || active.featureTypes.includes(entry.featureType)),
		),
	}
}

/** Whether two FeatAsiChoice entries name the same pick — chosenAbility and any nested spell sub-picks are not compared, the same way subclassOptionalFeatures' nested spellChoices aren't. */
function sameFeatAsiChoice(a: FeatAsiChoice, b: FeatAsiChoice): boolean {
	if (a.kind !== b.kind) return false
	if (a.kind === 'feat' && b.kind === 'feat') return a.name === b.name && a.source === b.source
	if (a.kind === 'asi' && b.kind === 'asi') {
		const abilities = new Set([...Object.keys(a.increases), ...Object.keys(b.increases)])
		return [...abilities].every((ability) => a.increases[ability as keyof typeof a.increases] === b.increases[ability as keyof typeof b.increases])
	}
	return false
}

function describeFeatAsi(choice: FeatAsiChoice): string {
	return choice.kind === 'feat' ? choice.name : 'ASI'
}

/** Every held pick `data` would drop or change, worded for an error message. Empty when the walk only adds. */
export function overwrittenHeldPicks(character: Character, data: WizardData, active?: ActiveClass, replaceableExpertise: readonly string[] = []): string[] {
	const held = heldPicksFrom(character, data.subclass?.featureType ?? null, active)
	const problems: string[] = []

	if (held.subclass !== null && held.subclass.toLowerCase() !== (data.subclass?.name ?? '').toLowerCase()) {
		problems.push(`subclass ${held.subclass}`)
	}
	// D345 (F-20b): the Fighter may replace its own style, never leave the class step without one.
	const styleSwappable = held.swappableFightingStyle !== null && data.fightingStyle !== null
	if (held.fightingStyle !== null && held.fightingStyle !== data.fightingStyle && !styleSwappable) {
		problems.push(`fighting style ${held.fightingStyle}`)
	}
	const missing = (label: string, before: readonly string[], after: readonly string[]): void => {
		for (const name of before) if (!after.includes(name)) problems.push(`${label} ${name}`)
	}
	missing('class skill', held.classSkills, data.classSkills)
	missing('weapon mastery', held.masteries, data.masteries)
	missing('expertise', held.expertiseSkills.filter((skill) => !replaceableExpertise.includes(skill)), data.expertiseSkills)
	const lostOptions = held.subclassOptionalFeatures.filter((name) => !data.optionalFeatureChoices.includes(name))
	// D345 (F-20b): one rune or maneuver may be replaced per level up.
	if (lostOptions.length > (SWAPPABLE_SUBCLASS_OPTION_TYPES.includes(data.subclass?.featureType ?? '') ? 1 : 0)) {
		missing('option', held.subclassOptionalFeatures, data.optionalFeatureChoices)
	}
	const changedChoices = (character.classFeatureChoices ?? []).filter((stored) => {
		const now = data.classFeatureChoices.find((choice) => choice.featureName === stored.featureName)
		return sameClass(stored, active) && (now?.optionName !== stored.optionName || now.optionSource !== stored.optionSource)
	})
	// D463 (PHB 2024): "Whenever you gain a Warlock level, you can replace one of your arcanum spells" — one, by another of its level.
	const swappedArcanum = changedChoices.filter(
		(stored) => isArcanumChoice(stored) && data.classChoice?.className === stored.className && data.classFeatureChoices.some((choice) => choice.featureName === stored.featureName),
	)
	for (const stored of changedChoices) {
		if (swappedArcanum.length === 1 && swappedArcanum[0] === stored) continue
		problems.push(`${stored.featureName} ${stored.optionName}`)
	}
	for (const heldEntry of held.classOptionalFeatureChoices) {
		const nowNames = choiceNames(data.classOptionalFeatureChoices.find((entry) => entry.featureType === heldEntry.featureType)?.choices)
		// D382: counted per copy — losing one of two held Agonizing Blasts is a lost option.
		const lost = lostCopies(choiceNames(heldEntry.choices), nowNames)
		// D345: one held option of a swappable kind may be replaced per level up.
		const allowed = SWAPPABLE_CLASS_OPTION_TYPES.includes(heldEntry.featureType) ? 1 : 0
		if (lost.length > allowed) for (const name of lost) problems.push(`class option ${name}`)
	}
	for (const pick of character.multiclassPicks ?? []) {
		if (!(data.multiclassPicks ?? []).some((now) => now.className === pick.className && now.classSource === pick.classSource && now.kind === pick.kind && now.name === pick.name)) {
			problems.push(`${pick.className} multiclass ${pick.kind} ${pick.name}`)
		}
	}
	for (const heldChoice of held.featAsiChoices) {
		const nowChoice = data.featAsiChoices.find((choice) => choice.level === heldChoice.level)
		if (!nowChoice || !sameFeatAsiChoice(heldChoice, nowChoice)) {
			problems.push(`feat/ASI level ${heldChoice.level} ${describeFeatAsi(heldChoice)}`)
		}
	}
	return problems
}
