import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { extractMonsters } from '../monsters/monsterData'
import { difficultyLabel, encounterXp, extractEncounterRules, monsterIndex, partyThresholds, uncountedNpcs } from './encounterDifficulty'
import { addLibraryMonster, addMonster, newGroup, setGroupCount } from './encounterEdit'
import { ENCOUNTER_STORAGE_KEY, EncounterStorageError, EncounterStore, isGeneratorSnapshot, type EncounterInput, type GeneratorSnapshot } from './encounterStore'
import type { KeyValueStorage } from '../storage/characterStore'

function memoryStorage(initial?: string): KeyValueStorage & { value: () => string | null } {
	let stored: string | null = initial ?? null
	return {
		getItem: (key) => (key === ENCOUNTER_STORAGE_KEY ? stored : null),
		setItem: (key, value) => {
			if (key === ENCOUNTER_STORAGE_KEY) stored = value
		},
		removeItem: (key) => {
			if (key === ENCOUNTER_STORAGE_KEY) stored = null
		},
		value: () => stored,
	}
}

const WOLF = { name: 'Wolf', source: 'XMM' }
const DIRE_WOLF = { name: 'Dire Wolf', source: 'XMM' }

function input(): EncounterInput {
	return { name: 'Wolves', party: { size: 4, level: 2 }, players: ['Ana'], groups: [setGroupCount(newGroup(WOLF), 6), newGroup(DIRE_WOLF)], npcs: [] }
}

