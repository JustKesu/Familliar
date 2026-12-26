export type SyncKind = 'character' | 'encounter' | 'monster' | 'settings'

/** One saved thing as cloud sync sees it: `data` at the current schema, `raw` exactly as stored. */
export interface SyncItem {
	id: string
	data: unknown
	raw: unknown
}

export interface SyncRead {
	/** false = nothing was ever stored here, or the browser data was cleared; never a deletion of everything. */
	present: boolean
	items: SyncItem[]
	/** Ids whose stored entry this app cannot read; sync leaves them alone. */
	unreadable: string[]
}

export interface SyncWrite {
	put: { id: string; data: unknown }[]
	remove: string[]
}

export const STORED_EVENT = 'familliar:stored'
export const CLOUD_APPLIED_EVENT = 'familliar:cloud-applied'

/** Every store calls this after a successful write, so sync notices without polling. */
export function notifyStored(): void {
	globalThis.dispatchEvent?.(new Event(STORED_EVENT))
}

const idOf = (entry: unknown): string | null => {
	const id = typeof entry === 'object' && entry !== null && 'id' in entry ? entry.id : null
	return typeof id === 'string' && id !== '' ? id : null
}

/** Replaces or appends by id and keeps every entry the change does not name, readable or not. */
export function applyToEntries(entries: unknown[], { put, remove }: SyncWrite): unknown[] {
	const pending = new Map(put.map((entry) => [entry.id, entry.data]))
	const next: unknown[] = []
	for (const entry of entries) {
		const id = idOf(entry)
		if (id !== null && remove.includes(id)) continue
		if (id !== null && pending.has(id)) {
			next.push(pending.get(id))
			pending.delete(id)
		} else next.push(entry)
	}
	return [...next, ...pending.values()]
}

export function syncReadOf(entries: unknown[], readable: (entry: unknown, index: number) => unknown): SyncRead {
	const items: SyncItem[] = []
	const unreadable: string[] = []
	entries.forEach((raw, index) => {
		const id = idOf(raw)
		if (id === null) return
		const data = readable(raw, index)
		if (data === null) unreadable.push(id)
		else items.push({ id, data, raw })
	})
	return { present: true, items, unreadable }
}
