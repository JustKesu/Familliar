import type { KeyValueStorage } from '../storage/characterStore'
import type { SyncMeta } from './merge'

export const SYNC_KEY = 'familliar:sync'

export interface StoredSync {
	/** The account this browser's data belongs to; kept after signing out, so signing back in is not a first sign-in. */
	uid: string
	items: SyncMeta
}

/** A lost or damaged record only costs a comparison from scratch, which never loses data (D472). */
export function loadSync(storage: KeyValueStorage): StoredSync | null {
	try {
		const parsed: unknown = JSON.parse(storage.getItem(SYNC_KEY) ?? 'null')
		const { uid, items } = (parsed ?? {}) as Partial<StoredSync>
		return typeof uid === 'string' && typeof items === 'object' && items !== null ? { uid, items } : null
	} catch {
		return null
	}
}

export function saveSync(storage: KeyValueStorage, sync: StoredSync): void {
	storage.setItem(SYNC_KEY, JSON.stringify(sync))
}