describe('EncounterStore', () => {
	it('round-trips a saved encounter and keeps ids and createdAt on update', () => {
		const storage = memoryStorage()
		const store = new EncounterStore(storage)
		const created = store.save(null, input(), new Date('2026-11-27T10:00:00Z'))
		expect(JSON.parse(storage.value()!).schemaVersion).toBe(9)
		expect(created.combat).toBeNull()
		expect(created.notes).toBe('')
		expect(new EncounterStore(storage).list()).toEqual([created])

		const updated = store.save(created.id, { ...input(), name: 'Pack', groups: created.groups }, new Date('2026-11-27T11:00:00Z'))
		expect(updated.id).toBe(created.id)
		expect(updated.createdAt).toBe('2026-11-27T10:00:00.000Z')
		expect(updated.updatedAt).toBe('2026-11-27T11:00:00.000Z')
		expect(store.get(created.id)?.groups[0].members.map((m) => m.id)).toEqual(created.groups[0].members.map((m) => m.id))
		expect(store.list()).toHaveLength(1)

		store.delete(created.id)
		expect(store.list()).toEqual([])
	})

	it('reports a corrupt key without throwing and refuses to overwrite it', () => {
		const storage = memoryStorage('{not json')
		const store = new EncounterStore(storage)
		expect(store.read()).toEqual({ encounters: [], skipped: 0, error: 'The saved data is not valid JSON.' })
		expect(() => store.save(null, input())).toThrow(EncounterStorageError)
		expect(storage.value()).toBe('{not json')
		store.clearAll()
		expect(store.read().error).toBeNull()
	})

	it('treats a newer schema version as unreadable', () => {
		const store = new EncounterStore(memoryStorage(JSON.stringify({ schemaVersion: 10, encounters: [] })))
		expect(store.read().error).toMatch(/schema version 10/)
	})

	it('loads a v7 entry without a generator snapshot, keeps a saved snapshot and validates it (D452)', () => {
		const v7 = { id: 'e8', name: 'Seven', createdAt: 'x', updatedAt: 'x', party: null, players: [], partySheets: [], groups: [newGroup(WOLF)], npcs: [], combat: null, notes: 'Old.' }
		const storage = memoryStorage(JSON.stringify({ schemaVersion: 7, encounters: [v7] }))
		const store = new EncounterStore(storage)
		expect(store.list()).toEqual([v7])
		expect(store.list()[0]!.generator).toBeUndefined()
		const snapshot: GeneratorSnapshot = {
			description: 'Wolves in the snow',
			players: '4',
			level: '3',
			sheets: [],
			length: 'Short',
			danger: 'Someone might drop',
			shape: 'Horde',
			type: 'beast',
			environment: 'arctic',
			preferred: ['Wolf'],
			boss: null,
			mainName: 'Frost pack',
			lastAnswer: { shape: 'Horde' },
		}
		store.save('e8', { ...v7, generator: snapshot })
		expect(JSON.parse(storage.value()!).schemaVersion).toBe(9)
		expect(new EncounterStore(storage).get('e8')?.generator).toEqual(snapshot)
		// A save without a snapshot keeps the stored one, as the setup screen does.
		expect(store.save('e8', { ...v7, name: 'Renamed' }).generator).toEqual(snapshot)
		expect(isGeneratorSnapshot({ ...snapshot, lastAnswer: undefined })).toBe(true)
		expect(isGeneratorSnapshot({ ...snapshot, shape: 'Pack' })).toBe(false)
		expect(isGeneratorSnapshot({ ...snapshot, boss: 3 })).toBe(false)
		expect(isGeneratorSnapshot({ ...snapshot, sheets: [1] })).toBe(false)
		expect(() => store.save('e8', { ...v7, generator: { ...snapshot, players: 4 } as unknown as GeneratorSnapshot })).toThrow(EncounterStorageError)
		// An entry with a broken snapshot is skipped and kept untouched (D43).
		const broken = memoryStorage(JSON.stringify({ schemaVersion: 8, encounters: [{ ...v7, generator: { description: 'x' } }] }))
		expect(new EncounterStore(broken).read()).toMatchObject({ encounters: [], skipped: 1 })
	})

	it('loads a v6 entry with empty notes, saves AI notes and traits and validates both (D451)', () => {
		const v6 = { id: 'e7', name: 'Six', createdAt: 'x', updatedAt: 'x', party: null, players: [], partySheets: [], groups: [newGroup(WOLF), newGroup(DIRE_WOLF)], npcs: [], combat: null }
		const storage = memoryStorage(JSON.stringify({ schemaVersion: 6, encounters: [v6] }))
		const store = new EncounterStore(storage)
		expect(store.list()).toEqual([{ ...v6, notes: '' }])
		const [wolf, dire] = v6.groups
		const trait = { name: 'Tall grass', text: 'Advantage on Stealth checks in the grass.' }
		const saved = store.setAiNotes('e7', 'Flank.', { [wolf!.id]: [trait] })
		expect(saved.groups).toEqual([{ ...wolf, aiTraits: [trait] }, dire])
		expect(JSON.parse(storage.value()!).schemaVersion).toBe(9)
		// A save without notes keeps the stored ones.
		expect(store.save('e7', { ...v6, groups: saved.groups }).notes).toBe('Flank.')
		expect(store.setAiNotes('e7', 'Run.', { [wolf!.id]: [] }).groups[0]).toEqual(wolf)
		expect(() => store.setAiNotes('e7', 'x', { [wolf!.id]: [trait, trait, trait] })).toThrow(EncounterStorageError)
		expect(() => store.save('e7', { ...v6, notes: 5 as unknown as string })).toThrow(EncounterStorageError)
	})

	it('loads a v5 entry unchanged and keeps a library group copy (D446)', () => {
		const v5 = { id: 'e6', name: 'Five', createdAt: 'x', updatedAt: 'x', party: null, players: [], partySheets: [], groups: [{ ...newGroup(WOLF), cr: '3' }], npcs: [], combat: null }
		const storage = memoryStorage(JSON.stringify({ schemaVersion: 5, encounters: [v5] }))
		const store = new EncounterStore(storage)
		expect(store.list()).toEqual([{ ...v5, notes: '' }])
		const library = addLibraryMonster([], { id: 'lib-1', name: 'Shadow Wolf', base: WOLF, cr: '3', createdAt: 'x' })
		store.save('e6', { ...v5, groups: library })
		expect(JSON.parse(storage.value()!).schemaVersion).toBe(9)
		expect(new EncounterStore(storage).get('e6')?.groups[0]).toMatchObject({ monster: WOLF, name: 'Shadow Wolf', libraryId: 'lib-1', cr: '3', members: [{ name: 'Shadow Wolf' }] })
		expect(() => store.save('e6', { ...v5, groups: [{ ...library[0]!, name: '' }] })).toThrow(EncounterStorageError)
	})

	it('keeps library groups apart from bestiary groups and numbers members by the given name', () => {
		const entry = { id: 'lib-1', name: 'Shadow Wolf', base: WOLF, cr: '3', createdAt: 'x' }
		const groups = addMonster(addLibraryMonster(addLibraryMonster([], entry), entry), WOLF)
		expect(groups).toHaveLength(2)
		expect(groups[0]!.members.map((m) => m.name)).toEqual(['Shadow Wolf 1', 'Shadow Wolf 2'])
		expect(groups[1]).toMatchObject({ monster: WOLF, members: [{ name: 'Wolf' }] })
		expect(groups[1]!.libraryId).toBeUndefined()
	})

	it('loads a v4 entry unchanged, keeps a scaled group CR and refuses a non-string one (D445)', () => {
		const v4 = { id: 'e5', name: 'Four', createdAt: 'x', updatedAt: 'x', party: null, players: [], partySheets: [], groups: [newGroup(WOLF)], npcs: [], combat: null }
		const storage = memoryStorage(JSON.stringify({ schemaVersion: 4, encounters: [v4] }))
		const store = new EncounterStore(storage)
		expect(store.list()).toEqual([{ ...v4, notes: '' }])
		const scaled = store.save('e5', { ...v4, groups: [{ ...v4.groups[0]!, cr: '3' }] })
		expect(JSON.parse(storage.value()!).schemaVersion).toBe(9)
		expect(new EncounterStore(storage).get('e5')?.groups[0]?.cr).toBe('3')
		expect(() => store.save('e5', { ...v4, groups: [{ ...v4.groups[0]!, cr: 3 as unknown as string }] })).toThrow(EncounterStorageError)
		expect(scaled.groups[0]?.cr).toBe('3')
	})

	it('migrates a v1 entry to combat: null, no NPCs, no party sheets and empty notes, and writes v8', () => {
		const v1 = { id: 'e1', name: 'Old', createdAt: 'x', updatedAt: 'x', party: null, players: [], groups: [] }
		const storage = memoryStorage(JSON.stringify({ schemaVersion: 1, encounters: [v1] }))
		const store = new EncounterStore(storage)
		expect(store.list()).toEqual([{ ...v1, combat: null, npcs: [], partySheets: [], notes: '' }])
		store.save(null, { ...input(), name: 'New' })
		const written = JSON.parse(storage.value()!)
		expect(written.schemaVersion).toBe(9)
		expect(written.encounters[0]).toEqual({ ...v1, combat: null, npcs: [], partySheets: [], notes: '' })
	})

	it('migrates a v3 entry to no party sheets and keeps saved party sheets', () => {
		const v3 = { id: 'e3', name: 'Three', createdAt: 'x', updatedAt: 'x', party: null, players: [], groups: [], npcs: [], combat: null }
		const store = new EncounterStore(memoryStorage(JSON.stringify({ schemaVersion: 3, encounters: [v3, { ...v3, id: 'e4', partySheets: ['c1'] }] })))
		expect(store.list().map((e) => e.partySheets)).toEqual([[], ['c1']])
	})

	it('migrates a v2 entry to no NPCs, keeping its fight', () => {
		const combat = { round: 3, turn: 0, order: [], hp: { m1: 4 }, conditions: {}, adv: {}, saveResults: {} }
		const v2 = { id: 'e2', name: 'Two', createdAt: 'x', updatedAt: 'x', party: { size: 4, level: 2 }, players: ['Ana'], groups: [], combat }
		const storage = memoryStorage(JSON.stringify({ schemaVersion: 2, encounters: [v2] }))
		const store = new EncounterStore(storage)
		expect(store.list()).toEqual([{ ...v2, npcs: [], partySheets: [], notes: '' }])
		store.setCombat('e2', combat)
		expect(JSON.parse(storage.value()!)).toEqual({ schemaVersion: 9, encounters: [{ ...v2, npcs: [], partySheets: [], notes: '' }] })
	})

	it('refuses the same NPC twice in one encounter', () => {
		const store = new EncounterStore(memoryStorage())
		const npc = { id: 'n1', characterId: 'c1', name: 'Mira', cr: null }
		expect(store.save(null, { ...input(), npcs: [npc] }).npcs).toEqual([npc])
		expect(() => store.save(null, { ...input(), npcs: [npc, { ...npc, id: 'n2' }] })).toThrow(EncounterStorageError)
	})

	it('keeps the fight when the setup is saved, stores and clears it with setCombat', () => {
		const store = new EncounterStore(memoryStorage())
		const created = store.save(null, input())
		const combat = { round: 2, turn: 0, order: [{ kind: 'player' as const, name: 'Ana', initiative: 12 }], hp: {}, conditions: {}, adv: {}, saveResults: {} }
		store.setCombat(created.id, combat)
		expect(store.save(created.id, { ...input(), name: 'Renamed' }).combat).toEqual(combat)
		expect(store.setCombat(created.id, null).combat).toBeNull()
		expect(store.get(created.id)?.name).toBe('Renamed')
	})

	it('keeps the stored party sheets when a save leaves them out (removeNpc, D444)', () => {
		const store = new EncounterStore(memoryStorage())
		const created = store.save(null, { ...input(), partySheets: ['c1', 'c2'] })
		expect(store.save(created.id, { ...input(), name: 'Renamed' }).partySheets).toEqual(['c1', 'c2'])
		expect(store.save(created.id, { ...input(), partySheets: [] }).partySheets).toEqual([])
	})

	it('skips an entry whose combat is malformed', () => {
		const storage = memoryStorage()
		const store = new EncounterStore(storage)
		const good = store.save(null, input())
		storage.setItem(ENCOUNTER_STORAGE_KEY, JSON.stringify({ schemaVersion: 4, encounters: [good, { ...good, id: 'b', combat: { round: 0 } }] }))
		expect(store.read().skipped).toBe(1)
	})

	it('skips a bad entry, loads the rest and keeps the bad one on write', () => {
		const storage = memoryStorage()
		const store = new EncounterStore(storage)
		const good = store.save(null, input())
		const bad = { id: 'x', name: 42 }
		storage.setItem(ENCOUNTER_STORAGE_KEY, JSON.stringify({ schemaVersion: 4, encounters: [bad, good] }))
		expect(store.read()).toEqual({ encounters: [good], skipped: 1, error: null })
		store.save(null, { ...input(), name: 'Second' })
		expect(JSON.parse(storage.value()!).encounters).toContainEqual(bad)
		expect(store.read().skipped).toBe(1)
	})
})

