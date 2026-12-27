/*
 * Skills and passive values (build order step 4/4a, D48 — passive values
 * live in the same file as skills since both are 10 + a skill's bonus).
 *
 * D45 — a skill's result carries a STATUS (none/half/proficient/expertise),
 * not just a number; half is Jack of All Trades (Bard) and only applies
 * where the character has no other proficiency source, never alongside
 * expertise. D44 — when more than one source (class/background/species/
 * feat) grants the same skill, proficiency is counted once but every
 * source is named in the breakdown, mirroring how savingThrows.ts already
 * joins multiple granting classes into one contribution. A feat offering a
 * skill or expertise CHOICE (Keen Mind, Observant, Prodigy, Squat
 * Nimbleness, Skill Expert, and every feat's `expertise` field — see
 * featEffects.ts) applies once the player's pick is stored (task A2); until
 * then it adds an "awaiting a choice" note instead of a number, on every
 * skill that choice could plausibly land on.
 */

import type { Ability } from '../abilities/abilityScores'
import { ALL_SKILLS } from '../classSkills/classSkillData'
import type { Character } from '../storage/character'
import { choiceNames } from '../storage/character'
import { computeAbilityScore } from './abilityScores'
import { multiclassSkillNames } from '../multiclass/multiclassPicks'
import { isSubclassSkillChoiceMade, subclassExpertiseSkills, subclassSkillGrantSource, subclassSkillGrantsFor, subclassSkillGrantsGiving } from '../classSkills/subclassSkillGrants'
import {
	characterFeats,
	featFixedExpertiseNames,
	featFixedSkillProficiencyNames,
	featSkillChoiceAwaitingNotes,
	featStoredExpertiseSkillNames,
	upgradesHeldSkill,
	featStoredSkillProficiencyNames,
	skillChoiceAwaitingNote,
	type FeatEffectEntry,
} from './featEffects'
import { featureNotes, skillFeatureBonuses } from './featureModifierBonuses'
import type { ItemAbilityGrant } from './itemAbilityScores'
import { itemSkillProficiency, type ItemProficiencyGrant } from './itemProficiencies'
import { computeProficiencyBonus } from './proficiencyBonus'
import { type Calculated, type Contribution, known, unknown } from './types'

/** Re-exported from classSkillData.ts (D45 needs the same 18 names the class-skill picker already uses) rather than duplicated. */
export const SKILLS = ALL_SKILLS

export type Skill = (typeof SKILLS)[number]

export const SKILL_ABILITIES: Record<Skill, Ability> = {
	acrobatics: 'dexterity',
	'animal handling': 'wisdom',
	arcana: 'intelligence',
	athletics: 'strength',
	deception: 'charisma',
	history: 'intelligence',
	insight: 'wisdom',
	intimidation: 'charisma',
	investigation: 'intelligence',
	medicine: 'wisdom',
	nature: 'intelligence',
	perception: 'wisdom',
	performance: 'charisma',
	persuasion: 'charisma',
	religion: 'intelligence',
	'sleight of hand': 'dexterity',
	stealth: 'dexterity',
	survival: 'wisdom',
}

export const SKILL_LABELS: Record<Skill, string> = {
	acrobatics: 'Acrobatics',
	'animal handling': 'Animal Handling',
	arcana: 'Arcana',
	athletics: 'Athletics',
	deception: 'Deception',
	history: 'History',
	insight: 'Insight',
	intimidation: 'Intimidation',
	investigation: 'Investigation',
	medicine: 'Medicine',
	nature: 'Nature',
	perception: 'Perception',
	performance: 'Performance',
	persuasion: 'Persuasion',
	religion: 'Religion',
	'sleight of hand': 'Sleight of Hand',
	stealth: 'Stealth',
	survival: 'Survival',
}

/** Display label for a stored lower-case skill name; non-skill strings get a plain first-letter capital. */
export function skillLabel(name: string): string {
	return SKILL_LABELS[name.toLowerCase() as Skill] ?? name.charAt(0).toUpperCase() + name.slice(1)
}

/** D45 — must tolerate a further status being added later; not a boolean. */
export type SkillProficiencyStatus = 'none' | 'half' | 'proficient' | 'expertise'

export interface SkillValue {
	status: SkillProficiencyStatus
	modifier: number
}

/**
 * Jack of All Trades (scripts/investigate-calc-slice2.js: exactly one
 * class-features.json entry by this name, Bard/XPHB, granted at level 2).
 * Hardcoded rather than read from class-features.json, matching how
 * src/expertise/expertiseData.ts already hardcodes per-feature skill counts
 * pulled from prose — the granting level is the only fact needed here.
 */
const JACK_OF_ALL_TRADES = { className: 'Bard', classSource: 'XPHB', level: 2 } as const

