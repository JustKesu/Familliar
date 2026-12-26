import type { Ability } from '../abilities/abilityScores'
import type { Character } from '../storage/character'
import { computeAbilityScore } from './abilityScores'
import type { FeatEffectEntry } from './featEffects'
import { hasClassFeatureChoice, hasSubclass } from './featureGrants'
import type { ItemAbilityGrant } from './itemAbilityScores'
import type { Contribution } from './types'

interface FeatureModifierBonus {
	name: string
	ability: Ability
	/** "(minimum of +1)", or 0 where the text says "you can"; absent = the modifier as it is, a negative one included. */
	minimum?: number
	applies: (character: Character) => boolean
}

// D70 hand tables: each of these bonuses exists only in the feature's text (DATA.md, "Always-on bonuses written only in feature text").
const SKILL_BONUSES: (FeatureModifierBonus & { skills: readonly string[] })[] = [
	{ name: 'Thaumaturge', ability: 'wisdom', minimum: 1, skills: ['arcana', 'religion'], applies: (character) => hasClassFeatureChoice(character, 'Cleric', 'Divine Order', 'Thaumaturge') },
	{ name: 'Magician', ability: 'wisdom', minimum: 1, skills: ['arcana', 'nature'], applies: (character) => hasClassFeatureChoice(character, 'Druid', 'Primal Order', 'Magician') },
	{ name: 'Otherworldly Glamour', ability: 'wisdom', minimum: 1, skills: ['deception', 'intimidation', 'performance', 'persuasion'], applies: (character) => hasSubclass(character, 'Ranger', 'Fey Wanderer', 3) },
	{ name: 'Elegant Courtier', ability: 'wisdom', skills: ['persuasion'], applies: (character) => hasSubclass(character, 'Fighter', 'Samurai', 7) },
]

const INITIATIVE_BONUSES: FeatureModifierBonus[] = [
	// D449, XPHB: "you can add your Wisdom modifier to the roll."
	{ name: 'Dread Ambusher', ability: 'wisdom', applies: (character) => hasSubclass(character, 'Ranger', 'Gloom Stalker', 3) },
	{ name: 'Rakish Audacity', ability: 'charisma', minimum: 0, applies: (character) => hasSubclass(character, 'Rogue', 'Swashbuckler', 3) },
	// Level 2 in XGE; the app grants every non-XPHB subclass at class level 3 (D176).
	{ name: 'Tactical Wit', ability: 'intelligence', minimum: 0, applies: (character) => hasSubclass(character, 'Wizard', 'War Magic', 3) },
]

const SAVE_BONUSES: (FeatureModifierBonus & { save: Ability })[] = [
	{ name: 'Hungering Might', ability: 'wisdom', minimum: 1, save: 'constitution', applies: (character) => hasSubclass(character, 'Ranger', 'Hollow Warden', 7) },
]

// Effects that are not a number, or count only sometimes: shown in the value's breakdown with no amount.
const FEATURE_NOTES: { name: string; target: string; note: string; applies: (character: Character) => boolean }[] = [
	{ name: 'Feral Instinct', target: 'initiative', note: 'Advantage on Initiative rolls', applies: (character) => character.classes.some((cls) => cls.className === 'Barbarian' && cls.classSource === 'XPHB' && cls.level >= 7) },
	{ name: 'Remarkable Athlete', target: 'initiative', note: 'Advantage on Initiative rolls', applies: (character) => hasSubclass(character, 'Fighter', 'Champion', 3) },
	{ name: 'Assassinate', target: 'initiative', note: 'Advantage on Initiative rolls', applies: (character) => hasSubclass(character, 'Rogue', 'Assassin', 3) },
	{ name: 'Ambush Master', target: 'initiative', note: 'Advantage on Initiative rolls', applies: (character) => hasSubclass(character, 'Rogue', 'Scout', 13) },
	{ name: 'Predatory Instinct', target: 'initiative', note: 'Advantage on Initiative rolls', applies: (character) => hasSubclass(character, 'Fighter', 'Steel Hawk', 15) },
	{ name: 'Remarkable Athlete', target: 'athletics', note: 'Advantage on Strength (Athletics) checks', applies: (character) => hasSubclass(character, 'Fighter', 'Champion', 3) },
	{ name: 'Eagle Eye', target: 'perception', note: 'proficiency bonus doubled on a check that relies on sight — not included', applies: (character) => hasSubclass(character, 'Fighter', 'Steel Hawk', 10) },
]

export function featureNotes(target: string, character: Character): Contribution[] {
	return FEATURE_NOTES.filter((entry) => entry.target === target && entry.applies(character)).map(({ name, note }) => ({ source: name, amount: 0, note }))
}

function rows(bonuses: readonly FeatureModifierBonus[], character: Character, feats: FeatEffectEntry[], itemAbilityGrants: readonly ItemAbilityGrant[]): Contribution[] {
	return bonuses
		.filter((bonus) => bonus.applies(character))
		.map((bonus) => {
			const score = computeAbilityScore(bonus.ability, character, feats, itemAbilityGrants)
			if (score.status === 'unknown') return { source: bonus.name, amount: 0, note: `${bonus.ability} not known: ${score.reason}` }
			return { source: bonus.name, amount: Math.max(bonus.minimum ?? -Infinity, score.value.modifier) }
		})
}

export function skillFeatureBonuses(skill: string, character: Character, feats: FeatEffectEntry[], itemAbilityGrants: readonly ItemAbilityGrant[]): Contribution[] {
	return rows(SKILL_BONUSES.filter((bonus) => bonus.skills.includes(skill)), character, feats, itemAbilityGrants)
}

export function initiativeFeatureBonuses(character: Character, feats: FeatEffectEntry[], itemAbilityGrants: readonly ItemAbilityGrant[]): Contribution[] {
	return rows(INITIATIVE_BONUSES, character, feats, itemAbilityGrants)
}

export function saveFeatureBonuses(save: Ability, character: Character, feats: FeatEffectEntry[], itemAbilityGrants: readonly ItemAbilityGrant[]): Contribution[] {
	return rows(SAVE_BONUSES.filter((bonus) => bonus.save === save), character, feats, itemAbilityGrants)
}
