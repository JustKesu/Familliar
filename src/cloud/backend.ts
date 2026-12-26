import type { CloudItem } from './merge'

export interface CloudUser {
	uid: string
	email: string | null
}

export interface CloudChange {
	key: string
	/** null = the document itself is gone, which only an admin can do. */
	item: CloudItem | null
}

/** Everything the app needs from the online service; the only implementation that talks to Firebase is firebaseBackend.ts. */
export interface CloudBackend {
	onUser(listener: (user: CloudUser | null) => void): () => void
	signIn(): Promise<void>
	signOut(): Promise<void>
	/** The first call carries everything in the account, and only once the server itself has answered. */
	subscribe(uid: string, onChanges: (changes: CloudChange[]) => void, onError: (error: unknown) => void): () => void
	/** Writes only when the stored rev is still `replacesRev` (null = no document yet). */
	write(uid: string, key: string, item: CloudItem, replacesRev: string | null): Promise<'ok' | 'stale'>
}

export type CloudProblem = 'offline' | 'limit' | 'refused' | 'unknown'

export class CloudError extends Error {
	readonly problem: CloudProblem

	constructor(problem: CloudProblem, message: string) {
		super(message)
		this.problem = problem
	}
}
