/*
 * Limited-use resources (build order step 9, slice 9b1): which named pools a
 * character can spend, and how many of each. Calculation and storage only —
 * spending, resting and the sheet column are later slices.
 *
 * WHAT COUNTS AS A RESOURCE. D86's isActionTableFeature is deliberately not
 * reused: it asks whether a feature is worth a row in the actions table, which
 * every rest-tagged feature is, limited or not (Weapon Mastery's "you can change
 * your choices when you finish a Long Rest" passes it). The narrower test here is
 * structural first and textual second:
 *
 *   1. A POOL — a name some feature's `consumes.name` spends, or (D196) one of
 *      those names the character's own class/subclass table counts at their
 *      level. The 8 in the data are Arcane Shot, Channel Divinity, Focus Point,
 *      Ki, Psionic Energy Die, Sorcery Point, Superiority Die and Wild Shape
 *      (scripts, step 9b1 investigation; re-confirmed for D196).
 *   2. A SELF-LIMITED FEATURE — one whose text carries a rest tag AND says its
 *      uses are expended and regained. The phrase test is what separates Rage,
 *      Second Wind, Favored Enemy and Action Surge (in) from Weapon Mastery
 *      (out); a rest tag alone cannot. Text, not a name list (D21): a feature
 *      phrasing its limit some other way reads as false, an accepted false
 *      negative in the same spirit as D86's.
 *
 * WHERE THE MAXIMUM COMES FROM. Only the per-level tables (DATA.md, "Pool maxima
 * live in table groups"): the class's `classTableGroups`, then the chosen
 * subclass's `subclassTableGroups`, matched by column label against the resource
 * name. Nothing is parsed out of prose, so a maximum stated only in a sentence
 * ("equal to your Charisma modifier") is reported as not in the data (D43) rather
 * than guessed. Data-wide that is 8 resources with a table and ~90 without.
 * The exceptions: a feature whose text states only a recharge, with no count,
 * has one use (D119; isImplicitSingleUse), and Action Surge and Indomitable read
 * a hand-written level table (D120; LEVEL_SCALED_USES), and a count stated as an
 * ability modifier or the Proficiency Bonus reads a hand table (D412, D414).
 */

import type { Ability } from '../abilities/abilityScores'
import { hasRestTag } from '../actions/actionTableFeatureData'
import type { ArmorModel, Character, CharacterClass } from '../storage/character'
import { compareText } from '../text/compareText'
import type { AbilityScoreValue } from './abilityScores'
import { classPoolKey } from './classPools'
import { heldFightingStyles } from './fightingStyles'
import { computeProficiencyBonus } from './proficiencyBonus'
import { type Calculated, type Contribution, known, unknown } from './types'

/**
 * The shape this module reads a feature in. GrantedFeature (the D87 class and
 * subclass features), FeatTextEntry and OptionalFeatureOption all satisfy it
 * already, so a caller passes its own lists through unchanged.
 */
export interface ResourceFeature {
	name: string
	entries?: unknown
	consumes?: unknown
	/** GrantedFeature's class; a feat or option has none. */
	className?: string
}

export interface CharacterResource {
	/** The resolved name, and the key `Character.play.resourceUses` uses. */
	name: string
	/** The names in the data that resolved to it — two only for the Monk pool. */
	dataNames: string[]
	/** Uses per rest, or why the data does not say (D43). Never a guess. */
	max: Calculated<number>
	/** What a Short Rest gives back (slice 9b5), from the feature text; null is "nothing until a Long Rest". */
	shortRest: RestRecovery | null
	/** D336: set only on one class's own share of a pool two or more held classes grant — the pool's plain name, and that class. */
	pool?: string
	className?: string
}

/** How much of a pool one rest returns — the two amounts the 2024 feature text uses, never a fraction. */
export type RestRecovery = 'all' | 'one'

/** The final scores the sheet shows (computeAbilityScores). */
export type AbilityScores = Record<Ability, Calculated<AbilityScoreValue>>

/*
 * The data calls the Monk pool "Ki" on the TCE subclasses this app still offers
 * and "Focus Point" on the 2024 Monk, and a character can hold features using
 * both. One resource, one spent count, one name — the 2024 one.
 */
const RESOURCE_NAME_ALIASES: Record<string, string> = { ki: 'Focus Point' }

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Lowercased, letters only, singular — `consumes.name` is singular where the matching column label is plural (DATA.md). */
function normalizeResourceName(name: string): string {
	return name.toLowerCase().replace(/[^a-z]/g, '').replace(/s$/, '')
}

/** The name a data name is tracked under. */
export function resolveResourceName(name: string): string {
	return RESOURCE_NAME_ALIASES[normalizeResourceName(name)] ?? name
}

/** `consumes` is either a `{ name, amount? }` record or a bare string across the four feature files. */
function consumedPoolName(feature: ResourceFeature): string | null {
	const consumes = feature.consumes
	if (typeof consumes === 'string') return consumes
	if (isRecord(consumes) && typeof consumes['name'] === 'string') return consumes['name']
	return null
}

/** Every string in an entries tree, with 5etools markup stripped down to its display text (DATA.md — a phrase search that skips this finds a fraction of the hits). */
export function plainText(node: unknown, out: string[] = []): string[] {
	if (typeof node === 'string') out.push(node.replace(/\{@\w+\s+([^|}]*)[^}]*\}/g, '$1'))
	else if (Array.isArray(node)) for (const child of node) plainText(child, out)
	else if (isRecord(node)) for (const key of Object.keys(node)) plainText(node[key], out)
	return out
}

/** Rule 2's phrasings: a pool of uses that is expended and regained, a count of times per rest, or the once-per-rest sentence Action Surge uses. */
// D197: "use this benefit" is the same sentence in Power of Shadow|RHW (Strength of the Grave) and Ritual Caster|XPHB (Quick Ritual), its only two recharge uses.
const EXPENDED_USES =
	/\bexpended uses?\b|\bregain\b[^.]{0,60}\buses?\b|number of times equal to|can't (?:do so|use it|use this feature|use this benefit) again until you finish/i

