/*
 * Saving throws (build order step 4/4a): ability modifier plus proficiency
 * bonus for the abilities a character's first class (D321), or a feat (Resilient),
 * grant proficiency in. D44 — a class and
 * a feat granting the SAME save's proficiency still counts once, with both
 * sources named in the breakdown.
 *
 * The result carries a STATUS (D45's pattern, applied here too — see
 * skills.ts) rather than leaving the sheet to infer proficiency from the
 * breakdown's shape: a breakdown can grow a zero-amount note (D55/D58 style)
 * for reasons unrelated to proficiency, and a length check would misread
 * that as a proficiency mark.
 */

import { ABILITIES, type Ability } from '../abilities/abilityScores'
import type { RollMode } from '../dice/roll'
import { hasElegantCourtier } from '../kensei/kensei'
import type { Character, CharacterClass } from '../storage/character'
import { ABILITY_ABBREVIATIONS, type AbilityAbbreviation } from './abilityAbbreviations'
import { computeAbilityScore } from './abilityScores'
import { firstClass } from './characterLevel'
import { featSavingThrowProficiencyNames, type FeatEffectEntry } from './featEffects'
import { hasSubclass } from './featureGrants'
import { saveFeatureBonuses } from './featureModifierBonuses'
import type { ItemAbilityGrant } from './itemAbilityScores'
import { itemSaveProficiency, type ItemProficiencyGrant } from './itemProficiencies'
import { computeProficiencyBonus } from './proficiencyBonus'
import { type Calculated, type Contribution, known, unknown } from './types'

/** The subset of a classes.json entry a saving throw calculation needs: which abilities it grants save proficiency in. */
export interface ClassSavingThrowProficiencies {
	className: string
	classSource: string
	abilities: AbilityAbbreviation[]
}

function findClassProficiencies(
	characterClass: CharacterClass,
	classData: ClassSavingThrowProficiencies[],
): ClassSavingThrowProficiencies | undefined {
	return classData.find((c) => c.className === characterClass.className && c.classSource === characterClass.classSource)
}

// D203: prose only (DATA.md). XPHB class keyed by subclass name, as in subclassSkillGrants.ts.
const SUBCLASS_SAVE_GRANTS: readonly { className: string; subclass: string; level: number; featureName: string; ability: Ability }[] = [
	{ className: 'Cleric', subclass: 'Knowledge Domain', level: 6, featureName: 'Unfettered Mind', ability: 'intelligence' },
	{ className: 'Ranger', subclass: 'Gloom Stalker', level: 7, featureName: 'Iron Mind', ability: 'wisdom' },
]

// A5, XPHB prose: Disciplined Survivor "proficiency in all saving throws"; Slippery Mind "proficiency in Wisdom and Charisma saving throws".
const CLASS_SAVE_GRANTS: readonly { className: string; level: number; featureName: string; abilities: readonly Ability[] }[] = [
	{ className: 'Monk', level: 14, featureName: 'Disciplined Survivor', abilities: ABILITIES },
	{ className: 'Rogue', level: 15, featureName: 'Slippery Mind', abilities: ['wisdom', 'charisma'] },
]

/** A6, XPHB Paladin 6: "a bonus to saving throws equal to your Charisma modifier (minimum bonus of +1)"; inactive while Incapacitated. */
const AURA_OF_PROTECTION = { className: 'Paladin', level: 6 }

/** D492: "proficiency in all saving throws" covers a Death Saving Throw too, which is a saving throw without an ability. */
export function deathSaveProficiency(classes: Character['classes']): Contribution[] {
	const grant = CLASS_SAVE_GRANTS.find((entry) => entry.abilities === ABILITIES && classes.some((cls) => cls.className === entry.className && cls.classSource === 'XPHB' && cls.level >= entry.level))
	const bonus = computeProficiencyBonus(classes)
	return grant && bonus.status === 'known' ? [{ source: `Proficiency Bonus (${grant.featureName})`, amount: bonus.value }] : []
}

