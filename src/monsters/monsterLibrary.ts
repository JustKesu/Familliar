import { useEffect, useState } from 'react'
import { useStoredElsewhere } from '../storage/useStoredElsewhere'
import type { KeyValueStorage } from '../storage/characterStore'
import { applyToEntries, notifyStored, syncReadOf, type SyncRead, type SyncWrite } from '../storage/syncItems'

export const MONSTER_LIBRARY_KEY = 'familliar:monsters'
export const MONSTER_LIBRARY_SCHEMA_VERSION = 1
const CHANGED_EVENT = 'familliar:monsters-changed'

/** D446: a recipe, never a copy; the stat block is always scaleMonster(base, cr) under `name`. */
export interface MonsterLibraryEntry {
	id: string
	name: string
	base: { name: string; source: string }
	cr: string
	createdAt: string
}

export type MonsterLibraryInput = Pick<MonsterLibraryEntry, 'name' | 'base' | 'cr'>

export class MonsterLibraryError extends Error {}

export interface MonsterLibraryReadResult {
	entries: MonsterLibraryEntry[]
	/** Entries skipped because they fail validation; kept untouched on every write. */
	skipped: number
	error: string | null
}

const isString = (value: unknown): value is string => typeof value === 'string'
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

export function isMonsterLibraryEntry(value: unknown): value is MonsterLibraryEntry {
	return (
		isRecord(value) &&
		isString(value.id) &&
		value.id !== '' &&
		isString(value.name) &&
		value.name.trim() !== '' &&
		isRecord(value.base) &&
		isString(value.base.name) &&
		isString(value.base.source) &&
		isString(value.cr) &&
		value.cr !== '' &&
		isString(value.createdAt)
	)
}

function browserStorage(): KeyValueStorage | null {
	try {
		return globalThis.localStorage ?? null
	} catch {
		return null
	}
}

/** Reads the wrapper shared by storage and the export file; `source` names it in errors. */
function parseLibrary(raw: string, source: string): { entries: unknown[] } | { error: string } {
	let parsed: unknown
	try {
		parsed = JSON.parse(raw)
	} catch {
		return { error: `${source} is not valid JSON.` }
	}
	if (!isRecord(parsed) || !Array.isArray(parsed.monsters)) return { error: `${source} is not a list of monsters.` }
	if (parsed.schemaVersion !== MONSTER_LIBRARY_SCHEMA_VERSION) {
		return typeof parsed.schemaVersion === 'number' && parsed.schemaVersion > MONSTER_LIBRARY_SCHEMA_VERSION
			? { error: `${source} has schema version ${parsed.schemaVersion}; this app supports up to ${MONSTER_LIBRARY_SCHEMA_VERSION}.` }
			: { error: `${source} has an unknown schema version.` }
	}
	return { entries: parsed.monsters }
}

const sameRecipe = (a: MonsterLibraryInput, b: MonsterLibraryInput): boolean => a.name === b.name && a.cr === b.cr && a.base.name === b.base.name && a.base.source === b.base.source

export class MonsterLibraryStore {
	private readonly storage: KeyValueStorage | null

	constructor(storage?: KeyValueStorage) {
		this.storage = storage ?? browserStorage()
	}

	private readRaw(): { entries: unknown[] } | { error: string } {
		if (!this.storage) return { error: 'Browser storage is not available.' }
		let raw: string | null
		try {
			raw = this.storage.getItem(MONSTER_LIBRARY_KEY)
		} catch {
			return { error: 'Browser storage is not available.' }
		}
		return raw === null ? { entries: [] } : parseLibrary(raw, 'The saved monster library')
	}

	read(): MonsterLibraryReadResult {
		const raw = this.readRaw()
		if ('error' in raw) return { entries: [], skipped: 0, error: raw.error }
		const entries = raw.entries.filter(isMonsterLibraryEntry)
		return { entries, skipped: raw.entries.length - entries.length, error: null }
	}

	list(): MonsterLibraryEntry[] {
		return this.read().entries
	}

