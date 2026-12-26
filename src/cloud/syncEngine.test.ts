import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EncounterStore } from '../encounters/encounterStore'
import { MonsterLibraryStore } from '../monsters/monsterLibrary'
import { CharacterStore, type KeyValueStorage } from '../storage/characterStore'
import { loadSettings, saveSettings } from '../storage/settingsStore'
import { saveAiSettings } from '../ai/aiSettings'
import { CloudError, type CloudBackend } from './backend'
import { contentHash } from './contentHash'
import { itemKey } from './merge'
import { SyncEngine, type SyncStatus } from './syncEngine'
import { SYNC_KEY } from './syncMeta'
import { MemoryBackend } from './syncTestKit'

class Device implements KeyValueStorage {
	readonly data = new Map<string, string>()
	full = false
	/** No room for this one key, as when the data still fitted and the record of it did not. */
	fullFor: string | null = null
	getItem = (key: string): string | null => this.data.get(key) ?? null
	setItem = (key: string, value: string): void => {
		if ((this.full && !key.startsWith('__')) || key === this.fullFor) throw new DOMException('quota exceeded', 'QuotaExceededError')
		this.data.set(key, value)
	}
	removeItem = (key: string): void => void this.data.delete(key)
}

let account: MemoryBackend
let phone: Device
let pc: Device

/** Everything the callback stores happens on that device, offline. */
function on<T>(device: Device, action: () => T): T {
	vi.stubGlobal('localStorage', device)
	return action()
}

/** Opens the app on the device, lets it sync until nothing moves and closes it. */
async function sync(device: Device, isHeld: (key: string) => boolean = () => false, uid = 'u1', backend: CloudBackend = account): Promise<SyncStatus> {
	vi.stubGlobal('localStorage', device)
	let status: SyncStatus = { state: 'saving' }
	const engine = new SyncEngine({ backend, uid, storage: device, isHeld, onStatus: (next) => (status = next) })
	engine.start()
	await vi.waitFor(() => expect(status.state).not.toBe('saving'))
	await new Promise((resolve) => setTimeout(resolve, 0))
	engine.stop()
	return status
}

const names = (device: Device): string[] => on(device, () => new CharacterStore().list().map((character) => character.name).sort())
const create = (name: string) => new CharacterStore().create({ name })
/** Conflicts compare times, so an edit "later" has to be later. */
const at = (minutes: number) => vi.setSystemTime(new Date(Date.UTC(2026, 11, 26, 12, minutes)))

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] })
	at(0)
	account = new MemoryBackend()
	phone = new Device()
	pc = new Device()
})
afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllGlobals()
})

