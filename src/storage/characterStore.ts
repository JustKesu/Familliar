import type { Ability, CharacterAbilityScores } from '../abilities/abilityScores'
import type {
	AbilityBonusMap,
	AbilityIncreaseMap,
	Character,
	CharacterBackground,
	CharacterClass,
	CharacterClassFeatureChoice,
	CharacterDeathSaves,
	CharacterFamiliar,
	ChainMasterDamage,
	ChainMasterForm,
	CharacterGrantedFeat,
	CharacterHitPointLevel,
	CharacterInventoryItem,
	CharacterWildShapeForms,
	CharacterLanguage,
	CharacterToolChoice,
	CharacterSubclassSkill,
	CharacterExpertiseSkill,
	CharacterMastery,
	CharacterFightingStyle,
	CharacterOptionalFeatureChoice,
	CharacterPlayState,
	CharacterSpecies,
	CharacterSpellChoice,
	CharacterSpellbook,
	CharacterSubclassSpellChoice,
	ConcentrationRef,
	FeatAsiChoice,
	FeatChoiceDetails,
	SpentSpellSlots,
} from './character'
import { CONDITION_NAMES, isIncapacitated, MAX_EXHAUSTION } from '../conditions/conditions'
import {
	CURRENT_SCHEMA_VERSION,
	isConsistentLevelOrder,
	type CharacterKenseiWeapon,
	type CharacterLevelOrderEntry,
	type CharacterMulticlassPick,
	type ElegantCourtierSave,
	type CharacterDivineSoulSpell,
	type DivineSoulAffinity,
	type GenieKind,
	type CharacterPortentDie,
	type ArmorModel,
	type CircleLand,
} from './character'
import { isValidAbilityIncrease } from '../featAsi/featAsiData'
import { isDivineSoulClass, storedAffinitySwap } from '../divineSoul/divineSoul'
import { hasArmorModel } from '../armorer/armorModel'
import { hasLand } from '../land/land'
import { damageTypeChoicesWithin, isEnergyBoonPick } from '../damageResponses/damageTypeChoices'
import { applyToEntries, notifyStored, syncReadOf, type SyncRead, type SyncWrite } from './syncItems'
import { isPortentValue, portentDiceWithin } from '../portent/portent'
import { isSoulTrinketCount, soulTrinketsWithin, STARTING_SOUL_TRINKETS } from '../soulTrinkets/soulTrinkets'
import { manualFeatKey, type FeatInstanceKey, type FeatRef } from '../featAsi/featInstances'
import { deathSavesAfterHitPointChange } from '../hitPoints/deathSaves'
import { pactWeaponInvocations, withoutPactWeapon } from '../sheet/pactWeapon'
import {
	CharacterNotFoundError,
	CorruptDataError,
	ImportValidationError,
	StorageFullError,
	StorageUnavailableError,
	UnknownSchemaVersionError,
} from './errors'
import { migrateToCurrent } from './migrations'
import {
	describeCharacterError,
	describeFightingStylesError,
	describeHitPointLevelsError,
	describeKenseiWeaponsError,
	describeMulticlassPicksError,
	describePortraitError,
	describeStoredCharacterError,
	describeImportedCharacterError,
	isSupportedVersion,
	toStoredCharacter,
	withRepairedFields,
	withoutInconsistentLevelOrder,
	withoutMalformedDroppableFields,
} from './validate'
import type { StoredCharacter } from './wireFormat'

/*
 * The storage layer for characters. Nothing outside src/storage/ touches
 * localStorage (CLAUDE.md task instructions): characters go through a
 * CharacterStore instance, app settings through settingsStore.ts.
 *
 * Storage access is behind this small interface so tests can inject an
 * in-memory fake instead of a real browser localStorage.
 */
export interface KeyValueStorage {
	getItem(key: string): string | null
	setItem(key: string, value: string): void
	removeItem(key: string): void
}

export const CHARACTERS_KEY = 'familliar:characters'

function getBrowserStorage(): KeyValueStorage {
	try {
		const probeKey = '__familliar_storage_probe__'
		globalThis.localStorage.setItem(probeKey, '1')
		globalThis.localStorage.removeItem(probeKey)
		return globalThis.localStorage
	} catch (error) {
		// D449: a full storage can still be read; the error belongs to the save that fails (StorageFullError).
		if (isQuotaExceeded(error)) return globalThis.localStorage
		throw new StorageUnavailableError()
	}
}

