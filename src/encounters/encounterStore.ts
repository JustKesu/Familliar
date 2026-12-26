import type { KeyValueStorage } from '../storage/characterStore'
import { applyToEntries, notifyStored, syncReadOf, type SyncRead, type SyncWrite } from '../storage/syncItems'
import { isCombat, type Combat } from './combat'
import type { FightDanger, FightLength } from './fightEstimate'
import type { EncounterShape } from './generator'

export const ENCOUNTER_STORAGE_KEY = 'familliar:encounters'
export const ENCOUNTER_SCHEMA_VERSION = 9
/** D451. */
export const MAX_AI_TRAITS = 2
/** D468. */
export const MAX_SUMMON_COUNT = 6

// Kept here, not in generator.ts, so validating a stored snapshot does not load the generator.
export const LENGTHS: FightLength[] = ['Short', 'Medium', 'Long']
export const DANGERS: FightDanger[] = ['Nobody should drop', 'Someone might drop', 'Someone will likely drop', 'Party could die']
export const SHAPES: EncounterShape[] = ['Boss + minions', 'Horde', 'Solo boss', 'Mixed group']

/** D452: the generator inputs a proposal was made for; strings are kept as typed so the form reopens unchanged. */
export interface GeneratorSnapshot {
	description: string
	players: string
	level: string
	sheets: string[]
	length: FightLength
	danger: FightDanger
	shape: EncounterShape
	type: string
	environment: string
	preferred: string[]
	boss: string | null
	mainName: string
	/** The last AI fill answer, raw; absent = the AI was not asked. */
	lastAnswer?: unknown
}

/** D451: a terrain trait written by the AI; never carries numbers for the fight. */
export interface AiTrait {
	name: string
	text: string
}

/** D468: a once-a-day action that brings bestiary creatures into the fight. The AI picks and names it; the app limits the count. */
export interface AiSummon {
	name: string
	/** How it looks; the rules text is written by the app. */
	text: string
	monster: { name: string; source: string }
	count: number
}

/** D438: a full-sheet NPC from the character store; `name` is kept so a deleted NPC can still be named. */
export interface EncounterNpc {
	id: string
	characterId: string
	name: string
	/** A monster CR label ("1/2", "3"); null = not counted in the difficulty. */
	cr: string | null
}

export interface EncounterMember {
	id: string
	name: string
}

export interface EncounterGroup {
	id: string
	monster: { name: string; source: string }
	oneInitiative: boolean
	members: EncounterMember[]
	/** D445: the CR label the group is scaled to; absent = the monster's own CR. */
	cr?: string
	/** D446: the library name the group was added under; its own copy, so the encounter outlives a renamed or deleted entry. */
	name?: string
	/** D446: the library entry the group came from. */
	libraryId?: string
	/** D451: at most MAX_AI_TRAITS; absent = none. */
	aiTraits?: AiTrait[]
	/** D468: absent = none. */
	aiSummon?: AiSummon
	/** D468: the member that summoned it; only on groups in `Combat.summoned`. */
	summonedBy?: string
}

export const groupName = (group: Pick<EncounterGroup, 'monster' | 'name'>): string => group.name ?? group.monster.name

/** undefined keeps the group's traits, an empty list removes them. */
export function withAiTraits(group: EncounterGroup, traits: AiTrait[] | undefined): EncounterGroup {
	if (traits === undefined) return group
	const next: EncounterGroup = { ...group, aiTraits: traits }
	if (traits.length === 0) delete next.aiTraits
	return next
}

export function withAiSummon(group: EncounterGroup, summon: AiSummon | undefined): EncounterGroup {
	const next: EncounterGroup = { ...group, aiSummon: summon }
	if (summon === undefined) delete next.aiSummon
	return next
}

export interface EncounterParty {
	size: number
	level: number
}

export interface Encounter {
	id: string
	name: string
	createdAt: string
	updatedAt: string
	party: EncounterParty | null
	players: string[]
	/** D441: ids of non-NPC characters whose sheets feed the fight estimate. */
	partySheets?: string[]
	groups: EncounterGroup[]
	npcs: EncounterNpc[]
	/** D434: the running fight; null when none has started. */
	combat: Combat | null
	/** D451: how to run the fight; may be empty. */
	notes: string
	/** D452: absent = not made by the generator, or saved before schema 8. */
	generator?: GeneratorSnapshot
}

