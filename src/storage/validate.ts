import { ABILITIES, type Ability, type AbilityScoreMethod, type AbilityScores, type CharacterAbilityScores, type RolledSet } from '../abilities/abilityScores'
import type {
	AbilityBonusMap,
	AbilityIncreaseMap,
	Character,
	CharacterBackground,
	CharacterClass,
	CharacterClassFeatureChoice,
	CharacterFamiliar,
	CharacterGrantedFeat,
	CharacterHitPointLevel,
	CharacterLevelOrderEntry,
	DivineSoulAffinity,
	GenieKind,
	CharacterPlayState,
	SpentSpellSlots,
	CharacterInventoryItem,
	CharacterWildShapeForms,
	CharacterLanguage,
	CharacterToolChoice,
	SubclassSkillSource,
	ToolChoiceSource,
	CharacterFightingStyle,
	CharacterOptionalFeatureChoice,
	CharacterSpecies,
	CharacterSpellChoice,
	CharacterSpellbook,
	CharacterSubclassSpellChoice,
	CustomItemDefinition,
	EquippedSlot,
	FeatAsiChoice,
	FeatChoiceDetails,
	FeatChoiceProficiencies,
	FilterChoiceSpellsChoice,
	GrantedFeatOrigin,
	HitPointLevelKind,
	LanguageGrantSource,
	LeveledChoice,
	MagicInitiateChoice,
	MagicItemBonus,
	WeaponAttackAbility,
	WeaponGrip,
} from './character'
import { CONDITION_NAMES, MAX_EXHAUSTION } from '../conditions/conditions'
import { isPortentValue } from '../portent/portent'
import { isSoulTrinketCount, MOST_SOUL_TRINKETS } from '../soulTrinkets/soulTrinkets'
import { DAMAGE_TYPE_CHOICES, isEnergyBoonPick } from '../damageResponses/damageTypeChoices'
import { ARMOR_MODELS, type ArmorModel, CIRCLE_LANDS, type CircleLand, CURRENT_SCHEMA_VERSION, CUSTOM_BACKGROUND_SOURCE, DIVINE_SOUL_AFFINITIES, GENIE_KINDS, isConsistentLevelOrder, isRepeatableOption, isValidPortrait, PORTRAIT_MAX_LENGTH, PORTRAIT_PREFIX } from './character'
import { canMigrateToCurrent } from './migrations'
import type { StoredCharacter } from './wireFormat'

const ABILITY_SCORE_METHODS: readonly AbilityScoreMethod[] = ['standardArray', 'pointBuy', 'roll']

/** Loose sanity bound on a raw ability score value — 5e scores run 1-30. */
function isValidScoreValue(value: unknown): value is number {
	return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 30
}

/*
 * Structural validation for data coming from outside the app's own control:
 * localStorage contents (could be hand-edited, or written by a future/older
 * version of the app) and imported files (could be anything). Every
 * rejection returns a human-readable reason instead of throwing, so callers
 * can decide how many problems to report and with what context (see
 * characterStore.ts).
 */

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonEmptyString(value: unknown): value is string {
	return typeof value === 'string' && value.trim().length > 0
}

export function describeClassError(value: unknown, index: number): string | null {
	if (!isRecord(value)) return `classes[${index}] is not an object`
	if (!isNonEmptyString(value['className'])) {
		return `classes[${index}].className is missing or not a string`
	}
	if (!isNonEmptyString(value['classSource'])) {
		return `classes[${index}].classSource is missing or not a string`
	}
	const subclass = value['subclass']
	if (subclass !== null && typeof subclass !== 'string') {
		return `classes[${index}].subclass must be a string or null`
	}
	const level = value['level']
	if (typeof level !== 'number' || !Number.isInteger(level) || level < 1 || level > 20) {
		return `classes[${index}].level must be a whole number from 1 to 20`
	}
	return null
}

function toCharacterClass(value: Record<string, unknown>): CharacterClass {
	return {
		className: value['className'] as string,
		classSource: value['classSource'] as string,
		subclass: (value['subclass'] as string | null | undefined) ?? null,
		level: value['level'] as number,
	}
}

function describeRolledSetError(value: unknown, index: number): string | null {
	if (!isRecord(value)) return `rolledSets[${index}] is not an object`
	const dice = value['dice']
	if (!Array.isArray(dice) || dice.length !== 4 || !dice.every((d) => typeof d === 'number' && Number.isInteger(d) && d >= 1 && d <= 6)) {
		return `rolledSets[${index}].dice must be four integers from 1 to 6`
	}
	if (!isValidScoreValue(value['total'])) return `rolledSets[${index}].total is missing or not a valid score`
	return null
}

function toRolledSet(value: Record<string, unknown>): RolledSet {
	const dice = value['dice'] as number[]
	return { dice: [dice[0], dice[1], dice[2], dice[3]], total: value['total'] as number }
}

/** Validates an optional `abilityScores` field. Returns null if the field is absent (it's optional). */
export function describeAbilityScoresError(value: unknown): string | null {
	if (value === undefined) return null
	if (!isRecord(value)) return `abilityScores is not an object`

	const method = value['method']
	if (typeof method !== 'string' || !ABILITY_SCORE_METHODS.includes(method as AbilityScoreMethod)) {
		return `abilityScores.method must be one of ${ABILITY_SCORE_METHODS.join(', ')}`
	}

	const scores = value['scores']
	if (!isRecord(scores)) return `abilityScores.scores is missing or not an object`
	for (const ability of ABILITIES) {
		if (!isValidScoreValue(scores[ability])) {
			return `abilityScores.scores.${ability} is missing or not a valid score`
		}
	}

	const rolledSets = value['rolledSets']
	if (rolledSets !== undefined) {
		if (!Array.isArray(rolledSets)) return `abilityScores.rolledSets must be an array`
		for (let i = 0; i < rolledSets.length; i++) {
			const error = describeRolledSetError(rolledSets[i], i)
			if (error) return `abilityScores.${error}`
		}
	}

	return null
}

function toAbilityScores(value: Record<string, unknown>): CharacterAbilityScores {
	const scoresValue = value['scores'] as Record<string, unknown>
	const scores = Object.fromEntries(ABILITIES.map((ability) => [ability, scoresValue[ability] as number])) as AbilityScores
	const rolledSets = value['rolledSets']
	return {
		method: value['method'] as AbilityScoreMethod,
		scores,
		...(Array.isArray(rolledSets) ? { rolledSets: rolledSets.map((r) => toRolledSet(r as Record<string, unknown>)) } : {}),
	}
}

/** Validates an optional `species` field. Returns null if the field is absent (it's optional). */
export function describeSpeciesError(value: unknown): string | null {
	if (value === undefined) return null
	if (!isRecord(value)) return `species is not an object`
	if (!isNonEmptyString(value['name'])) return `species.name is missing or not a string`
	if (!isNonEmptyString(value['source'])) return `species.source is missing or not a string`
	return null
}

function toCharacterSpecies(value: Record<string, unknown>): CharacterSpecies {
	return { name: value['name'] as string, source: value['source'] as string }
}

/** Validates an optional `background` field. Returns null if the field is absent (it's optional). */
export function describeBackgroundError(value: unknown): string | null {
	if (value === undefined) return null
	if (!isRecord(value)) return `background is not an object`
	if (!isNonEmptyString(value['name'])) return `background.name is missing or not a string`
	if (!isNonEmptyString(value['source'])) return `background.source is missing or not a string`
	const skillProficiencies = value['skillProficiencies']
	if (
		!Array.isArray(skillProficiencies) ||
		skillProficiencies.length !== 2 ||
		!skillProficiencies.every((skill) => isNonEmptyString(skill))
	) {
		return `background.skillProficiencies must be an array of exactly 2 strings`
	}
	if (!isNonEmptyString(value['toolProficiency'])) {
		return `background.toolProficiency is missing or not a string`
	}
	const override = value['originFeatOverride']
	if (override !== undefined && (!isRecord(override) || !isNonEmptyString(override['name']) || !isNonEmptyString(override['source']))) {
		return `background.originFeatOverride must be an object with a name and a source`
	}
	const abilityChoices = value['abilityChoices']
	if (value['source'] === CUSTOM_BACKGROUND_SOURCE) {
		if (override === undefined) return `background.originFeatOverride is required for a custom background`
		if (
			!Array.isArray(abilityChoices) ||
			abilityChoices.length !== 3 ||
			new Set(abilityChoices).size !== 3 ||
			!abilityChoices.every((ability) => ABILITIES.includes(ability as Ability))
		) {
			return `background.abilityChoices must be 3 distinct abilities for a custom background`
		}
	} else if (abilityChoices !== undefined) {
		return `background.abilityChoices is only allowed on a custom background`
	}
	return null
}

function toCharacterBackground(value: Record<string, unknown>): CharacterBackground {
	const skillProficiencies = value['skillProficiencies'] as [string, string]
	const override = value['originFeatOverride'] as Record<string, unknown> | undefined
	return {
		name: value['name'] as string,
		source: value['source'] as string,
		skillProficiencies,
		toolProficiency: value['toolProficiency'] as string,
		...(override ? { originFeatOverride: { name: override['name'] as string, source: override['source'] as string } } : {}),
		...(Array.isArray(value['abilityChoices']) ? { abilityChoices: [...value['abilityChoices']] as [Ability, Ability, Ability] } : {}),
	}
}

const LANGUAGE_GRANT_SOURCES: readonly LanguageGrantSource[] = ['automatic', 'creation', 'thievesCant', 'deftExplorer', 'mastermind', 'cavalier', 'samurai', 'banneret', 'hellborn']

/** Validates an optional `languages` field. Returns null if the field is absent (it's optional). */
export function describeLanguagesError(value: unknown): string | null {
	if (value === undefined) return null
	if (!Array.isArray(value)) return `languages is not an array`
	for (let i = 0; i < value.length; i++) {
		const entry: unknown = value[i]
		if (!isRecord(entry)) return `languages[${i}] is not an object`
		if (!isNonEmptyString(entry['name'])) return `languages[${i}].name is missing or not a string`
		if (!isNonEmptyString(entry['source'])) return `languages[${i}].source is missing or not a string`
		const grantedBy = entry['grantedBy']
		if (typeof grantedBy !== 'string' || !LANGUAGE_GRANT_SOURCES.includes(grantedBy as LanguageGrantSource)) {
			return `languages[${i}].grantedBy must be one of ${LANGUAGE_GRANT_SOURCES.join(', ')}`
		}
	}
	return null
}

const TOOL_CHOICE_SOURCES: readonly ToolChoiceSource[] = ['bard', 'monk', 'artificer', 'battleMaster', 'mastermind', 'kensei', 'artificerSubclass', 'warforged', 'satyr', 'khoravar', 'knowledgeDomain']

const SUBCLASS_SKILL_SOURCES: readonly SubclassSkillSource[] = [
	'battleMaster',
	'orderDomain',
	'peaceDomain',
	'arcaneArcher',
	'cavalier',
	'samurai',
	'bladesinger',
	'knowledgeDomain',
	'banneret',
	'nobleGenies',
	'collegeOfTheMoon',
	'primalKnowledge',
	'collegeOfLore',
	'feyWanderer',
]

/** Validates an optional `subclassSkills` field (D177). */
export function describeSubclassSkillsError(value: unknown): string | null {
	if (value === undefined) return null
	if (!Array.isArray(value)) return `subclassSkills is not an array`
	for (let i = 0; i < value.length; i++) {
		const entry: unknown = value[i]
		if (!isRecord(entry)) return `subclassSkills[${i}] is not an object`
		if (!isNonEmptyString(entry['name'])) return `subclassSkills[${i}].name is missing or not a string`
		if (!SUBCLASS_SKILL_SOURCES.includes(entry['grantedBy'] as SubclassSkillSource)) {
			return `subclassSkills[${i}].grantedBy must be one of ${SUBCLASS_SKILL_SOURCES.join(', ')}`
		}
	}
	return null
}