function hasJackOfAllTrades(character: Character): boolean {
	return character.classes.some(
		(c) => c.className === JACK_OF_ALL_TRADES.className && c.classSource === JACK_OF_ALL_TRADES.classSource && c.level >= JACK_OF_ALL_TRADES.level,
	)
}

/** The proficiency sources (D44) that grant a given skill, in a fixed display order — class/background/species, then any feat with a FIXED grant (only Boon of Skill; see featEffects.ts). */
function proficiencySources(skill: Skill, character: Character, feats: FeatEffectEntry[]): string[] {
	const sources: string[] = []
	if (character.classSkills?.includes(skill)) sources.push('class')
	if (character.background?.skillProficiencies.includes(skill)) sources.push('background')
	if (character.speciesSkills?.includes(skill)) sources.push('species')
	sources.push(...featFixedSkillProficiencyNames(skill, character, feats).map((name) => `feat (${name})`))
	sources.push(...featStoredSkillProficiencyNames(skill, character, feats).map((name) => `feat (${name})`))
	sources.push(...subclassSkillGrantsGiving(skill, character).map(subclassSkillGrantSource))
	sources.push(...multiclassSkillNames(character).flatMap((pick) => (pick.name === skill ? [`${pick.className} (multiclass)`] : [])))
	return sources
}

/** D177: an unmade subclass skill pick notes every candidate the character does not already have. */
function subclassSkillChoiceAwaitingNotes(skill: Skill, character: Character, isProficient: boolean): Contribution[] {
	if (isProficient) return []
	return subclassSkillGrantsFor(character.classes)
		.filter((grant) => grant.choice?.from.includes(skill) && !isSubclassSkillChoiceMade(grant, character.subclassSkills ?? [], character.languages ?? []))
		.map((grant) => skillChoiceAwaitingNote(subclassSkillGrantSource(grant)))
}

/**
 * Slice h: `bonusAbilityCheck` from a worn magic item (Stone of Good Luck). A
 * skill check IS an ability check, so it lands on all 18 alike — and, through
 * computePassiveValue below, on the passive scores built from them.
 */
export function computeSkill(
	skill: Skill,
	character: Character,
	feats: FeatEffectEntry[] = [],
	itemBonuses: Contribution[] = [],
	/** R14b (D217): proficiency or expertise a custom item grants; the highest status across all sources wins. */
	itemProficiencies: readonly ItemProficiencyGrant[] = [],
	itemAbilityGrants: readonly ItemAbilityGrant[] = [],
): Calculated<SkillValue> {
	const ability = SKILL_ABILITIES[skill]
	const abilityResult = computeAbilityScore(ability, character, feats, itemAbilityGrants)
	if (abilityResult.status === 'unknown') return unknown(abilityResult.reason)

	const fromItems = itemSkillProficiency(itemProficiencies, skill)
	const ownSources = proficiencySources(skill, character, feats)
	const sources = [...ownSources, ...fromItems.sources]
	// D501: an item's proficiency does not count; it can be put away again.
	const upgraded = ownSources.length > 1 && characterFeats(character, feats).some((feat) => upgradesHeldSkill(feat) && feat.proficiencies?.skills?.includes(skill))
	const isProficient = sources.length > 0
	const hasExpertise =
		fromItems.expertise || upgraded || choiceNames(character.expertiseSkills).includes(skill) || featStoredExpertiseSkillNames(skill, character, feats).length > 0 || featFixedExpertiseNames(skill, character, feats).length > 0 || subclassExpertiseSkills(character.classes, character.subclassSkills).includes(skill)
	const status: SkillProficiencyStatus =
		isProficient
			? hasExpertise
				? 'expertise'
				: 'proficient'
			: hasJackOfAllTrades(character)
				? 'half'
				: 'none'

	const breakdown: Contribution[] = [{ source: `${ability} modifier`, amount: abilityResult.value.modifier }]

	if (status !== 'none') {
		const bonusResult = computeProficiencyBonus(character.classes)
		if (bonusResult.status === 'unknown') return unknown(bonusResult.reason)

		if (status === 'half') {
			breakdown.push({ source: 'half proficiency (Jack of All Trades)', amount: Math.floor(bonusResult.value / 2) })
		} else if (status === 'expertise') {
			breakdown.push({ source: `expertise (${sources.join(', ')})`, amount: bonusResult.value * 2 })
		} else {
			breakdown.push({ source: `proficiency (${sources.join(', ')})`, amount: bonusResult.value })
		}
	}

	breakdown.push(...skillFeatureBonuses(skill, character, feats, itemAbilityGrants), ...featureNotes(skill, character))
	breakdown.push(...featSkillChoiceAwaitingNotes(skill, character, feats, isProficient))
	breakdown.push(...subclassSkillChoiceAwaitingNotes(skill, character, isProficient))
	breakdown.push(...fromItems.withheld)
	breakdown.push(...itemBonuses)

	const modifier = breakdown.reduce((sum, contribution) => sum + contribution.amount, 0)
	return known({ status, modifier }, breakdown)
}