/** Without `combat` a save keeps the stored fight, so editing the setup never ends it; `partySheets`, `notes` and `generator` are kept the same way. */
export type EncounterInput = Omit<Encounter, 'id' | 'createdAt' | 'updatedAt' | 'combat' | 'notes'> & { combat?: Combat | null; notes?: string }

/** The whole key cannot be read: not JSON, not the expected wrapper, or saved by a newer app version. Writes are refused so nothing is overwritten. */
export class EncounterStorageError extends Error {}

export interface EncounterReadResult {
	encounters: Encounter[]
	/** Entries skipped because they fail validation (D43); kept untouched on every write. */
	skipped: number
	/** Set when the whole key is unreadable. */
	error: string | null
	/** The data is fine, only this page is an older app version; never offered for clearing (as D354). */
	newer?: true
}

const isString = (value: unknown): value is string => typeof value === 'string'
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isWhole = (value: unknown, min: number, max: number): value is number => typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max

function isMember(value: unknown): value is EncounterMember {
	return isRecord(value) && isString(value.id) && value.id !== '' && isString(value.name)
}

function isGroup(value: unknown): value is EncounterGroup {
	return (
		isRecord(value) &&
		isString(value.id) &&
		value.id !== '' &&
		isRecord(value.monster) &&
		isString(value.monster.name) &&
		isString(value.monster.source) &&
		typeof value.oneInitiative === 'boolean' &&
		Array.isArray(value.members) &&
		value.members.length > 0 &&
		value.members.every(isMember) &&
		(value.cr === undefined || isString(value.cr)) &&
		(value.name === undefined || (isString(value.name) && value.name !== '')) &&
		(value.libraryId === undefined || isString(value.libraryId)) &&
		(value.aiTraits === undefined || (Array.isArray(value.aiTraits) && value.aiTraits.length <= MAX_AI_TRAITS && value.aiTraits.every(isAiTrait))) &&
		(value.aiSummon === undefined || isAiSummon(value.aiSummon)) &&
		(value.summonedBy === undefined || isString(value.summonedBy))
	)
}

function isAiTrait(value: unknown): value is AiTrait {
	return isRecord(value) && isString(value.name) && value.name !== '' && isString(value.text) && value.text !== ''
}

function isAiSummon(value: unknown): value is AiSummon {
	return isAiTrait(value) && 'monster' in value && isRecord(value.monster) && isString(value.monster.name) && isString(value.monster.source) && 'count' in value && isWhole(value.count, 1, MAX_SUMMON_COUNT)
}

function isNpc(value: unknown): value is EncounterNpc {
	return isRecord(value) && isString(value.id) && value.id !== '' && isString(value.characterId) && value.characterId !== '' && isString(value.name) && (value.cr === null || isString(value.cr))
}

const isStringList = (value: unknown): value is string[] => Array.isArray(value) && value.every(isString)

export function isGeneratorSnapshot(value: unknown): value is GeneratorSnapshot {
	return (
		isRecord(value) &&
		isString(value.description) &&
		isString(value.players) &&
		isString(value.level) &&
		isStringList(value.sheets) &&
		(LENGTHS as unknown[]).includes(value.length) &&
		(DANGERS as unknown[]).includes(value.danger) &&
		(SHAPES as unknown[]).includes(value.shape) &&
		isString(value.type) &&
		isString(value.environment) &&
		isStringList(value.preferred) &&
		(value.boss === null || isString(value.boss)) &&
		isString(value.mainName)
	)
}

export function isEncounter(value: unknown): value is Encounter {
	if (!isRecord(value)) return false
	const party = value.party
	return (
		isString(value.id) &&
		value.id !== '' &&
		isString(value.name) &&
		isString(value.createdAt) &&
		isString(value.updatedAt) &&
		(party === null || (isRecord(party) && isWhole(party.size, 1, 20) && isWhole(party.level, 1, 20))) &&
		Array.isArray(value.players) &&
		value.players.every(isString) &&
		(value.partySheets === undefined || (Array.isArray(value.partySheets) && value.partySheets.every(isString))) &&
		Array.isArray(value.groups) &&
		value.groups.every(isGroup) &&
		Array.isArray(value.npcs) &&
		value.npcs.every(isNpc) &&
		new Set(value.npcs.map((npc) => (npc as EncounterNpc).characterId)).size === value.npcs.length &&
		(value.combat === null || (isCombat(value.combat) && (value.combat.summoned === undefined || (Array.isArray(value.combat.summoned) && value.combat.summoned.every(isGroup))))) &&
		isString(value.notes) &&
		(value.generator === undefined || isGeneratorSnapshot(value.generator))
	)
}