function isSelfLimitedFeature(feature: ResourceFeature): boolean {
	const text = plainText(feature.entries).join(' ')
	// D414/D415: TCE and XGE write "long rest" untagged, so the rest-tag test alone misses the tables' rows.
	if (isTableCounted(feature.name, text)) return true
	if (!hasRestTag(feature.entries)) return false
	return EXPENDED_USES.test(text)
}

/*
 * A feature that only says it "can't be used again until you finish a rest"
 * has one use, unless its text states a count. A stat, modifier or Proficiency
 * Bonus in the text does NOT block it: in every such feature it is a save DC,
 * an attack bonus or a damage formula, never the number of uses (D119).
 */
const SINGLE_USE_RECHARGE = /can't (?:do so|use it|use this feature|use this benefit) again until you finish an? (?:Short|Long) Rest/i
/*
 * Only a count of this feature's own uses. "twice your Speed" / "three times your
 * Paladin level" is a multiplier, and "uses of Rage" / "uses of Wild Shape" counts
 * another pool — neither is a use count (D120).
 */
const NUMBER_WORD = '(?:one|two|three|four|five|six|seven|eight|nine|ten|\\d+)'
const STATES_A_COUNT = new RegExp(
	`\\bnumber of (?:times|uses)\\b|\\b(?:twice|thrice|${NUMBER_WORD} (?:more |additional )?times)\\b(?! your\\b)|\\b${NUMBER_WORD} uses\\b(?! of\\b)`,
	'i',
)

/*
 * One record, two independent limits, each one use tracked under its own key
 * (D405; D119, D120 left them untracked). Labels are the feature's own words.
 */
export const TWO_LIMIT_FEATURES: Record<string, readonly { label: string; shortRest: RestRecovery | null; model?: ArmorModel; proficiencyBonusCount?: RegExp }[]> = {
	// EFA: "Once you've used this benefit, you can't use it again until you finish a Long Rest." / "cast it once without a spell slot … when you finish a Short Rest or Long Rest."
	'Aberrant Dragonmark': [
		{ label: 'benefit', shortRest: null },
		{ label: 'spell', shortRest: 'all' },
	],
	// XPHB: "without expending a spell slot, and you must finish a Long Rest before you do so again" / "Once you recover spell slots with this feature, you can't do so again until you finish a Long Rest."
	'Natural Recovery': [
		{ label: 'free spell', shortRest: null },
		{ label: 'slot recovery', shortRest: null },
	],
	// EFA: Drain and Transmute each end "Once you use this feature, you can't do so again until you finish a Long Rest."; Charge is unlimited.
	'Magic Item Tinker': [
		{ label: 'Drain', shortRest: null },
		{ label: 'Transmute', shortRest: null },
	],
	// D490, EFA: Guardian's pull and Infiltrator's flight, each "a number of times equal to your Intelligence modifier", only with that model.
	'Perfected Armor': [
		{ label: 'Guardian', shortRest: null, model: 'Guardian' },
		{ label: 'Infiltrator', shortRest: null, model: 'Infiltrator' },
	],
	// D507, TCE: "Once you conjure the mind, you can't do so again until you finish a long rest" / casting from its space "a number of times per day equal to your proficiency bonus".
	'Manifest Mind': [
		{ label: 'conjure', shortRest: null },
		{ label: 'spells', shortRest: null, proficiencyBonusCount: /\bnumber of times per day equal to your proficiency bonus\b/i },
	],
}

/** D490: a feature of one armor model has its counter only while that model is chosen. */
const ARMOR_MODEL_FEATURES: Record<string, ArmorModel> = { Dreadnaught: 'Dreadnaught' }

export function subLimitKey(name: string, label: string): string {
	return `${name} (${label})`
}

/** The keys a two-limit feature's uses are stored under, or null for any other feature. */
export function subLimitKeys(name: string): { label: string; key: string }[] | null {
	return TWO_LIMIT_FEATURES[name]?.map(({ label }) => ({ label, key: subLimitKey(name, label) })) ?? null
}

/*
 * Level breakpoints read off the feature text, which states them in prose only
 * (Action Surge: "twice before a rest" at 17; Indomitable: twice at 13, three
 * times at 17; Innate Sorcery: twice per Long Rest). A named exception, not a
 * prose parser (D120, D374).
 */
const LEVEL_SCALED_USES: Record<string, { className: string; subclass?: string; steps: [level: number, uses: number][] }> = {
	'Action Surge': { className: 'Fighter', steps: [[2, 1], [17, 2]] },
	Indomitable: { className: 'Fighter', steps: [[9, 1], [13, 2], [17, 3]] },
	'Innate Sorcery': { className: 'Sorcerer', steps: [[1, 2]] },
	// D410: XPHB's Battle Master has no subclass table, the dice count is only in the Combat Superiority prose.
	'Superiority Die': { className: 'Fighter', subclass: 'Battle Master', steps: [[3, 4], [7, 5], [15, 6]] },
}

function levelScaledMax(name: string, character: Character): Calculated<number> | null {
	const scaled = LEVEL_SCALED_USES[name]
	if (!scaled) return null
	const characterClass = character.classes.find((c) => c.className === scaled.className && (scaled.subclass === undefined || (c.subclass === scaled.subclass && c.classSource === 'XPHB')))
	if (!characterClass) return null
	const step = scaled.steps.filter(([level]) => level <= characterClass.level).pop()
	if (!step) return null
	const breakdown: Contribution[] = [{ source: `${scaled.className} level ${characterClass.level}: ${name}`, amount: step[1] }]
	// D416: TCE's Superior Technique adds a die "to any superiority dice you have from another source".
	if (name === 'Superiority Die' && holdsSuperiorTechnique(character)) breakdown.push({ source: 'Superior Technique', amount: 1 })
	return known(step[1] + breakdown.length - 1, breakdown)
}

function holdsSuperiorTechnique(character: Character): boolean {
	const named = (pick: { name: string }) => pick.name === 'Superior Technique'
	return heldFightingStyles(character).some(named) || (character.optionalFeatureChoices ?? []).some((entry) => entry.choices.some(named))
}