describe('cloud sync between two devices', () => {
	it('adds what each browser already holds to the account and removes nothing', async () => {
		on(phone, () => create('Aria'))
		on(pc, () => create('Borin'))
		await sync(phone)
		await sync(pc)
		await sync(phone)
		expect(names(phone)).toEqual(['Aria', 'Borin'])
		expect(names(pc)).toEqual(['Aria', 'Borin'])
	})

	it('carries characters, NPCs, encounters, monsters and settings, but never the AI key', async () => {
		on(phone, () => {
			const npc = create('Bandit Captain')
			new CharacterStore().markNpc(npc.id)
			new EncounterStore().save(null, { name: 'Ambush', party: { size: 4, level: 3 }, players: [], groups: [], npcs: [] })
			new MonsterLibraryStore().add({ name: 'Big Wolf', base: { name: 'Wolf', source: 'XMM' }, cr: '3' })
			saveSettings({ ...loadSettings(), theme: 'light' })
			saveAiSettings({ apiKey: 'secret-key', model: '' })
		})
		await sync(phone)
		await sync(pc)
		on(pc, () => {
			expect(new CharacterStore().list()[0].npc).toBe(true)
			expect(new EncounterStore().list()[0].name).toBe('Ambush')
			expect(new MonsterLibraryStore().list()[0].name).toBe('Big Wolf')
			expect(loadSettings().theme).toBe('light')
		})
		expect(JSON.stringify([...account.items])).not.toContain('secret-key')
		expect([...pc.data.values()].join()).not.toContain('secret-key')
	})

	it('settles: syncing again without a change writes nothing', async () => {
		on(phone, () => create('Aria'))
		await sync(phone)
		await sync(pc)
		const writes = account.writes
		await sync(phone)
		await sync(pc)
		expect(account.writes).toBe(writes)
	})

	it('carries a rename and a deletion over', async () => {
		const [aria, borin] = on(phone, () => [create('Aria'), create('Borin')])
		await sync(phone)
		await sync(pc)
		on(pc, () => {
			new CharacterStore().rename(aria.id, 'Aria the Bold')
			new CharacterStore().delete(borin.id)
		})
		await sync(pc)
		await sync(phone)
		expect(names(phone)).toEqual(['Aria the Bold'])
	})

	it.each([
		['phone later', 10, 5, 'From phone', 'From PC'],
		['PC later', 5, 10, 'From PC', 'From phone'],
	])('keeps both versions when both devices changed one character (%s)', async (_label, phoneAt, pcAt, newer, older) => {
		const { id } = on(phone, () => create('Aria'))
		await sync(phone)
		await sync(pc)
		// Each device notices its own edit when it happens, but the phone has no connection.
		at(phoneAt)
		on(phone, () => new CharacterStore().setText(id, 'notes', 'From phone'))
		account.failure = new CloudError('offline', '')
		expect(await sync(phone)).toEqual({ state: 'failed', problem: 'offline' })
		account.failure = null
		at(pcAt)
		on(pc, () => new CharacterStore().setText(id, 'notes', 'From PC'))
		await sync(pc)

		at(20)
		await sync(phone)
		await sync(pc)
		await sync(phone)
		for (const device of [phone, pc]) {
			const characters = on(device, () => new CharacterStore().list())
			expect(characters).toHaveLength(2)
			expect(characters.find((character) => character.id === id)).toMatchObject({ name: 'Aria', notes: newer })
			expect(characters.find((character) => character.id !== id)).toMatchObject({ name: 'Aria (older copy)', notes: older })
		}
	})

	it('lets an edit win over a deletion, from either side', async () => {
		const [aria, borin] = on(phone, () => [create('Aria'), create('Borin')])
		await sync(phone)
		await sync(pc)
		on(phone, () => {
			new CharacterStore().delete(aria.id)
			new CharacterStore().setText(borin.id, 'notes', 'edited')
		})
		on(pc, () => {
			new CharacterStore().setText(aria.id, 'notes', 'edited')
			new CharacterStore().delete(borin.id)
		})
		await sync(phone)
		await sync(pc)
		await sync(phone)
		expect(names(phone)).toEqual(['Aria', 'Borin'])
		expect(names(pc)).toEqual(['Aria', 'Borin'])
	})

	it('makes no copy when both devices made the same change', async () => {
		const { id } = on(phone, () => create('Aria'))
		await sync(phone)
		await sync(pc)
		on(phone, () => new CharacterStore().setText(id, 'notes', 'same'))
		on(pc, () => new CharacterStore().setText(id, 'notes', 'same'))
		await sync(phone)
		await sync(pc)
		expect(names(pc)).toEqual(['Aria'])
	})
})