/** D330: an optional `multiclassPicks` field — each pick names a class the character has. */
export function describeMulticlassPicksError(value: unknown, classes: unknown): string | null {
	if (value === undefined) return null
	if (!Array.isArray(value)) return `multiclassPicks is not an array`
	for (let i = 0; i < value.length; i++) {
		const entry: unknown = value[i]
		if (!isRecord(entry)) return `multiclassPicks[${i}] is not an object`
		for (const key of ['className', 'classSource', 'name'] as const) {
			if (!isNonEmptyString(entry[key])) return `multiclassPicks[${i}].${key} is missing or not a string`
		}
		if (entry['kind'] !== 'skill' && entry['kind'] !== 'tool') return `multiclassPicks[${i}].kind must be one of skill, tool`
		const held = Array.isArray(classes) && classes.some((c) => isRecord(c) && c['className'] === entry['className'] && c['classSource'] === entry['classSource'])
		if (!held) return `multiclassPicks[${i}] names a class the character does not have`
	}
	return null
}

const KENSEI_WEAPON_LEVELS: readonly number[] = [3, 6, 11, 17]

/** D344: an optional `kenseiWeapons` field — named picks, each stamped with the Monk level of its slot. */
export function describeKenseiWeaponsError(value: unknown): string | null {
	if (value === undefined) return null
	if (!Array.isArray(value)) return `kenseiWeapons is not an array`
	for (let i = 0; i < value.length; i++) {
		const entry: unknown = value[i]
		if (!isRecord(entry)) return `kenseiWeapons[${i}] is not an object`
		if (!isNonEmptyString(entry['name'])) return `kenseiWeapons[${i}].name is missing or not a string`
		if (!KENSEI_WEAPON_LEVELS.includes(entry['level'] as number)) return `kenseiWeapons[${i}].level must be one of ${KENSEI_WEAPON_LEVELS.join(', ')}`
	}
	return null
}

/** Validates an optional `toolChoices` field (D174). */
export function describeToolChoicesError(value: unknown): string | null {
	if (value === undefined) return null
	if (!Array.isArray(value)) return `toolChoices is not an array`
	for (let i = 0; i < value.length; i++) {
		const entry: unknown = value[i]
		if (!isRecord(entry)) return `toolChoices[${i}] is not an object`
		if (!isNonEmptyString(entry['name'])) return `toolChoices[${i}].name is missing or not a string`
		if (!TOOL_CHOICE_SOURCES.includes(entry['grantedBy'] as ToolChoiceSource)) {
			return `toolChoices[${i}].grantedBy must be one of ${TOOL_CHOICE_SOURCES.join(', ')}`
		}
	}
	return null
}

function toCharacterToolChoices(value: unknown[]): CharacterToolChoice[] {
	return value.map((entry) => {
		const record = entry as Record<string, unknown>
		return { grantedBy: record['grantedBy'] as ToolChoiceSource, name: record['name'] as string }
	})
}

function toCharacterLanguages(value: unknown[]): CharacterLanguage[] {
	return value.map((entry) => {
		const record = entry as Record<string, unknown>
		return {
			name: record['name'] as string,
			source: record['source'] as string,
			grantedBy: record['grantedBy'] as LanguageGrantSource,
		}
	})
}

/**
 * Validates an optional `abilityBonus` field. Returns null if absent. Only
 * checks the distribution is structurally one of the two legal shapes
 * (+2/+1 on two different abilities, or +1 on exactly three) — it cannot
 * check the abilities are the ones a specific background offers, since
 * that would require loading backgrounds.json into the storage layer.
 */
export function describeAbilityBonusError(value: unknown): string | null {
	if (value === undefined) return null
	if (!isRecord(value)) return `abilityBonus is not an object`

	const entries = Object.entries(value)
	for (const [ability, amount] of entries) {
		if (!ABILITIES.includes(ability as (typeof ABILITIES)[number])) {
			return `abilityBonus has an unrecognised ability key "${ability}"`
		}
		if (amount !== 1 && amount !== 2) {
			return `abilityBonus.${ability} must be 1 or 2`
		}
	}

	if (entries.length === 2) {
		const amounts = entries.map(([, amount]) => amount).sort()
		if (JSON.stringify(amounts) !== JSON.stringify([1, 2])) {
			return `abilityBonus with 2 abilities must be one +2 and one +1`
		}
		return null
	}
	if (entries.length === 3) {
		if (!entries.every(([, amount]) => amount === 1)) {
			return `abilityBonus with 3 abilities must be +1 to each`
		}
		return null
	}
	return `abilityBonus must have exactly 2 abilities (+2/+1) or 3 (+1/+1/+1), got ${entries.length}`
}

function toAbilityBonusMap(value: Record<string, unknown>): AbilityBonusMap {
	return Object.fromEntries(Object.entries(value)) as AbilityBonusMap
}

/** Validates an optional `classSkills` field. Returns null if the field is absent (it's optional). */
export function describeClassSkillsError(value: unknown): string | null {
	if (value === undefined) return null
	if (!Array.isArray(value) || !value.every((skill) => isNonEmptyString(skill))) {
		return `classSkills must be an array of strings`
	}
	return null
}

/** Validates an optional `speciesSkills` field. Returns null if the field is absent (it's optional). */
export function describeSpeciesSkillsError(value: unknown): string | null {
	if (value === undefined) return null
	if (!Array.isArray(value) || !value.every((skill) => isNonEmptyString(skill))) {
		return `speciesSkills must be an array of strings`
	}
	return null
}

/**
 * Validates an optional LeveledChoice array (D97/D98), naming itself `field` in
 * every message. Returns null if the field is absent (it's optional).
 */
function describeLeveledChoicesError(value: unknown, field: string): string | null {
	if (value === undefined) return null
	if (!Array.isArray(value)) return `${field} must be an array`
	for (let i = 0; i < value.length; i++) {
		const entry: unknown = value[i]
		if (!isRecord(entry)) return `${field}[${i}] is not an object`
		if (!isNonEmptyString(entry['name'])) return `${field}[${i}].name is missing or not a string`
		const level = entry['level']
		// Absent is the normal state for a creation pick — D97 says "not known", not "invalid".
		if (level !== undefined && (typeof level !== 'number' || !Number.isInteger(level) || level < 1 || level > 20)) {
			return `${field}[${i}].level must be a whole number from 1 to 20`
		}
	}
	return null
}

/** Validates an optional `expertiseSkills` field. Returns null if the field is absent (it's optional). */
export function describeExpertiseSkillsError(value: unknown): string | null {
	return describeLeveledChoicesError(value, 'expertiseSkills')
}

/** Validates an optional `masteries` field. Returns null if the field is absent (it's optional). */
export function describeMasteriesError(value: unknown): string | null {
	return describeLeveledChoicesError(value, 'masteries')
}

function isOptionalNonEmptyString(value: unknown): boolean {
	return value === undefined || isNonEmptyString(value)
}

/** Validates an optional `fightingStyles` field (D318). Returns null if the field is absent (it's optional). */
export function describeFightingStylesError(value: unknown): string | null {
	if (value === undefined) return null
	if (!Array.isArray(value)) return `fightingStyles must be an array`
	const owners = new Set<string>()
	for (let i = 0; i < value.length; i++) {
		const entry: unknown = value[i]
		if (!isRecord(entry)) return `fightingStyles[${i}] is not an object`
		if (!isNonEmptyString(entry['name'])) return `fightingStyles[${i}].name is missing or not a string`
		if (!isOptionalNonEmptyString(entry['source'])) return `fightingStyles[${i}].source must be a non-empty string`
		const className = entry['className']
		const classSource = entry['classSource']
		if (!isOptionalNonEmptyString(className) || !isOptionalNonEmptyString(classSource) || (className === undefined) !== (classSource === undefined)) {
			return `fightingStyles[${i}] must name both className and classSource, or neither`
		}
		const owner = className === undefined ? '' : `${String(className)}|${String(classSource)}`
		if (owners.has(owner)) return `fightingStyles has more than one entry for ${className === undefined ? 'no class' : String(className)}`
		owners.add(owner)
		const spellsError = describeFilterChoiceSpellsError(entry['filterChoiceSpells'])
		if (spellsError) return `fightingStyles[${i}].${spellsError}`
	}
	return null
}

function toCharacterFightingStyles(value: unknown[]): CharacterFightingStyle[] {
	return value.map((entry) => {
		const record = entry as Record<string, unknown>
		return {
			...(typeof record['className'] === 'string' ? { className: record['className'], classSource: record['classSource'] as string } : {}),
			name: record['name'] as string,
			...(typeof record['source'] === 'string' ? { source: record['source'] } : {}),
			...(isRecord(record['filterChoiceSpells']) ? { filterChoiceSpells: toFilterChoiceSpellsChoice(record['filterChoiceSpells']) } : {}),
		}
	})
}

/** Validates an optional `optionalFeatureChoices` field. Returns null if the field is absent (it's optional). */
export function describeOptionalFeatureChoicesError(value: unknown): string | null {
	if (value === undefined) return null
	if (!Array.isArray(value)) return `optionalFeatureChoices must be an array`
	for (let i = 0; i < value.length; i++) {
		const entry: unknown = value[i]
		if (!isRecord(entry)) return `optionalFeatureChoices[${i}] is not an object`
		if (!isNonEmptyString(entry['featureType'])) {
			return `optionalFeatureChoices[${i}].featureType is missing or not a string`
		}
		// `choices` is required on an entry, unlike the top-level LeveledChoice fields the helper was written for.
		if (entry['choices'] === undefined) return `optionalFeatureChoices[${i}].choices must be an array`
		const choicesError = describeLeveledChoicesError(entry['choices'], `optionalFeatureChoices[${i}].choices`)
		if (choicesError) return choicesError
		const choices = entry['choices'] as Record<string, unknown>[]
		const badSource = choices.findIndex((choice) => !isOptionalNonEmptyString(choice['source']))
		if (badSource !== -1) return `optionalFeatureChoices[${i}].choices[${badSource}].source must be a non-empty string`
		const spellChoicesError = describeOptionalFeatureSpellChoicesError(entry['spellChoices'], i)
		if (spellChoicesError) return spellChoicesError
	}
	return null
}

/** Validates an optional `spellChoices` field on one optional-feature choice (Pact of the Tome, step 6a). Returns null if absent. */
function describeOptionalFeatureSpellChoicesError(value: unknown, index: number): string | null {
	if (value === undefined) return null
	const label = `optionalFeatureChoices[${index}].spellChoices`
	if (!Array.isArray(value)) return `${label} must be an array`
	for (let i = 0; i < value.length; i++) {
		const entry: unknown = value[i]
		if (!isRecord(entry)) return `${label}[${i}] is not an object`
		if (!isNonEmptyString(entry['optionName'])) return `${label}[${i}].optionName is missing or not a string`
		for (const key of ['cantrips', 'spells'] as const) {
			const picks = entry[key]
			if (!Array.isArray(picks)) return `${label}[${i}].${key} must be an array`
			for (let j = 0; j < picks.length; j++) {
				const error = describeSpellRefError(picks[j], `${label}[${i}].${key}[${j}]`)
				if (error) return error
			}
		}
	}
	return null
}

function toCharacterOptionalFeatureChoices(value: unknown[]): CharacterOptionalFeatureChoice[] {
	return value.map((entry) => {
		const record = entry as Record<string, unknown>
		const spellChoices = record['spellChoices'] as CharacterOptionalFeatureChoice['spellChoices']
		const choices = record['choices'] as Record<string, unknown>[]
		// D382, D385: only the four repeatable invocations may be held twice; an extra copy of any other is dropped, not rejected.
		const kept = record['featureType'] !== 'EI'
			? choices
			: choices.filter((choice, index) => isRepeatableOption('EI', choice['name'] as string) || choices.findIndex((other) => other['name'] === choice['name']) === index)
		return {
			featureType: record['featureType'] as string,
			choices: kept.map((choice) => ({
				name: choice['name'] as string,
				...(typeof choice['level'] === 'number' ? { level: choice['level'] } : {}),
				...(typeof choice['source'] === 'string' ? { source: choice['source'] } : {}),
			})),
			...(spellChoices === undefined ? {} : { spellChoices }),
		}
	})
}

