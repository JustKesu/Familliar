import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ConfirmDialog } from '../app/ConfirmDialog'
import type { Route } from '../navigation/route'
import type { CloudBackend, CloudUser } from './backend'
import { firebaseConfig } from './firebaseConfig'
import { isHeldBy } from './heldItems'
import { SyncEngine, type SyncStatus } from './syncEngine'
import { loadSync, saveSync } from './syncMeta'

/** Null while there is no Firebase project: then nothing of this renders and the SDK is never downloaded. */
const defaultBackend: (() => Promise<CloudBackend>) | null = firebaseConfig && (() => import('./firebaseBackend').then((module) => module.createFirebaseBackend(firebaseConfig!)))

function statusLabel(status: SyncStatus): string {
	if (status.state === 'saving') return 'Saving…'
	if (status.state === 'saved') return 'Saved online'
	return status.state === 'failed' && status.problem === 'offline' ? 'Offline' : 'Not saved online'
}

type Icon = 'signed-out' | 'saving' | 'saved' | 'problem'

const MARKS: Record<Icon, string> = { 'signed-out': 'M12 18v-7m-3 3 3-3 3 3', saving: 'M8.5 14h.01M12 14h.01M15.5 14h.01', saved: 'm9 14 2.2 2.2L15.5 12', problem: 'M12 10v4m0 2.6v.01' }

/** The phone header has no room for the words, so there the button is this cloud and the words are its label. */
function AccountButton({ icon, label, email, onClick }: { icon: Icon; label: string; email?: string | null; onClick: () => void }): ReactNode {
	return (
		<button type="button" className={`tabs__button tabs__theme cloud-account cloud-account--${icon}`} aria-label={label} title={email ?? undefined} onClick={onClick}>
			<svg className="cloud-account__icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
				<path d="M7 20a5 5 0 0 1-.6-9.96A6 6 0 0 1 18 9.6 5.2 5.2 0 0 1 17.5 20Z" />
				<path d={MARKS[icon]} />
			</svg>
			<span className="cloud-account__label">{label}</span>
		</button>
	)
}

function statusText(status: SyncStatus): string {
	if (status.state === 'saving') return 'Saving your changes to your account.'
	if (status.state === 'saved') return 'Everything is saved to your account.'
	if (status.state === 'outdated') return 'Your account was changed by a newer version of the app. Reload the page to get the newest version.'
	switch (status.problem) {
		case 'offline':
			return 'No connection. Your changes are saved in this browser and will go online when you are connected again.'
		case 'limit':
			return 'The free limit for online saving is used up for now. Your changes are saved in this browser and will go online later.'
		case 'storage-full':
			return 'This browser has no room left, so changes from your account could not be saved here.'
		case 'too-big':
			return 'One of your characters or encounters is too big to save online. The rest is saved.'
		default:
			return 'Online saving is not working right now. Your changes are saved in this browser and the app will try again.'
	}
}

export function CloudAccount({ route, loadBackend = defaultBackend }: { route: Route; loadBackend?: (() => Promise<CloudBackend>) | null }): ReactNode {
	if (!loadBackend) return null
	return <Account route={route} loadBackend={loadBackend} />
}

function Account({ route, loadBackend }: { route: Route; loadBackend: () => Promise<CloudBackend> }): ReactNode {
	const [backend, setBackend] = useState<CloudBackend | null>(null)
	/** undefined = not known yet, so a signed-in user never sees "Sign in" flash. */
	const [user, setUser] = useState<CloudUser | null | undefined>(undefined)
	const [status, setStatus] = useState<SyncStatus>({ state: 'saving' })
	const [open, setOpen] = useState(false)
	const [signInFailed, setSignInFailed] = useState(false)
	/** The account the user agreed to merge another account's data into. */
	const [adoptedBy, setAdoptedBy] = useState<string | null>(null)
	const engine = useRef<SyncEngine | null>(null)
	const routeRef = useRef(route)

	useEffect(() => {
		let unsubscribe: (() => void) | undefined
		let cancelled = false
		loadBackend()
			.then((loaded) => {
				if (cancelled) return
				setBackend(loaded)
				unsubscribe = loaded.onUser(setUser)
			})
			// Offline without a cached SDK: the app works as if signed out until the next load.
			.catch(() => {})
		return () => {
			cancelled = true
			unsubscribe?.()
		}
	}, [loadBackend])

	const uid = user?.uid
	const owner = uid ? loadSync(localStorage)?.uid : undefined
	const foreign = uid !== undefined && owner !== undefined && owner !== uid && adoptedBy !== uid

	useEffect(() => {
		if (!backend || !uid || foreign) return
		const started = new SyncEngine({ backend, uid, storage: localStorage, isHeld: (key) => isHeldBy(routeRef.current, key), onStatus: setStatus })
		engine.current = started
		started.start()
		return () => {
			started.stop()
			engine.current = null
		}
	}, [backend, uid, foreign])

	useEffect(() => {
		routeRef.current = route
		engine.current?.syncNow()
	}, [route])

	if (!backend || user === undefined) return null

	if (user === null) {
		return (
			<>
				{/* signInWithPopup must start inside the click itself, or browsers block the window. */}
				<AccountButton icon="signed-out" label="Sign in" onClick={() => void backend.signIn().catch(() => setSignInFailed(true))} />
				{signInFailed && (
					<ConfirmDialog
						title="Could not sign in"
						body="The Google sign-in window did not open or did not finish. Check your connection and that the browser does not block pop-up windows, then try again."
						safeLabel="Close"
						destructiveLabel="Try again"
						onSafe={() => setSignInFailed(false)}
						onDestructive={() => {
							setSignInFailed(false)
							void backend.signIn().catch(() => setSignInFailed(true))
						}}
					/>
				)}
			</>
		)
	}

	if (foreign) {
		return (
			<ConfirmDialog
				title="Add this browser's characters to your account?"
				body={`The characters in this browser were saved to a different account. Continue as ${user.email ?? 'this account'} to add them to this account too, or sign out and leave everything as it is.`}
				safeLabel="Sign out"
				destructiveLabel="Add them"
				onSafe={() => void backend.signOut()}
				onDestructive={() => {
					try {
						saveSync(localStorage, { uid: user.uid, items: {} })
					} catch {
						// A full browser: the engine reports it.
					}
					setAdoptedBy(user.uid)
				}}
			/>
		)
	}

	return (
		<>
			<AccountButton icon={status.state === 'saving' || status.state === 'saved' ? status.state : 'problem'} label={statusLabel(status)} email={user.email} onClick={() => setOpen(true)} />
			{open && (
				<ConfirmDialog
					title="Your account"
					body={statusText(status)}
					safeLabel="Close"
					destructiveLabel="Sign out"
					onSafe={() => setOpen(false)}
					onDestructive={() => {
						setOpen(false)
						void backend.signOut()
					}}
				>
					{user.email && <p className="confirm-dialog__body">Signed in as {user.email}.</p>}
					<p className="confirm-dialog__body">Signing out keeps your characters in this browser. On a borrowed device, delete the browsing data afterwards.</p>
				</ConfirmDialog>
			)}
		</>
	)
}
