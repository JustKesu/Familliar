import { describe, expect, it } from 'vitest'
import type { KeyValueStorage } from '../storage/characterStore'
import { MONSTER_LIBRARY_KEY, MonsterLibraryError, MonsterLibraryStore } from './monsterLibrary'

function memoryStorage(initial?: string): KeyValueStorage & { value: () => string | null } {
	let stored: string | null = initial ?? null
	return {
		getItem: (key) => (key === MONSTER_LIBRARY_KEY ? stored : null),
		setItem: (key, value) => {
			if (key === MONSTER_LIBRARY_KEY) stored = value
		},
		removeItem: (key) => {
			if (key === MONSTER_LIBRARY_KEY) stored = null
		},
		value: () => stored,
	}
}

const WOLF = { name: 'Wolf', source: 'XMM' }

describe('MonsterLibraryStore (D446)', () => {
	it('adds, renames and deletes recipes under schema 1', () => {
		const storage = memoryStorage()
		const store = new MonsterLibraryStore(storage)
		const entry = store.add({ name: ' Shadow Wolf ', base: WOLF, cr: '3' }, new Date('2026-11-30T10:00:00Z'))
		expect(entry).toMatchObject({ name: 'Shadow Wolf', base: WOLF, cr: '3', createdAt: '2026-11-30T10:00:00.000Z' })
		expect(JSON.parse(storage.value()!)).toEqual({ schemaVersion: 1, monsters: [entry] })
		store.rename(entry.id, 'Night Wolf')
		expect(new MonsterLibraryStore(storage).list()[0]!.name).toBe('Night Wolf')
		expect(() => store.rename(entry.id, '  ')).toThrow(MonsterLibraryError)
		store.delete(entry.id)
		expect(store.list()).toEqual([])
	})

	it('keeps invalid entries untouched and refuses to overwrite an unreadable key', () => {
		const broken = { id: 'x', name: 'No base', cr: '1' }
		const storage = memoryStorage(JSON.stringify({ schemaVersion: 1, monsters: [broken] }))
		const store = new MonsterLibraryStore(storage)
		expect(store.read()).toMatchObject({ entries: [], skipped: 1, error: null })
		store.add({ name: 'Shadow Wolf', base: WOLF, cr: '3' })
		expect(JSON.parse(storage.value()!).monsters[1]).toEqual(broken)

		const newer = memoryStorage(JSON.stringify({ schemaVersion: 2, monsters: [] }))
		expect(new MonsterLibraryStore(newer).read().error).toMatch(/schema version 2/)
		expect(() => new MonsterLibraryStore(newer).add({ name: 'A', base: WOLF, cr: '1' })).toThrow(MonsterLibraryError)
	})

	it('imports an export, keeping ids and skipping known ids, identical recipes and invalid entries', () => {
		const source = new MonsterLibraryStore(memoryStorage())
		const shadow = source.add({ name: 'Shadow Wolf', base: WOLF, cr: '3' })
		source.add({ name: 'Pup', base: WOLF, cr: '1/8' })
		const file = source.exportJson()

		const target = new MonsterLibraryStore(memoryStorage())
		expect(target.importJson(file)).toEqual({ added: 2, skipped: 0 })
		expect(target.list().map((entry) => entry.id)).toContain(shadow.id)
		expect(target.importJson(file)).toEqual({ added: 0, skipped: 2 })

		const copy = JSON.stringify({ schemaVersion: 1, monsters: [{ ...shadow, id: 'other' }, { id: 'bad' }] })
		expect(target.importJson(copy)).toEqual({ added: 0, skipped: 2 })
		expect(() => target.importJson('[]')).toThrow(/not a list of monsters/)
	})
})