/**
 * Validates one FeatAsiChoice's `increases` map: exactly one ability at +2,
 * or exactly two different abilities at +1 each (D20) — a different shape
 * than the background's abilityBonus (which also allows 3 abilities at +1).
 */
function describeAbilityIncreaseMapError(value: unknown): string | null {
	if (!isRecord(value)) return `increases is not an object`
	const entries = Object.entries(value)
	for (const [ability, amount] of entries) {
		if (!ABILITIES.includes(ability as (typeof ABILITIES)[number])) {
			return `increases has an unrecognised ability key "${ability}"`
		}
		if (amount !== 1 && amount !== 2) return `increases.${ability} must be 1 or 2`
	}
	if (entries.length === 1) {
		if (entries[0][1] !== 2) return `increases with 1 ability must be +2`
		return null
	}
	if (entries.length === 2) {
		if (!entries.every(([, amount]) => amount === 1)) return `increases with 2 abilities must be +1 each`
		return null
	}
	return `increases must have exactly 1 ability (+2) or 2 (+1/+1), got ${entries.length}`
}

function toAbilityIncreaseMap(value: Record<string, unknown>): AbilityIncreaseMap {
	return Object.fromEntries(Object.entries(value)) as AbilityIncreaseMap
}

/** Validates an optional `featAsiChoices` field. Returns null if the field is absent (it's optional). */
export function describeFeatAsiChoicesError(value: unknown): string | null {
	if (value === undefined) return null
	if (!Array.isArray(value)) return `featAsiChoices must be an array`
	for (let i = 0; i < value.length; i++) {
		const entry: unknown = value[i]
		if (!isRecord(entry)) return `featAsiChoices[${i}] is not an object`
		if (typeof entry['level'] !== 'number' || !Number.isInteger(entry['level']) || entry['level'] < 1 || entry['level'] > 20) {
			return `featAsiChoices[${i}].level must be a whole number from 1 to 20`
		}
		const kind = entry['kind']
		if (kind === 'asi') {
			const error = describeAbilityIncreaseMapError(entry['increases'])
			if (error) return `featAsiChoices[${i}].${error}`
		} else if (kind === 'feat') {
			if (!isNonEmptyString(entry['name'])) return `featAsiChoices[${i}].name is missing or not a string`
			if (!isNonEmptyString(entry['source'])) return `featAsiChoices[${i}].source is missing or not a string`
			const detailsError = describeFeatChoiceDetailsError(entry)
			if (detailsError) return `featAsiChoices[${i}].${detailsError}`
		} else {
			return `featAsiChoices[${i}].kind must be "asi" or "feat"`
		}
	}
	return null
}

/** The FeatChoiceDetails fields, shared by a featAsiChoices feat entry and a grantedFeats entry. */
export function describeFeatChoiceDetailsError(entry: Record<string, unknown>): string | null {
	const chosenAbility = entry['chosenAbility']
	if (chosenAbility !== undefined && !ABILITIES.includes(chosenAbility as (typeof ABILITIES)[number])) {
		return `chosenAbility must be a valid ability`
	}
	const magicInitiateError = describeMagicInitiateError(entry['magicInitiate'])
	if (magicInitiateError) return magicInitiateError
	const filterChoiceSpellsError = describeFilterChoiceSpellsError(entry['filterChoiceSpells'])
	if (filterChoiceSpellsError) return filterChoiceSpellsError
	if (entry['blockName'] !== undefined && !isNonEmptyString(entry['blockName'])) return `blockName must be a non-empty string`
	if (entry['masteryWeapon'] !== undefined && !isNonEmptyString(entry['masteryWeapon'])) return `masteryWeapon must be a non-empty string`
	if (entry['damageType'] !== undefined && !isNonEmptyString(entry['damageType'])) return `damageType must be a non-empty string`
	const options = entry['options']
	if (options !== undefined && !(Array.isArray(options) && options.every((option) => isRecord(option) && isNonEmptyString(option['name']) && isNonEmptyString(option['source'])))) {
		return `options must be a list of names with a source`
	}
	return describeFeatProficienciesError(entry['proficiencies'])
}

/** Validates an optional `proficiencies` field on a feat choice (skill/tool/language/expertise picks, build order task A2). Returns null if absent. */
function describeFeatProficienciesError(value: unknown): string | null {
	if (value === undefined) return null
	if (!isRecord(value)) return `proficiencies is not an object`

	const skills = value['skills']
	if (skills !== undefined && !isStringArray(skills)) return `proficiencies.skills must be an array of strings`

	const tools = value['tools']
	if (tools !== undefined && !isStringArray(tools)) return `proficiencies.tools must be an array of strings`

	const expertise = value['expertise']
	if (expertise !== undefined && !isStringArray(expertise)) return `proficiencies.expertise must be an array of strings`

	const languages = value['languages']
	if (languages !== undefined) {
		if (!Array.isArray(languages)) return `proficiencies.languages must be an array`
		for (let i = 0; i < languages.length; i++) {
			const error = describeSpellRefError(languages[i], `proficiencies.languages[${i}]`)
			if (error) return error
		}
	}

	return null
}

function isStringArray(value: unknown): value is string[] {
	return Array.isArray(value) && value.every((entry) => typeof entry === 'string')
}

const GRANTED_FEAT_ORIGINS: readonly GrantedFeatOrigin[] = ['background', 'species', 'manual', 'invocation']
const REPEATABLE_GRANTED_FEAT_ORIGINS: readonly unknown[] = ['manual', 'invocation']