/** v1 had no fight; every v1 entry becomes `combat: null`, anything else is left for validation to judge. */
function migrateV1(entry: unknown): unknown {
	return isRecord(entry) && !('combat' in entry) ? { ...entry, combat: null } : entry
}

/** v2 had no NPCs. */
function migrateV2(entry: unknown): unknown {
	return isRecord(entry) && !('npcs' in entry) ? { ...entry, npcs: [] } : entry
}

/** v3 had no party sheets. */
function migrateV3(entry: unknown): unknown {
	return isRecord(entry) && !('partySheets' in entry) ? { ...entry, partySheets: [] } : entry
}

/** v4 groups had no `cr`; an absent `cr` already means the own CR, so entries pass through unchanged. */
function migrateV4(entry: unknown): unknown {
	return entry
}

/** v5 groups had no library name or id; absent means a plain bestiary group, so entries pass through unchanged. */
function migrateV5(entry: unknown): unknown {
	return entry
}

/** v6 had no notes; groups without `aiTraits` already mean none. */
function migrateV6(entry: unknown): unknown {
	return isRecord(entry) && !('notes' in entry) ? { ...entry, notes: '' } : entry
}

/** v7 had no generator snapshot; absent already means none. */
function migrateV7(entry: unknown): unknown {
	return entry
}

/** v8 had no summoning actions or summoned groups; absent already means none. */
function migrateV8(entry: unknown): unknown {
	return entry
}

/** Index n migrates version n + 1. */
const MIGRATIONS = [migrateV1, migrateV2, migrateV3, migrateV4, migrateV5, migrateV6, migrateV7, migrateV8]

/** An entry saved at `version`, brought to the current schema; null when it does not validate. */
export function migrateEncounter(entry: unknown, version: number): Encounter | null {
	const migrated = MIGRATIONS.slice(version - 1).reduce((current, migrate) => migrate(current), entry)
	return isEncounter(migrated) ? migrated : null
}

function browserStorage(): KeyValueStorage | null {
	try {
		return globalThis.localStorage ?? null
	} catch {
		return null
	}
}

export class EncounterStore {
	private readonly storage: KeyValueStorage | null

	constructor(storage?: KeyValueStorage) {
		this.storage = storage ?? browserStorage()
	}

