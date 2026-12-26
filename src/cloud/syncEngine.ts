import type { KeyValueStorage } from '../storage/characterStore'
import { CLOUD_APPLIED_EVENT, STORED_EVENT, type SyncKind } from '../storage/syncItems'
import { CloudError, type CloudBackend, type CloudChange, type CloudProblem } from './backend'
import { contentHash } from './contentHash'
import { LOCAL_KINDS } from './localItems'
import { itemKey, localItem, mergeItems, noticeEdits, type CloudItem, type LocalState, type MergeResult, type SyncMeta, type Upload } from './merge'
import { loadSync, saveSync } from './syncMeta'

export type SyncStatus =
	| { state: 'saving' }
	| { state: 'saved' }
	/** The account holds something a newer version of the app wrote. */
	| { state: 'outdated' }
	/** `storage-full`: this browser has no room for what the account holds. */
	| { state: 'failed'; problem: CloudProblem | 'storage-full' | 'too-big' }

const EDIT_DELAY_MS = 1500
const RETRY_DELAY_MS = 30_000
/** The SDK waits for a lost connection without an error, so silence this long counts as offline. */
const ANSWER_TIMEOUT_MS = 15_000
/** Firestore refuses a document over 1 MiB; the rest of the document needs a little room. */
const MAX_ITEM_BYTES = 1_000_000
const KINDS = Object.keys(LOCAL_KINDS) as SyncKind[]

class LocalWriteError extends Error {}

const offline = (): CloudError => new CloudError('offline', 'No answer from the server.')
const isOffline = (): boolean => globalThis.navigator?.onLine === false

function answered<T>(promise: Promise<T>): Promise<T> {
	let timer: ReturnType<typeof setTimeout>
	const silence = new Promise<never>((_resolve, reject) => {
		timer = setTimeout(() => reject(offline()), ANSWER_TIMEOUT_MS)
	})
	return Promise.race([promise, silence]).finally(() => clearTimeout(timer))
}

function readLocal(): LocalState {
	const state: LocalState = { items: new Map(), absentKinds: new Set(), unreadableKeys: new Set(), unreadableKinds: new Set() }
	for (const kind of KINDS) {
		try {
			const read = LOCAL_KINDS[kind].read()
			if (!read.present) state.absentKinds.add(kind)
			for (const item of read.items) state.items.set(itemKey(kind, item.id), localItem(kind, item))
			for (const id of read.unreadable) state.unreadableKeys.add(itemKey(kind, id))
		} catch {
			state.unreadableKinds.add(kind)
		}
	}
	return state
}

/** Keeps this browser and one account in step for as long as it runs. localStorage stays the app's only source of data. */
export class SyncEngine {
	private readonly cloud = new Map<string, CloudItem>()
	private readonly readCache = new Map<string, { data: unknown; hash: string } | null>()
	private loaded = false
	private stopped = false
	private running = false
	private again = false
	private timer: ReturnType<typeof setTimeout> | undefined
	private retryTimer: ReturnType<typeof setTimeout> | undefined
	private firstAnswerTimer: ReturnType<typeof setTimeout> | undefined
	private subscribed = false
	private unsubscribe: (() => void) | undefined
	private readonly backend: CloudBackend
	private readonly uid: string
	private readonly storage: KeyValueStorage
	private readonly isHeld: (key: string) => boolean
	private readonly onStatus: (status: SyncStatus) => void

	constructor(options: { backend: CloudBackend; uid: string; storage: KeyValueStorage; isHeld: (key: string) => boolean; onStatus: (status: SyncStatus) => void }) {
		this.backend = options.backend
		this.uid = options.uid
		this.storage = options.storage
		this.isHeld = options.isHeld
		this.onStatus = options.onStatus
	}

	start(): void {
		globalThis.addEventListener?.(STORED_EVENT, this.onEdit)
		globalThis.addEventListener?.('storage', this.onEdit)
		globalThis.addEventListener?.('online', this.syncNow)
		globalThis.addEventListener?.('offline', this.onOffline)
		globalThis.document?.addEventListener('visibilitychange', this.syncNow)
		this.onStatus({ state: 'saving' })
		if (isOffline()) this.onOffline()
		else this.firstAnswerTimer = setTimeout(this.onOffline, ANSWER_TIMEOUT_MS)
		this.subscribe()
	}

	stop(): void {
		this.stopped = true
		clearTimeout(this.timer)
		clearTimeout(this.retryTimer)
		clearTimeout(this.firstAnswerTimer)
		this.unsubscribe?.()
		globalThis.removeEventListener?.(STORED_EVENT, this.onEdit)
		globalThis.removeEventListener?.('storage', this.onEdit)
		globalThis.removeEventListener?.('online', this.syncNow)
		globalThis.removeEventListener?.('offline', this.onOffline)
		globalThis.document?.removeEventListener('visibilitychange', this.syncNow)
	}

	private subscribe(): void {
		this.subscribed = true
		this.unsubscribe = this.backend.subscribe(
			this.uid,
			(changes) => {
				this.receive(changes)
				this.loaded = true
				clearTimeout(this.firstAnswerTimer)
				this.syncNow()
			},
			(error) => {
				this.subscribed = false
				this.fail(error)
			},
		)
	}

	private receive(changes: CloudChange[]): void {
		for (const { key, item } of changes) {
			if (item === null) this.cloud.delete(key)
			// A snapshot can arrive after our own newer write is already recorded.
			else if (item.version >= (this.cloud.get(key)?.version ?? 0)) this.cloud.set(key, item)
		}
	}

	/** Status only: the subscription reconnects by itself and its next answer starts a sync. */
	private readonly onOffline = (): void => this.onStatus({ state: 'failed', problem: 'offline' })