/** C (F-8, D320): the id sits inside `manual:<id>` keys and resourceUses keys, where `:`, `#` and `|` are separators. */
function isValidManualFeatId(value: unknown): value is string {
	return typeof value === 'string' && /^[^:#|]+$/.test(value)
}

/** Validates an optional `grantedFeats` field. Returns null if the field is absent (it's optional). */
export function describeGrantedFeatsError(value: unknown): string | null {
	if (value === undefined) return null
	if (!Array.isArray(value)) return `grantedFeats must be an array`
	const seenOrigins = new Set<unknown>()
	const seenIds = new Set<string>()
	for (let i = 0; i < value.length; i++) {
		const entry: unknown = value[i]
		if (!isRecord(entry)) return `grantedFeats[${i}] is not an object`
		if (!GRANTED_FEAT_ORIGINS.includes(entry['origin'] as GrantedFeatOrigin)) return `grantedFeats[${i}].origin must be "background", "species", "manual" or "invocation"`
		const repeatable = REPEATABLE_GRANTED_FEAT_ORIGINS.includes(entry['origin'])
		if (!repeatable && seenOrigins.has(entry['origin'])) return `grantedFeats[${i}].origin "${String(entry['origin'])}" appears more than once`
		seenOrigins.add(entry['origin'])
		if (!isNonEmptyString(entry['name'])) return `grantedFeats[${i}].name is missing or not a string`
		if (!isNonEmptyString(entry['source'])) return `grantedFeats[${i}].source is missing or not a string`
		if (repeatable) {
			if (!isValidManualFeatId(entry['id'])) return `grantedFeats[${i}].id is missing, or not a string without ":", "#" or "|"`
			const seenKey = `${String(entry['origin'])}:${entry['id']}`
			if (seenIds.has(seenKey)) return `grantedFeats[${i}].id "${entry['id']}" appears more than once`
			seenIds.add(seenKey)
		}
		const detailsError = describeFeatChoiceDetailsError(entry)
		if (detailsError) return `grantedFeats[${i}].${detailsError}`
	}
	return null
}

/** Validates the spell-ref shape (`{name, source}`) shared by magicInitiate.cantrips and .spell. */
function describeSpellRefError(value: unknown, label: string): string | null {
	if (!isRecord(value)) return `${label} is not an object`
	if (!isNonEmptyString(value['name'])) return `${label}.name is missing or not a string`
	if (!isNonEmptyString(value['source'])) return `${label}.source is missing or not a string`
	return null
}

/** Validates an optional `magicInitiate` field on a feat choice (base Magic Initiate only, slice d5b-2). Returns null if absent. */
function describeMagicInitiateError(value: unknown): string | null {
	if (value === undefined) return null
	if (!isRecord(value)) return `magicInitiate is not an object`
	if (!isNonEmptyString(value['className'])) return `magicInitiate.className is missing or not a string`
	if (!isNonEmptyString(value['classSource'])) return `magicInitiate.classSource is missing or not a string`
	const cantrips = value['cantrips']
	if (!Array.isArray(cantrips)) return `magicInitiate.cantrips must be an array`
	for (let i = 0; i < cantrips.length; i++) {
		const error = describeSpellRefError(cantrips[i], `magicInitiate.cantrips[${i}]`)
		if (error) return error
	}
	const spell = value['spell']
	if (spell !== null) {
		const error = describeSpellRefError(spell, `magicInitiate.spell`)
		if (error) return error
	}
	return null
}

/** Validates an optional `filterChoiceSpells` field on a feat choice (the 8 generic filter-choice feats, slice d5b-1). Returns null if absent. */
function describeFilterChoiceSpellsError(value: unknown): string | null {
	if (value === undefined) return null
	if (!isRecord(value)) return `filterChoiceSpells is not an object`
	const cantrips = value['cantrips']
	if (!Array.isArray(cantrips)) return `filterChoiceSpells.cantrips must be an array`
	for (let i = 0; i < cantrips.length; i++) {
		const error = describeSpellRefError(cantrips[i], `filterChoiceSpells.cantrips[${i}]`)
		if (error) return error
	}
	const spells = value['spells']
	if (!Array.isArray(spells)) return `filterChoiceSpells.spells must be an array`
	for (let i = 0; i < spells.length; i++) {
		const error = describeSpellRefError(spells[i], `filterChoiceSpells.spells[${i}]`)
		if (error) return error
	}
	return null
}

function toFilterChoiceSpellsChoice(value: Record<string, unknown>): FilterChoiceSpellsChoice {
	const cantrips = value['cantrips'] as Record<string, unknown>[]
	const spells = value['spells'] as Record<string, unknown>[]
	return {
		cantrips: cantrips.map((c) => ({ name: c['name'] as string, source: c['source'] as string })),
		spells: spells.map((s) => ({ name: s['name'] as string, source: s['source'] as string })),
	}
}

function toMagicInitiateChoice(value: Record<string, unknown>): MagicInitiateChoice {
	const cantrips = value['cantrips'] as Record<string, unknown>[]
	const spell = value['spell'] as Record<string, unknown> | null
	return {
		className: value['className'] as string,
		classSource: value['classSource'] as string,
		cantrips: cantrips.map((c) => ({ name: c['name'] as string, source: c['source'] as string })),
		spell: spell ? { name: spell['name'] as string, source: spell['source'] as string } : null,
	}
}

/** Validates an optional `spellChoices` field. Returns null if the field is absent (it's optional). */
export function describeSpellChoicesError(value: unknown): string | null {
	if (value === undefined) return null
	if (!Array.isArray(value)) return `spellChoices must be an array`
	for (let i = 0; i < value.length; i++) {
		const entry: unknown = value[i]
		if (!isRecord(entry)) return `spellChoices[${i}] is not an object`
		if (!isNonEmptyString(entry['className'])) return `spellChoices[${i}].className is missing or not a string`
		if (!isNonEmptyString(entry['classSource'])) return `spellChoices[${i}].classSource is missing or not a string`
		const spells = entry['spells']
		if (!Array.isArray(spells)) return `spellChoices[${i}].spells must be an array`
		for (let j = 0; j < spells.length; j++) {
			const spell: unknown = spells[j]
			if (!isRecord(spell)) return `spellChoices[${i}].spells[${j}] is not an object`
			if (!isNonEmptyString(spell['name'])) return `spellChoices[${i}].spells[${j}].name is missing or not a string`
			if (!isNonEmptyString(spell['source'])) return `spellChoices[${i}].spells[${j}].source is missing or not a string`
		}
	}
	return null
}

/** D422: validates an optional `spellbooks` field; only Wizard|XPHB may carry a book. */
export function describeSpellbooksError(value: unknown): string | null {
	if (value === undefined) return null
	if (!Array.isArray(value)) return `spellbooks must be an array`
	const owners = new Set<string>()
	for (let i = 0; i < value.length; i++) {
		const entry: unknown = value[i]
		if (!isRecord(entry)) return `spellbooks[${i}] is not an object`
		if (entry['className'] !== 'Wizard' || entry['classSource'] !== 'XPHB') return `spellbooks[${i}] must belong to Wizard (XPHB)`
		const owner = `${entry['className']}|${entry['classSource']}`
		if (owners.has(owner)) return `spellbooks has more than one entry for ${entry['className']}`
		owners.add(owner)
		const spells = entry['spells']
		if (!Array.isArray(spells)) return `spellbooks[${i}].spells must be an array`
		const written = new Set<string>()
		for (let j = 0; j < spells.length; j++) {
			const spell: unknown = spells[j]
			const label = `spellbooks[${i}].spells[${j}]`
			if (!isRecord(spell)) return `${label} is not an object`
			if (!isNonEmptyString(spell['name'])) return `${label}.name is missing or not a string`
			if (!isNonEmptyString(spell['source'])) return `${label}.source is missing or not a string`
			// Same identity as spellIdentityKey (subclassPreparedSpells.ts).
			const key = `${spell['name'].toLowerCase()}|${spell['source'].toUpperCase()}`
			if (written.has(key)) return `${label} repeats ${spell['name']} in the same spellbook`
			written.add(key)
			const origin = spell['origin']
			if (!isRecord(origin)) return `${label}.origin is not an object`
			if (origin['kind'] === 'level') {
				const level = origin['level']
				if (typeof level !== 'number' || !Number.isInteger(level) || level < 1 || level > 20) return `${label}.origin.level must be a whole number from 1 to 20`
			} else if (origin['kind'] !== 'copied' && origin['kind'] !== 'migrated') return `${label}.origin.kind must be one of level, copied, migrated`
		}
		for (const [field, max] of [
			['mastery', 2],
			['signature', 2],
		] as const) {
			const picks = entry[field]
			if (picks === undefined) continue
			if (!Array.isArray(picks)) return `spellbooks[${i}].${field} must be an array`
			if (picks.length > max) return `spellbooks[${i}].${field} holds at most ${max} spells`
			for (let j = 0; j < picks.length; j++) {
				const pick: unknown = picks[j]
				const label = `spellbooks[${i}].${field}[${j}]`
				if (!isRecord(pick)) return `${label} is not an object`
				if (!isNonEmptyString(pick['name'])) return `${label}.name is missing or not a string`
				if (!isNonEmptyString(pick['source'])) return `${label}.source is missing or not a string`
			}
		}
	}
	return null
}

/** Validates an optional `subclassSpellChoices` field (build order step 6, slice d6b). Returns null if the field is absent (it's optional). */
export function describeSubclassSpellChoicesError(value: unknown): string | null {
	if (value === undefined) return null
	if (!Array.isArray(value)) return `subclassSpellChoices must be an array`
	for (let i = 0; i < value.length; i++) {
		const entry: unknown = value[i]
		if (!isRecord(entry)) return `subclassSpellChoices[${i}] is not an object`
		if (!isNonEmptyString(entry['subclassName'])) return `subclassSpellChoices[${i}].subclassName is missing or not a string`
		if (!isNonEmptyString(entry['subclassSource'])) return `subclassSpellChoices[${i}].subclassSource is missing or not a string`
		if (!isNonEmptyString(entry['className'])) return `subclassSpellChoices[${i}].className is missing or not a string`
		if (!isNonEmptyString(entry['classSource'])) return `subclassSpellChoices[${i}].classSource is missing or not a string`
		const picks = entry['picks']
		if (!Array.isArray(picks)) return `subclassSpellChoices[${i}].picks must be an array`
		for (let j = 0; j < picks.length; j++) {
			const pick: unknown = picks[j]
			if (!isRecord(pick)) return `subclassSpellChoices[${i}].picks[${j}] is not an object`
			if (typeof pick['grantedAtLevel'] !== 'number' || !Number.isInteger(pick['grantedAtLevel']) || pick['grantedAtLevel'] < 1 || pick['grantedAtLevel'] > 20) {
				return `subclassSpellChoices[${i}].picks[${j}].grantedAtLevel must be a whole number from 1 to 20`
			}
			if (typeof pick['slotIndex'] !== 'number' || !Number.isInteger(pick['slotIndex']) || pick['slotIndex'] < 0) {
				return `subclassSpellChoices[${i}].picks[${j}].slotIndex must be a non-negative whole number`
			}
			if (!isNonEmptyString(pick['name'])) return `subclassSpellChoices[${i}].picks[${j}].name is missing or not a string`
			if (!isNonEmptyString(pick['source'])) return `subclassSpellChoices[${i}].picks[${j}].source is missing or not a string`
		}
	}
	return null
}

/** Validates an optional `classFeatureChoices` field (D21 class-feature choices). Returns null if the field is absent (it's optional). */
export function describeClassFeatureChoicesError(value: unknown): string | null {
	if (value === undefined) return null
	if (!Array.isArray(value)) return `classFeatureChoices must be an array`
	for (let i = 0; i < value.length; i++) {
		const entry: unknown = value[i]
		if (!isRecord(entry)) return `classFeatureChoices[${i}] is not an object`
		if (!isNonEmptyString(entry['className'])) return `classFeatureChoices[${i}].className is missing or not a string`
		if (!isNonEmptyString(entry['classSource'])) return `classFeatureChoices[${i}].classSource is missing or not a string`
		if (!isNonEmptyString(entry['featureName'])) return `classFeatureChoices[${i}].featureName is missing or not a string`
		if (
			typeof entry['grantedAtLevel'] !== 'number' ||
			!Number.isInteger(entry['grantedAtLevel']) ||
			entry['grantedAtLevel'] < 1 ||
			entry['grantedAtLevel'] > 20
		) {
			return `classFeatureChoices[${i}].grantedAtLevel must be a whole number from 1 to 20`
		}
		if (!isNonEmptyString(entry['optionName'])) return `classFeatureChoices[${i}].optionName is missing or not a string`
		if (!isOptionalNonEmptyString(entry['optionSource'])) return `classFeatureChoices[${i}].optionSource must be a non-empty string`
	}
	return null
}

/**
 * Validates an optional `wildShapeForms` field (step 6b slice 3). Returns
 * null if the field is absent (it's optional). No level is checked because
 * none is stored — see CharacterWildShapeForms for why.
 */
export function describeWildShapeFormsError(value: unknown): string | null {
	if (value === undefined) return null
	if (!Array.isArray(value)) return `wildShapeForms must be an array`
	for (let i = 0; i < value.length; i++) {
		const entry: unknown = value[i]
		if (!isRecord(entry)) return `wildShapeForms[${i}] is not an object`
		if (!isNonEmptyString(entry['className'])) return `wildShapeForms[${i}].className is missing or not a string`
		if (!isNonEmptyString(entry['classSource'])) return `wildShapeForms[${i}].classSource is missing or not a string`
		const forms: unknown = entry['forms']
		if (!Array.isArray(forms)) return `wildShapeForms[${i}].forms must be an array`
		for (let j = 0; j < forms.length; j++) {
			const form: unknown = forms[j]
			if (!isRecord(form)) return `wildShapeForms[${i}].forms[${j}] is not an object`
			if (!isNonEmptyString(form['name'])) return `wildShapeForms[${i}].forms[${j}].name is missing or not a string`
			if (!isNonEmptyString(form['source'])) return `wildShapeForms[${i}].forms[${j}].source is missing or not a string`
		}
	}
	return null
}

/**
 * Validates an optional `familiar` field. Returns null if the field is absent
 * — which is not "invalid", it is the ordinary state of having no familiar
 * summoned. Whether the named creature is a form this character may actually
 * take is not checked here: that needs beasts.json, which the storage layer
 * does not load (same limit as describeAbilityBonusError's).
 */
export function describeFamiliarError(value: unknown): string | null {
	if (value === undefined) return null
	if (!isRecord(value)) return `familiar is not an object`
	if (!isNonEmptyString(value['name'])) return `familiar.name is missing or not a string`
	if (!isNonEmptyString(value['source'])) return `familiar.source is missing or not a string`
	for (const field of ['currentHp', 'temporaryHitPoints'] as const) {
		const hp = value[field]
		if (hp !== undefined && (typeof hp !== 'number' || !Number.isInteger(hp) || hp < 0)) return `familiar.${field} must be a non-negative whole number`
	}
	if (value['chainMasterForm'] !== undefined && value['chainMasterForm'] !== 'aerial' && value['chainMasterForm'] !== 'aquatic') return `familiar.chainMasterForm must be "aerial" or "aquatic"`
	if (value['chainMasterDamage'] !== undefined && value['chainMasterDamage'] !== 'necrotic' && value['chainMasterDamage'] !== 'radiant') return `familiar.chainMasterDamage must be "necrotic" or "radiant"`
	return null
}

function toCharacterFamiliar(value: Record<string, unknown>): CharacterFamiliar {
	const { currentHp, temporaryHitPoints, chainMasterForm, chainMasterDamage } = value
	return {
		name: value['name'] as string,
		source: value['source'] as string,
		...(typeof currentHp === 'number' ? { currentHp } : {}),
		...(typeof temporaryHitPoints === 'number' && temporaryHitPoints > 0 ? { temporaryHitPoints } : {}),
		...(chainMasterForm !== undefined ? { chainMasterForm: chainMasterForm as CharacterFamiliar['chainMasterForm'] } : {}),
		...(chainMasterDamage !== undefined ? { chainMasterDamage: chainMasterDamage as CharacterFamiliar['chainMasterDamage'] } : {}),
	}
}

/**
 * Validates an optional `inventory` field (build order step 7, slice a1).
 * Returns null if the field is absent — an absent or empty inventory is the
 * ordinary state of owning nothing, not a fault. Whether the named item
 * exists in items.json is NOT checked here: that needs the data file, which
 * the storage layer does not load (same limit as describeFamiliarError's) —
 * an unresolvable stored item is surfaced on the sheet instead (D43).
 *
 * Slice b's `equipped` flag is checked for shape, and "at most one suit of
 * armour" is checked because 'worn' means armour and nothing else. The
 * matching two-hands rule is NOT checkable here: 'held' covers shields and
 * weapons alike, and how many hands each takes needs items.json.
 *
 * Slice b-fix's `grip` is shape only for the same reason — whether the row is a
 * Versatile weapon at all is an items.json question.
 *
 * Slice c's `attackAbility` is likewise checked for shape only — whether the
 * row is a Finesse weapon at all is again an items.json question.
 *
 * Slice d's `attuned` flag: shape only, for the same reason — whether the item
 * requires attunement lives in items.json's `reqAttune`. The three-item limit
 * is NOT checked here either: it depends on the character's Artificer levels
 * (src/calculation/attunement.ts), which is a rules question, not a wire-format
 * one, and a stored file that breaks it must still load so the player can fix it.
 *
 * Slice e's `magicBonus`: shape only again. Whether the row is a weapon or a
 * suit of armour, and whether the item already carries a bonus of its own, are
 * both items.json questions.
 *
 * Slice e2a's `custom` is checked to be an object and NOTHING MORE. D43
 * requires a malformed definition to reach the sheet and be shown with its
 * problem stated; refusing the whole character here would mean the player
 * could never see, let alone fix, the row that broke. describeCustomItemProblem
 * does the real check at resolution time.
 */
export function describeInventoryError(value: unknown): string | null {
	if (value === undefined) return null
	if (!Array.isArray(value)) return `inventory must be an array`
	for (let i = 0; i < value.length; i++) {
		const entry: unknown = value[i]
		if (!isRecord(entry)) return `inventory[${i}] is not an object`
		if (!isNonEmptyString(entry['name'])) return `inventory[${i}].name is missing or not a string`
		if (!isNonEmptyString(entry['source'])) return `inventory[${i}].source is missing or not a string`
		const quantity = entry['quantity']
		if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 0) {
			return `inventory[${i}].quantity must be a whole number of at least 0`
		}
		const equipped = entry['equipped']
		if (equipped !== undefined && equipped !== 'worn' && equipped !== 'held') {
			return `inventory[${i}].equipped must be "worn" or "held" when present`
		}
		const grip = entry['grip']
		if (grip !== undefined && grip !== 'one-handed' && grip !== 'two-handed') {
			return `inventory[${i}].grip must be "one-handed" or "two-handed" when present`
		}
		const attackAbility = entry['attackAbility']
		if (attackAbility !== undefined && attackAbility !== 'strength' && attackAbility !== 'dexterity' && attackAbility !== 'charisma') {
			return `inventory[${i}].attackAbility must be "strength", "dexterity" or "charisma" when present`
		}
		const attuned = entry['attuned']
		if (attuned !== undefined && attuned !== true) {
			return `inventory[${i}].attuned must be true when present`
		}
		const pactWeapon = entry['pactWeapon']
		if (pactWeapon !== undefined && pactWeapon !== true) {
			return `inventory[${i}].pactWeapon must be true when present`
		}
		const magicBonus = entry['magicBonus']
		if (magicBonus !== undefined && magicBonus !== 1 && magicBonus !== 2 && magicBonus !== 3) {
			return `inventory[${i}].magicBonus must be 1, 2 or 3 when present`
		}
		const custom = entry['custom']
		if (custom !== undefined && !isRecord(custom)) {
			return `inventory[${i}].custom must be an object when present`
		}
		const spellUses = entry['spellUses']
		if (spellUses !== undefined && (!isRecord(spellUses) || Object.values(spellUses).some((spent) => typeof spent !== 'number' || !Number.isInteger(spent) || spent < 0))) {
			return `inventory[${i}].spellUses must map spells to whole numbers of at least 0 when present`
		}
	}
	const worn = value.filter((entry) => (entry as Record<string, unknown>)['equipped'] === 'worn')
	if (worn.length > 1) {
		return `inventory may not have more than one worn item (found ${worn.length})`
	}
	return null
}

