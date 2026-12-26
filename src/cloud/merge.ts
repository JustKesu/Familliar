import type { SyncKind } from '../storage/syncItems'
import { contentHash } from './contentHash'

/** One document in the account. A deletion stays as a marker, so other devices learn about it. */
export interface CloudItem {
	kind: SyncKind
	id: string
	schema: number
	/** Random per write; the next write must name the one it replaces. */
	rev: string
	/** Grows by one per write, so a late snapshot never replaces a newer one. */
	version: number
	changedAt: number
	deleted: boolean
	/** The item as JSON text; empty for a deletion. Text, because Firestore refuses nested arrays. */
	data: string
}

export interface Synced {
	/** null = both sides agreed the item is deleted. */
	hash: string | null
	rev: string
	version: number
	changedAt: number
}

const syncedWith = ({ rev, version, changedAt }: CloudItem, hash: string | null): Synced => ({ hash, rev, version, changedAt })

/** What this browser remembers per item, stored beside the data. */
export interface ItemMeta {
	/** The content both sides last agreed on. */
	base?: Synced
	/** An upload that was started; a cloud copy with this rev is ours. A null hash is a deletion. */
	pending?: { hash: string | null; rev: string }
	/** When the current local content was first noticed. */
	seen?: { hash: string; at: number }
}

export type SyncMeta = Record<string, ItemMeta>

export interface LocalItem {
	kind: SyncKind
	id: string
	data: unknown
	hash: string
	/** Differs from `hash` only while the entry waits for a schema migration. */
	rawHash: string
}

export interface LocalState {
	items: Map<string, LocalItem>
	/** Kinds never stored here: a missing item of theirs was not deleted by anyone. */
	absentKinds: Set<SyncKind>
	/** Items and kinds this app cannot read; sync leaves them alone in both directions. */
	unreadableKeys: Set<string>
	unreadableKinds: Set<SyncKind>
}

export interface Upload {
	key: string
	kind: SyncKind
	id: string
	/** null = delete. */
	item: LocalItem | null
	changedAt: number
	replaces: CloudItem | null
}

export interface MergeInput {
	local: LocalState
	cloud: ReadonlyMap<string, CloudItem>
	meta: SyncMeta
	/** The cloud item at this app's schema; 'newer' = written by a newer app, null = damaged. */
	readCloud: (item: CloudItem) => { data: unknown; hash: string } | 'newer' | null
	/** An open editor that would write its old copy back over an incoming change. */
	isHeld: (key: string) => boolean
	now: number
	newId: () => string
}

export interface MergeResult {
	put: { kind: SyncKind; id: string; data: unknown }[]
	remove: { kind: SyncKind; id: string }[]
	uploads: Upload[]
	meta: SyncMeta
	/** Something in the account needs a newer version of the app. */
	outdated: boolean
}

export const itemKey = (kind: SyncKind, id: string): string => `${kind}_${encodeURIComponent(id)}`

const COPY_SUFFIX = ' (older copy)'

/** When the present local content was first noticed; undefined while it is what both sides agreed on. */
function seenOf(mine: LocalItem | undefined, base: Synced | undefined, known: ItemMeta, now: number): ItemMeta['seen'] {
	if (!mine || mine.hash === base?.hash) return undefined
	return known.seen?.hash === mine.hash ? known.seen : { hash: mine.hash, at: now }
}

/** Dates edits made before the account answered; dated only by the answer, an old edit would pass for the newest one. */
export function noticeEdits(local: LocalState, meta: SyncMeta, now: number): SyncMeta {
	const next = { ...meta }
	for (const [key, mine] of local.items) {
		const known = meta[key]
		if (!known?.base || mine.rawHash === known.base.hash) continue
		const seen = seenOf(mine, known.base, known, now)
		if (seen) next[key] = { ...known, seen }
	}
	return next
}

function asCopy(data: unknown, id: string): unknown {
	const { name, ...rest } = data as { name: string }
	return { ...rest, id, name: name.endsWith(COPY_SUFFIX) ? name : `${name}${COPY_SUFFIX}` }
}

/**
 * Three-way merge of this browser, the account and what they last agreed on
 * (D472). A change on one side travels to the other. When both changed, the
 * newer version keeps the id and the older one stays as a copy; an edit always
 * beats a deletion. Pure: the engine carries the result out.
 */
