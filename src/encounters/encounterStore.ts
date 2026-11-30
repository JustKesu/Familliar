import type { KeyValueStorage } from '../storage/characterStore'
import { isCombat, type Combat } from './combat'

export const ENCOUNTER_STORAGE_KEY = 'familliar:encounters'
export const ENCOUNTER_SCHEMA_VERSION = 6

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
}

export const groupName = (group: Pick<EncounterGroup, 'monster' | 'name'>): string => group.name ?? group.monster.name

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
}

/** Without `combat` a save keeps the stored fight, so editing the setup never ends it; without `partySheets` it keeps the stored sheets. */
export type EncounterInput = Omit<Encounter, 'id' | 'createdAt' | 'updatedAt' | 'combat'> & { combat?: Combat | null }

/** The whole key cannot be read: not JSON, not the expected wrapper, or saved by a newer app version. Writes are refused so nothing is overwritten. */
export class EncounterStorageError extends Error {}

export interface EncounterReadResult {
	encounters: Encounter[]
	/** Entries skipped because they fail validation (D43); kept untouched on every write. */
	skipped: number
	/** Set when the whole key is unreadable. */
	error: string | null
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
		(value.libraryId === undefined || isString(value.libraryId))
	)
}

function isNpc(value: unknown): value is EncounterNpc {
	return isRecord(value) && isString(value.id) && value.id !== '' && isString(value.characterId) && value.characterId !== '' && isString(value.name) && (value.cr === null || isString(value.cr))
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
		(value.combat === null || isCombat(value.combat))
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

	private readRaw(): { entries: unknown[] } | { error: string } {
		if (!this.storage) return { error: 'Browser storage is not available.' }
		let raw: string | null
		try {
			raw = this.storage.getItem(ENCOUNTER_STORAGE_KEY)
		} catch {
			return { error: 'Browser storage is not available.' }
		}
		if (raw === null) return { entries: [] }
		let parsed: unknown
		try {
			parsed = JSON.parse(raw)
		} catch {
			return { error: 'The saved data is not valid JSON.' }
		}
		if (!isRecord(parsed) || !Array.isArray(parsed.encounters)) return { error: 'The saved data is not a list of encounters.' }
		if (parsed.schemaVersion === 1) return { entries: parsed.encounters.map((entry) => migrateV5(migrateV4(migrateV3(migrateV2(migrateV1(entry)))))) }
		if (parsed.schemaVersion === 2) return { entries: parsed.encounters.map((entry) => migrateV5(migrateV4(migrateV3(migrateV2(entry))))) }
		if (parsed.schemaVersion === 3) return { entries: parsed.encounters.map((entry) => migrateV5(migrateV4(migrateV3(entry)))) }
		if (parsed.schemaVersion === 4) return { entries: parsed.encounters.map((entry) => migrateV5(migrateV4(entry))) }
		if (parsed.schemaVersion === 5) return { entries: parsed.encounters.map(migrateV5) }
		if (parsed.schemaVersion !== ENCOUNTER_SCHEMA_VERSION) {
			return typeof parsed.schemaVersion === 'number' && parsed.schemaVersion > ENCOUNTER_SCHEMA_VERSION
				? { error: `Saved with schema version ${parsed.schemaVersion}; this app supports up to ${ENCOUNTER_SCHEMA_VERSION}.` }
				: { error: 'The saved data has an unknown schema version.' }
		}
		return { entries: parsed.encounters }
	}

	read(): EncounterReadResult {
		const raw = this.readRaw()
		if ('error' in raw) return { encounters: [], skipped: 0, error: raw.error }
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
				id: existing?.id ?? crypto.randomUUID(),
				createdAt: existing?.createdAt ?? stamp,
				updatedAt: stamp,
			}
			if (!isEncounter(saved)) throw new EncounterStorageError('The encounter could not be saved: it is not valid.')
			return existing ? encounters.map((encounter) => (encounter.id === existing.id ? saved! : encounter)) : [...encounters, saved]
		})
		return saved!
	}

	/** Saves only the fight; updatedAt stays, it records edits to the setup. */
	setCombat(id: string, combat: Combat | null): Encounter {
		let saved: Encounter | undefined
		this.rewrite((encounters) => {
			const existing = encounters.find((encounter) => encounter.id === id)
			if (!existing) throw new EncounterStorageError('The encounter could not be saved: it no longer exists.')
			saved = { ...existing, combat }
			if (!isEncounter(saved)) throw new EncounterStorageError('The encounter could not be saved: it is not valid.')
			return encounters.map((encounter) => (encounter.id === id ? saved! : encounter))
		})
		return saved!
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