/**
 * Validates an optional `currencyCopper` field (build order step 7, slice a1)
 * — a single non-negative whole number of copper pieces. Returns null if the
 * field is absent (absent means zero).
 */
export function describeCurrencyError(value: unknown): string | null {
	if (value === undefined) return null
	if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
		return `currencyCopper must be a non-negative whole number`
	}
	return null
}

/**
 * Validates the optional hit-point fields — `currentHp` (D9) and `maxHpOverride`
 * (slice 8a). Each is a non-negative whole number when present; absent means
 * "not set". Deliberately does not check currentHp against the maximum: the
 * maximum is computed, not stored, and a lowered maximum leaves a legitimately
 * higher current behind. `temporaryHitPoints` moved under `play` in 9b1 and is
 * checked by describePlayError.
 */
export function describeHitPointsError(value: Record<string, unknown>): string | null {
	for (const key of ['currentHp', 'maxHpOverride'] as const) {
		const hp = value[key]
		if (hp === undefined) continue
		if (typeof hp !== 'number' || !Number.isInteger(hp) || hp < 0) {
			return `${key} must be a non-negative whole number`
		}
	}
	return null
}

/**
 * Validates the optional `deathSaves` field (slice 9a2, D111) — two whole
 * numbers from 0 to 3. Absent means no death save is in progress. Deliberately
 * does not check the pair against `currentHp`: keeping progress only while the
 * current is 0 is the store's invariant, and a record that breaks it is dropped
 * on the next write rather than refused on load (D43).
 */
export function describeDeathSavesError(value: unknown): string | null {
	if (value === undefined) return null
	if (!isRecord(value)) return 'deathSaves must be an object'
	for (const key of ['successes', 'failures'] as const) {
		const count = value[key]
		if (typeof count !== 'number' || !Number.isInteger(count) || count < 0 || count > 3) {
			return `deathSaves.${key} must be a whole number from 0 to 3`
		}
	}
	return null
}

/**
 * Validates the optional `play` field (slice 9b1) — the three play-state fields
 * that used to sit at the top level, plus `resourceUses`, (slice 9b3)
 * `spentSpellSlots`, (slice 9b4) `spentHitDice` and (slice 9d1) `concentratingOn`. Deliberately does not
 * check a spent count against its resource's maximum: the maximum is computed
 * from data/ this layer does not have, and a stored count above it is clamped on
 * the next level change rather than refused on load (D43), the same way an
 * impossible deathSaves pair is.
 */
export function describePlayError(value: unknown): string | null {
	if (value === undefined) return null
	if (!isRecord(value)) return 'play must be an object'

	const temporaryHitPoints = value['temporaryHitPoints']
	if (temporaryHitPoints !== undefined && (typeof temporaryHitPoints !== 'number' || !Number.isInteger(temporaryHitPoints) || temporaryHitPoints < 0)) {
		return 'play.temporaryHitPoints must be a non-negative whole number'
	}

	const deathSavesError = describeDeathSavesError(value['deathSaves'])
	if (deathSavesError) return `play.${deathSavesError}`

	const resourceUses = value['resourceUses']
	if (resourceUses !== undefined) {
		if (!isRecord(resourceUses)) return 'play.resourceUses must be an object'
		for (const [name, spent] of Object.entries(resourceUses)) {
			if (typeof spent !== 'number' || !Number.isInteger(spent) || spent < 0) {
				return `play.resourceUses["${name}"] must be a non-negative whole number`
			}
		}
	}

	const spentSpellSlots = value['spentSpellSlots']
	if (spentSpellSlots !== undefined) {
		if (!isRecord(spentSpellSlots)) return 'play.spentSpellSlots must be an object'
		const ordinary = spentSpellSlots['ordinary']
		if (ordinary !== undefined) {
			if (!isRecord(ordinary)) return 'play.spentSpellSlots.ordinary must be an object'
			for (const [level, spent] of Object.entries(ordinary)) {
				// Spell levels 1-9: unlike a resource name, the key itself has a range, and a key outside it could only come from a corrupted file.
				if (!/^[1-9]$/.test(level)) return `play.spentSpellSlots.ordinary["${level}"] must be keyed by a spell level from 1 to 9`
				if (typeof spent !== 'number' || !Number.isInteger(spent) || spent < 0) {
					return `play.spentSpellSlots.ordinary["${level}"] must be a non-negative whole number`
				}
			}
		}
		const pact = spentSpellSlots['pact']
		if (pact !== undefined && (typeof pact !== 'number' || !Number.isInteger(pact) || pact < 0)) {
			return 'play.spentSpellSlots.pact must be a non-negative whole number'
		}
	}

	const spentHitDice = value['spentHitDice']
	if (spentHitDice !== undefined) {
		if (!isRecord(spentHitDice)) return 'play.spentHitDice must be an object'
		for (const [key, spent] of Object.entries(spentHitDice)) {
			// Slice 9b4: unlike a resource name the key has a shape — className|classSource — and one without it could only come from a corrupted file.
			if (!/^[^|]+\|[^|]+$/.test(key)) return `play.spentHitDice["${key}"] must be keyed "className|classSource"`
			if (typeof spent !== 'number' || !Number.isInteger(spent) || spent < 0) {
				return `play.spentHitDice["${key}"] must be a non-negative whole number`
			}
		}
	}

	const concentratingOn = value['concentratingOn']
	if (
		concentratingOn !== undefined &&
		concentratingOn !== null &&
		(!isRecord(concentratingOn) ||
			!isNonEmptyString(concentratingOn['name']) ||
			(concentratingOn['source'] !== undefined && !isNonEmptyString(concentratingOn['source'])))
	) {
		return 'play.concentratingOn must be { name, source? } or null'
	}

	const heroicInspiration = value['heroicInspiration']
	if (heroicInspiration !== undefined && typeof heroicInspiration !== 'boolean') return 'play.heroicInspiration must be true or false'

	const conditions = value['conditions']
	if (conditions !== undefined) {
		if (!Array.isArray(conditions)) return 'play.conditions must be an array'
		const known: readonly unknown[] = CONDITION_NAMES
		if (conditions.some((name) => !known.includes(name))) return 'play.conditions must hold only known condition names (not Exhaustion)'
		if (new Set(conditions).size !== conditions.length) return 'play.conditions must not repeat a name'
	}

	const exhaustion = value['exhaustion']
	if (exhaustion !== undefined && (typeof exhaustion !== 'number' || !Number.isInteger(exhaustion) || exhaustion < 1 || exhaustion > MAX_EXHAUSTION)) {
		return 'play.exhaustion must be a whole number from 1 to 6'
	}

	const armorModel = value['armorModel']
	if (armorModel !== undefined && !(ARMOR_MODELS as readonly unknown[]).includes(armorModel)) return `play.armorModel must be one of ${ARMOR_MODELS.join(', ')}`
	const circleLand = value['circleLand']
	if (circleLand !== undefined && !(CIRCLE_LANDS as readonly unknown[]).includes(circleLand)) return `play.circleLand must be one of ${CIRCLE_LANDS.join(', ')}`

	const damageTypeChoices = value['damageTypeChoices']
	if (damageTypeChoices !== undefined) {
		if (!isRecord(damageTypeChoices)) return 'play.damageTypeChoices must be an object'
		for (const [feature, option] of Object.entries(damageTypeChoices)) {
			const choice = DAMAGE_TYPE_CHOICES.find((entry) => entry.feature === feature)
			if (!choice || typeof option !== 'string' || !Object.hasOwn(choice.options, option)) return `play.damageTypeChoices holds an unknown choice for ${feature}`
		}
	}

	const energyResistances = value['energyResistances']
	if (energyResistances !== undefined && !isEnergyBoonPick(energyResistances)) return 'play.energyResistances must hold at most two different damage types the boon offers'

	const portentDice = value['portentDice']
	if (portentDice !== undefined) {
		if (!Array.isArray(portentDice) || portentDice.length > 3) return 'play.portentDice must be an array of at most 3 rolls'
		if (portentDice.some((die) => die !== null && !(isRecord(die) && isPortentValue(die['value']) && (die['used'] === undefined || die['used'] === true)))) {
			return 'play.portentDice must hold null or a roll from 1 to 20'
		}
	}

	if (value['soulTrinkets'] !== undefined && !isSoulTrinketCount(value['soulTrinkets'])) return `play.soulTrinkets must be a whole number from 0 to ${MOST_SOUL_TRINKETS}`
	return null
}

/**
 * Validates an optional `hitPointLevels` field (slice 8a). Returns null if the
 * field is absent — the state of every character until the per-level picker
 * (slice 8b) exists. The level is bounded at 20 the same way
 * classFeatureChoices' grantedAtLevel is; `dieResult` is bounded below only,
 * since the storage layer has no class data to learn a die's size from and a
 * result too large for the die is computeMaxHitPoints' to report (D43).
 */