/** R14a1: `itemBonusesBySkill` is a custom item's bonus to ONE skill, stacking with the all-checks `itemBonuses`. */
export function computeSkills(
	character: Character,
	feats: FeatEffectEntry[] = [],
	itemBonuses: Contribution[] = [],
	itemBonusesBySkill: Partial<Record<Skill, Contribution[]>> = {},
	itemProficiencies: readonly ItemProficiencyGrant[] = [],
	itemAbilityGrants: readonly ItemAbilityGrant[] = [],
): Record<Skill, Calculated<SkillValue>> {
	return Object.fromEntries(
		SKILLS.map((skill) => [skill, computeSkill(skill, character, feats, [...itemBonuses, ...(itemBonusesBySkill[skill] ?? [])], itemProficiencies, itemAbilityGrants)]),
	) as Record<
		Skill,
		Calculated<SkillValue>
	>
}

/** D521: worn armour's Disadvantage, named on Stealth itself; like every Advantage on a check it changes no number (D482). */
export function withArmourStealthNote(skills: Record<Skill, Calculated<SkillValue>>, armourNames: readonly string[]): Record<Skill, Calculated<SkillValue>> {
	if (skills.stealth.status === 'unknown' || armourNames.length === 0) return skills
	const notes = armourNames.map((source) => ({ source, amount: 0, note: 'Disadvantage on Dexterity (Stealth) checks' }))
	return { ...skills, stealth: { ...skills.stealth, breakdown: [...skills.stealth.breakdown, ...notes] } }
}

/**
 * D48 — 10 + the named skill's bonus, so a bonus to the skill raises it too (PHB: every modifier to the check).
 * `passiveBonuses` (R14a1) reach this value only, never the skill roll.
 */
function computePassiveValue(
	skill: Skill,
	character: Character,
	feats: FeatEffectEntry[],
	itemBonuses: Contribution[],
	itemBonusesBySkill: Partial<Record<Skill, Contribution[]>>,
	passiveBonuses: Contribution[],
	itemProficiencies: readonly ItemProficiencyGrant[],
	itemAbilityGrants: readonly ItemAbilityGrant[],
): Calculated<number> {
	const skillResult = computeSkill(skill, character, feats, [...itemBonuses, ...(itemBonusesBySkill[skill] ?? [])], itemProficiencies, itemAbilityGrants)
	if (skillResult.status === 'unknown') return unknown(skillResult.reason)

	const breakdown: Contribution[] = [{ source: 'base', amount: 10 }, ...skillResult.breakdown, ...passiveBonuses]
	const total = breakdown.reduce((sum, contribution) => sum + contribution.amount, 0)
	return known(total, breakdown)
}

export function computePassivePerception(
	character: Character,
	feats: FeatEffectEntry[] = [],
	itemBonuses: Contribution[] = [],
	itemBonusesBySkill: Partial<Record<Skill, Contribution[]>> = {},
	passiveBonuses: Contribution[] = [],
	itemProficiencies: readonly ItemProficiencyGrant[] = [],
	itemAbilityGrants: readonly ItemAbilityGrant[] = [],
): Calculated<number> {
	return computePassiveValue('perception', character, feats, itemBonuses, itemBonusesBySkill, passiveBonuses, itemProficiencies, itemAbilityGrants)
}

export function computePassiveInvestigation(
	character: Character,
	feats: FeatEffectEntry[] = [],
	itemBonuses: Contribution[] = [],
	itemBonusesBySkill: Partial<Record<Skill, Contribution[]>> = {},
	passiveBonuses: Contribution[] = [],
	itemProficiencies: readonly ItemProficiencyGrant[] = [],
	itemAbilityGrants: readonly ItemAbilityGrant[] = [],
): Calculated<number> {
	return computePassiveValue('investigation', character, feats, itemBonuses, itemBonusesBySkill, passiveBonuses, itemProficiencies, itemAbilityGrants)
}

export function computePassiveInsight(
	character: Character,
	feats: FeatEffectEntry[] = [],
	itemBonuses: Contribution[] = [],
	itemBonusesBySkill: Partial<Record<Skill, Contribution[]>> = {},
	passiveBonuses: Contribution[] = [],
	itemProficiencies: readonly ItemProficiencyGrant[] = [],
	itemAbilityGrants: readonly ItemAbilityGrant[] = [],
): Calculated<number> {
	return computePassiveValue('insight', character, feats, itemBonuses, itemBonusesBySkill, passiveBonuses, itemProficiencies, itemAbilityGrants)
}
