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
	hash: string
	rev: string
}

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
			base = pending.hash === null ? undefined : { hash: pending.hash, rev: pending.rev }
			pending = undefined
		}
		if (local.absentKinds.has(kind)) base = undefined
		if (mine && base && mine.rawHash === base.hash) base = { ...base, hash: mine.hash }

		const seen = mine && mine.hash !== base?.hash ? (known.seen?.hash === mine.hash ? known.seen : { hash: mine.hash, at: now }) : undefined
		const remember = (next: ItemMeta): void => {
			if (next.base || next.pending || next.seen) result.meta[key] = next
		}
		const upload = (item: LocalItem | null): void => {
			remember({ base, pending, seen })
			result.uploads.push({ key, kind, id, item, changedAt: seen?.at ?? now, replaces: theirs ?? null })
		}

		// Never uploaded, or the account was emptied: the account has nothing to lose here.
		if (!theirs) {
			if (mine) upload(mine)
			continue
		}

		const localChanged = mine ? mine.hash !== base?.hash : base !== undefined
		const cloudChanged = theirs.rev !== base?.rev

		if (!cloudChanged) {
			if (localChanged) upload(mine ?? null)
			else remember({ base, pending })
			continue
		}
		if (!remote) {
			if (!mine) continue
			if (localChanged) upload(mine)
			else if (isHeld(key)) remember({ base, pending, seen })
			else result.remove.push({ kind, id })
			continue
		}
		const agreed: Synced = { hash: remote.hash, rev: theirs.rev }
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
		if (mine && localChanged && kind !== 'settings') result.put.push(copyOf(kind, localWins ? remote.data : mine.data, newId()))
		if (localWins) remember({ base: agreed, seen })
		else {
			result.put.push({ kind, id, data: remote.data })
			remember({ base: agreed })
		}
	}
	return result
}

function copyOf(kind: SyncKind, data: unknown, id: string): { kind: SyncKind; id: string; data: unknown } {
	return { kind, id, data: asCopy(data, id) }
}

export function localItem(kind: SyncKind, { id, data, raw }: { id: string; data: unknown; raw: unknown }): LocalItem {
	const hash = contentHash(data)
	return { kind, id, data, hash, rawHash: raw === data ? hash : contentHash(raw) }
}