export function describeHitPointLevelsError(value: unknown): string | null {
	if (value === undefined) return null
	if (!Array.isArray(value)) return `hitPointLevels must be an array`
	const kinds = ['maximum', 'average', 'roll', 'manual']
	for (let i = 0; i < value.length; i++) {
		const entry: unknown = value[i]
		if (!isRecord(entry)) return `hitPointLevels[${i}] is not an object`
		const level = entry['level']
		if (typeof level !== 'number' || !Number.isInteger(level) || level < 1 || level > 20) {
			return `hitPointLevels[${i}].level must be a whole number from 1 to 20`
		}
		const dieResult = entry['dieResult']
		if (typeof dieResult !== 'number' || !Number.isInteger(dieResult) || dieResult < 0) {
			return `hitPointLevels[${i}].dieResult must be a non-negative whole number`
		}
		if (typeof entry['kind'] !== 'string' || !kinds.includes(entry['kind'])) {
			return `hitPointLevels[${i}].kind must be one of ${kinds.join(', ')}`
		}
	}
	return null
}

/**
 * Validates an optional `speciesSpellcastingAbility` field (D89 follow-up).
 * Returns null if the field is absent — the ordinary state for a species
 * with no choice to make, or one whose choice hasn't been recorded yet.
 * Whether the character's actual stored species offers this choice at all is
 * NOT checked here: that needs species.json, which the storage layer does not
 * load (same limit as describeFamiliarError's).
 */
export function describeSpeciesSpellcastingAbilityError(value: unknown): string | null {
	if (value === undefined) return null
	if (typeof value !== 'string' || !ABILITIES.includes(value as (typeof ABILITIES)[number])) {
		return `speciesSpellcastingAbility must be a valid ability`
	}
	return null
}

function toCharacterInventory(value: unknown[]): CharacterInventoryItem[] {
	return value.map((entry) => {
		const record = entry as Record<string, unknown>
		const equipped = record['equipped']
		const grip = record['grip']
		const attackAbility = record['attackAbility']
		const magicBonus = record['magicBonus']
		const custom = record['custom']
		return {
			name: record['name'] as string,
			source: record['source'] as string,
			quantity: record['quantity'] as number,
			...(equipped !== undefined ? { equipped: equipped as EquippedSlot } : {}),
			...(grip !== undefined ? { grip: grip as WeaponGrip } : {}),
			...(attackAbility !== undefined ? { attackAbility: attackAbility as WeaponAttackAbility } : {}),
			...(record['attuned'] === true ? { attuned: true as const } : {}),
			...(magicBonus !== undefined ? { magicBonus: magicBonus as MagicItemBonus } : {}),
			// Carried through as-is: its fields are the resolver's to check, not this layer's (see describeInventoryError).
			...(custom !== undefined ? { custom: custom as CustomItemDefinition } : {}),
			...(record['spellUses'] !== undefined ? { spellUses: record['spellUses'] as Record<string, number> } : {}),
			...(record['pactWeapon'] === true ? { pactWeapon: true as const } : {}),
		}
	})
}

function toCharacterWildShapeForms(value: unknown[]): CharacterWildShapeForms[] {
	return value.map((entry) => {
		const record = entry as Record<string, unknown>
		return {
			className: record['className'] as string,
			classSource: record['classSource'] as string,
			forms: (record['forms'] as Record<string, unknown>[]).map((form) => ({
				name: form['name'] as string,
				source: form['source'] as string,
			})),
		}
	})
}

function toLeveledChoices(value: unknown[]): LeveledChoice[] {
	return value.map((entry) => {
		const record = entry as Record<string, unknown>
		const level = record['level']
		return {
			name: record['name'] as string,
			...(typeof level === 'number' ? { level } : {}),
		}
	})
}

function toCharacterHitPointLevels(value: unknown[]): CharacterHitPointLevel[] {
	return value.map((entry) => {
		const record = entry as Record<string, unknown>
		return {
			level: record['level'] as number,
			dieResult: record['dieResult'] as number,
			kind: record['kind'] as HitPointLevelKind,
		}
	})
}

function toCharacterPlayState(value: Record<string, unknown>): CharacterPlayState {
	const temporaryHitPoints = value['temporaryHitPoints']
	const deathSaves = value['deathSaves']
	const resourceUses = value['resourceUses']
	const spentSpellSlots = value['spentSpellSlots']
	const spentHitDice = value['spentHitDice']
	const concentratingOn = value['concentratingOn']
	return {
		...(typeof temporaryHitPoints === 'number' ? { temporaryHitPoints } : {}),
		...(isRecord(deathSaves)
			? { deathSaves: { successes: deathSaves['successes'] as number, failures: deathSaves['failures'] as number } }
			: {}),
		...(isRecord(resourceUses) ? { resourceUses: { ...(resourceUses as Record<string, number>) } } : {}),
		...(isRecord(spentSpellSlots) ? { spentSpellSlots: toSpentSpellSlots(spentSpellSlots) } : {}),
		...(isRecord(spentHitDice) ? { spentHitDice: { ...(spentHitDice as Record<string, number>) } } : {}),
		...(isRecord(concentratingOn)
			? {
					concentratingOn: {
						name: concentratingOn['name'] as string,
						...(typeof concentratingOn['source'] === 'string' ? { source: concentratingOn['source'] } : {}),
					},
				}
			: {}),
		...(value['heroicInspiration'] === true ? { heroicInspiration: true } : {}),
		...(Array.isArray(value['conditions']) ? { conditions: [...(value['conditions'] as string[])] } : {}),
		...(typeof value['exhaustion'] === 'number' ? { exhaustion: value['exhaustion'] } : {}),
		...(typeof value['armorModel'] === 'string' ? { armorModel: value['armorModel'] as ArmorModel } : {}),
		...(typeof value['circleLand'] === 'string' ? { circleLand: value['circleLand'] as CircleLand } : {}),
		...(isRecord(value['damageTypeChoices']) ? { damageTypeChoices: { ...(value['damageTypeChoices'] as Record<string, string>) } } : {}),
		...(Array.isArray(value['energyResistances']) ? { energyResistances: [...(value['energyResistances'] as string[])] } : {}),
		...(Array.isArray(value['portentDice']) ? { portentDice: (value['portentDice'] as CharacterPlayState['portentDice'])!.map((die) => (die ? { ...die } : null)) } : {}),
		...(typeof value['soulTrinkets'] === 'number' ? { soulTrinkets: value['soulTrinkets'] } : {}),
	}
}

function toSpentSpellSlots(value: Record<string, unknown>): SpentSpellSlots {
	const ordinary = value['ordinary']
	const pact = value['pact']
	return {
		...(isRecord(ordinary) ? { ordinary: { ...(ordinary as Record<number, number>) } } : {}),
		...(typeof pact === 'number' ? { pact } : {}),
	}
}

function toCharacterClassFeatureChoices(value: unknown[]): CharacterClassFeatureChoice[] {
	return value.map((entry) => {
		const record = entry as Record<string, unknown>
		return {
			className: record['className'] as string,
			classSource: record['classSource'] as string,
			featureName: record['featureName'] as string,
			grantedAtLevel: record['grantedAtLevel'] as number,
			optionName: record['optionName'] as string,
			...(typeof record['optionSource'] === 'string' ? { optionSource: record['optionSource'] } : {}),
		}
	})
}

function toCharacterSubclassSpellChoices(value: unknown[]): CharacterSubclassSpellChoice[] {
	return value.map((entry) => {
		const record = entry as Record<string, unknown>
		const picks = record['picks'] as Record<string, unknown>[]
		return {
			subclassName: record['subclassName'] as string,
			subclassSource: record['subclassSource'] as string,
			className: record['className'] as string,
			classSource: record['classSource'] as string,
			picks: picks.map((pick) => ({
				grantedAtLevel: pick['grantedAtLevel'] as number,
				slotIndex: pick['slotIndex'] as number,
				name: pick['name'] as string,
				source: pick['source'] as string,
			})),
		}
	})
}

function toCharacterSpellChoices(value: unknown[]): CharacterSpellChoice[] {
	return value.map((entry) => {
		const record = entry as Record<string, unknown>
		const spells = record['spells'] as Record<string, unknown>[]
		return {
			className: record['className'] as string,
			classSource: record['classSource'] as string,
			spells: spells.map((spell) => ({ name: spell['name'] as string, source: spell['source'] as string })),
		}
	})
}

function toCharacterFeatAsiChoices(value: unknown[]): FeatAsiChoice[] {
	return value.map((entry) => {
		const record = entry as Record<string, unknown>
		const level = record['level'] as number
		if (record['kind'] === 'asi') {
			return { level, kind: 'asi', increases: toAbilityIncreaseMap(record['increases'] as Record<string, unknown>) }
		}
		return {
			level,
			kind: 'feat',
			name: record['name'] as string,
			source: record['source'] as string,
			...toFeatChoiceDetails(record),
		}
	})
}

function toFeatChoiceDetails(record: Record<string, unknown>): FeatChoiceDetails {
	const chosenAbility = record['chosenAbility']
	const magicInitiate = record['magicInitiate']
	const filterChoiceSpells = record['filterChoiceSpells']
	const proficiencies = record['proficiencies']
	return {
		...(typeof chosenAbility === 'string' ? { chosenAbility: chosenAbility as Ability } : {}),
		...(isRecord(magicInitiate) ? { magicInitiate: toMagicInitiateChoice(magicInitiate) } : {}),
		...(isRecord(filterChoiceSpells) ? { filterChoiceSpells: toFilterChoiceSpellsChoice(filterChoiceSpells) } : {}),
		...(typeof record['blockName'] === 'string' ? { blockName: record['blockName'] } : {}),
		...(typeof record['masteryWeapon'] === 'string' ? { masteryWeapon: record['masteryWeapon'] } : {}),
		...(typeof record['damageType'] === 'string' ? { damageType: record['damageType'] } : {}),
		...(Array.isArray(record['options']) ? { options: (record['options'] as { name: string; source: string }[]).map(({ name, source }) => ({ name, source })) } : {}),
		...(isRecord(proficiencies) ? { proficiencies: toFeatProficiencies(proficiencies) } : {}),
	}
}

function toFeatProficiencies(value: Record<string, unknown>): FeatChoiceProficiencies {
	const skills = value['skills']
	const tools = value['tools']
	const expertise = value['expertise']
	const languages = value['languages'] as Record<string, unknown>[] | undefined
	return {
		...(Array.isArray(skills) ? { skills: skills as string[] } : {}),
		...(Array.isArray(tools) ? { tools: tools as string[] } : {}),
		...(Array.isArray(expertise) ? { expertise: expertise as string[] } : {}),
		...(Array.isArray(languages) ? { languages: languages.map((l) => ({ name: l['name'] as string, source: l['source'] as string })) } : {}),
	}
}

function toCharacterGrantedFeats(value: unknown[]): CharacterGrantedFeat[] {
	return value.map((entry) => {
		const record = entry as Record<string, unknown>
		return {
			origin: record['origin'] as GrantedFeatOrigin,
			name: record['name'] as string,
			source: record['source'] as string,
			...(REPEATABLE_GRANTED_FEAT_ORIGINS.includes(record['origin']) && typeof record['id'] === 'string' ? { id: record['id'] } : {}),
			...toFeatChoiceDetails(record),
		}
	})
}