describe('group editing', () => {
	it('numbers default names, keeps renamed members and their ids', () => {
		const one = newGroup(WOLF)
		expect(one.members.map((m) => m.name)).toEqual(['Wolf'])
		const three = setGroupCount(one, 3)
		expect(three.members.map((m) => m.name)).toEqual(['Wolf 1', 'Wolf 2', 'Wolf 3'])
		expect(three.members[0].id).toBe(one.members[0].id)
		expect(three.oneInitiative).toBe(true)
		const renamed = { ...three, members: three.members.map((m, i) => (i === 1 ? { ...m, name: 'Alpha' } : m)) }
		expect(setGroupCount(renamed, 2).members.map((m) => m.name)).toEqual(['Wolf 1', 'Alpha'])
		expect(setGroupCount(three, 1).members.map((m) => m.name)).toEqual(['Wolf'])
		expect(setGroupCount(three, 0).members).toHaveLength(1)
	})

	it('adding a monster already present raises its count', () => {
		const groups = addMonster(addMonster([], WOLF), WOLF)
		expect(groups).toHaveLength(1)
		expect(groups[0].members).toHaveLength(2)
		expect(addMonster(groups, DIRE_WOLF)).toHaveLength(2)
	})
})

describe('difficulty against data/encounter-rules.json and data/monsters.json', () => {
	const read = (file: string): unknown => JSON.parse(readFileSync(join(process.cwd(), 'data', file), 'utf8'))
	const rules = extractEncounterRules(read('encounter-rules.json'))
	const monsters = monsterIndex(extractMonsters(read('monsters.json')))

	it('six Wolves and a Dire Wolf are 500 XP, Moderate for four level 2 characters', () => {
		const total = encounterXp(input().groups, monsters)
		expect(total).toBe(500)
		// XDMG level 2 per character: Low 100, Moderate 150, High 200.
		const thresholds = partyThresholds(rules, { size: 4, level: 2 })
		expect(thresholds).toEqual({ low: 400, moderate: 600, high: 800 })
		expect(difficultyLabel(total, thresholds!)).toBe('Moderate')
	})

	it('labels each band as a cap, an unknown monster counts 0 XP, no party gives no thresholds', () => {
		const t = { low: 400, moderate: 600, high: 800 }
		expect([0, 400, 401, 600, 601, 800, 801].map((xp) => difficultyLabel(xp, t))).toEqual(['Low', 'Low', 'Moderate', 'Moderate', 'High', 'High', 'Above High'])
		expect(encounterXp([newGroup({ name: 'Renamed Thing', source: 'XMM' })], monsters)).toBe(0)
		expect(partyThresholds(rules, null)).toBeNull()
		expect(partyThresholds(rules, { size: 1, level: 20 })?.high).toBeGreaterThan(0)
	})

	it('an NPC with CR 1 counts 200 XP like a CR 1 monster; without CR it is not counted', () => {
		const crs = rules.xpByCr
		expect(crs.find((row) => row.cr === '1')?.xp).toBe(200)
		expect(crs.find((row) => row.cr === '1/2')?.xp).toBe(100)
		expect(crs[0]).toEqual({ cr: '0', xp: 10 })
		const npcs = [
			{ id: 'n1', characterId: 'c1', name: 'Mira', cr: '1' },
			{ id: 'n2', characterId: 'c2', name: 'Oswin', cr: null },
		]
		expect(encounterXp(input().groups, monsters, npcs, crs)).toBe(700)
		expect(uncountedNpcs(npcs, crs)).toBe(1)
		expect(encounterXp([], monsters, [npcs[1]], crs)).toBe(0)
	})

	it('B: all 34 CRs 0-30 are offered, CR 27 included, and a CR 27 NPC counts 105,000 XP', () => {
		const crs = rules.xpByCr
		expect(crs).toHaveLength(34)
		expect(crs.map((row) => row.cr).slice(-6)).toEqual(['25', '26', '27', '28', '29', '30'])
		const npc = { id: 'n1', characterId: 'c1', name: 'Archmage', cr: '27' }
		expect(encounterXp([], monsters, [npc], crs)).toBe(105000)
		expect(uncountedNpcs([npc], crs)).toBe(0)
	})

	it('H: a deleted NPC and a CR outside the table are not counted and count as uncounted', () => {
		const crs = rules.xpByCr
		const npcs = [
			{ id: 'n1', characterId: 'gone', name: 'Mira', cr: '1' },
			{ id: 'n2', characterId: 'c2', name: 'Oswin', cr: '31' },
			{ id: 'n3', characterId: 'c3', name: 'Ida', cr: '1/2' },
		]
		const exists = (characterId: string) => characterId !== 'gone'
		expect(encounterXp([], monsters, npcs, crs, exists)).toBe(100)
		expect(uncountedNpcs(npcs, crs, exists)).toBe(2)
	})
})
