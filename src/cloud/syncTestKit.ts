import type { CloudBackend, CloudChange, CloudUser } from './backend'
import type { CloudItem } from './merge'

/** An account kept in memory, with the same promises as firebaseBackend.ts. Tests only. */
export class MemoryBackend implements CloudBackend {
	readonly items = new Map<string, CloudItem>()
	/** Set to make every write fail. */
	failure: Error | null = null
	/** Runs before a write is decided, to slip in a change from another device. */
	beforeWrite: (() => void) | null = null
	/** Set to answer a successful write with this error, as when the reply is lost on the way. */
	lostReply: Error | null = null
	writes = 0
	user: CloudUser | null = null
	private readonly changeListeners = new Set<(changes: CloudChange[]) => void>()
	private readonly userListeners = new Set<(user: CloudUser | null) => void>()

	onUser(listener: (user: CloudUser | null) => void): () => void {
		this.userListeners.add(listener)
		listener(this.user)
		return () => this.userListeners.delete(listener)
	}

	setUser(user: CloudUser | null): void {
		this.user = user
		for (const listener of this.userListeners) listener(user)
	}

	async signIn(): Promise<void> {
		this.setUser({ uid: 'u1', email: 'dm@example.com' })
	}

	async signOut(): Promise<void> {
		this.setUser(null)
	}

	subscribe(_uid: string, onChanges: (changes: CloudChange[]) => void): () => void {
		this.changeListeners.add(onChanges)
		onChanges([...this.items].map(([key, item]) => ({ key, item })))
		return () => this.changeListeners.delete(onChanges)
	}

	async write(_uid: string, key: string, item: CloudItem, replacesRev: string | null): Promise<'ok' | 'stale'> {
		if (this.failure) throw this.failure
		this.beforeWrite?.()
		if ((this.items.get(key)?.rev ?? null) !== replacesRev) return 'stale'
		this.items.set(key, item)
		this.writes++
		for (const listener of this.changeListeners) listener([{ key, item }])
		if (this.lostReply) throw this.lostReply
		return 'ok'
	}
}