/** Validates the Character-shaped fields only (id, name, classes, abilityScores, species, background, abilityBonus) — no version. */
export function describeCharacterError(value: unknown, index: number): string | null {
	if (!isRecord(value)) return `[${index}] is not an object`
	if (!isNonEmptyString(value['id'])) return `[${index}].id is missing or not a string`
	if (!isNonEmptyString(value['name'])) return `[${index}].name is missing or not a string`
	const classes = value['classes']
	if (!Array.isArray(classes)) return `[${index}].classes is missing or not an array`
	for (let i = 0; i < classes.length; i++) {
		const classError = describeClassError(classes[i], i)
		if (classError) return `[${index}].${classError}`
	}
	const abilityScoresError = describeAbilityScoresError(value['abilityScores'])
	if (abilityScoresError) return `[${index}].${abilityScoresError}`
	const speciesError = describeSpeciesError(value['species'])
	if (speciesError) return `[${index}].${speciesError}`
	const backgroundError = describeBackgroundError(value['background'])
	if (backgroundError) return `[${index}].${backgroundError}`
	const abilityBonusError = describeAbilityBonusError(value['abilityBonus'])
	if (abilityBonusError) return `[${index}].${abilityBonusError}`
	const languagesError = describeLanguagesError(value['languages'])
	if (languagesError) return `[${index}].${languagesError}`
	const classSkillsError = describeClassSkillsError(value['classSkills'])
	if (classSkillsError) return `[${index}].${classSkillsError}`
	const speciesSkillsError = describeSpeciesSkillsError(value['speciesSkills'])
	if (speciesSkillsError) return `[${index}].${speciesSkillsError}`
	const expertiseSkillsError = describeExpertiseSkillsError(value['expertiseSkills'])
	if (expertiseSkillsError) return `[${index}].${expertiseSkillsError}`
	const masteriesError = describeMasteriesError(value['masteries'])
	if (masteriesError) return `[${index}].${masteriesError}`
	const fightingStylesError = describeFightingStylesError(value['fightingStyles'])
	if (fightingStylesError) return `[${index}].${fightingStylesError}`
	const optionalFeatureChoicesError = describeOptionalFeatureChoicesError(value['optionalFeatureChoices'])
	if (optionalFeatureChoicesError) return `[${index}].${optionalFeatureChoicesError}`
	const featAsiChoicesError = describeFeatAsiChoicesError(value['featAsiChoices'])
	if (featAsiChoicesError) return `[${index}].${featAsiChoicesError}`
	const grantedFeatsError = describeGrantedFeatsError(value['grantedFeats'])
	if (grantedFeatsError) return `[${index}].${grantedFeatsError}`
	const spellChoicesError = describeSpellChoicesError(value['spellChoices'])
	if (spellChoicesError) return `[${index}].${spellChoicesError}`
	const subclassSpellChoicesError = describeSubclassSpellChoicesError(value['subclassSpellChoices'])
	if (subclassSpellChoicesError) return `[${index}].${subclassSpellChoicesError}`
	const classFeatureChoicesError = describeClassFeatureChoicesError(value['classFeatureChoices'])
	if (classFeatureChoicesError) return `[${index}].${classFeatureChoicesError}`
	const wildShapeFormsError = describeWildShapeFormsError(value['wildShapeForms'])
	if (wildShapeFormsError) return `[${index}].${wildShapeFormsError}`
	const familiarError = describeFamiliarError(value['familiar'])
	if (familiarError) return `[${index}].${familiarError}`
	const inventoryError = describeInventoryError(value['inventory'])
	if (inventoryError) return `[${index}].${inventoryError}`
	const currencyError = describeCurrencyError(value['currencyCopper'])
	if (currencyError) return `[${index}].${currencyError}`
	const hitPointsError = describeHitPointsError(value)
	if (hitPointsError) return `[${index}].${hitPointsError}`
	const playError = describePlayError(value['play'])
	if (playError) return `[${index}].${playError}`
	const hitPointLevelsError = describeHitPointLevelsError(value['hitPointLevels'])
	if (hitPointLevelsError) return `[${index}].${hitPointLevelsError}`
	const speciesSpellcastingAbilityError = describeSpeciesSpellcastingAbilityError(value['speciesSpellcastingAbility'])
	if (speciesSpellcastingAbilityError) return `[${index}].${speciesSpellcastingAbilityError}`
	if (!isValidSpeciesCantrip(value['speciesCantrip'])) return `[${index}].speciesCantrip must be an object with a non-empty name and source`
	const toolChoicesError = describeToolChoicesError(value['toolChoices'])
	if (toolChoicesError) return `[${index}].${toolChoicesError}`
	const subclassSkillsError = describeSubclassSkillsError(value['subclassSkills'])
	if (subclassSkillsError) return `[${index}].${subclassSkillsError}`
	const multiclassPicksError = describeMulticlassPicksError(value['multiclassPicks'], classes)
	if (multiclassPicksError) return `[${index}].${multiclassPicksError}`
	const kenseiWeaponsError = describeKenseiWeaponsError(value['kenseiWeapons'])
	if (kenseiWeaponsError) return `[${index}].${kenseiWeaponsError}`
	const courtier = value['elegantCourtierSave']
	if (courtier !== undefined && courtier !== 'intelligence' && courtier !== 'charisma') return `[${index}].elegantCourtierSave must be one of intelligence, charisma`
	const genieKind = value['genieKind']
	if (genieKind !== undefined && !(GENIE_KINDS as readonly unknown[]).includes(genieKind)) return `[${index}].genieKind must be one of ${GENIE_KINDS.join(', ')}`
	const divineSoulAffinity = value['divineSoulAffinity']
	if (divineSoulAffinity !== undefined && !(DIVINE_SOUL_AFFINITIES as readonly unknown[]).includes(divineSoulAffinity)) return `[${index}].divineSoulAffinity must be one of ${DIVINE_SOUL_AFFINITIES.join(', ')}`
	const divineSoulSpell = value['divineSoulSpell']
	if (divineSoulSpell !== undefined) {
		if (!isRecord(divineSoulSpell)) return `[${index}].divineSoulSpell must be an object`
		if (!isNonEmptyString(divineSoulSpell['name']) || !isNonEmptyString(divineSoulSpell['source'])) return `[${index}].divineSoulSpell must have a name and a source`
		if (!Number.isInteger(divineSoulSpell['grantedAtLevel']) || (divineSoulSpell['grantedAtLevel'] as number) < 1) return `[${index}].divineSoulSpell.grantedAtLevel must be a positive integer`
	}
	const spellbooksError = describeSpellbooksError(value['spellbooks'])
	if (spellbooksError) return `[${index}].${spellbooksError}`
	if (value['speciesSize'] !== undefined && !isNonEmptyString(value['speciesSize'])) return `[${index}].speciesSize must be a non-empty string`
	const createdAtLevel = value['createdAtLevel']
	if (createdAtLevel !== undefined && (typeof createdAtLevel !== 'number' || !Number.isInteger(createdAtLevel) || createdAtLevel < 1 || createdAtLevel > 20)) {
		return `[${index}].createdAtLevel must be a whole number from 1 to 20`
	}
	for (const key of ['appearance', 'backstory', 'notes'] as const) {
		const text = value[key]
		if (text !== undefined && typeof text !== 'string') return `[${index}].${key} must be a string`
	}
	const portraitError = describePortraitError(value['portrait'])
	if (portraitError) return `[${index}].${portraitError}`
	if (value['npc'] !== undefined && value['npc'] !== true) return `[${index}].npc must be true when present`
	if (!isValidLevelOrder(value['levelOrder'], classes)) return `[${index}].levelOrder must list one class per character level, matching classes`
	return null
}

function isValidSpeciesCantrip(value: unknown): boolean {
	return value === undefined || (isRecord(value) && isNonEmptyString(value['name']) && isNonEmptyString(value['source']))
}

/** W-8: an Import file with a malformed portrait is rejected with this; `list()` drops the field before validating instead (`withoutMalformedDroppableFields`). */
export function describePortraitError(value: unknown): string | null {
	if (value === undefined || isValidPortrait(value)) return null
	return `portrait must be a JPEG data URL ("${PORTRAIT_PREFIX}…") of at most ${PORTRAIT_MAX_LENGTH} characters`
}

function isValidLevelOrder(levelOrder: unknown, classes: unknown): boolean {
	if (levelOrder === undefined) return true
	if (!Array.isArray(levelOrder) || !Array.isArray(classes)) return false
	if (!levelOrder.every((entry) => isRecord(entry) && isNonEmptyString(entry['className']) && isNonEmptyString(entry['classSource']))) return false
	if (!classes.every((c) => isRecord(c) && typeof c['className'] === 'string' && typeof c['classSource'] === 'string' && Number.isInteger(c['level']))) return false
	return isConsistentLevelOrder(levelOrder as CharacterLevelOrderEntry[], classes as CharacterClass[])
}

/** D317: an inconsistent level history is dropped (the character then has none) on both reading and Import, never fatal. */
export function withoutInconsistentLevelOrder(value: unknown): unknown {
	if (!isRecord(value) || isValidLevelOrder(value['levelOrder'], value['classes'])) return value
	const { levelOrder: _levelOrder, ...rest } = value
	return rest
}

function isValidConcentration(value: unknown): boolean {
	return isRecord(value) && isNonEmptyString(value['name']) && isOptionalNonEmptyString(value['source'])
}

function isValidFightingStyleEntry(entry: unknown): boolean {
	if (!isRecord(entry) || !isNonEmptyString(entry['name']) || !isOptionalNonEmptyString(entry['source'])) return false
	const { className, classSource } = entry
	return isOptionalNonEmptyString(className) && isOptionalNonEmptyString(classSource) && (className === undefined) === (classSource === undefined)
}

function repairedFightingStyles(value: unknown[]): unknown[] {
	const owners = new Set<string>()
	return value.filter((entry) => {
		if (!isValidFightingStyleEntry(entry)) return false
		const { className, classSource } = entry as Record<string, unknown>
		const owner = className === undefined ? '' : `${String(className)}|${String(classSource)}`
		if (owners.has(owner)) return false
		owners.add(owner)
		return true
	})
}

/**
 * D320: manual feats whose id is missing, malformed or a repeat get a deterministic one. The first entry
 * holding a valid id keeps it. The rule is the 58→59 migration's (the entry's position among manual feats),
 * and when that is taken, `repaired-<n>`, then `repaired-<n>-2`, … — never a collision, since `used` holds every kept id.
 * D377: 'invocation' entries the same way, numbered among themselves.
 */
function repairedGrantedFeats(value: unknown[]): unknown[] {
	return repairedFeatIds(repairedFeatIds(value, 'manual'), 'invocation')
}

function repairedFeatIds(value: unknown[], origin: 'manual' | 'invocation'): unknown[] {
	const used = new Set<string>()
	const keeps = value.map((entry) => {
		if (!isRecord(entry) || entry['origin'] !== origin) return false
		const id = entry['id']
		if (!isValidManualFeatId(id) || used.has(id)) return false
		used.add(id)
		return true
	})
	let n = -1
	return value.map((entry, i) => {
		if (!isRecord(entry) || entry['origin'] !== origin) return entry
		n++
		if (keeps[i]) return entry
		let id = String(n)
		for (let attempt = 1; used.has(id); attempt++) id = attempt === 1 ? `repaired-${n}` : `repaired-${n}-${attempt}`
		used.add(id)
		return { ...entry, id }
	})
}

/** D320 (extends D317): a bad concentration, fighting-style list or manual feat id in stored or imported data is repaired, never fatal. */
export function withRepairedFields(value: unknown): unknown {
	if (!isRecord(value)) return value
	const play = value['play']
	const concentratingOn = isRecord(play) ? play['concentratingOn'] : undefined
	const fightingStyles = value['fightingStyles']
	const grantedFeats = value['grantedFeats']
	return {
		...value,
		...(isRecord(play) && concentratingOn !== undefined && concentratingOn !== null && !isValidConcentration(concentratingOn) ? { play: { ...play, concentratingOn: null } } : {}),
		...(Array.isArray(fightingStyles) ? { fightingStyles: repairedFightingStyles(fightingStyles) } : {}),
		...(Array.isArray(grantedFeats) ? { grantedFeats: repairedGrantedFeats(grantedFeats) } : {}),
	}
}