export function mergeItems({ local, cloud, meta, readCloud, isHeld, now, newId }: MergeInput): MergeResult {
	const result: MergeResult = { put: [], remove: [], uploads: [], meta: {}, outdated: false }
	const identities = new Map<string, { kind: SyncKind; id: string }>()
	for (const [key, item] of cloud) identities.set(key, item)
	for (const [key, item] of local.items) identities.set(key, item)

	for (const [key, { kind, id }] of identities) {
		const known = meta[key] ?? {}
		const mine = local.items.get(key)
		const theirs = cloud.get(key)
		if (local.unreadableKeys.has(key) || local.unreadableKinds.has(kind)) {
			result.meta[key] = known
			continue
		}
		const remote = theirs && !theirs.deleted ? readCloud(theirs) : undefined
		if (remote === 'newer' || remote === null) {
			if (remote === 'newer') result.outdated = true
			result.meta[key] = known
			continue
		}

		let { base, pending } = known
		if (theirs && pending && theirs.rev === pending.rev) {
			base = syncedWith(theirs, pending.hash)
			pending = undefined
		}
		if (local.absentKinds.has(kind)) base = undefined
		if (mine && base && mine.rawHash === base.hash) base = { ...base, hash: mine.hash }

		const seen = seenOf(mine, base, known, now)
		const remember = (next: ItemMeta): void => {
			if (next.base || next.pending || next.seen) result.meta[key] = next
		}
		const upload = (item: LocalItem | null): void => {
			remember({ base, pending, seen })
			result.uploads.push({ key, kind, id, item, changedAt: seen?.at ?? now, replaces: theirs ?? null })
		}

		// Another tab synced past what this one has heard of. The date tells that from an account emptied and started again.
		if (theirs && known.base && theirs.version < known.base.version && theirs.changedAt <= known.base.changedAt) {
			remember({ base: known.base, pending, seen })
			continue
		}

		// Never uploaded, or the account was emptied: the account has nothing to lose here.
		if (!theirs) {
			if (mine) upload(mine)
			continue
		}

		const localChanged = (mine?.hash ?? null) !== (base?.hash ?? null)
		const cloudChanged = theirs.rev !== base?.rev

		if (!cloudChanged) {
			if (localChanged) upload(mine ?? null)
			else remember({ base, pending })
			continue
		}
		if (!remote) {
			if (mine && localChanged) upload(mine)
			else if (mine && isHeld(key)) remember({ base, pending, seen })
			else {
				if (mine) result.remove.push({ kind, id })
				remember({ base: syncedWith(theirs, null) })
			}
			continue
		}
		const agreed = syncedWith(theirs, remote.hash)
		if (mine?.hash === remote.hash) {
			remember({ base: agreed })
			continue
		}
		if (isHeld(key)) {
			remember({ base, pending, seen })
			continue
		}
		// Settings have no copies; without a common base the account's are the ones the user chose to share.
		const localWins = mine !== undefined && localChanged && (seen?.at ?? now) > theirs.changedAt && !(kind === 'settings' && !base)
		if (mine && localChanged && kind !== 'settings') {
			const older = localWins ? remote : mine
			// The same conflict always gives the same id: when saving the result fails, the retry must not add another copy.
			const copyId = `copy-${contentHash([id, older.hash])}`
			const copy = { kind, id: copyId, data: asCopy(older.data, copyId) }
			const present = local.items.get(itemKey(kind, copyId))
			if (!present) result.put.push(copy)
			else if (present.hash !== contentHash(copy.data)) {
				const otherId = newId()
				result.put.push({ kind, id: otherId, data: asCopy(older.data, otherId) })
			}
		}
		if (localWins) remember({ base: agreed, seen })
		else {
			result.put.push({ kind, id, data: remote.data })
			remember({ base: agreed })
		}
	}
	return result
}

export function localItem(kind: SyncKind, { id, data, raw }: { id: string; data: unknown; raw: unknown }): LocalItem {
	const hash = contentHash(data)
	return { kind, id, data, hash, rawHash: raw === data ? hash : contentHash(raw) }
}