/** D492: read from the lines shown under Saving Throws, so a source listed there also counts; one of each cancels out. */
export function deathSaveMode(saveLines: readonly string[]): RollMode {
	const has = (word: string) => saveLines.some((line) => line.startsWith(`${word} on Death Saving Throws`))
	if (has('Advantage') === has('Disadvantage')) return 'normal'
	return has('Advantage') ? 'advantage' : 'disadvantage'
}

/** D492, XPHB Champion 18 (Survivor): "when you roll 18–20 on a Death Saving Throw, you gain the benefit of rolling a 20 on it." */
export const deathSaveRegainsFrom = (character: Character): number => (hasSubclass(character, 'Fighter', 'Champion', 18) ? 18 : 20)

/** Must tolerate a further status being added later (mirrors skills.ts's SkillProficiencyStatus, D45); not a boolean. */
export type SavingThrowProficiencyStatus = 'none' | 'proficient'

export interface SavingThrowValue {
	status: SavingThrowProficiencyStatus
	modifier: number
}

/** Every save proficiency source but Elegant Courtier, which depends on whether Wisdom is among these (D344). */
export function saveProficiencySources(
	ability: Ability,
	character: Character,
	classData: ClassSavingThrowProficiencies[],
	feats: FeatEffectEntry[],
	itemProficiencies: readonly ItemProficiencyGrant[] = [],
): { granting: string[]; redundantNotes: Contribution[]; fromItems: ReturnType<typeof itemSaveProficiency> } | { reason: string } {
	const abbreviation = ABILITY_ABBREVIATIONS[ability]
	const grantingSources: string[] = []
	// D321 (XPHB Multiclassing): save proficiencies come from the first class only.
	const startingClass = firstClass(character)
	if (startingClass) {
		const proficiencies = findClassProficiencies(startingClass, classData)
		if (!proficiencies) {
			return { reason: `No saving throw data for class "${startingClass.className}" (${startingClass.classSource}).` }
		}
		if (proficiencies.abilities.includes(abbreviation)) {
			grantingSources.push(startingClass.className)
		}
	}
	for (const grant of CLASS_SAVE_GRANTS) {
		if (grant.abilities.includes(ability) && character.classes.some((cls) => cls.className === grant.className && cls.classSource === 'XPHB' && cls.level >= grant.level)) {
			grantingSources.push(`class feature (${grant.featureName})`)
		}
	}
	grantingSources.push(...featSavingThrowProficiencyNames(ability, character, feats).map((name) => `feat (${name})`))
	const fromItems = itemSaveProficiency(itemProficiencies, ability)
	grantingSources.push(...fromItems.sources)

	const subclassGrants = SUBCLASS_SAVE_GRANTS.filter(
		(grant) =>
			grant.ability === ability &&
			character.classes.some((cls) => cls.className === grant.className && cls.classSource === 'XPHB' && cls.subclass === grant.subclass && cls.level >= grant.level),
	)
	// D203: the feature's "choose another save" when this one is already held is not modelled, only stated.
	const redundantNotes: Contribution[] =
		grantingSources.length > 0
			? subclassGrants.map((grant) => ({ source: grant.featureName, amount: 0, note: `already proficient in ${ability[0].toUpperCase()}${ability.slice(1)} saves — choose another save (not tracked)` }))
			: []
	if (grantingSources.length === 0) grantingSources.push(...subclassGrants.map((grant) => `subclass (${grant.subclass})`))
	return { granting: grantingSources, redundantNotes, fromItems }
}