function isQuotaExceeded(error: unknown): boolean {
	return (
		error instanceof DOMException &&
		(error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED')
	)
}

/**
 * Parses and validates a raw JSON string into the array of stored records
 * it should contain. Throws `UnknownSchemaVersionError` directly (shared
 * between the two callers below); any other problem throws a plain `Error`
 * whose message the caller wraps in the error type appropriate to its
 * context (an app's own saved data vs. an imported file).
 */
function parseStoredCharacters(raw: string, dropMalformedFields: boolean): StoredCharacter[] {
	let parsed: unknown
	try {
		parsed = JSON.parse(raw)
	} catch {
		throw new Error('The data is not valid JSON.')
	}

	if (!Array.isArray(parsed)) {
		throw new Error('The data is not a list of characters.')
	}

	if (parsed.length === 0) {
		return []
	}

	for (let i = 0; i < parsed.length; i++) {
		const entry: unknown = parsed[i]
		const version = isRecordWithSchemaVersion(entry) ? entry.schemaVersion : undefined
		if (typeof version === 'number' && !isSupportedVersion(version)) {
			throw new UnknownSchemaVersionError(version)
		}
	}

	return parsed.map((entry: unknown, i) => readStoredEntry(entry, i, dropMalformedFields))
}

/** validate.ts messages start with "[<index>]" counted from 0; the user counts from 1. */
export function readableEntryError(message: string, verb: 'imported' | 'read' = 'imported'): string {
	const where = verb === 'read' ? 'in storage' : 'in the file'
	const match = /^\[(\d+)\](\.)?(.*)$/.exec(message)
	if (!match) return `A character ${where} could not be ${verb}: ${message}.`
	const [, index, dot, rest] = match
	return `Character ${Number(index) + 1} ${where} could not be ${verb}: ${dot ? rest : `the entry${rest}`}.`
}

/** Throws a plain `Error` (or `UnknownSchemaVersionError`) when this one entry cannot be read. */
function readStoredEntry(entry: unknown, index: number, dropMalformedFields: boolean): StoredCharacter {
	// D69: an older but supported save is carried forward here, so everything
	// below this line only ever sees the current shape.
	const migrated = migrateToCurrent(entry)
	const dropped = dropMalformedFields ? withoutMalformedDroppableFields(migrated) : withoutInconsistentLevelOrder(migrated)
	// D320: only a character saved at schema 59 or later is repaired; an older one keeps being rejected as before.
	const record = isRecordWithSchemaVersion(entry) && typeof entry.schemaVersion === 'number' && entry.schemaVersion >= REPAIRED_FROM_SCHEMA ? withRepairedFields(dropped) : dropped

	const error = describeStoredCharacterError(record, index)
	if (error) throw new Error(readableEntryError(error, dropMalformedFields ? 'read' : 'imported'))
	if (!dropMalformedFields) {
		// D316: the import path only; stored data is deliberately not checked.
		const importError = describeImportedCharacterError(record, index)
		if (importError) throw new Error(importError)
	}

	return toStoredCharacter(record as Record<string, unknown>)
}

/** D354: a saved entry list() cannot read. `damaged` fails validation; `newer` was saved by a later version of the app. */
export type UnreadableKind = 'damaged' | 'newer'

export interface UnreadableCharacter {
	/** Stable across reloads: a hash of the raw entry plus its occurrence among identical entries. */
	key: string
	kind: UnreadableKind
	/** The stored name when it is a non-empty string. */
	name: string | null
	/** The stored id when it is a non-empty string; lets an open route recognise its character turned unreadable. */
	id: string | null
	message: string
}

interface RawUnreadable extends UnreadableCharacter {
	raw: unknown
	index: number
}

function entryHash(raw: unknown): string {
	const text = JSON.stringify(raw) ?? 'undefined'
	let hash = 0x811c9dc5
	for (let i = 0; i < text.length; i++) {
		hash ^= text.charCodeAt(i)
		hash = Math.imul(hash, 0x01000193)
	}
	return `${(hash >>> 0).toString(16)}-${text.length}`
}

function readEntryOrDescribe(raw: unknown, index: number): { stored: StoredCharacter } | { kind: UnreadableKind; message: string } {
	const version = isRecordWithSchemaVersion(raw) ? raw.schemaVersion : undefined
	if (typeof version === 'number' && version > CURRENT_SCHEMA_VERSION) {
		return { kind: 'newer', message: `Saved with schema version ${version}; this app supports up to ${CURRENT_SCHEMA_VERSION}.` }
	}
	try {
		if (typeof version === 'number' && !isSupportedVersion(version)) throw new UnknownSchemaVersionError(version)
		return { stored: readStoredEntry(raw, index, true) }
	} catch (error) {
		return { kind: 'damaged', message: error instanceof Error ? error.message : String(error) }
	}
}

/** The entry migrated to the current schema, or null when this app cannot read it. */
export function storedCharacterOrNull(raw: unknown): StoredCharacter | null {
	const result = readEntryOrDescribe(raw, 0)
	return 'stored' in result ? result.stored : null
}

function storedName(raw: unknown): string | null {
	if (typeof raw !== 'object' || raw === null || !('name' in raw)) return null
	return typeof raw.name === 'string' && raw.name.trim() ? raw.name : null
}

function storedId(raw: unknown): string | null {
	if (typeof raw !== 'object' || raw === null || !('id' in raw)) return null
	return typeof raw.id === 'string' && raw.id ? raw.id : null
}

/** D320: the schema whose saves read-repair applies to, and every later one. */
const REPAIRED_FROM_SCHEMA = 59

function isRecordWithSchemaVersion(value: unknown): value is { schemaVersion: unknown } {
	return typeof value === 'object' && value !== null && 'schemaVersion' in value
}

function toCharacter({ schemaVersion: _schemaVersion, ...character }: StoredCharacter): Character {
	return character
}

function toStoredCharacters(characters: Character[]): StoredCharacter[] {
	return characters.map((character) => ({ ...character, schemaVersion: CURRENT_SCHEMA_VERSION }))
}

function newId(): string {
	return crypto.randomUUID()
}

/**
 * Input to `CharacterStore.create`, one property per `Character` field it
 * populates (minus `id`, which `create` generates). Named fields instead of
 * positional arguments so callers and tests can match values up without
 * counting positions — see build order step 8, slice 8c0.
 */
export interface CharacterCreateInput {
	name: string
	classes?: CharacterClass[]
	abilityScores?: CharacterAbilityScores
	species?: CharacterSpecies
	background?: CharacterBackground
	abilityBonus?: AbilityBonusMap
	languages?: CharacterLanguage[]
	classSkills?: string[]
	masteries?: CharacterMastery[]
	fightingStyles?: CharacterFightingStyle[]
	optionalFeatureChoices?: CharacterOptionalFeatureChoice[]
	speciesSkills?: string[]
	expertiseSkills?: CharacterExpertiseSkill[]
	featAsiChoices?: FeatAsiChoice[]
	grantedFeats?: CharacterGrantedFeat[]
	spellChoices?: CharacterSpellChoice[]
	subclassSpellChoices?: CharacterSubclassSpellChoice[]
	classFeatureChoices?: CharacterClassFeatureChoice[]
	wildShapeForms?: CharacterWildShapeForms[]
	inventory?: CharacterInventoryItem[]
	currencyCopper?: number
	speciesSpellcastingAbility?: Ability
	speciesCantrip?: { name: string; source: string }
	speciesSize?: string
	toolChoices?: CharacterToolChoice[]
	subclassSkills?: CharacterSubclassSkill[]
	/** D330: the multiclass skill/tool picks, each with the class it came with. */
	multiclassPicks?: CharacterMulticlassPick[]
	kenseiWeapons?: CharacterKenseiWeapon[]
	elegantCourtierSave?: ElegantCourtierSave
	genieKind?: GenieKind
	divineSoulAffinity?: DivineSoulAffinity
	divineSoulSpell?: CharacterDivineSoulSpell
	/** D422: the Wizard's spellbook; the edit, level-up and remove-level paths pass the character's own back in. */
	spellbooks?: CharacterSpellbook[]
	hitPointLevels?: CharacterHitPointLevel[]
	/*
	 * Play-time state the wizard never collects: the hand-set current hit points
	 * and max override (D9) and the summoned familiar. `create` is never given
	 * them; `update` (slice 8d1) replaces every field from this input, so the
	 * edit path passes the character's own back in rather than losing them.
	 */
	currentHp?: number
	maxHpOverride?: number
	/** Slice 9b1: the three play fields arrive as one object, the shape they are stored in. */
	play?: CharacterPlayState
	familiar?: CharacterFamiliar
	createdAtLevel?: number
	/** D317: the level history; an inconsistent one is stored as absence. */
	levelOrder?: CharacterLevelOrderEntry[]
	/** Slice 9d2: the sheet's free-text fields. `update` replaces every field, so the edit path passes the character's own back in. */
	appearance?: string
	backstory?: string
	notes?: string
	/** W-8: the cropped portrait; the edit and level-up paths pass the character's own back in. */
	portrait?: string
}

/** The store's update input for a whole character — everything but the id, which `update` keeps. */
export function characterUpdateInput({ id: _id, ...input }: Character): CharacterCreateInput {
	return input
}

/** The three free-text fields `setText` writes (slice 9d2). */
export type CharacterTextField = 'appearance' | 'backstory' | 'notes'

/**
 * The hit-point fields `setHitPoints` writes together (slice 9a1; death saves
 * joined them in 9a2). One object rather than positional arguments, for the
 * reason `create` took one in 8c0: damage and healing move several of them in a
 * single write, and a caller that forgets a position would silently clear a pile.
 */
export interface HitPointFields {
	currentHp?: number
	maxHpOverride?: number
	temporaryHitPoints?: number
	deathSaves?: CharacterDeathSaves
}

/**
 * Everything a rest moves, written in one go (slice 9b5). A rest changes four
 * things at once and a half-applied one is a character with its slots back and
 * its resources still spent, so this is one write rather than four: the reason
 * HitPointFields is one object, applied to a bigger set of fields.
 *
 * Every field is the value AFTER the rest, and an absent one means the field
 * becomes absent — nothing spent, or a current that was never set. A Short Rest
 * therefore passes the hit points and hit dice it does not touch back in
 * unchanged; `afterShortRest` (src/rest/rest.ts) is what assembles that.
 *
 * Death saves are deliberately absent: the heal is what ends them (D111).
 */
export interface RestFields {
	currentHp?: number
	resourceUses?: Record<string, number>
	spentSpellSlots?: SpentSpellSlots
	spentHitDice?: Record<string, number>
	/** A Long Rest ends temporary hit points; absent (a Short Rest) leaves them. */
	temporaryHitPoints?: 0
	/** D213: a Long Rest brings the familiar back to full hit points (drops its stored current and temporary). */
	resetFamiliarHp?: boolean
	/** D214: a Long Rest lowers Exhaustion by 1; a Short Rest leaves it out, so the stored level rides through, except with Tireless (D499). */
	exhaustion?: number
	/** F-7b: a Long Rest is sleep (Unconscious → Incapacitated), which ends Concentration; null clears it, absent leaves it. */
	concentratingOn?: null
	/** D459: a Long Rest loses the Portent rolls, used or not; null clears them, absent leaves them. */
	portentDice?: null
	/** D516: the trinkets held after a Long Rest; absent leaves them. */
	soulTrinkets?: number
	/** D219: the inventory with its item spell counters refilled; absent leaves the inventory as stored. */
	inventory?: CharacterInventoryItem[]
}

/**
 * The one place `play` is normalised (slice 9b1), so `create`, `update` and
 * `setHitPoints` cannot disagree on what an empty play state is. Each field's own
 * "none is absence" rule is applied here — temporary 0 (D110), death saves that
 * do not go with this current (D111), a spent count of 0 — and a play object left
 * with nothing in it is itself dropped.
 */
function chainMasterFields(familiar: CharacterFamiliar | undefined): Pick<CharacterFamiliar, 'chainMasterForm' | 'chainMasterDamage'> {
	return {
		...(familiar?.chainMasterForm ? { chainMasterForm: familiar.chainMasterForm } : {}),
		...(familiar?.chainMasterDamage ? { chainMasterDamage: familiar.chainMasterDamage } : {}),
	}
}

function storedPlayState(currentHp: number | undefined, play: CharacterPlayState | undefined): CharacterPlayState | undefined {
	const temporaryHitPoints = play?.temporaryHitPoints
	const deathSaves = deathSavesAfterHitPointChange(currentHp, play?.deathSaves)
	const resourceUses = Object.fromEntries(Object.entries(play?.resourceUses ?? {}).filter(([, spent]) => spent > 0))
	const spentSpellSlots = storedSpentSpellSlots(play?.spentSpellSlots)
	const spentHitDice = Object.fromEntries(Object.entries(play?.spentHitDice ?? {}).filter(([, spent]) => spent > 0))
	const stored: CharacterPlayState = {
		...(temporaryHitPoints !== undefined && temporaryHitPoints > 0 ? { temporaryHitPoints } : {}),
		...(deathSaves ? { deathSaves } : {}),
		...(Object.keys(resourceUses).length > 0 ? { resourceUses } : {}),
		...(spentSpellSlots ? { spentSpellSlots } : {}),
		...(Object.keys(spentHitDice).length > 0 ? { spentHitDice } : {}),
		...(play?.concentratingOn
			? { concentratingOn: { name: play.concentratingOn.name, ...(play.concentratingOn.source !== undefined ? { source: play.concentratingOn.source } : {}) } }
			: {}),
		...(play?.heroicInspiration ? { heroicInspiration: true } : {}),
		...(play?.conditions && play.conditions.length > 0 ? { conditions: [...new Set(play.conditions)] } : {}),
		...(play?.exhaustion ? { exhaustion: play.exhaustion } : {}),
		...(play?.circleLand ? { circleLand: play.circleLand } : {}),
		...(play?.armorModel ? { armorModel: play.armorModel } : {}),
		...(play?.damageTypeChoices && Object.keys(play.damageTypeChoices).length > 0 ? { damageTypeChoices: play.damageTypeChoices } : {}),
		...(play?.energyResistances && play.energyResistances.length > 0 ? { energyResistances: [...play.energyResistances] } : {}),
		...(play?.portentDice?.some((die) => die !== null) ? { portentDice: play.portentDice } : {}),
		...(play?.soulTrinkets !== undefined && play.soulTrinkets !== STARTING_SOUL_TRINKETS ? { soulTrinkets: play.soulTrinkets } : {}),
	}
	return Object.keys(stored).length > 0 ? stored : undefined
}

/** Slice 9b3, under storedPlayState's own rule: a spent count of 0 is stored as absence, in each of D11's two pools separately, and an empty pair is no field at all. */
function storedSpentSpellSlots(spent: SpentSpellSlots | undefined): SpentSpellSlots | undefined {
	if (spent === undefined) return undefined
	const ordinary: Record<number, number> = {}
	for (const [level, count] of Object.entries(spent.ordinary ?? {})) {
		if (count > 0) ordinary[Number(level)] = count
	}
	const stored: SpentSpellSlots = {
		...(Object.keys(ordinary).length > 0 ? { ordinary } : {}),
		...(spent.pact !== undefined && spent.pact > 0 ? { pact: spent.pact } : {}),
	}
	return Object.keys(stored).length > 0 ? stored : undefined
}

/** The one place a Character is assembled from an input — shared by `create` and `update` so the two can never diverge on which fields an absent value omits. */
function buildCharacter(id: string, input: CharacterCreateInput): Character {
	const {
		classes = [],
		abilityScores,
		species,
		background,
		abilityBonus,
		languages,
		classSkills,
		masteries,
		fightingStyles,
		optionalFeatureChoices,
		speciesSkills,
		expertiseSkills,
		featAsiChoices,
		grantedFeats,
		spellChoices,
		subclassSpellChoices,
		classFeatureChoices,
		wildShapeForms,
		inventory,
		currencyCopper,
		speciesSpellcastingAbility,
		speciesCantrip,
		speciesSize,
		toolChoices,
		subclassSkills,
		multiclassPicks,
		kenseiWeapons,
		elegantCourtierSave,
		genieKind,
		divineSoulAffinity,
		divineSoulSpell,
		spellbooks,
		hitPointLevels,
		currentHp,
		maxHpOverride,
		play,
		familiar,
		createdAtLevel,
		levelOrder,
		appearance,
		backstory,
		notes,
		portrait,
	} = input

	// W20: list() rejects the whole character list on a bad value, so a write must never produce one.
	const hitPointLevelsError = describeHitPointLevelsError(hitPointLevels)
	if (hitPointLevelsError) throw new ImportValidationError(`Hit points could not be saved: ${hitPointLevelsError}.`)
	const fightingStylesError = describeFightingStylesError(fightingStyles)
	if (fightingStylesError) throw new ImportValidationError(`Fighting style could not be saved: ${fightingStylesError}.`)
	assertValidPortrait(portrait)
	const multiclassPicksError = describeMulticlassPicksError(multiclassPicks, classes)
	if (multiclassPicksError) throw new ImportValidationError(`Multiclass picks could not be saved: ${multiclassPicksError}.`)
	const kenseiWeaponsError = describeKenseiWeaponsError(kenseiWeapons)
	if (kenseiWeaponsError) throw new ImportValidationError(`Kensei weapons could not be saved: ${kenseiWeaponsError}.`)
	// D328: across classes the history is what max HP and ASI levels read, so a mismatch is refused rather than silently dropped.
	if (levelOrder && classes.length > 1 && !isConsistentLevelOrder(levelOrder, classes)) {
		throw new ImportValidationError(`The level history could not be saved: ${levelOrderMismatch(levelOrder, classes)}.`)
	}

	const storedSwap = storedAffinitySwap(classes, divineSoulAffinity, divineSoulSpell)
	const storedCurrentHp = currentHp === undefined ? undefined : Math.max(0, currentHp)
	// D455: the land goes with Circle of the Land (an Edit to another subclass, a removed level below Druid 3).
	// D459: the Portent rolls go with the Diviner, the third with level 14. D516: the soul trinkets with the Phantom.
	const storedPlay = storedPlayState(
		storedCurrentHp,
		play && { ...play, circleLand: hasLand(classes) ? play.circleLand : undefined, armorModel: hasArmorModel(classes) ? play.armorModel : undefined, damageTypeChoices: damageTypeChoicesWithin(play.damageTypeChoices, classes), portentDice: portentDiceWithin(play.portentDice, classes), soulTrinkets: soulTrinketsWithin(play.soulTrinkets, classes) },
	)
	// D408: a mark left behind by a lost Pact of the Blade would silently return with the invocation.
	const storedInventory = inventory && !pactWeaponInvocations({ optionalFeatureChoices, inventory, featAsiChoices, grantedFeats }).pactOfTheBlade ? withoutPactWeapon(inventory) : inventory

	return {
		id,
		name: input.name.trim(),
		classes,
		...(abilityScores ? { abilityScores } : {}),
		...(species ? { species } : {}),
		...(background ? { background } : {}),
		...(abilityBonus ? { abilityBonus } : {}),
		...(languages ? { languages } : {}),
		...(classSkills && classSkills.length > 0 ? { classSkills } : {}),
		...(masteries && masteries.length > 0 ? { masteries } : {}),
		...(fightingStyles && fightingStyles.length > 0 ? { fightingStyles } : {}),
		...(optionalFeatureChoices && optionalFeatureChoices.length > 0 ? { optionalFeatureChoices } : {}),
		...(speciesSkills && speciesSkills.length > 0 ? { speciesSkills } : {}),
		...(expertiseSkills && expertiseSkills.length > 0 ? { expertiseSkills } : {}),
		...(featAsiChoices && featAsiChoices.length > 0 ? { featAsiChoices } : {}),
		...(grantedFeats && grantedFeats.length > 0 ? { grantedFeats } : {}),
		...(spellChoices && spellChoices.length > 0 ? { spellChoices } : {}),
		...(subclassSpellChoices && subclassSpellChoices.length > 0 ? { subclassSpellChoices } : {}),
		...(classFeatureChoices && classFeatureChoices.length > 0 ? { classFeatureChoices } : {}),
		...(wildShapeForms && wildShapeForms.length > 0 ? { wildShapeForms } : {}),
		...(storedInventory && storedInventory.length > 0 ? { inventory: storedInventory } : {}),
		...(currencyCopper ? { currencyCopper } : {}),
		...(speciesSpellcastingAbility ? { speciesSpellcastingAbility } : {}),
		...(speciesCantrip ? { speciesCantrip } : {}),
		...(speciesSize ? { speciesSize } : {}),
		...(toolChoices && toolChoices.length > 0 ? { toolChoices } : {}),
		...(subclassSkills && subclassSkills.length > 0 ? { subclassSkills } : {}),
		...(multiclassPicks && multiclassPicks.length > 0 ? { multiclassPicks } : {}),
		...(kenseiWeapons && kenseiWeapons.length > 0 ? { kenseiWeapons } : {}),
		...(elegantCourtierSave ? { elegantCourtierSave } : {}),
		...(genieKind ? { genieKind } : {}),
		...(divineSoulAffinity ? { divineSoulAffinity } : {}),
		...(storedSwap ? { divineSoulSpell: storedSwap } : {}),
		...(spellbooks && spellbooks.length > 0 ? { spellbooks } : {}),
		...(hitPointLevels &&hitPointLevels.length > 0 ? { hitPointLevels } : {}),
		// D110: negative hit points mean nothing under the 2024 rules, so the store never holds any, whichever path wrote them.
		...(storedCurrentHp !== undefined ? { currentHp: storedCurrentHp } : {}),
		...(maxHpOverride !== undefined ? { maxHpOverride } : {}),
		// D110/D111: temporary 0 is none, and death-save progress only survives a write that leaves the character at exactly 0.
		...(storedPlay ? { play: storedPlay } : {}),
		...(familiar ? { familiar } : {}),
		...(createdAtLevel !== undefined ? { createdAtLevel } : {}),
		...(levelOrder && isConsistentLevelOrder(levelOrder, classes) ? { levelOrder } : {}),
		// Slice 9d2: kept verbatim — never trimmed — and only the empty string is absence.
		...(appearance ? { appearance } : {}),
		...(backstory ? { backstory } : {}),
		...(notes ? { notes } : {}),
		...(portrait ? { portrait } : {}),
	}
}

function levelOrderMismatch(levelOrder: readonly CharacterLevelOrderEntry[], classes: readonly CharacterClass[]): string {
	const counted = (className: string, classSource: string) => levelOrder.filter((entry) => entry.className === className && entry.classSource === classSource).length
	const history = [...new Map(levelOrder.map((entry) => [`${entry.className}|${entry.classSource}`, entry])).values()]
	return `classes are ${classes.map((c) => `${c.className} ${c.level}`).join(' / ')}, but the history has ${history.map((e) => `${e.className} ${counted(e.className, e.classSource)}`).join(' / ') || 'no levels'}`
}

function assertValidPortrait(portrait: string | undefined): void {
	const error = describePortraitError(portrait)
	if (error) throw new ImportValidationError(`The portrait could not be saved: ${error}.`)
}

export class CharacterStore {
	private readonly storage: KeyValueStorage

	constructor(storage?: KeyValueStorage) {
		this.storage = storage ?? getBrowserStorage()
	}

	/** The stored value as an array of raw entries; throws when it is not valid JSON or not an array (whole-list problems only, D354). */
	private readRawEntries(): unknown[] {
		let raw: string | null
		try {
			raw = this.storage.getItem(CHARACTERS_KEY)
		} catch {
			throw new StorageUnavailableError()
		}

		if (raw === null) return []

		let parsed: unknown
		try {
			parsed = JSON.parse(raw)
		} catch {
			throw new CorruptDataError('Saved character data is corrupted: The data is not valid JSON.')
		}
		if (!Array.isArray(parsed)) throw new CorruptDataError('Saved character data is corrupted: The data is not a list of characters.')
		return parsed
	}

	/** D354: entries are read one by one, so a broken one never hides the others. */
	private readAll(entries: unknown[] = this.readRawEntries()): { characters: Character[]; unreadable: RawUnreadable[] } {
		const characters: Character[] = []
		const unreadable: RawUnreadable[] = []
		const seen = new Map<string, number>()
		entries.forEach((raw, index) => {
			const result = readEntryOrDescribe(raw, index)
			if ('stored' in result) {
				characters.push(toCharacter(result.stored))
				return
			}
			const hash = entryHash(raw)
			const occurrence = seen.get(hash) ?? 0
			seen.set(hash, occurrence + 1)
			unreadable.push({ key: `${hash}#${occurrence}`, kind: result.kind, name: storedName(raw), id: storedId(raw), message: result.message, raw, index })
		})
		return { characters, unreadable }
	}

	/** All readable saved characters. Empty array if nothing has been saved yet. */
	list(): Character[] {
		return this.readAll().characters
	}

	/** D354: the saved entries `list()` leaves out. */
	listUnreadable(): UnreadableCharacter[] {
		return this.readAll().unreadable.map(({ raw: _raw, index: _index, ...entry }) => entry)
	}

	/** D354: removes exactly one damaged entry; a newer-version entry is never deletable. */
	deleteUnreadable(key: string): void {
		const entries = this.readRawEntries()
		const target = this.readAll(entries).unreadable.find((entry) => entry.key === key)
		if (!target || target.kind !== 'damaged') throw new CharacterNotFoundError(key)
		this.writePayload(JSON.stringify(entries.filter((_, i) => i !== target.index)))
	}

	/** D354: the raw stored entry, unchanged, wrapped in an array like a normal export. */
	exportUnreadable(key: string): string {
		const target = this.readAll().unreadable.find((entry) => entry.key === key)
		if (!target) throw new CharacterNotFoundError(key)
		return JSON.stringify([target.raw], null, 2)
	}

	private writeAll(characters: Character[]): void {
		// D354: unreadable entries are not Characters, so every write carries them over untouched.
		const kept = this.readAll().unreadable.map((entry) => entry.raw)
		this.writePayload(JSON.stringify([...toStoredCharacters(characters), ...kept]))
	}

	private writePayload(payload: string): void {
		try {
			this.storage.setItem(CHARACTERS_KEY, payload)
		} catch (error) {
			if (isQuotaExceeded(error)) throw new StorageFullError()
			throw new StorageUnavailableError()
		}
		notifyStored()
	}

	/** Cloud sync (D472); throws like `list()` when the whole key is unreadable. */
	readForSync(): SyncRead {
		const entries = this.readRawEntries()
		if (entries.length === 0 && this.storage.getItem(CHARACTERS_KEY) === null) return { present: false, items: [], unreadable: [] }
		return syncReadOf(entries, storedCharacterOrNull)
	}

	applySync(change: SyncWrite): void {
		this.writePayload(JSON.stringify(applyToEntries(this.readRawEntries(), change)))
	}

	/** D320, D353: no write path may store what list() would reject (W20), so the changed or new character is validated first. */
	private writeChanged(characters: Character[], index: number): void {
		const error = describeCharacterError(characters[index], index)
		if (error) throw new ImportValidationError(`The change could not be saved: ${error}.`)
		this.writeAll(characters)
	}

	create(input: CharacterCreateInput): Character {
		if (!input.name.trim()) throw new ImportValidationError('A character needs a name.')

		const character = buildCharacter(newId(), input)
		const characters = [...this.list(), character]
		this.writeChanged(characters, characters.length - 1)
		return character
	}

	/**
	 * Replaces the character with this id by what `input` describes (build order
	 * step 8, slice 8d1 — the wizard run over an existing character). Its id and
	 * schema version survive; every other field comes from `input`, so a value
	 * the caller leaves out is genuinely removed rather than quietly kept. The
	 * narrow setters above stay the way to change a single field.
	 */
	update(id: string, input: CharacterCreateInput): Character {
		if (!input.name.trim()) throw new ImportValidationError('A character needs a name.')

		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		// D437: the wizard never collects the NPC flag, so a rebuild keeps the stored one.
		const character: Character = characters[index].npc ? { ...buildCharacter(id, input), npc: true } : buildCharacter(id, input)
		const updated = [...characters]
		updated[index] = character
		this.writeChanged(updated, index)
		return character
	}

	markNpc(id: string): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const updated = [...characters]
		updated[index] = { ...characters[index], npc: true }
		this.writeChanged(updated, index)
	}

	/** D437: a full independent copy under a new id — play state included — always an NPC. */
	duplicateAsNpc(id: string, name: string): Character {
		const trimmed = name.trim()
		if (!trimmed) throw new ImportValidationError('A character needs a name.')

		const characters = this.list()
		const source = characters.find((character) => character.id === id)
		if (!source) throw new CharacterNotFoundError(id)

		const copy: Character = { ...structuredClone(source), id: newId(), name: trimmed, npc: true }
		const updated = [...characters, copy]
		this.writeChanged(updated, updated.length - 1)
		return copy
	}

	rename(id: string, name: string): void {
		const trimmed = name.trim()
		if (!trimmed) throw new ImportValidationError('A character needs a name.')

		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const updated = [...characters]
		updated[index] = { ...characters[index], name: trimmed }
		this.writeChanged(updated, index)
	}

	/**
	 * Sets (or, with null, clears) the form the character's familiar has.
	 * A targeted write like `rename` rather than a general update: the sheet
	 * is otherwise read-only, and this is the one value it edits.
	 */
	setFamiliar(id: string, familiar: CharacterFamiliar | null): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const { familiar: previous, ...rest } = characters[index]
		const updated = [...characters]
		// D213: a new form always starts at full hit points, so whatever hit points the caller's object carries are not kept. D380: the Chain Master choices stay with the familiar across forms.
		updated[index] = familiar ? { ...rest, familiar: { name: familiar.name, source: familiar.source, ...chainMasterFields(previous) } } : rest
		this.writeChanged(updated, index)
	}

	/**
	 * Sets the familiar's own hit points (D213). Absent current is full; temporary 0
	 * is none — both are stored as absence. Does nothing when there is no familiar.
	 */
	setFamiliarHitPoints(id: string, hitPoints: { currentHp?: number; temporaryHitPoints?: number }): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const { familiar } = characters[index]
		if (!familiar) return
		const { currentHp, temporaryHitPoints } = hitPoints
		const updated = [...characters]
		updated[index] = {
			...characters[index],
			familiar: {
				name: familiar.name,
				source: familiar.source,
				...(currentHp !== undefined ? { currentHp } : {}),
				...(temporaryHitPoints !== undefined && temporaryHitPoints > 0 ? { temporaryHitPoints } : {}),
				...chainMasterFields(familiar),
			},
		}
		this.writeChanged(updated, index)
	}

	/** D380: sets the Investment of the Chain Master choices; null clears one. Does nothing when there is no familiar. */
	setFamiliarChainMaster(id: string, choices: { form?: ChainMasterForm | null; damage?: ChainMasterDamage | null }): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const { familiar } = characters[index]
		if (!familiar) return
		const { chainMasterForm: _form, chainMasterDamage: _damage, ...base } = familiar
		const form = choices.form === undefined ? familiar.chainMasterForm : (choices.form ?? undefined)
		const damage = choices.damage === undefined ? familiar.chainMasterDamage : (choices.damage ?? undefined)
		const updated = [...characters]
		updated[index] = {
			...characters[index],
			familiar: { ...base, ...(form ? { chainMasterForm: form } : {}), ...(damage ? { chainMasterDamage: damage } : {}) },
		}
		this.writeChanged(updated, index)
	}

	/**
	 * Replaces the character's inventory (build order step 7, slice a1). A
	 * targeted write like `setFamiliar`: the sheet is otherwise read-only and
	 * the inventory section is the one place besides the familiar it edits. An
	 * empty array clears the field — owning nothing is stored as its absence,
	 * not as `inventory: []`.
	 */
	setInventory(id: string, inventory: CharacterInventoryItem[]): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const { inventory: _previous, ...rest } = characters[index]
		const updated = [...characters]
		updated[index] = inventory.length > 0 ? { ...rest, inventory } : rest
		this.writeChanged(updated, index)
	}

	/**
	 * Sets one of the three free-text fields (slice 9d2) to exactly `text` — no
	 * trimming, since the player's line breaks and spacing are the whole point. The
	 * empty string clears the field, matching how an absent one already reads.
	 */
	setText(id: string, field: CharacterTextField, text: string): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const { [field]: _previous, ...rest } = characters[index]
		const updated = [...characters]
		updated[index] = text.length > 0 ? { ...rest, [field]: text } : rest
		this.writeChanged(updated, index)
	}

	/** Sets (or, with null, removes) the portrait (W-8) — a targeted write like setText. */
	setPortrait(id: string, portrait: string | null): void {
		if (portrait !== null) assertValidPortrait(portrait)
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const { portrait: _previous, ...rest } = characters[index]
		const updated = [...characters]
		updated[index] = portrait ? { ...rest, portrait } : rest
		this.writeChanged(updated, index)
	}

	/**
	 * Sets the character's money, as a single total in copper pieces (build
	 * order step 7, slice a1). Zero clears the field, matching how an absent
	 * `currencyCopper` already reads.
	 */
	setCurrency(id: string, currencyCopper: number): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const { currencyCopper: _previous, ...rest } = characters[index]
		const updated = [...characters]
		updated[index] = currencyCopper > 0 ? { ...rest, currencyCopper } : rest
		this.writeChanged(updated, index)
	}

	/**
	 * Sets the character's hit-point fields (persistent-header slice 1; the max
	 * became an OVERRIDE in slice 8a, temporary hit points arrived in 9a1). A
	 * targeted write like `setCurrency`: `currentHp` is still edited by hand and
	 * derived from nothing (D9), `maxHpOverride` replaces the computed maximum
	 * only when the player sets it, and `temporaryHitPoints` is the second pile
	 * damage spends first (D110). All three are replaced from the given object;
	 * `undefined` clears one, matching how an absent field reads — "not set" for
	 * the current, "use the computed maximum" for the override, "none" for the
	 * temporary. `currentHp` keeps 0 as a real value; temporary 0 IS none.
	 *
	 * `deathSaves` (9a2, D111) rides along because it is bound to `currentHp`:
	 * progress is kept only when this write leaves the character at exactly 0,
	 * so a heal — or a hand-typed current — clears it without the caller asking.
	 */
	setHitPoints(id: string, hitPoints: HitPointFields): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const { currentHp: _currentHp, maxHpOverride: _maxHpOverride, play, ...rest } = characters[index]
		const { currentHp, maxHpOverride, temporaryHitPoints, deathSaves } = hitPoints
		// D110: clamped here too, so no writer of currentHp can leave a negative behind.
		const storedCurrentHp = currentHp === undefined ? undefined : Math.max(0, currentHp)
		// Slice 9b1: only the two hit-point piles are replaced from the input — resourceUses is nobody's business here and rides through.
		// D469: 0 hit points is Unconscious, so Incapacitated, which ends Concentration.
		const storedPlay = storedPlayState(storedCurrentHp, { ...play, temporaryHitPoints, deathSaves, ...(storedCurrentHp === 0 ? { concentratingOn: undefined } : {}) })
		const updated = [...characters]
		updated[index] = {
			...rest,
			...(storedCurrentHp !== undefined ? { currentHp: storedCurrentHp } : {}),
			...(maxHpOverride !== undefined ? { maxHpOverride } : {}),
			...(storedPlay ? { play: storedPlay } : {}),
		}
		this.writeChanged(updated, index)
	}

	/**
	 * Sets the character's spent counts for limited-use resources (slice 9b2),
	 * keyed by computeCharacterResources' resolved name — a targeted write like
	 * setCurrency and setHitPoints. Only resourceUses is replaced; the hit-point
	 * piles and death saves ride through unchanged, same reasoning as the
	 * comment on setHitPoints' own storedPlayState call.
	 */
	setResourceUses(id: string, resourceUses: Record<string, number> | undefined): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const { currentHp, play, ...rest } = characters[index]
		const storedPlay = storedPlayState(currentHp, { ...play, resourceUses })
		const updated = [...characters]
		updated[index] = {
			...rest,
			...(currentHp !== undefined ? { currentHp } : {}),
			...(storedPlay ? { play: storedPlay } : {}),
		}
		this.writeChanged(updated, index)
	}

	/**
	 * Sets the character's spent spell slots (slice 9b3) — a targeted write on the
	 * setResourceUses precedent, replacing only `spentSpellSlots` and letting the
	 * hit-point piles, death saves and resource uses ride through.
	 */
	setSpentSpellSlots(id: string, spentSpellSlots: SpentSpellSlots | undefined): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const { currentHp, play, ...rest } = characters[index]
		const storedPlay = storedPlayState(currentHp, { ...play, spentSpellSlots })
		const updated = [...characters]
		updated[index] = {
			...rest,
			...(currentHp !== undefined ? { currentHp } : {}),
			...(storedPlay ? { play: storedPlay } : {}),
		}
		this.writeChanged(updated, index)
	}

	/**
	 * Sets the character's spent hit dice (slice 9b6) — the same targeted write one
	 * pool over, replacing only `spentHitDice`. Before this the only writer was
	 * applyRest, which replaces all four spent piles at once.
	 */
	setSpentHitDice(id: string, spentHitDice: Record<string, number> | undefined): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const { currentHp, play, ...rest } = characters[index]
		const storedPlay = storedPlayState(currentHp, { ...play, spentHitDice })
		const updated = [...characters]
		updated[index] = {
			...rest,
			...(currentHp !== undefined ? { currentHp } : {}),
			...(storedPlay ? { play: storedPlay } : {}),
		}
		this.writeChanged(updated, index)
	}

	/**
	 * Sets (or, with null, clears) the spell the character is concentrating on
	 * (slice 9d1) — a targeted write on the setSpentSpellSlots precedent that
	 * replaces only `concentratingOn`. A rest or a hit-point write never touches
	 * it: each spreads `play` through storedPlayState, which carries it along.
	 */
	setConcentration(id: string, spell: ConcentrationRef | null): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const { currentHp, play, ...rest } = characters[index]
		const storedPlay = storedPlayState(currentHp, { ...play, concentratingOn: spell })
		const updated = [...characters]
		updated[index] = {
			...rest,
			...(currentHp !== undefined ? { currentHp } : {}),
			...(storedPlay ? { play: storedPlay } : {}),
		}
		this.writeChanged(updated, index)
	}

	/** Replaces the known languages (D172: the drawer's class-feature picks). An empty list clears the field, like setInventory. */
	setLanguages(id: string, languages: CharacterLanguage[]): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const { languages: _previous, ...rest } = characters[index]
		const updated = [...characters]
		updated[index] = languages.length > 0 ? { ...rest, languages } : rest
		this.writeChanged(updated, index)
	}

	/** Replaces the class/subclass tool picks (D174: the drawer's slots). An empty list clears the field. */
	setToolChoices(id: string, toolChoices: CharacterToolChoice[]): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const { toolChoices: _previous, ...rest } = characters[index]
		const updated = [...characters]
		updated[index] = toolChoices.length > 0 ? { ...rest, toolChoices } : rest
		this.writeChanged(updated, index)
	}

	/** Replaces the class spell picks (R9a, D208: the Manage Spells drawer). An empty list clears the field. */
	setSpellChoices(id: string, spellChoices: CharacterSpellChoice[]): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const { spellChoices: _previous, ...rest } = characters[index]
		const updated = [...characters]
		updated[index] = spellChoices.length > 0 ? { ...rest, spellChoices } : rest
		this.writeChanged(updated, index)
	}

	/** D465: swaps the affinity spell for a Cleric one, stamped with the current Sorcerer level; null takes the affinity's own spell back. */
	setDivineSoulSpell(id: string, spell: { name: string; source: string } | null): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const { divineSoulSpell: _previous, ...rest } = characters[index]
		const level = rest.classes.find(isDivineSoulClass)?.level
		const swap = spell && level ? storedAffinitySwap(rest.classes, rest.divineSoulAffinity, { name: spell.name, source: spell.source, grantedAtLevel: level }) : undefined
		const updated = [...characters]
		updated[index] = swap ? { ...rest, divineSoulSpell: swap } : rest
		this.writeChanged(updated, index)
	}

	/** D422: replaces the spellbooks, and the class spell picks with them when given (removing a book spell unprepares it in the same write). A book left empty is dropped. */
	setSpellbooks(id: string, spellbooks: CharacterSpellbook[], spellChoices?: CharacterSpellChoice[]): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const kept = spellbooks.filter((book) => book.spells.length > 0)
		const { spellbooks: _previous, ...rest } = characters[index]
		let next: Character = kept.length > 0 ? { ...rest, spellbooks: kept } : rest
		if (spellChoices !== undefined) {
			const { spellChoices: _previousChoices, ...withoutChoices } = next
			next = spellChoices.length > 0 ? { ...withoutChoices, spellChoices } : withoutChoices
		}
		const updated = [...characters]
		updated[index] = next
		this.writeChanged(updated, index)
	}

	/** Replaces the known Wild Shape forms (R11a, D212: the Manage Extras panel). A class left with no forms is dropped, and an empty result clears the field. */
	setWildShapeForms(id: string, wildShapeForms: CharacterWildShapeForms[]): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const kept = wildShapeForms.filter((entry) => entry.forms.length > 0)
		const { wildShapeForms: _previous, ...rest } = characters[index]
		const updated = [...characters]
		updated[index] = kept.length > 0 ? { ...rest, wildShapeForms: kept } : rest
		this.writeChanged(updated, index)
	}

	/** Adds a feat the DM granted (R13a, D215) as a 'manual' grantedFeats entry; a repeatable feat may be added again. */
	addManualFeat(id: string, feat: { name: string; source: string }): void {
		// D319: a random id, so a deleted feat's id (and the resourceUses keys built on it) is never handed to a new one.
		this.writeGrantedFeats(id, (grantedFeats) => [...grantedFeats, { origin: 'manual', id: newId(), name: feat.name, source: feat.source }])
	}

	/** Removes the manual feat at featInstances key `manual:<id>`, with everything stored on it — its free-cast resourceUses too (D319). */
	removeManualFeat(id: string, key: string): void {
		if (!/^manual:.+$/.test(key)) throw new Error(`Not a manual feat key: ${key}`)
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const character = characters[index]
		const current = character.grantedFeats ?? []
		const removed = current.filter((entry) => entry.origin === 'manual').find((entry, n) => manualFeatKey(entry, n) === key)
		if (!removed) throw new Error(`No manual feat at key: ${key}`)
		const grantedFeats = current.filter((entry) => entry !== removed)
		// I (F-8): a pre-A2-1 counter is shared by name, so it goes only with the last instance of that feat.
		const stillHeld =
			grantedFeats.some((entry) => entry.name === removed.name) ||
			(character.featAsiChoices ?? []).some((choice) => choice.kind === 'feat' && choice.name === removed.name) ||
			(character.inventory ?? []).some((item) => item.custom?.feats?.some((feat) => feat.name === removed.name))
		const legacyPrefix = `spell:feat:${removed.name}:`
		this.writeWithoutFeat(characters, index, grantedFeats, key, (name) => !stillHeld && name.startsWith(legacyPrefix))
	}

	/** Writes `grantedFeats`, dropping the resourceUses counters of the instance `keys` (D319, D377) and any `alsoDrop` names. */
	private writeWithoutFeat(characters: Character[], index: number, grantedFeats: CharacterGrantedFeat[], keys: string | readonly string[], alsoDrop: (name: string) => boolean = () => false): void {
		const dropKeys = typeof keys === 'string' ? [keys] : keys
		const { currentHp, play, grantedFeats: _previous, ...rest } = characters[index]
		const resourceUses = play?.resourceUses
		// freeCastResources.ts: an instance's own counters are `spell:<origin>:<originName>#<instanceKey>:<spell>|<SOURCE>`.
		const kept = resourceUses
			? Object.fromEntries(Object.entries(resourceUses).filter(([name]) => !(name.startsWith('spell:') && (dropKeys.some((key) => name.includes(`#${key}:`)) || alsoDrop(name)))))
			: undefined
		const usesChanged = resourceUses !== undefined && kept !== undefined && Object.keys(kept).length !== Object.keys(resourceUses).length
		const storedPlay = usesChanged ? storedPlayState(currentHp, { ...play, resourceUses: kept }) : play
		const updated = [...characters]
		updated[index] = {
			...rest,
			...(grantedFeats.length > 0 ? { grantedFeats } : {}),
			...(currentHp !== undefined ? { currentHp } : {}),
			...(storedPlay ? { play: storedPlay } : {}),
		}
		this.writeChanged(updated, index)
	}

	/**
	 * Sets, replaces or (feat null) clears the n-th 'invocation' feat entry (D376) with its sub-choices.
	 * A replace keeps the entry's id; n equal to the stored count appends a new entry.
	 * D379: Clear removes every stored 'invocation' entry, the sleeping ones too, so the slot is plainly pending; both Clear
	 * and a replace by another feat drop the removed entries' `#invocation:<id>:` counters.
	 */
	setInvocationFeat(id: string, n: number, feat: FeatRef | null, details: FeatChoiceDetails = {}): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)
		const current = characters[index].grantedFeats ?? []
		const stored = current.filter((entry) => entry.origin === 'invocation')
		const keyOf = (entry: CharacterGrantedFeat, position: number): string => `invocation:${entry.id ?? position}`

		if (!feat) {
			if (!stored[n]) throw new Error(`No invocation feat at position ${n}.`)
			this.writeWithoutFeat(characters, index, current.filter((entry) => entry.origin !== 'invocation'), stored.map(keyOf))
			return
		}
		if (n < 0 || n > stored.length) throw new Error(`No invocation feat at position ${n}.`)
		if (n === stored.length) {
			this.writeWithoutFeat(characters, index, [...current, { origin: 'invocation', id: newId(), name: feat.name, source: feat.source, ...details }], [])
			return
		}
		const target = stored[n]!
		const changed = target.name !== feat.name || target.source !== feat.source
		const next = current.map((entry) => (entry === target ? { origin: 'invocation' as const, id: target.id ?? newId(), name: feat.name, source: feat.source, ...details } : entry))
		this.writeWithoutFeat(characters, index, next, changed ? [keyOf(target, n)] : [])
	}

	private writeGrantedFeats(id: string, change: (grantedFeats: CharacterGrantedFeat[]) => CharacterGrantedFeat[]): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const { grantedFeats, ...rest } = characters[index]
		const next = change(grantedFeats ?? [])
		const updated = [...characters]
		updated[index] = next.length > 0 ? { ...rest, grantedFeats: next } : rest
		this.writeChanged(updated, index)
	}

	private writeFeatAsiChoices(id: string, change: (choices: FeatAsiChoice[]) => FeatAsiChoice[]): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const { featAsiChoices, ...rest } = characters[index]
		const next = change(featAsiChoices ?? [])
		const updated = [...characters]
		updated[index] = next.length > 0 ? { ...rest, featAsiChoices: next } : rest
		this.writeChanged(updated, index)
	}

	/**
	 * Replaces one feat instance's sub-choices (R13b, D215: editing in the Manage
	 * Feats drawer). Valid for `asi:<level>`, `manual:<n>` and `item:<row>:<n>` (R14c1: written into that row's custom.feats) — all already exist
	 * — `background`, created with `feat`'s name/source if no entry names it
	 * yet, and `species`, which must already name `feat`. `details` is a full replace, same contract as FeatSubChoicePicker's
	 * onChange. The picker enforces which options are valid (D215: not whether the
	 * player cheats); nothing here re-checks the picks against feats.json.
	 */
	setFeatChoiceDetails(id: string, key: FeatInstanceKey, feat: FeatRef, details: FeatChoiceDetails): void {
		const asiMatch = /^asi:(\d+)$/.exec(key)
		if (asiMatch) {
			const level = Number(asiMatch[1])
			this.writeFeatAsiChoices(id, (choices) => {
				const index = choices.findIndex((choice) => choice.level === level)
				const current = choices[index]
				if (!current || current.kind !== 'feat') throw new Error(`No feat choice at level ${level}.`)
				const next = [...choices]
				next[index] = { level, kind: 'feat', name: current.name, source: current.source, ...details }
				return next
			})
			return
		}

		// D377: `invocation:<id>` is keyed like `manual:<id>` (featInstances).
		const grantedMatch = /^(manual|invocation):.+$/.exec(key)
		if (grantedMatch) {
			const origin = grantedMatch[1] as 'manual' | 'invocation'
			this.writeGrantedFeats(id, (grantedFeats) => {
				let n = -1
				let found = false
				const next = grantedFeats.map((entry) => {
					if (entry.origin !== origin) return entry
					n++
					if (`${origin}:${entry.id ?? n}` !== key) return entry
					found = true
					return { origin, ...(entry.id !== undefined ? { id: entry.id } : {}), name: entry.name, source: entry.source, ...details }
				})
				if (!found) throw new Error(`No ${origin} feat at key: ${key}`)
				return next
			})
			return
		}

		const itemMatch = /^item:(\d+):(\d+)$/.exec(key)
		if (itemMatch) {
			const [row, n] = [Number(itemMatch[1]), Number(itemMatch[2])]
			const inventory = this.list().find((character) => character.id === id)?.inventory ?? []
			const item = inventory[row]
			const entry = item?.custom?.feats?.[n]
			if (!item?.custom || !entry || entry.name !== feat.name || entry.source !== feat.source) throw new Error(`No item feat at key: ${key}`)
			const feats = item.custom.feats!.map((existing, i) => (i === n ? { name: existing.name, source: existing.source, ...details } : existing))
			this.setInventory(id, inventory.map((existing, i) => (i === row ? { ...existing, custom: { ...item.custom!, feats } } : existing)))
			return
		}

		if (key === 'background') {
			this.writeGrantedFeats(id, (grantedFeats) => {
				const matches = (entry: CharacterGrantedFeat) => entry.origin === 'background' && entry.name === feat.name && entry.source === feat.source
				const entry: CharacterGrantedFeat = { origin: 'background', name: feat.name, source: feat.source, ...details }
				return grantedFeats.some(matches) ? grantedFeats.map((existing) => (matches(existing) ? entry : existing)) : [...grantedFeats, entry]
			})
			return
		}

		// D275: the species feat itself is chosen in Edit Character only, so its entry must already exist.
		if (key === 'species') {
			this.writeGrantedFeats(id, (grantedFeats) => {
				if (!grantedFeats.some((entry) => entry.origin === 'species' && entry.name === feat.name && entry.source === feat.source)) throw new Error(`No species feat named ${feat.name}.`)
				return grantedFeats.map((entry) => (entry.origin === 'species' ? { origin: 'species' as const, name: feat.name, source: feat.source, ...details } : entry))
			})
			return
		}

		throw new Error(`Feat choices are not editable for key: ${key}`)
	}

	/** Replaces one ASI level's ability increases (R13b, D215) — always +2 to one ability or +1 to two, same shape FeatAsiPicker enforces; the schema has no "empty" state for a stored 'asi' choice, so an incomplete pick is refused rather than clearing it. */
	setAsiIncreases(id: string, level: number, increases: AbilityIncreaseMap): void {
		if (!isValidAbilityIncrease(increases)) throw new Error(`Invalid ability increase: ${JSON.stringify(increases)}`)
		this.writeFeatAsiChoices(id, (choices) => {
			const index = choices.findIndex((choice) => choice.level === level)
			if (!choices[index] || choices[index].kind !== 'asi') throw new Error(`No ASI choice at level ${level}.`)
			const next = [...choices]
			next[index] = { level, kind: 'asi', increases }
			return next
		})
	}

	/** Turns Heroic Inspiration on or off (R4b, D167) — a targeted write like setConcentration. */
	setHeroicInspiration(id: string, on: boolean): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const { currentHp, play, ...rest } = characters[index]
		const storedPlay = storedPlayState(currentHp, { ...play, heroicInspiration: on })
		const updated = [...characters]
		updated[index] = {
			...rest,
			...(currentHp !== undefined ? { currentHp } : {}),
			...(storedPlay ? { play: storedPlay } : {}),
		}
		this.writeChanged(updated, index)
	}

	/** D455: sets or clears the Circle of the Land's land — a targeted write like setHeroicInspiration, no rest check. */
	setCircleLand(id: string, land: CircleLand | null): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const { currentHp, play, ...rest } = characters[index]
		const storedPlay = storedPlayState(currentHp, { ...play, circleLand: land && hasLand(rest.classes) ? land : undefined })
		const updated = [...characters]
		updated[index] = {
			...rest,
			...(currentHp !== undefined ? { currentHp } : {}),
			...(storedPlay ? { play: storedPlay } : {}),
		}
		this.writeChanged(updated, index)
	}
	/** D486: sets or clears the Armorer's armor model — a targeted write like setHeroicInspiration, no rest check. */
	setArmorModel(id: string, model: ArmorModel | null): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const { currentHp, play, ...rest } = characters[index]
		const storedPlay = storedPlayState(currentHp, { ...play, armorModel: model && hasArmorModel(rest.classes) ? model : undefined })
		const updated = [...characters]
		updated[index] = {
			...rest,
			...(currentHp !== undefined ? { currentHp } : {}),
			...(storedPlay ? { play: storedPlay } : {}),
		}
		this.writeChanged(updated, index)
	}

	/** D473: picks or clears the damage type of one feature; a feature the classes do not give stores nothing. */
	setDamageTypeChoice(id: string, feature: string, option: string | null): void {
		const character = this.list().find((entry) => entry.id === id)
		if (!character) throw new CharacterNotFoundError(id)
		const { [feature]: _previous, ...others } = character.play?.damageTypeChoices ?? {}
		this.writePlay(id, { damageTypeChoices: damageTypeChoicesWithin(option === null ? others : { ...others, [feature]: option }, character.classes) })
	}

	/** D474: replaces the types picked for Boon of Energy Resistance; an empty list clears the field. */
	setEnergyResistances(id: string, types: string[]): void {
		if (!isEnergyBoonPick(types)) throw new Error(`Invalid damage types: ${types.join(', ')}`)
		this.writePlay(id, { energyResistances: types })
	}

	/** D459: replaces the Diviner's Portent rolls; all empty clears the field. */
	setPortentDice(id: string, dice: (CharacterPortentDie | null)[]): void {
		if (dice.some((die) => die !== null && !isPortentValue(die.value))) throw new Error('Invalid Portent roll')
		const character = this.list().find((entry) => entry.id === id)
		if (!character) throw new CharacterNotFoundError(id)
		this.writePlay(id, { portentDice: portentDiceWithin(dice, character.classes) })
	}

	/** D516: sets how many soul trinkets the Phantom holds, never above the maximum of its level. */
	setSoulTrinkets(id: string, held: number): void {
		if (!isSoulTrinketCount(held)) throw new Error(`Invalid soul trinket count: ${held}`)
		const character = this.list().find((entry) => entry.id === id)
		if (!character) throw new CharacterNotFoundError(id)
		this.writePlay(id, { soulTrinkets: soulTrinketsWithin(held, character.classes) })
	}

	/** Replaces the active conditions other than Exhaustion (R12, D214). Only known names, no repeats; an empty list clears the field. */
	setConditions(id: string, conditions: string[]): void {
		const known: readonly string[] = CONDITION_NAMES
		if (conditions.some((name) => !known.includes(name)) || new Set(conditions).size !== conditions.length) {
			throw new Error(`Invalid conditions: ${conditions.join(', ')}`)
		}
		// D506: Incapacitated breaks Concentration.
		this.writePlay(id, { conditions, ...(isIncapacitated(conditions) ? { concentratingOn: undefined } : {}) })
	}

	/** Sets the Exhaustion level (R12, D214): a whole number 0–6, 0 clears the field. */
	setExhaustion(id: string, exhaustion: number): void {
		if (!Number.isInteger(exhaustion) || exhaustion < 0 || exhaustion > MAX_EXHAUSTION) throw new Error(`Invalid Exhaustion level: ${exhaustion}`)
		this.writePlay(id, { exhaustion })
	}

	private writePlay(id: string, change: Partial<CharacterPlayState>): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const { currentHp, play, ...rest } = characters[index]
		const storedPlay = storedPlayState(currentHp, { ...play, ...change })
		const updated = [...characters]
		updated[index] = {
			...rest,
			...(currentHp !== undefined ? { currentHp } : {}),
			...(storedPlay ? { play: storedPlay } : {}),
		}
		this.writeChanged(updated, index)
	}

	/**
	 * Applies a finished rest (slice 9b5) — the first writer of `spentHitDice`, and
	 * the only one that replaces all four spent piles together. Death saves ride through storedPlayState, which drops them when
	 * the heal this write carries lifts the character off 0 (D111).
	 */
	applyRest(id: string, rest: RestFields): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		const { currentHp: _currentHp, play, familiar, ...unchanged } = characters[index]
		const storedPlay = storedPlayState(rest.currentHp, {
			...play,
			resourceUses: rest.resourceUses,
			spentSpellSlots: rest.spentSpellSlots,
			spentHitDice: rest.spentHitDice,
			...(rest.temporaryHitPoints !== undefined ? { temporaryHitPoints: rest.temporaryHitPoints } : {}),
			...(rest.exhaustion !== undefined ? { exhaustion: rest.exhaustion } : {}),
			...(rest.concentratingOn === null ? { concentratingOn: undefined } : {}),
			...(rest.portentDice === null ? { portentDice: undefined } : {}),
			...(rest.soulTrinkets !== undefined ? { soulTrinkets: rest.soulTrinkets } : {}),
		})
		const updated = [...characters]
		updated[index] = {
			...unchanged,
			...(familiar ? { familiar: rest.resetFamiliarHp ? { name: familiar.name, source: familiar.source, ...chainMasterFields(familiar) } : familiar } : {}),
			...(rest.currentHp !== undefined ? { currentHp: rest.currentHp } : {}),
			...(storedPlay ? { play: storedPlay } : {}),
			...(rest.inventory ? { inventory: rest.inventory } : {}),
		}
		this.writeChanged(updated, index)
	}

	delete(id: string): void {
		const characters = this.list()
		const index = characters.findIndex((character) => character.id === id)
		if (index === -1) throw new CharacterNotFoundError(id)

		this.writeAll(characters.filter((character) => character.id !== id))
	}

	/** Serializes one saved character to an export file's contents (still an array — see wireFormat.ts). */
	exportCharacter(id: string): string {
		const character = this.list().find((c) => c.id === id)
		if (!character) throw new CharacterNotFoundError(id)
		return JSON.stringify(toStoredCharacters([character]), null, 2)
	}

	/**
	 * Reads an export file's contents and adds every character it contains
	 * to the store as NEW characters with freshly generated ids — existing
	 * characters are never overwritten (PHASE1.md section D). On any
	 * validation failure the store is left completely unchanged.
	 */
	import(raw: string): Character[] {
		let stored: StoredCharacter[]
		try {
			stored = parseStoredCharacters(raw, false)
		} catch (error) {
			if (error instanceof UnknownSchemaVersionError) throw error
			const message = error instanceof Error ? error.message : String(error)
			throw new ImportValidationError(`That file could not be imported: ${message}`)
		}

		if (stored.length === 0) {
			throw new ImportValidationError('That file does not contain any characters.')
		}

		const imported = stored.map((character) => ({ ...toCharacter(character), id: newId() }))
		this.writeAll([...this.list(), ...imported])
		return imported
	}
}