	private readRaw(): { entries: unknown[]; stored: unknown[] | null } | { error: string; newer?: true } {
		if (!this.storage) return { error: 'Browser storage is not available.' }
		let raw: string | null
		try {
			raw = this.storage.getItem(ENCOUNTER_STORAGE_KEY)
		} catch {
			return { error: 'Browser storage is not available.' }
		}
		if (raw === null) return { entries: [], stored: null }
		let parsed: unknown
		try {
			parsed = JSON.parse(raw)
		} catch {
			return { error: 'The saved data is not valid JSON.' }
		}
		if (!isRecord(parsed) || !Array.isArray(parsed.encounters)) return { error: 'The saved data is not a list of encounters.' }
		const version = parsed.schemaVersion
		if (typeof version === 'number' && version > ENCOUNTER_SCHEMA_VERSION) return { error: `Saved with schema version ${version}; this app supports up to ${ENCOUNTER_SCHEMA_VERSION}.`, newer: true }
		if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) return { error: 'The saved data has an unknown schema version.' }
		return {
			// D43: an entry that stays invalid is written back exactly as it was.
			entries: parsed.encounters.map((entry) => migrateEncounter(entry, version) ?? entry),
			stored: parsed.encounters,
		}
	}

	read(): EncounterReadResult {
		const raw = this.readRaw()
		if ('error' in raw) return { encounters: [], skipped: 0, ...raw }
		const encounters = raw.entries.filter(isEncounter)
		return { encounters, skipped: raw.entries.length - encounters.length, error: null }
	}

	list(): Encounter[] {
		return this.read().encounters
	}

	get(id: string): Encounter | undefined {
		return this.list().find((encounter) => encounter.id === id)
	}

	private rewrite(change: (encounters: Encounter[]) => Encounter[]): void {
		const raw = this.readRaw()
		if ('error' in raw) throw new EncounterStorageError(`Saved encounters could not be read, so nothing was saved: ${raw.error}`)
		const kept = raw.entries.filter((entry) => !isEncounter(entry))
		const next = change(raw.entries.filter(isEncounter))
		try {
			this.storage!.setItem(ENCOUNTER_STORAGE_KEY, JSON.stringify({ schemaVersion: ENCOUNTER_SCHEMA_VERSION, encounters: [...next, ...kept] }))
		} catch {
			throw new EncounterStorageError('The encounter could not be saved: browser storage is full or not available.')
		}
		notifyStored()
	}

	/** Cloud sync (D472). */
	readForSync(): SyncRead {
		const raw = this.readRaw()
		if ('error' in raw) throw new EncounterStorageError(raw.error)
		if (raw.stored === null) return { present: false, items: [], unreadable: [] }
		const read = syncReadOf(raw.entries, (entry) => (isEncounter(entry) ? entry : null))
		const stored = new Map(syncReadOf(raw.stored, (entry) => entry).items.map((item) => [item.id, item.raw]))
		return { ...read, items: read.items.map((item) => ({ ...item, raw: stored.get(item.id) ?? item.raw })) }
	}

	applySync(change: SyncWrite): void {
		const raw = this.readRaw()
		if ('error' in raw) throw new EncounterStorageError(raw.error)
		try {
			this.storage!.setItem(ENCOUNTER_STORAGE_KEY, JSON.stringify({ schemaVersion: ENCOUNTER_SCHEMA_VERSION, encounters: applyToEntries(raw.entries, change) }))
		} catch {
			throw new EncounterStorageError('The encounter could not be saved: browser storage is full or not available.')
		}
		notifyStored()
	}

	/** Creates (id null) or replaces the encounter; returns the stored one. */
	save(id: string | null, input: EncounterInput, now: Date = new Date()): Encounter {
		const stamp = now.toISOString()
		let saved: Encounter | undefined
		this.rewrite((encounters) => {
			const existing = id === null ? undefined : encounters.find((encounter) => encounter.id === id)
			saved = {
				...input,
				combat: input.combat !== undefined ? input.combat : (existing?.combat ?? null),
				partySheets: input.partySheets ?? existing?.partySheets,
				notes: input.notes ?? existing?.notes ?? '',
				generator: input.generator ?? existing?.generator,
				id: existing?.id ?? crypto.randomUUID(),
				createdAt: existing?.createdAt ?? stamp,
				updatedAt: stamp,
			}
			if (!isEncounter(saved)) throw new EncounterStorageError('The encounter could not be saved: it is not valid.')
			return existing ? encounters.map((encounter) => (encounter.id === existing.id ? saved! : encounter)) : [...encounters, saved]
		})
		return saved!
	}

	private patch(id: string, change: (existing: Encounter) => Encounter): Encounter {
		let saved: Encounter | undefined
		this.rewrite((encounters) => {
			const existing = encounters.find((encounter) => encounter.id === id)
			if (!existing) throw new EncounterStorageError('The encounter could not be saved: it no longer exists.')
			saved = change(existing)
			if (!isEncounter(saved)) throw new EncounterStorageError('The encounter could not be saved: it is not valid.')
			return encounters.map((encounter) => (encounter.id === id ? saved! : encounter))
		})
		return saved!
	}

	/** Saves only the fight; updatedAt stays, it records edits to the setup. */
	setCombat(id: string, combat: Combat | null): Encounter {
		return this.patch(id, (existing) => ({ ...existing, combat }))
	}

	/** D451: the AI answer replaces only the notes and the traits of the groups it was asked about. D468: it also decides anew which group can summon. */
	setAiNotes(id: string, notes: string, traits: Record<string, AiTrait[]>, summons: Record<string, AiSummon> = {}, now: Date = new Date()): Encounter {
		return this.patch(id, (existing) => ({ ...existing, notes, groups: existing.groups.map((group) => withAiSummon(withAiTraits(group, traits[group.id]), summons[group.id])), updatedAt: now.toISOString() }))
	}

	delete(id: string): void {
		this.rewrite((encounters) => encounters.filter((encounter) => encounter.id !== id))
	}

	/** The way out of an unreadable key: removes everything stored under it. */
	clearAll(): void {
		try {
			this.storage?.removeItem(ENCOUNTER_STORAGE_KEY)
		} catch {
			throw new EncounterStorageError('Browser storage is not available.')
		}
	}
}