	private readonly onEdit = (): void => {
		if (this.stopped) return
		this.again = true
		clearTimeout(this.timer)
		this.timer = setTimeout(this.syncNow, EDIT_DELAY_MS)
	}

	/** Also called when an editor that held an item closes. */
	readonly syncNow = (): void => {
		if (this.stopped) return
		clearTimeout(this.timer)
		if (!this.subscribed) this.subscribe()
		void this.run()
	}

	private async run(): Promise<void> {
		this.again = true
		if (!this.loaded) return this.noticeBeforeAnswer()
		if (this.running) return
		this.running = true
		clearTimeout(this.retryTimer)
		try {
			let outdated = false
			while (this.again && !this.stopped) {
				this.again = false
				outdated = await this.pass()
			}
			if (!this.stopped) this.onStatus(isOffline() ? { state: 'failed', problem: 'offline' } : { state: outdated ? 'outdated' : 'saved' })
		} catch (error) {
			this.again = false
			this.fail(error)
		} finally {
			this.running = false
		}
	}

	private noticeBeforeAnswer(): void {
		const meta = this.loadMeta()
		if (Object.keys(meta).length === 0) return
		try {
			this.saveMeta(noticeEdits(readLocal(), meta, Date.now()))
		} catch {
			// A full browser: the first real pass reports it.
		}
	}

	private async pass(): Promise<boolean> {
		const merged = mergeItems({
			local: readLocal(),
			cloud: this.cloud,
			meta: this.loadMeta(),
			readCloud: (item) => this.readCloud(item),
			isHeld: this.isHeld,
			now: Date.now(),
			newId: () => crypto.randomUUID(),
		})
		this.applyLocally(merged)
		if (merged.put.length > 0 || merged.remove.length > 0) {
			// What changed here decides what goes up, so look again before uploading.
			globalThis.dispatchEvent?.(new Event(CLOUD_APPLIED_EVENT))
			this.again = true
			return merged.outdated
		}
		if (merged.uploads.length > 0) {
			if (isOffline()) throw offline()
			this.onStatus({ state: 'saving' })
		}
		let tooBig = false
		for (const upload of merged.uploads) {
			if (this.stopped) return merged.outdated
			if (!(await this.upload(upload))) tooBig = true
		}
		// Reported last, so one oversized item never stops the others.
		if (tooBig) throw new TooBigError()
		return merged.outdated
	}

	private loadMeta(): SyncMeta {
		const stored = loadSync(this.storage)
		return stored?.uid === this.uid ? stored.items : {}
	}

	private saveMeta(items: SyncMeta): void {
		try {
			saveSync(this.storage, { uid: this.uid, items })
		} catch {
			throw new LocalWriteError()
		}
	}

	private applyLocally({ put, remove, meta }: MergeResult): void {
		// Data before the record of it: a crash in between only repeats a comparison.
		for (const kind of KINDS) {
			const change = { put: put.filter((item) => item.kind === kind), remove: remove.filter((item) => item.kind === kind).map((item) => item.id) }
			if (change.put.length === 0 && change.remove.length === 0) continue
			try {
				LOCAL_KINDS[kind].write(change)
			} catch {
				throw new LocalWriteError()
			}
		}
		this.saveMeta(meta)
	}

	private readCloud(item: CloudItem): { data: unknown; hash: string } | 'newer' | null {
		const kind = LOCAL_KINDS[item.kind]
		if (!kind || item.schema > kind.schema) return 'newer'
		const cached = this.readCache.get(item.rev)
		if (cached !== undefined) return cached
		let read: { data: unknown; hash: string } | null = null
		try {
			const data = kind.migrate(JSON.parse(item.data), item.schema)
			if (data !== null) read = { data, hash: contentHash(data) }
		} catch {
			// Damaged in the account: left alone there and here.
		}
		this.readCache.set(item.rev, read)
		return read
	}

	/** false = the item is over the size limit and was not sent. */
	private async upload({ key, kind, id, item, changedAt, replaces }: Upload): Promise<boolean> {
		const data = item ? JSON.stringify(item.data) : ''
		if (new TextEncoder().encode(data).length > MAX_ITEM_BYTES) return false
		const rev = crypto.randomUUID()
		const hash = item?.hash ?? null
		// Recorded before sending, so an answer lost on the way is still recognised as our own write.
		const before = this.loadMeta()
		this.saveMeta({ ...before, [key]: { ...before[key], pending: { hash, rev } } })
		const sent: CloudItem = { kind, id, schema: LOCAL_KINDS[kind].schema, rev, version: (replaces?.version ?? 0) + 1, changedAt, deleted: item === null, data }
		// 'stale': another device was faster, and its version is on the way in a snapshot.
		if ((await answered(this.backend.write(this.uid, key, sent, replaces?.rev ?? null))) === 'stale') return true
		// Signed out meanwhile: the record may belong to another account by now, and `pending` still recognises this upload.
		if (this.stopped) return true
		this.receive([{ key, item: sent }])
		const { [key]: known, ...others } = this.loadMeta()
		const seen = known?.seen?.hash === hash ? undefined : known?.seen
		this.saveMeta({ ...others, [key]: { base: { hash, rev, version: sent.version, changedAt }, ...(seen ? { seen } : {}) } })
		return true
	}

	private fail(error: unknown): void {
		if (this.stopped) return
		const problem = error instanceof LocalWriteError ? 'storage-full' : error instanceof TooBigError ? 'too-big' : error instanceof CloudError ? error.problem : 'unknown'
		this.onStatus({ state: 'failed', problem })
		clearTimeout(this.retryTimer)
		this.retryTimer = setTimeout(this.syncNow, RETRY_DELAY_MS)
	}
}

class TooBigError extends Error {}