/*
 * D412: "a number of times equal to your <Ability> modifier (minimum of once)",
 * read from the final score. Left out on purpose: Spell-Storing Item (twice the
 * modifier, no rest), Reanimator's Skill Set (no minimum stated).
 */
export const ABILITY_MODIFIER_USES: Record<string, Ability> = {
	'Arcane Jolt': 'intelligence',
	'Bardic Inspiration': 'charisma',
	Bladesong: 'intelligence',
	Bloodthirst: 'intelligence',
	'Chilling Retribution': 'wisdom',
	'Corona of Light': 'wisdom',
	'Cosmic Omen': 'wisdom',
	"Dark One's Own Luck": 'charisma',
	'Dread Ambusher': 'wisdom',
	Dreadnaught: 'intelligence',
	'Elemental Rebuke': 'charisma',
	'Embodiment of the Law': 'wisdom',
	'Flash of Genius': 'intelligence',
	'Flurry of Healing and Harm': 'wisdom',
	'Form of Dread': 'charisma',
	'Fungal Infestation': 'wisdom',
	'Ghost Walker': 'wisdom',
	'Glorious Defense': 'charisma',
	'Hidden Paths': 'wisdom',
	"Hunter's Sense": 'wisdom',
	'Infectious Inspiration': 'charisma',
	'Mapping Magic': 'intelligence',
	'Misty Wanderer': 'wisdom',
	'Money Talks': 'charisma',
	'Moonlight Step': 'wisdom',
	"Nature's Veil": 'wisdom',
	'Perfected Armor': 'intelligence',
	'Restorative Reagents': 'intelligence',
	'Restore Balance': 'charisma',
	"Sentinel at Death's Door": 'wisdom',
	'Star Map': 'wisdom',
	'Steps of the Fey': 'charisma',
	"Tinker's Magic": 'intelligence',
	Tireless: 'wisdom',
	'Unerring Eye': 'wisdom',
	'Unwavering Mark': 'strength',
	'Wails from the Grave': 'dexterity',
	'War Priest': 'wisdom',
	'Warding Flare': 'wisdom',
	'Warding Maneuver': 'constitution',
	'Whispers of Knowledge': 'wisdom',
	'Wholeness of Body': 'wisdom',
}

function abilityLabel(ability: Ability): string {
	return ability[0].toUpperCase() + ability.slice(1)
}

function isAbilityModifierCounted(name: string, text: string): boolean {
	const ability = ABILITY_MODIFIER_USES[name]
	// A same-named feature of another edition may count its uses differently.
	return ability !== undefined && new RegExp(`number of times equal to your ${abilityLabel(ability)} modifier`, 'i').test(text)
}

function abilityModifierMax(name: string, text: string, abilityScores: AbilityScores | undefined): Calculated<number> | null {
	const ability = ABILITY_MODIFIER_USES[name]
	if (!ability || !abilityScores || !isAbilityModifierCounted(name, text)) return null
	const label = abilityLabel(ability)
	const score = abilityScores[ability]
	if (score.status === 'unknown') return unknown(score.reason)
	const modifier = score.value.modifier
	const value = Math.max(1, modifier)
	const breakdown: Contribution[] = [{ source: `${label} modifier ${modifier >= 0 ? '+' : ''}${modifier}`, amount: modifier }]
	if (value !== modifier) breakdown.push({ source: 'minimum of once', amount: value - modifier })
	return known(value, breakdown)
}

/*
 * D414: "a number of times equal to your Proficiency Bonus", 28 features and
 * feats; every one fits, none is twice the bonus or a pool (DATA.md).
 */
export const PROFICIENCY_BONUS_USES: ReadonlySet<string> = new Set([
	'Bolstering Magic',
	'Bond of the Talisman',
	'Call the Hunt',
	'Cauterizing Flames',
	'Elemental Gift',
	'Emboldening Bond',
	'Fairy Trickster',
	'Gathered Whispers',
	"Giant's Might",
	'Greater Aberrant Mark',
	'Greater Mark of Handling',
	'Greater Mark of Healing',
	'Greater Mark of Warding',
	'Infectious Fury',
	'Living Shadow',
	'Magic Awareness',
	'Mark of Sentinel',
	'Mist Walker',
	'Mythal Touched',
	'Pact of the Talisman',
	'Protection of the Talisman',
	'Runic Shield',
	'Sharp Eye',
	'Steps of Night',
	'Swarming Dispersal',
	'Symbiotic Being',
	'Tentacle of the Deeps',
	'Writhing Tide',
])

// The markup strip leaves XPHB's Proficiency Bonus tag as "Proficiency" (DATA.md).
const PROFICIENCY_BONUS_COUNT = /number of times equal to your Proficiency(?: Bonus)?\b/i

function isProficiencyBonusCounted(name: string, text: string): boolean {
	return PROFICIENCY_BONUS_USES.has(name) && PROFICIENCY_BONUS_COUNT.test(text)
}

/*
 * D418, D503: a pool counted from ONE class's level, never total level. The data
 * has the prose only, no table column; `sentence` keeps a same-named feature of
 * another edition out.
 */
interface ClassLevelPool {
	className: string
	sentence: RegExp
	count: (level: number) => number
	formula: string
}

export const CLASS_LEVEL_POOLS: Record<string, ClassLevelPool> = {
	'Lay on Hands': { className: 'Paladin', sentence: /\bfive times your Paladin level\b/i, count: (level) => 5 * level, formula: ' x 5' },
	'Healing Light': { className: 'Warlock', sentence: /\bdice in the pool equals 1 plus your Warlock level\b/i, count: (level) => 1 + level, formula: ' + 1' },
	'Balm of the Summer Court': { className: 'Druid', sentence: /\bnumber of d6s equal to your druid level\b/i, count: (level) => level, formula: '' },
	'Warrior of the Gods': {
		className: 'Barbarian',
		sentence: /\bpool of four d12s\b/i,
		count: (level) => 4 + [6, 12, 17].filter((step) => level >= step).length,
		formula: '',
	},
}