/** W-8 (D266), F-5, D330: a bad portrait, species cantrip or multiclass pick list in already stored data must never make the whole character list unreadable, so reading drops it. */
export function withoutMalformedDroppableFields(value: unknown): unknown {
	if (!isRecord(value)) return value
	const { portrait, speciesCantrip, multiclassPicks, ...rest } = withoutInconsistentLevelOrder(value) as Record<string, unknown>
	return {
		...rest,
		...(portrait !== undefined && isValidPortrait(portrait) ? { portrait } : {}),
		...(speciesCantrip !== undefined && isValidSpeciesCantrip(speciesCantrip) ? { speciesCantrip } : {}),
		...withoutStaleMulticlassPicks(multiclassPicks, rest['classes']),
	}
}

/** Finding 4 (M8): a pick of a class the character no longer has goes alone; any other fault still drops the list. */
function withoutStaleMulticlassPicks(multiclassPicks: unknown, classes: unknown): { multiclassPicks?: unknown } {
	if (multiclassPicks === undefined) return {}
	const held = (entry: unknown) =>
		!isRecord(entry) || (Array.isArray(classes) && classes.some((c) => isRecord(c) && c['className'] === entry['className'] && c['classSource'] === entry['classSource']))
	const kept = Array.isArray(multiclassPicks) ? multiclassPicks.filter(held) : multiclassPicks
	if (describeMulticlassPicksError(kept, classes) !== null || (Array.isArray(kept) && kept.length === 0)) return {}
	return { multiclassPicks: kept }
}

/** Validates the full wire record, including the version tag. */
export function describeStoredCharacterError(value: unknown, index: number): string | null {
	if (!isRecord(value)) return `[${index}] is not an object`
	if (typeof value['schemaVersion'] !== 'number') {
		return `[${index}].schemaVersion is missing or not a number`
	}
	return describeCharacterError(value, index)
}

/**
 * D316: import-only. Never call this on stored data — one bad stored character
 * must not make the whole list unreadable. Run after describeStoredCharacterError,
 * so `classes` is already known to be well-formed.
 */
export function describeImportedCharacterError(value: unknown, index: number): string | null {
	const classes = isRecord(value) ? value['classes'] : undefined
	if (!Array.isArray(classes)) return null
	let total = 0
	const seen = new Set<string>()
	for (const entry of classes) {
		if (!isRecord(entry)) continue
		total += typeof entry['level'] === 'number' ? entry['level'] : 0
		const key = `${String(entry['className'])}|${String(entry['classSource'])}`
		if (seen.has(key)) return `Entry [${index}] has the class ${String(entry['className'])} (${String(entry['classSource'])}) twice.`
		seen.add(key)
	}
	if (total > 20) return `Entry [${index}] classes add up to level ${total}, the maximum is 20.`
	return null
}

export function toCharacter(value: Record<string, unknown>): Character {
	const abilityScores = value['abilityScores']
	const species = value['species']
	const background = value['background']
	const abilityBonus = value['abilityBonus']
	const languages = value['languages']
	const classSkills = value['classSkills']
	const speciesSkills = value['speciesSkills']
	const expertiseSkills = value['expertiseSkills']
	const masteries = value['masteries']
	const fightingStyles = value['fightingStyles']
	const optionalFeatureChoices = value['optionalFeatureChoices']
	const featAsiChoices = value['featAsiChoices']
	const grantedFeats = value['grantedFeats']
	const spellChoices = value['spellChoices']
	const subclassSpellChoices = value['subclassSpellChoices']
	const classFeatureChoices = value['classFeatureChoices']
	const wildShapeForms = value['wildShapeForms']
	const familiar = value['familiar']
	const inventory = value['inventory']
	const currencyCopper = value['currencyCopper']
	const currentHp = value['currentHp']
	const maxHpOverride = value['maxHpOverride']
	const play = value['play']
	const hitPointLevels = value['hitPointLevels']
	const speciesSpellcastingAbility = value['speciesSpellcastingAbility']
	const toolChoices = value['toolChoices']
	const subclassSkills = value['subclassSkills']
	const speciesSize = value['speciesSize']
	const createdAtLevel = value['createdAtLevel']
	const appearance = value['appearance']
	const backstory = value['backstory']
	const notes = value['notes']
	return {
		id: value['id'] as string,
		name: value['name'] as string,
		classes: (value['classes'] as unknown[]).map((entry) => toCharacterClass(entry as Record<string, unknown>)),
		...(isRecord(abilityScores) ? { abilityScores: toAbilityScores(abilityScores) } : {}),
		...(isRecord(species) ? { species: toCharacterSpecies(species) } : {}),
		...(isRecord(background) ? { background: toCharacterBackground(background) } : {}),
		...(isRecord(abilityBonus) ? { abilityBonus: toAbilityBonusMap(abilityBonus) } : {}),
		...(Array.isArray(languages) ? { languages: toCharacterLanguages(languages) } : {}),
		...(Array.isArray(classSkills) ? { classSkills: classSkills as string[] } : {}),
		...(Array.isArray(speciesSkills) ? { speciesSkills: speciesSkills as string[] } : {}),
		...(Array.isArray(expertiseSkills) ? { expertiseSkills: toLeveledChoices(expertiseSkills) } : {}),
		...(Array.isArray(masteries) ? { masteries: toLeveledChoices(masteries) } : {}),
		...(Array.isArray(fightingStyles) && fightingStyles.length > 0 ? { fightingStyles: toCharacterFightingStyles(fightingStyles) } : {}),
		...(Array.isArray(optionalFeatureChoices)
			? { optionalFeatureChoices: toCharacterOptionalFeatureChoices(optionalFeatureChoices) }
			: {}),
		...(Array.isArray(featAsiChoices) ? { featAsiChoices: toCharacterFeatAsiChoices(featAsiChoices) } : {}),
		...(Array.isArray(grantedFeats) && grantedFeats.length > 0 ? { grantedFeats: toCharacterGrantedFeats(grantedFeats) } : {}),
		...(Array.isArray(spellChoices) ? { spellChoices: toCharacterSpellChoices(spellChoices) } : {}),
		...(Array.isArray(subclassSpellChoices) ? { subclassSpellChoices: toCharacterSubclassSpellChoices(subclassSpellChoices) } : {}),
		...(Array.isArray(classFeatureChoices) ? { classFeatureChoices: toCharacterClassFeatureChoices(classFeatureChoices) } : {}),
		...(Array.isArray(wildShapeForms) ? { wildShapeForms: toCharacterWildShapeForms(wildShapeForms) } : {}),
		...(isRecord(familiar) ? { familiar: toCharacterFamiliar(familiar) } : {}),
		...(Array.isArray(inventory) ? { inventory: toCharacterInventory(inventory) } : {}),
		...(typeof currencyCopper === 'number' ? { currencyCopper } : {}),
		...(typeof currentHp === 'number' ? { currentHp } : {}),
		...(typeof maxHpOverride === 'number' ? { maxHpOverride } : {}),
		...(isRecord(play) ? { play: toCharacterPlayState(play) } : {}),
		...(Array.isArray(hitPointLevels) ? { hitPointLevels: toCharacterHitPointLevels(hitPointLevels) } : {}),
		...(typeof speciesSpellcastingAbility === 'string' ? { speciesSpellcastingAbility: speciesSpellcastingAbility as Ability } : {}),
		...(isRecord(value['speciesCantrip'])
			? { speciesCantrip: { name: value['speciesCantrip']['name'] as string, source: value['speciesCantrip']['source'] as string } }
			: {}),
		...(Array.isArray(toolChoices) ? { toolChoices: toCharacterToolChoices(toolChoices) } : {}),
		...(Array.isArray(subclassSkills)
			? { subclassSkills: subclassSkills.map((entry) => ({ grantedBy: (entry as Record<string, unknown>)['grantedBy'] as SubclassSkillSource, name: (entry as Record<string, unknown>)['name'] as string })) }
			: {}),
		...(Array.isArray(value['multiclassPicks']) && value['multiclassPicks'].length > 0
			? {
					multiclassPicks: (value['multiclassPicks'] as Record<string, unknown>[]).map((entry) => ({
						className: entry['className'] as string,
						classSource: entry['classSource'] as string,
						kind: entry['kind'] as 'skill' | 'tool',
						name: entry['name'] as string,
					})),
				}
			: {}),
		...(Array.isArray(value['kenseiWeapons']) && value['kenseiWeapons'].length > 0
			? { kenseiWeapons: (value['kenseiWeapons'] as Record<string, unknown>[]).map((entry) => ({ name: entry['name'] as string, level: entry['level'] as number })) }
			: {}),
		...(value['elegantCourtierSave'] === 'intelligence' || value['elegantCourtierSave'] === 'charisma' ? { elegantCourtierSave: value['elegantCourtierSave'] } : {}),
		...((GENIE_KINDS as readonly unknown[]).includes(value['genieKind']) ? { genieKind: value['genieKind'] as GenieKind } : {}),
		...((DIVINE_SOUL_AFFINITIES as readonly unknown[]).includes(value['divineSoulAffinity']) ? { divineSoulAffinity: value['divineSoulAffinity'] as DivineSoulAffinity } : {}),
		...(isRecord(value['divineSoulSpell'])
			? {
					divineSoulSpell: {
						name: value['divineSoulSpell']['name'] as string,
						source: value['divineSoulSpell']['source'] as string,
						grantedAtLevel: value['divineSoulSpell']['grantedAtLevel'] as number,
					},
				}
			: {}),
		...(Array.isArray(value['spellbooks']) && value['spellbooks'].length > 0 ? { spellbooks: toCharacterSpellbooks(value['spellbooks'] as Record<string, unknown>[]) } : {}),
		...(typeof speciesSize === 'string' ? { speciesSize } : {}),
		...(typeof createdAtLevel === 'number' ? { createdAtLevel } : {}),
		...(typeof appearance === 'string' && appearance.length > 0 ? { appearance } : {}),
		...(typeof backstory === 'string' && backstory.length > 0 ? { backstory } : {}),
		...(typeof notes === 'string' && notes.length > 0 ? { notes } : {}),
		...(isValidPortrait(value['portrait']) ? { portrait: value['portrait'] } : {}),
		...(value['npc'] === true ? { npc: true as const } : {}),
		...(Array.isArray(value['levelOrder'])
			? { levelOrder: (value['levelOrder'] as Record<string, unknown>[]).map((entry) => ({ className: entry['className'] as string, classSource: entry['classSource'] as string })) }
			: {}),
	}
}

function toCharacterSpellbooks(entries: Record<string, unknown>[]): CharacterSpellbook[] {
	return entries.map((entry) => ({
		className: entry['className'] as string,
		classSource: entry['classSource'] as string,
		spells: (entry['spells'] as Record<string, unknown>[]).map((spell) => {
			const origin = spell['origin'] as Record<string, unknown>
			return {
				name: spell['name'] as string,
				source: spell['source'] as string,
				origin: origin['kind'] === 'level' ? { kind: 'level' as const, level: origin['level'] as number } : { kind: origin['kind'] as 'copied' | 'migrated' },
			}
		}),
		...(['mastery', 'signature'] as const).reduce(
			(picks, field) =>
				Array.isArray(entry[field])
					? { ...picks, [field]: (entry[field] as Record<string, unknown>[]).map((pick) => ({ name: pick['name'] as string, source: pick['source'] as string })) }
					: picks,
			{},
		),
	}))
}

export function toStoredCharacter(value: Record<string, unknown>): StoredCharacter {
	return {
		...toCharacter(value),
		schemaVersion: value['schemaVersion'] as number,
	}
}

/**
 * True for the current version and for every older one a migration chain
 * reaches (D69). A version from a future release, or one older than the chain
 * goes back, is still rejected outright rather than guessed at.
 */
export function isSupportedVersion(version: number): boolean {
	return version === CURRENT_SCHEMA_VERSION || canMigrateToCurrent(version)
}