	private rewrite(change: (entries: MonsterLibraryEntry[]) => MonsterLibraryEntry[]): void {
		const raw = this.readRaw()
		if ('error' in raw) throw new MonsterLibraryError(`Saved monsters could not be read, so nothing was saved: ${raw.error}`)
		const kept = raw.entries.filter((entry) => !isMonsterLibraryEntry(entry))
		const next = change(raw.entries.filter(isMonsterLibraryEntry))
		if (!next.every(isMonsterLibraryEntry)) throw new MonsterLibraryError('The monster could not be saved: it is not valid.')
		try {
			this.storage!.setItem(MONSTER_LIBRARY_KEY, JSON.stringify({ schemaVersion: MONSTER_LIBRARY_SCHEMA_VERSION, monsters: [...next, ...kept] }))
		} catch {
			throw new MonsterLibraryError('The monster could not be saved: browser storage is full or not available.')
		}
		globalThis.dispatchEvent?.(new Event(CHANGED_EVENT))
		notifyStored()
	}

	/** Cloud sync (D472). */
	readForSync(): SyncRead {
		const raw = this.readRaw()
		if ('error' in raw) throw new MonsterLibraryError(raw.error)
		if (raw.entries.length === 0 && this.storage?.getItem(MONSTER_LIBRARY_KEY) == null) return { present: false, items: [], unreadable: [] }
		return syncReadOf(raw.entries, (entry) => (isMonsterLibraryEntry(entry) ? entry : null))
	}

	applySync(change: SyncWrite): void {
		const raw = this.readRaw()
		if ('error' in raw) throw new MonsterLibraryError(raw.error)
		try {
			this.storage!.setItem(MONSTER_LIBRARY_KEY, JSON.stringify({ schemaVersion: MONSTER_LIBRARY_SCHEMA_VERSION, monsters: applyToEntries(raw.entries, change) }))
		} catch {
			throw new MonsterLibraryError('The monster could not be saved: browser storage is full or not available.')
		}
		globalThis.dispatchEvent?.(new Event(CHANGED_EVENT))
		notifyStored()
	}

	add(input: MonsterLibraryInput, now: Date = new Date()): MonsterLibraryEntry {
		const entry: MonsterLibraryEntry = { id: crypto.randomUUID(), name: input.name.trim(), base: { name: input.base.name, source: input.base.source }, cr: input.cr, createdAt: now.toISOString() }
		this.rewrite((entries) => [...entries, entry])
		return entry
	}

	rename(id: string, name: string): void {
		this.rewrite((entries) => entries.map((entry) => (entry.id === id ? { ...entry, name: name.trim() } : entry)))
	}

	delete(id: string): void {
		this.rewrite((entries) => entries.filter((entry) => entry.id !== id))
	}

	/** The export file is the stored wrapper with the valid entries only. */
	exportJson(): string {
		return JSON.stringify({ schemaVersion: MONSTER_LIBRARY_SCHEMA_VERSION, monsters: this.list() }, null, 2)
	}

	/** Adds the file's entries; an invalid entry, a known id or an identical recipe is skipped. Imported ids are kept so encounters still point at them. */
	importJson(text: string): { added: number; skipped: number } {
		const parsed = parseLibrary(text, 'The file')
		if ('error' in parsed) throw new MonsterLibraryError(parsed.error)
		let added = 0
		this.rewrite((entries) => {
			const next = [...entries]
			for (const candidate of parsed.entries) {
				if (!isMonsterLibraryEntry(candidate) || next.some((entry) => entry.id === candidate.id || sameRecipe(entry, candidate))) continue
				next.push({ id: candidate.id, name: candidate.name.trim(), base: { name: candidate.base.name, source: candidate.base.source }, cr: candidate.cr, createdAt: candidate.createdAt })
				added++
			}
			return next
		})
		return { added, skipped: parsed.entries.length - added }
	}
}

/** The library as stored, re-read whenever any MonsterLibraryStore writes, in this tab or another. */
export function useMonsterLibrary(): MonsterLibraryReadResult {
	const [result, setResult] = useState(() => new MonsterLibraryStore().read())
	useStoredElsewhere(MONSTER_LIBRARY_KEY, () => setResult(new MonsterLibraryStore().read()))
	useEffect(() => {
		const reread = () => setResult(new MonsterLibraryStore().read())
		globalThis.addEventListener(CHANGED_EVENT, reread)
		return () => globalThis.removeEventListener(CHANGED_EVENT, reread)
	}, [])
	return result
}