describe('cloud sync when something goes wrong', () => {
	it('restores everything after the browser data was cleared, and deletes nothing', async () => {
		on(phone, () => create('Aria'))
		await sync(phone)
		phone.data.delete('familliar:characters')
		await sync(phone)
		expect(names(phone)).toEqual(['Aria'])
		phone.data.clear()
		await sync(phone)
		expect(names(phone)).toEqual(['Aria'])
	})

	it('leaves an unreadable list and the account alone', async () => {
		on(phone, () => create('Aria'))
		await sync(phone)
		phone.data.set('familliar:characters', '{broken')
		await sync(phone)
		expect(phone.data.get('familliar:characters')).toBe('{broken')
		expect([...account.items.values()].some((item) => item.deleted)).toBe(false)
	})

	it('keeps a damaged entry in the browser and does not upload it', async () => {
		phone.data.set('familliar:characters', JSON.stringify([{ id: 'x', name: 'Broken', schemaVersion: 60 }]))
		on(phone, () => create('Aria'))
		await sync(phone)
		await sync(pc)
		expect(names(pc)).toEqual(['Aria'])
		expect(on(phone, () => new CharacterStore().listUnreadable())).toHaveLength(1)
	})

	it('recognises its own upload when the reply was lost, even after another edit', async () => {
		const { id } = on(phone, () => create('Aria'))
		await sync(phone)
		on(phone, () => new CharacterStore().setText(id, 'notes', 'one'))
		account.lostReply = new CloudError('offline', '')
		await sync(phone)
		account.lostReply = null
		on(phone, () => new CharacterStore().setText(id, 'notes', 'two'))
		await sync(phone)
		expect(on(phone, () => new CharacterStore().list())).toMatchObject([{ name: 'Aria', notes: 'two' }])
		expect(account.items.get(itemKey('character', id))?.data).toContain('two')
	})

	it('never overwrites a change that arrived just before its own upload', async () => {
		const { id } = on(phone, () => create('Aria'))
		await sync(phone)
		const key = itemKey('character', id)
		on(phone, () => new CharacterStore().setText(id, 'notes', 'phone'))
		account.beforeWrite = () => {
			account.beforeWrite = null
			const item = account.items.get(key)!
			account.items.set(key, { ...item, rev: 'other', version: item.version + 1, data: item.data.replace('"Aria"', '"Aria of the PC"') })
		}
		await sync(phone)
		await sync(phone)
		await sync(pc)
		expect(names(pc)).toHaveLength(2)
		expect(names(pc).join()).toContain('Aria of the PC')
	})

	it('does not take the first edit after an app update for a conflict', async () => {
		on(phone, () => create('Aria'))
		await sync(phone)
		await sync(pc)
		// The state an older app would have left behind: older schema, and a record of exactly that content.
		const [stored] = JSON.parse(phone.getItem('familliar:characters')!) as { id: string; schemaVersion: number }[]
		const old = { ...stored, schemaVersion: stored.schemaVersion - 1 }
		phone.data.set('familliar:characters', JSON.stringify([old]))
		const key = itemKey('character', stored.id)
		const meta = JSON.parse(phone.getItem(SYNC_KEY)!)
		meta.items[key].base.hash = contentHash(old)
		phone.data.set(SYNC_KEY, JSON.stringify(meta))
		on(pc, () => new CharacterStore().setText(stored.id, 'notes', 'PC'))
		await sync(pc)
		await sync(phone)
		expect(on(phone, () => new CharacterStore().list())).toMatchObject([{ name: 'Aria', notes: 'PC' }])
	})

	it('leaves items of a newer app alone and says so', async () => {
		on(phone, () => create('Aria'))
		await sync(phone)
		const [key, item] = [...account.items][0]
		account.items.set(key, { ...item, schema: item.schema + 1, rev: 'newer', version: item.version + 1 })
		expect(await sync(phone)).toEqual({ state: 'outdated' })
		expect(account.items.get(key)?.rev).toBe('newer')
		expect(names(phone)).toEqual(['Aria'])
	})

	it('reports a full browser and tries again without losing anything', async () => {
		on(phone, () => create('Aria'))
		await sync(phone)
		pc.full = true
		expect(await sync(pc)).toEqual({ state: 'failed', problem: 'storage-full' })
		pc.full = false
		await sync(pc)
		expect(names(pc)).toEqual(['Aria'])
	})

	it('holds an incoming change while its editor is open', async () => {
		const { id } = on(phone, () => new EncounterStore().save(null, { name: 'Ambush', party: { size: 4, level: 3 }, players: [], groups: [], npcs: [] }))
		await sync(phone)
		await sync(pc)
		on(phone, () => new EncounterStore().save(id, { name: 'Ambush at night', party: { size: 4, level: 3 }, players: [], groups: [], npcs: [] }))
		await sync(phone)
		await sync(pc, (key) => key === itemKey('encounter', id))
		expect(on(pc, () => new EncounterStore().get(id)?.name)).toBe('Ambush')
		await sync(pc)
		expect(on(pc, () => new EncounterStore().get(id)?.name)).toBe('Ambush at night')
	})

	it('never brings back an old version from a tab that missed what another tab saved', async () => {
		const [aria, borin] = on(phone, () => [create('Aria'), create('Borin')])
		await sync(phone)
		// The sleeping tab heard the account once and nothing since.
		const heard = [...account.items].map(([key, item]) => ({ key, item }))
		const asleep: CloudBackend = {
			onUser: () => () => {},
			signIn: async () => {},
			signOut: async () => {},
			subscribe: (_uid, onChanges) => {
				onChanges(heard)
				return () => {}
			},
			write: (...args) => account.write(...args),
		}
		on(phone, () => {
			new CharacterStore().rename(aria.id, 'Aria the Bold')
			new CharacterStore().delete(borin.id)
		})
		await sync(phone)
		await sync(phone, undefined, 'u1', asleep)
		expect(names(phone)).toEqual(['Aria the Bold'])
		expect(account.items.get(itemKey('character', aria.id))?.data).toContain('Aria the Bold')
		await sync(phone)
		expect(names(phone)).toEqual(['Aria the Bold'])
	})

	it('makes one copy of a conflict however many times saving its record fails', async () => {
		const { id } = on(phone, () => create('Aria'))
		await sync(phone)
		await sync(pc)
		on(pc, () => new CharacterStore().setText(id, 'notes', 'From PC'))
		await sync(pc)
		at(5)
		on(phone, () => new CharacterStore().setText(id, 'notes', 'From phone'))
		phone.fullFor = SYNC_KEY
		for (let attempt = 0; attempt < 3; attempt++) expect(await sync(phone)).toEqual({ state: 'failed', problem: 'storage-full' })
		phone.fullFor = null
		await sync(phone)
		expect(names(phone)).toEqual(['Aria', 'Aria (older copy)'])
		expect(on(phone, () => new CharacterStore().list().find((character) => character.id === id)?.notes)).toBe('From phone')
	})

	it('dates an edit when it was made, also when the account had not answered yet', async () => {
		const { id } = on(phone, () => create('Aria'))
		await sync(phone)
		await sync(pc)
		at(5)
		on(phone, () => {
			new CharacterStore().setText(id, 'notes', 'From phone')
			const silent = new SyncEngine({ backend: Object.assign(new MemoryBackend(), { subscribe: () => () => {} }), uid: 'u1', storage: phone, isHeld: () => false, onStatus: () => {} })
			silent.start()
			silent.syncNow()
			silent.stop()
		})
		at(10)
		on(pc, () => new CharacterStore().setText(id, 'notes', 'From PC'))
		await sync(pc)
		at(20)
		await sync(phone)
		const characters = on(phone, () => new CharacterStore().list())
		expect(characters.find((character) => character.id === id)?.notes).toBe('From PC')
		expect(characters.find((character) => character.id !== id)).toMatchObject({ name: 'Aria (older copy)', notes: 'From phone' })
	})

	it('leaves the record of the next account alone when an upload ends after signing out', async () => {
		on(phone, () => create('Aria'))
		const engine = new SyncEngine({ backend: account, uid: 'u1', storage: phone, isHeld: () => false, onStatus: () => {} })
		const next = JSON.stringify({ uid: 'u2', items: {} })
		account.beforeWrite = () => {
			engine.stop()
			phone.data.set(SYNC_KEY, next)
		}
		engine.start()
		await vi.waitFor(() => expect(account.writes).toBe(1))
		await new Promise((resolve) => setTimeout(resolve, 0))
		expect(phone.data.get(SYNC_KEY)).toBe(next)
	})
})
