import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { CloudBackend, CloudChange, CloudUser } from './backend'
import { createFirebaseBackend } from './firebaseBackend'
import type { CloudItem } from './merge'

/* Runs only against the local Firebase emulator (docs/TESTING.md), because it checks firestore.rules themselves. */
const running = Boolean(process.env.FIRESTORE_EMULATOR_HOST)
const config = { apiKey: 'demo', projectId: process.env.GCLOUD_PROJECT ?? 'demo-familliar', authDomain: 'localhost' }

const item = (version: number, change: Partial<CloudItem> = {}): CloudItem => ({ kind: 'character', id: 'c1', schema: 1, rev: `r${version}`, version, changedAt: version, deleted: false, data: '{"nested":[[1]]}', ...change })

async function signedIn(email: string): Promise<{ backend: CloudBackend; user: CloudUser }> {
	const backend = createFirebaseBackend(config, { auth: 9099, firestore: 8080 })
	await backend.signInForTest(email)
	const user = await new Promise<CloudUser>((resolve) => backend.onUser((next) => next && resolve(next)))
	return { backend, user }
}

describe.skipIf(!running)('firestore.rules and the Firebase backend', () => {
	let anna: Awaited<ReturnType<typeof signedIn>>
	let annaPc: Awaited<ReturnType<typeof signedIn>>
	let boris: Awaited<ReturnType<typeof signedIn>>

	beforeAll(async () => {
		const run = crypto.randomUUID()
		anna = await signedIn(`anna-${run}@example.com`)
		annaPc = await signedIn(`anna-${run}@example.com`)
		boris = await signedIn(`boris-${run}@example.com`)
	}, 20_000)
	afterAll(() => Promise.all([anna, annaPc, boris].map((each) => each?.backend.signOut())))

	it('delivers a write to the same account on another device, but only on the seen version', async () => {
		const seen: CloudChange[][] = []
		const stop = annaPc.backend.subscribe(annaPc.user.uid, (changes) => seen.push(changes), (error) => { throw error })
		await expect.poll(() => seen.length, { timeout: 10_000 }).toBe(1)
		expect(seen[0]).toEqual([])
		expect(await anna.backend.write(anna.user.uid, 'character_c1', item(1), null)).toBe('ok')
		await expect.poll(() => seen.flat(), { timeout: 10_000 }).toEqual([{ key: 'character_c1', item: item(1) }])
		expect(await annaPc.backend.write(anna.user.uid, 'character_c1', item(1, { rev: 'x' }), null)).toBe('stale')
		expect(await annaPc.backend.write(anna.user.uid, 'character_c1', item(2), 'r1')).toBe('ok')
		stop()
	})

	it('lets nobody else read or write', async () => {
		const error = await new Promise((resolve) => boris.backend.subscribe(anna.user.uid, () => resolve(null), resolve))
		expect(error).toMatchObject({ problem: 'refused' })
		await expect(boris.backend.write(anna.user.uid, 'character_c2', item(1), null)).rejects.toMatchObject({ problem: 'refused' })
	})

	it('refuses a skipped version and an unknown shape', async () => {
		await expect(anna.backend.write(anna.user.uid, 'character_c3', item(5), null)).rejects.toMatchObject({ problem: 'refused' })
		await expect(anna.backend.write(anna.user.uid, 'character_c3', { ...item(1), extra: 'x' } as CloudItem, null)).rejects.toMatchObject({ problem: 'refused' })
	})

	it('refuses a signed-out reader', async () => {
		const guest = createFirebaseBackend(config, { auth: 9099, firestore: 8080 })
		const error = await new Promise((resolve) => guest.subscribe(anna.user.uid, () => resolve(null), resolve))
		expect(error).toMatchObject({ problem: 'refused' })
	})
})