function isClassLevelPoolCounted(name: string, text: string): boolean {
	return CLASS_LEVEL_POOLS[name]?.sentence.test(text) ?? false
}

function classLevelPoolMax(name: string, text: string, character: Character): Calculated<number> | null {
	if (!isClassLevelPoolCounted(name, text)) return null
	const pool = CLASS_LEVEL_POOLS[name]
	const characterClass = character.classes.find((c) => c.className === pool.className)
	if (!characterClass) return null
	const value = pool.count(characterClass.level)
	return known(value, [{ source: `${pool.className} level ${characterClass.level}${pool.formula}: ${name}`, amount: value }])
}

/*
 * D420, D458: XGE and TCE write the recharge lowercase and untagged ("until you finish a
 * short or long rest"), which neither the rest tag nor SINGLE_USE_RECHARGE matches. One
 * use unless the row says otherwise.
 */
interface UntaggedUses {
	sentence: RegExp
	shortRest: RestRecovery | null
	uses?: number
	/** From this level of this subclass the feature has `uses` instead of one. */
	raised?: { className: string; subclass: string; level: number; uses: number }
}

const ONCE_PER_SHORT_REST: UntaggedUses = { sentence: /\bcan't\b[^.]*\buntil you finish a short or long rest\b/i, shortRest: 'all' }
const ONCE_PER_LONG_REST: UntaggedUses = { sentence: /\b(?:can't|no creature can)\b[^.]*\buntil you finish a long rest\b/i, shortRest: null }
// TCE Master of Runes (Rune Knight 15): "invoke each rune you know … twice, rather than once".
const RUNE: UntaggedUses = { ...ONCE_PER_SHORT_REST, raised: { className: 'Fighter', subclass: 'Rune Knight', level: 15, uses: 2 } }

export const UNTAGGED_USES: Record<string, UntaggedUses> = {
	'Arcane Shot': { sentence: /\btwo uses of this ability\b[^.]*\bfinish a short or long rest\b/i, shortRest: 'all', uses: 2 },
	'Fighting Spirit': { sentence: /\buse this feature three times\b[^.]*\bfinish a long rest\b/i, shortRest: null, uses: 3 },
	'Cloud Rune': RUNE,
	'Fire Rune': RUNE,
	'Frost Rune': RUNE,
	'Hill Rune': RUNE,
	'Stone Rune': RUNE,
	'Storm Rune': RUNE,
	"Hexblade's Curse": ONCE_PER_SHORT_REST,
	'Cloak of Flies': ONCE_PER_SHORT_REST,
	'Detect Portal': ONCE_PER_SHORT_REST,
	'Ethereal Step': ONCE_PER_SHORT_REST,
	'Fade Away': ONCE_PER_SHORT_REST,
	'Fathomless Plunge': ONCE_PER_SHORT_REST,
	'Favored by the Gods': ONCE_PER_SHORT_REST,
	'Ghostly Gaze': ONCE_PER_SHORT_REST,
	// D477: the feat's own extra spell slot for the mark's spells.
	// D502: the feat's own points, "can be used only on Metamagic", so they never join a Sorcerer's pool.
	'Metamagic Adept': { sentence: /\bgain 2 sorcery points to spend on Metamagic\b/i, shortRest: null, uses: 2 },
	'Potent Dragonmark': { sentence: /\bone extra spell slot\b/i, shortRest: 'all' },
	"Magic-User's Nemesis": ONCE_PER_SHORT_REST,
	'Mantle of Whispers': ONCE_PER_SHORT_REST,
	'Master Duelist': ONCE_PER_SHORT_REST,
	'Orcish Fury': ONCE_PER_SHORT_REST,
	'Second Chance': ONCE_PER_SHORT_REST,
	'Spirit Totem': ONCE_PER_SHORT_REST,
	'Tomb of Levistus': ONCE_PER_SHORT_REST,
	'Wind Soul': ONCE_PER_SHORT_REST,
	'Words of Terror': ONCE_PER_SHORT_REST,
	// D499: either spell of the feature spends it, so its free casts share this counter (SHARED_OWNERS).
	'Consult the Spirits': ONCE_PER_SHORT_REST,
	// D499, XPHB: also back on Initiative, which the player clears by hand like Second Chance.
	'Boon of Fate': { sentence: /\bcan't use it again until you roll Initiative or finish a Short Rest or Long Rest\b/i, shortRest: 'all' },
	// D503, XPHB: also back after a Sorcerer spell cast with a slot, which the player clears by hand.
	'Tides of Chaos': { sentence: /\bmust cast a Sorcerer spell with a spell slot or finish a Long Rest before you can use this feature again\b/i, shortRest: null },
	'Arcane Ward': ONCE_PER_LONG_REST,
	// D503: "until you finish a long rest, unless you expend a spell slot" (SLOT_REFRESHES, D507).
	'Universal Speech': ONCE_PER_LONG_REST,
	'Animating Performance': ONCE_PER_LONG_REST,
	'Performance of Creation': ONCE_PER_LONG_REST,
	'Eyes of Night': ONCE_PER_LONG_REST,
	'Mortal Bulwark': ONCE_PER_LONG_REST,
	'Accursed Specter': ONCE_PER_LONG_REST,
	'Awakened Spellbook': ONCE_PER_LONG_REST,
	'Blazing Revival': ONCE_PER_LONG_REST,
	'Blessing of the Forge': ONCE_PER_LONG_REST,
	'Bottled Respite': ONCE_PER_LONG_REST,
	'Faithful Summons': ONCE_PER_LONG_REST,
	'Gift of the Protectors': ONCE_PER_LONG_REST,
	'Invincible Conqueror': ONCE_PER_LONG_REST,
	'One with the Word': ONCE_PER_LONG_REST,
	// D507: RHW writes this one's Long Rest untagged.
	'Reanimated Companion': ONCE_PER_LONG_REST,
	'Refined Reanimation': ONCE_PER_LONG_REST,
	'Shadow Lore': ONCE_PER_LONG_REST,
	'Strength before Death': ONCE_PER_LONG_REST,
	'Unearthly Recovery': ONCE_PER_LONG_REST,
	'Walker in Dreams': ONCE_PER_LONG_REST,
}

function isUntaggedCounted(name: string, text: string): boolean {
	return UNTAGGED_USES[name]?.sentence.test(text) ?? false
}

function untaggedMax(name: string, text: string, character: Character): Calculated<number> | null {
	if (!isUntaggedCounted(name, text)) return null
	const { uses = 1, raised } = UNTAGGED_USES[name]
	if (raised && character.classes.some((c) => c.className === raised.className && c.subclass === raised.subclass && c.level >= raised.level)) {
		return known(raised.uses, [{ source: `${raised.subclass}, ${raised.className} ${raised.level}: ${name}`, amount: raised.uses }])
	}
	return known(uses, [{ source: uses === 1 ? `${name}: once per rest` : `${name}: ${uses} uses per rest`, amount: uses }])
}

/** D507: a two-limit feature whose rest carries no tag (TCE). */
function isUntaggedTwoLimit(name: string, text: string): boolean {
	return TWO_LIMIT_FEATURES[name]?.some(({ proficiencyBonusCount }) => proficiencyBonusCount?.test(text)) ?? false
}

/** D415: one of the hand tables (D412, D414, LH-1, D420, D458) gives this held text its use count. */
export function isTableCounted(name: string, text: string): boolean {
	return isProficiencyBonusCounted(name, text) || isAbilityModifierCounted(name, text) || isClassLevelPoolCounted(name, text) || isUntaggedCounted(name, text) || isUntaggedTwoLimit(name, text)
}

function proficiencyBonusMax(name: string, text: string, character: Character): Calculated<number> | null {
	if (!isProficiencyBonusCounted(name, text)) return null
	const proficiencyBonus = computeProficiencyBonus(character.classes)
	if (proficiencyBonus.status === 'unknown') return proficiencyBonus
	return known(proficiencyBonus.value, [{ source: `Proficiency Bonus +${proficiencyBonus.value}`, amount: proficiencyBonus.value }])
}

function isImplicitSingleUse(name: string, text: string): boolean {
	return !(name in TWO_LIMIT_FEATURES) && SINGLE_USE_RECHARGE.test(text) && !STATES_A_COUNT.test(text)
}

/*
 * Stroke of Luck, The Third Eye, Illusory Self and Telekinetic Movement say
 * "can't use it again until you finish a Short Rest or Long Rest" — neither
 * shortRestRecovery ordering, since no "regain" is spoken. The single use IS the
 * whole pool, so a Short Rest returns all of it. Only the recharge sentence
 * counts: Arcane Recovery and Sorcerous Restoration mention a Short Rest as the time
 * you can act, and their own use still comes back on a Long Rest (DATA.md).
 */
const SINGLE_USE_RECHARGE_RESTS = /can't (?:do so|use it|use this feature|use this benefit) again until you finish\s+an?\s+((?:Short|Long) Rest(?:\s+or\s+(?:Short|Long) Rest)?)/gi

function singleUseRechargesOnShortRest(text: string): boolean {
	return [...text.matchAll(SINGLE_USE_RECHARGE_RESTS)].some((match) => /Short Rest/i.test(match[1]))
}

// --- species traits (D186) -------------------------------------------------

/*
 * Only the two phrasings species traits use (scripts/investigate-species-actions-d186.mjs,
 * DATA.md); anything else gets no count (D43). The strip keeps a tag's first
 * segment, so XPHB's Proficiency Bonus tag reads "Proficiency". The rest group reads
 * "Long Rest", "Short or Long Rest" or "Short Rest or Long Rest".
 */
const SPECIES_RESTS = String.raw`an?\s+((?:Short|Long)(?:\s+Rest)?(?:\s+or\s+(?:Short|Long))?\s+Rest)`
const SPECIES_ONCE = new RegExp(String.raw`\bonce you\b[^.]{0,60}\byou can't (?:do so|use it|use this trait) again until you finish\s+` + SPECIES_RESTS, 'i')
const SPECIES_PROFICIENCY_USES = new RegExp(
	String.raw`\bnumber of times equal to your Proficiency(?: Bonus)?\b[^.]*?[,.]\s*(?:and\s+)?(?:you\s+)?regain(?:ing)?\s+all\s+expended\s+uses\s+when\s+you\s+finish\s+` + SPECIES_RESTS,
	'i',
)

export interface SpeciesTraitUses {
	max: 'one' | 'proficiencyBonus'
	/** A Short Rest returns all of them, or only a Long Rest does. */
	shortRest: boolean
}

/** D500: the once-per-Long-Rest limit in this trait is its Pass without Trace, which raceSpells.ts counts; the trait's own boxes are the Blade Ward casts. */
const ONCE_LIMIT_IS_A_SPELL = new Set(['Merge with Stone'])

/** A species trait's own tracked uses, or null. A trait stating both has two independent limits and gets neither, unless one of them is counted elsewhere. */
export function speciesTraitUses(trait: ResourceFeature): SpeciesTraitUses | null {
	const text = plainText(trait.entries).join(' ')
	const byProficiency = text.match(SPECIES_PROFICIENCY_USES)
	const once = text.match(SPECIES_ONCE)
	if (byProficiency && once && !ONCE_LIMIT_IS_A_SPELL.has(trait.name)) return null
	const match = byProficiency ?? once
	return match ? { max: byProficiency ? 'proficiencyBonus' : 'one', shortRest: /Short/i.test(match[1]) } : null
}

function speciesTraitResource(trait: ResourceFeature, uses: SpeciesTraitUses, character: Character): CharacterResource {
	const proficiencyBonus = computeProficiencyBonus(character.classes)
	const max: Calculated<number> =
		uses.max === 'one'
			? known(1, [{ source: `${trait.name}: once per rest`, amount: 1 }])
			: proficiencyBonus.status === 'known'
				? known(proficiencyBonus.value, [{ source: `${trait.name}: Proficiency Bonus`, amount: proficiencyBonus.value }])
				: proficiencyBonus
	return { name: resolveResourceName(trait.name), dataNames: [trait.name], max, shortRest: uses.shortRest ? 'all' : null }
}

// --- the per-level tables ------------------------------------------------

/** A `{@tip Die Size|Psionic Energy Die Size}` column renders its FIRST segment and is keyed by its SECOND (DATA.md); every other tag is keyed by its first. */
function columnLabel(raw: unknown): string | null {
	if (typeof raw !== 'string') return null
	const tip = raw.match(/\{@tip\s+([^|}]+)\|([^|}]+)/)
	if (tip) return tip[2].trim()
	const tagged = raw.match(/\{@\w+\s+([^|}]+)/)
	return (tagged ? tagged[1] : raw).trim()
}

/** A cell is a plain number, a numeric string, or something that is not a count at all — a die, a bonus, or the literal em dash (DATA.md). */
function cellCount(cell: unknown): number | null {
	if (typeof cell === 'number') return Number.isInteger(cell) ? cell : null
	if (typeof cell === 'string' && /^\d+$/.test(cell.trim())) return Number(cell.trim())
	return null
}

interface TableLookup {
	/** The table's own column label, for the breakdown — "Rages", not "Rage". */
	label: string
	cell: unknown
}

/**
 * The cell for `name` at `level` in one entry's table groups. Matches the column
 * label, or that label minus a " Number" suffix: Psi Warrior's pool is consumed
 * as "Psionic Energy Die" and tabled as "Psionic Energy Die Number" beside a
 * "… Size" column that is a die, not a count (DATA.md).
 */
function lookupInTableGroups(entry: Record<string, unknown>, groupsKey: string, name: string, level: number): TableLookup | null {
	const wanted = normalizeResourceName(name)
	// XPHB Soulknife tables the Psionic Energy Die pool under its own name (DATA.md, P-PSI, D398).
	const alias = name === 'Psionic Energy Die' ? normalizeResourceName('Soulknife Energy Die Number') : null
	const groups = entry[groupsKey]
	if (!Array.isArray(groups)) return null
	for (const group of groups) {
		if (!isRecord(group)) continue
		const labels = Array.isArray(group['colLabels']) ? group['colLabels'] : []
		const rows = Array.isArray(group['rows']) ? group['rows'] : []
		const row = rows[level - 1]
		if (!Array.isArray(row)) continue
		for (let i = 0; i < labels.length; i++) {
			const label = columnLabel(labels[i])
			if (label === null) continue
			const key = normalizeResourceName(label)
			if (key !== wanted && key !== normalizeResourceName(`${name} Number`) && key !== alias) continue
			return { label, cell: row[i] }
		}
	}
	return null
}

function isClassEntry(entry: unknown, characterClass: CharacterClass): entry is Record<string, unknown> {
	return isRecord(entry) && entry['entryType'] === 'class' && entry['name'] === characterClass.className && entry['source'] === characterClass.classSource
}

function isSubclassEntry(entry: unknown, characterClass: CharacterClass): entry is Record<string, unknown> {
	if (!isRecord(entry) || entry['entryType'] !== 'subclass') return false
	if (entry['className'] !== characterClass.className || entry['classSource'] !== characterClass.classSource) return false
	return entry['name'] === characterClass.subclass || entry['shortName'] === characterClass.subclass
}

const POOL_NAMES = ['Arcane Shot', 'Channel Divinity', 'Focus Point', 'Ki', 'Psionic Energy Die', 'Sorcery Point', 'Superiority Die', 'Wild Shape']

function poolGrantingClasses(pool: string, character: Character, parsedClasses: unknown[]): CharacterClass[] {
	return character.classes.filter((characterClass) =>
		parsedClasses.some((entry) => {
			const hit = isClassEntry(entry, characterClass)
				? lookupInTableGroups(entry, 'classTableGroups', pool, characterClass.level)
				: isSubclassEntry(entry, characterClass)
					? lookupInTableGroups(entry, 'subclassTableGroups', pool, characterClass.level)
					: null
			return (cellCount(hit?.cell) ?? 0) > 0
		}),
	)
}

/** The held classes whose own class/subclass table counts `pool` above zero at their level (D336). */
export function poolGrantingClassNames(pool: string, character: Character, parsedClasses: unknown): string[] {
	return Array.isArray(parsedClasses) ? poolGrantingClasses(pool, character, parsedClasses).map((characterClass) => characterClass.className) : []
}

/** D196: the pools the character's own tables count above zero at their level — a pool spent only in prose (Beasts of Ill Omen) has no `consumes` to find it by. */
function tableGrantedPools(character: Character, parsedClasses: unknown[]): string[] {
	return POOL_NAMES.filter((pool) => poolGrantingClasses(pool, character, parsedClasses).length > 0 || (LEVEL_SCALED_USES[pool]?.subclass !== undefined && levelScaledMax(pool, character) !== null))
}

/** The maximum for one resource, from the first of the character's class/subclass tables that names it. */
function computeResourceMax(
	name: string,
	character: Character,
	parsedClasses: unknown[],
	impliedSingleUse: boolean,
	text = '',
	abilityScores?: AbilityScores,
): Calculated<number> {
	const looked: string[] = []
	for (const characterClass of character.classes) {
		looked.push(characterClass.className)
		const candidates: { owner: string; hit: TableLookup | null }[] = []
		for (const entry of parsedClasses) {
			if (isClassEntry(entry, characterClass)) {
				candidates.push({ owner: characterClass.className, hit: lookupInTableGroups(entry, 'classTableGroups', name, characterClass.level) })
			} else if (isSubclassEntry(entry, characterClass)) {
				candidates.push({ owner: String(entry['name']), hit: lookupInTableGroups(entry, 'subclassTableGroups', name, characterClass.level) })
			}
		}
		for (const { owner, hit } of candidates) {
			if (!hit) continue
			const count = cellCount(hit.cell)
			if (count === null) {
				return unknown(`${owner}'s "${hit.label}" column holds no number at level ${characterClass.level}.`)
			}
			const breakdown: Contribution[] = [{ source: `${owner} level ${characterClass.level}: ${hit.label}`, amount: count }]
			return known(count, breakdown)
		}
	}
	const scaled = levelScaledMax(name, character) ?? abilityModifierMax(name, text, abilityScores) ?? proficiencyBonusMax(name, text, character) ?? classLevelPoolMax(name, text, character) ?? untaggedMax(name, text, character)
	if (scaled) return scaled
	if (impliedSingleUse) return known(1, [{ source: `${name}: can't be used again until a rest, no count stated`, amount: 1 }])
	const where = looked.length > 0 ? `${looked.join(', ')}'s per-level table${looked.length > 1 ? 's' : ''}` : 'any class table'
	return unknown(`"${name}" has no column in ${where}, so its number of uses is not in the data.`)
}

// --- what a rest gives back ----------------------------------------------

/*
 * The rest tag alone says a feature CARES about rests, not what a rest returns:
 * every short-rest-recoverable pool in the data carries both tags, because the
 * same sentence names the Long Rest that returns the rest of it. The amount is
 * only in the prose, in two orderings (scripts/investigate-rest-recovery*.js):
 *
 *   "You regain one expended use when you finish a Short Rest, and you regain
 *    all expended uses when you finish a Long Rest."            (Rage)
 *   "…unavailable until you finish a Short Rest or Long Rest, at the end of
 *    which you regain all your expended points."                (Monk's Focus)
 *
 * The second ordering is matched by its exact connecting phrase rather than by
 * a window: a loose one swallows the "and you regain all … Long Rest" half of
 * the first ordering and reports every one-use pool as fully restored.
 */
const REGAIN_THEN_REST = /\bregain\s+(all|one)\b[^.]{0,120}?\bfinish\s+an?\s+((?:Short|Long) Rest(?:\s+or\s+(?:Short|Long) Rest)?)/gi
const REST_THEN_REGAIN = /\bfinish\s+an?\s+((?:Short|Long) Rest(?:\s+or\s+(?:Short|Long) Rest)?),?\s+at the end of which you regain\s+(all|one)\b/gi

/** Letters only, with the data's Dice/Die plural folded together — Psi Warrior's pool is consumed as "Psionic Energy Die" and recovered as "Psionic Energy Dice" (DATA.md). */
export function comparableText(text: string): string {
	return text.toLowerCase().replace(/[^a-z]/g, '').replace(/dice/g, 'die')
}

/**
 * What one feature's text says a Short Rest returns of `name`, or null if it
 * says nothing about it. A clause counts for a resource when the feature is the
 * resource's OWN feature (Rage's sentence never repeats the word "Rage") or when
 * the sentence names it (Monk's Focus and Psionic Power define pools they are
 * not named after).
 */
function shortRestRecoveryFrom(feature: ResourceFeature, names: readonly string[]): RestRecovery | null {
	const ownFeature = names.some((name) => normalizeResourceName(resolveResourceName(feature.name)) === normalizeResourceName(name))
	const wanted = names.map(comparableText)
	let found: RestRecovery | null = null
	for (const sentence of plainText(feature.entries).join(' ').split(/(?<=\.)\s+/)) {
		if (!ownFeature && !wanted.some((name) => comparableText(sentence).includes(name))) continue
		for (const [amount, rests] of [
			...[...sentence.matchAll(REGAIN_THEN_REST)].map((match) => [match[1], match[2]] as const),
			...[...sentence.matchAll(REST_THEN_REGAIN)].map((match) => [match[2], match[1]] as const),
		]) {
			if (!/Short Rest/i.test(rests)) continue
			// The smaller amount wins where a resource has two claims: giving back a use the rules withhold is the worse error.
			if (amount.toLowerCase() === 'one') return 'one'
			found = 'all'
		}
	}
	return found
}

/**
 * What a Short Rest returns of the resource `names` identify (slice 9b5), across
 * everything the character holds. Exported for the Warlock's Pact Magic slots,
 * which are not a CharacterResource — their feature says "regain all expended
 * Pact Magic spell slots when you finish a Short Rest or Long Rest", so D11's two
 * slot pools are asked the same question in the same way rather than one of them
 * being hardcoded as short-rest recoverable.
 */
export function shortRestRecovery(names: readonly string[], features: readonly ResourceFeature[]): RestRecovery | null {
	let found: RestRecovery | null = null
	for (const feature of features) {
		const recovery = shortRestRecoveryFrom(feature, names)
		if (recovery === 'one') return 'one'
		if (recovery === 'all') found = 'all'
	}
	return found
}

/**
 * D499: a rest rule that sits in ANOTHER feature than the one it restores, in wordings the two
 * orderings above miss. Returns null where nothing held changes the resource's own rule.
 */
function shortRestFromOtherFeature(name: string, character: Character, features: readonly ResourceFeature[]): RestRecovery | null {
	const holds = (featureName: string) => features.some((feature) => feature.name === featureName)
	// EFA Artificer 20 "all … if you have Attunement to at least one magic item", 14 "one expended use".
	if (name === 'Flash of Genius') {
		if (holds('Soul of Artifice') && character.inventory?.some((item) => item.attuned)) return 'all'
		return holds('Advanced Artifice') ? 'one' : null
	}
	// EFA: "You also now regain your use of Aberrant Fortitude whenever you finish a Short Rest or Long Rest."
	if (name === subLimitKey('Aberrant Dragonmark', 'benefit')) return holds('Greater Aberrant Mark') ? 'all' : null
	return null
}

/** XPHB Ranger 10, Tireless: "Whenever you finish a Short Rest, your Exhaustion level, if any, decreases by 1." */
export function shortRestLowersExhaustion(features: readonly ResourceFeature[]): boolean {
	return features.some((feature) => feature.name === 'Tireless' && /finish a Short Rest, your Exhaustion level, if any, decreases by 1/i.test(plainText(feature.entries).join(' ')))
}

// --- the resource list ---------------------------------------------------

/**
 * Every limited-use resource the character has access to, by resolved name, with
 * its computed maximum or the reason there is none (D43).
 *
 * `features` is everything the character holds that could carry or spend a pool:
 * the D87 granted class and subclass features, the feats they took, and the
 * options they chose from an optionalfeatureProgression — the same three sources
 * featureActionRowData.ts feeds the actions table, and for the same reason. A
 * Battle Master's Superiority Die is named only by the maneuvers they picked, so
 * leaving the third source out loses the pool entirely.
 *
 * `parsedClasses` is classes.json. Pure (D38): nothing is fetched here.
 *
 * `speciesTraits` are read only through speciesTraitUses (D186), never the class-feature rules above.
 */
export function computeCharacterResources(
	character: Character,
	parsedClasses: unknown,
	features: readonly ResourceFeature[],
	speciesTraits: readonly ResourceFeature[] = [],
	abilityScores?: AbilityScores,
): CharacterResource[] {
	if (!Array.isArray(parsedClasses)) throw new Error('classes.json: expected a top-level array.')

	// Resolved name -> the data names that produced it, in first-seen order.
	const found = new Map<string, string[]>()
	function add(dataName: string): void {
		const resolved = resolveResourceName(dataName)
		const names = found.get(resolved) ?? []
		if (!names.includes(dataName)) names.push(dataName)
		found.set(resolved, names)
	}

	// A pool's count is set by whatever grants it, not by one spender's text, so only a resource nothing consumes can default to one use.
	const pools = new Set<string>()
	const ownText = new Map<string, string[]>()
	for (const feature of features) {
		const pool = consumedPoolName(feature)
		if (pool !== null) {
			add(pool)
			pools.add(resolveResourceName(pool))
		}
		if (isSelfLimitedFeature(feature)) {
			add(feature.name)
			const resolved = resolveResourceName(feature.name)
			ownText.set(resolved, [...(ownText.get(resolved) ?? []), ...plainText(feature.entries)])
		}
	}
	for (const pool of tableGrantedPools(character, parsedClasses)) {
		add(pool)
		pools.add(resolveResourceName(pool))
	}

	const speciesResources = speciesTraits.flatMap((trait) => {
		const uses = speciesTraitUses(trait)
		return uses && !found.has(resolveResourceName(trait.name)) ? [speciesTraitResource(trait, uses, character)] : []
	})

	return [...found.entries()]
		.flatMap(([name, dataNames]): CharacterResource[] => {
			const armorModel = character.play?.armorModel
			if (ARMOR_MODEL_FEATURES[name] !== undefined && ARMOR_MODEL_FEATURES[name] !== armorModel) return []
			const limits = TWO_LIMIT_FEATURES[name]?.filter((limit) => limit.model === undefined || limit.model === armorModel)
			if (limits && !pools.has(name)) {
				const counted = abilityModifierMax(name, (ownText.get(name) ?? []).join(' '), abilityScores)
				const proficiencyBonus = computeProficiencyBonus(character.classes)
				return limits.map(({ label, shortRest, model, proficiencyBonusCount }) => {
					const key = subLimitKey(name, label)
					const max = proficiencyBonusCount ? proficiencyBonus : model === undefined ? known(1, [{ source: `${key}: once per rest`, amount: 1 }]) : (counted ?? unknown(`The number of uses of "${key}" is not in the data.`))
					return { name: key, dataNames, max, shortRest: shortRestFromOtherFeature(key, character, features) ?? shortRest }
				})
			}
			const granters = pools.has(name) ? poolGrantingClasses(name, character, parsedClasses) : []
			// D336: one pool per granting class, each from its own table at its own level and its own features' recovery.
			if (granters.length > 1) {
				return granters.map((characterClass) => ({
					name: classPoolKey(name, characterClass.className),
					dataNames,
					max: computeResourceMax(name, { ...character, classes: [characterClass] }, parsedClasses, false),
					shortRest: shortRestRecovery([name, ...dataNames], features.filter((feature) => feature.className === characterClass.className)),
					pool: name,
					className: characterClass.className,
				}))
			}
			const text = (ownText.get(name) ?? []).join(' ')
			const impliedSingleUse = !pools.has(name) && isImplicitSingleUse(name, text)
			// A recharge-sentence feature's uses are its whole pool, whether one or level-scaled (D120).
			const rechargesAsWhole = impliedSingleUse || name in LEVEL_SCALED_USES
			return [
				{
					name,
					dataNames,
					// D449: a sole granter's own table, not an earlier class whose column counts zero.
					max: computeResourceMax(name, granters.length === 1 ? { ...character, classes: granters } : character, parsedClasses, impliedSingleUse, text, abilityScores),
					shortRest:
						shortRestFromOtherFeature(name, character, features) ??
						shortRestRecovery([name, ...dataNames], features) ??
						(rechargesAsWhole && singleUseRechargesOnShortRest(text) ? 'all' : null) ??
						(isUntaggedCounted(name, text) ? UNTAGGED_USES[name].shortRest : null),
				},
			]
		})
		.concat(speciesResources)
		.sort((a, b) => compareText(a.name, b.name))
}

/**
 * The stored spent counts, with every one that has a known maximum brought down
 * to it (slice 9b1). The invariant is the same idea as
 * deathSavesAfterHitPointChange's — state that a change to the character has made
 * impossible is corrected at the point of that change, not left for a reader to
 * distrust — applied to a level change rather than a hit-point one.
 *
 * A resource whose maximum is not in the data is left alone: there is nothing to
 * clamp against, and dropping the count would lose a number the player entered.
 * So is a key no resource in the list claims — a character who re-gains the level
 * gets its spent count back rather than a silently refilled pool. Counts of 0 and
 * an emptied record become absence, the convention every play field uses.
 */
export function resourceUsesWithinMaxima(
	uses: Record<string, number> | undefined,
	resources: readonly CharacterResource[],
): Record<string, number> | undefined {
	if (uses === undefined) return undefined
	const maxima = new Map(resources.filter((resource) => resource.max.status === 'known').map((resource) => [resource.name, resource.max.status === 'known' ? resource.max.value : 0]))

	const clamped: Record<string, number> = {}
	for (const [name, spent] of Object.entries(uses)) {
		const max = maxima.get(name)
		const value = max === undefined ? spent : Math.min(spent, max)
		if (value > 0) clamped[name] = value
	}
	return Object.keys(clamped).length > 0 ? clamped : undefined
}