export function computeSavingThrow(
	ability: Ability,
	character: Character,
	classData: ClassSavingThrowProficiencies[],
	feats: FeatEffectEntry[] = [],
	/** Slice h: `bonusSavingThrow` from a worn magic item (Cloak of Protection). Applies to every save alike — no item in the data limits it to some of them. */
	itemBonuses: Contribution[] = [],
	/** R14b: proficiencies a custom item grants (D217). */
	itemProficiencies: readonly ItemProficiencyGrant[] = [],
	itemAbilityGrants: readonly ItemAbilityGrant[] = [],
): Calculated<SavingThrowValue> {
	const abilityResult = computeAbilityScore(ability, character, feats, itemAbilityGrants)
	if (abilityResult.status === 'unknown') return unknown(abilityResult.reason)

	if (character.classes.length === 0) {
		return unknown('Character has no classes yet.')
	}

	const sources = saveProficiencySources(ability, character, classData, feats, itemProficiencies)
	if ('reason' in sources) return unknown(sources.reason)
	const { fromItems, redundantNotes } = sources
	const grantingSources = [...sources.granting]
	// D344, XGE Samurai 7: Wisdom, or Intelligence/Charisma (stored pick) when Wisdom is already held from elsewhere.
	if (hasElegantCourtier(character.classes)) {
		const wisdom = ability === 'wisdom' ? sources : saveProficiencySources('wisdom', character, classData, feats, itemProficiencies)
		const wisdomHeld = !('reason' in wisdom) && wisdom.granting.length > 0
		if (!wisdomHeld ? ability === 'wisdom' : character.elegantCourtierSave === ability) grantingSources.push('Elegant Courtier')
		else if (wisdomHeld && ability === 'wisdom' && character.elegantCourtierSave === undefined) {
			redundantNotes.push({ source: 'Elegant Courtier', amount: 0, note: 'already proficient in Wisdom saves — Intelligence or Charisma not chosen' })
		}
	}

	const status: SavingThrowProficiencyStatus = grantingSources.length > 0 ? 'proficient' : 'none'
	const breakdown: Contribution[] = [{ source: `${ability} modifier`, amount: abilityResult.value.modifier }]

	if (status === 'proficient') {
		const bonusResult = computeProficiencyBonus(character.classes)
		if (bonusResult.status === 'unknown') return unknown(bonusResult.reason)
		breakdown.push({ source: `proficiency (${grantingSources.join(', ')})`, amount: bonusResult.value })
	}
	breakdown.push(...redundantNotes)
	if (character.classes.some((cls) => cls.className === AURA_OF_PROTECTION.className && cls.classSource === 'XPHB' && cls.level >= AURA_OF_PROTECTION.level)) {
		const charisma = computeAbilityScore('charisma', character, feats, itemAbilityGrants)
		if (charisma.status === 'unknown') return unknown(charisma.reason)
		breakdown.push({ source: 'Aura of Protection (while conscious)', amount: Math.max(1, charisma.value.modifier) })
	}
	breakdown.push(...saveFeatureBonuses(ability, character, feats, itemAbilityGrants))
	breakdown.push(...fromItems.withheld)
	breakdown.push(...itemBonuses)

	const modifier = breakdown.reduce((sum, contribution) => sum + contribution.amount, 0)
	return known({ status, modifier }, breakdown)
}

export function computeSavingThrows(
	character: Character,
	classData: ClassSavingThrowProficiencies[],
	feats: FeatEffectEntry[] = [],
	itemBonuses: Contribution[] = [],
	/** R14a1: a custom item's bonus to ONE save, stacking with `itemBonuses`. */
	itemBonusesByAbility: Partial<Record<Ability, Contribution[]>> = {},
	itemProficiencies: readonly ItemProficiencyGrant[] = [],
	itemAbilityGrants: readonly ItemAbilityGrant[] = [],
): Record<Ability, Calculated<SavingThrowValue>> {
	return Object.fromEntries(
		ABILITIES.map((ability) => [
			ability,
			computeSavingThrow(ability, character, classData, feats, [...itemBonuses, ...(itemBonusesByAbility[ability] ?? [])], itemProficiencies, itemAbilityGrants),
		]),
	) as Record<
		Ability,
		Calculated<SavingThrowValue>
	>
}
