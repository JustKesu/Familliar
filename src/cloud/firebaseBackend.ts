import { FirebaseError, initializeApp, type FirebaseOptions } from 'firebase/app'
import { connectAuthEmulator, getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithCredential, signInWithPopup, signOut } from 'firebase/auth'
import { collection, connectFirestoreEmulator, doc, getFirestore, onSnapshot, runTransaction } from 'firebase/firestore'
import { CloudError, type CloudBackend } from './backend'
import type { CloudItem } from './merge'

function toCloudError(error: unknown): CloudError {
	const code = error instanceof FirebaseError ? error.code.replace(/^.*\//, '') : ''
	const message = error instanceof Error ? error.message : String(error)
	if (code === 'unavailable' || code === 'deadline-exceeded' || code === 'network-request-failed') return new CloudError('offline', message)
	if (code === 'resource-exhausted') return new CloudError('limit', message)
	if (code === 'permission-denied' || code === 'unauthenticated') return new CloudError('refused', message)
	return new CloudError('unknown', message)
}

/** Closing the Google window is a decision, not a failure. */
const isCancelled = (error: unknown): boolean => error instanceof FirebaseError && (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request')

export interface EmulatorPorts {
	auth: number
	firestore: number
}

export function createFirebaseBackend(config: FirebaseOptions, emulator?: EmulatorPorts): CloudBackend & { signInForTest(email: string): Promise<void> } {
	const app = initializeApp(config, emulator ? crypto.randomUUID() : undefined)
	const auth = getAuth(app)
	const db = getFirestore(app)
	if (emulator) {
		connectAuthEmulator(auth, `http://127.0.0.1:${emulator.auth}`, { disableWarnings: true })
		connectFirestoreEmulator(db, '127.0.0.1', emulator.firestore)
	}
	const items = (uid: string) => collection(db, 'users', uid, 'items')

	return {
		onUser: (listener) => onAuthStateChanged(auth, (user) => listener(user ? { uid: user.uid, email: user.email } : null)),
		async signIn() {
			try {
				const provider = new GoogleAuthProvider()
				provider.setCustomParameters({ prompt: 'select_account' })
				await signInWithPopup(auth, provider)
			} catch (error) {
				if (!isCancelled(error)) throw toCloudError(error)
			}
		},
		async signInForTest(email) {
			await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true })))
		},
		signOut: () => signOut(auth),
		subscribe(uid, onChanges, onError) {
			let answered = false
			return onSnapshot(
				items(uid),
				{ includeMetadataChanges: true },
				(snapshot) => {
					// Offline, the first snapshot is empty and only looks like an empty account.
					if (!answered && snapshot.metadata.fromCache) return
					const changes = answered
						? snapshot.docChanges().map((change) => ({ key: change.doc.id, item: change.type === 'removed' ? null : (change.doc.data() as CloudItem) }))
						: snapshot.docs.map((entry) => ({ key: entry.id, item: entry.data() as CloudItem }))
					if (answered && changes.length === 0) return
					answered = true
					onChanges(changes)
				},
				(error) => onError(toCloudError(error)),
			)
		},
		async write(uid, key, item, replacesRev) {
			try {
				return await runTransaction(db, async (transaction) => {
					const ref = doc(items(uid), key)
					const stored = await transaction.get(ref)
					const rev = stored.exists() ? (stored.data() as CloudItem).rev : null
					if (rev !== replacesRev) return 'stale' as const
					transaction.set(ref, item)
					return 'ok' as const
				})
			} catch (error) {
				throw toCloudError(error)
			}
		},
	}
}
