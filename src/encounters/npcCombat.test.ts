import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Character } from '../storage/character'
import { CharacterStore, type KeyValueStorage } from '../storage/characterStore'
import { applyDamage, initiativeEntries, nextTurn, removeEntry, rollSaves, shownUsed, usedCount, type Combat } from './combat'
import type { EncounterGroup } from './encounterStore'
import { addNpcCondition, concentrationSave, damageNpc, deathSaveLine, healNpc, npcConditions, npcCurrentHp, removeNpcCondition } from './npcCharacter'
import { LEGENDARY_ACTIONS_KEY } from './trackedUses'
import { loadNpcStats, npcSaveMode } from './npcStats'

class MemoryStorage implements KeyValueStorage {
	private data = new Map<string, string>()
	getItem(key: string): string | null {
		return this.data.get(key) ?? null
	}
	setItem(key: string, value: string): void {
		this.data.set(key, value)
	}
	removeItem(key: string): void {
		this.data.delete(key)
	}
}

/* Fighter 3 (XPHB), STR 15 DEX 14 CON 13: saves STR +4 / CON +3 proficient, DEX +2, initiative +2, AC 10 + 2 = 12, HP 10 + 1 + 2 × (6 + 1) = 25. */
function seedNpc(store: CharacterStore): Character {
	const created = store.create({
		name: 'Mira',
		classes: [{ className: 'Fighter', classSource: 'XPHB', subclass: null, level: 3 }],
		abilityScores: { method: 'standardArray', scores: { strength: 15, dexterity: 14, constitution: 13, intelligence: 8, wisdom: 12, charisma: 10 } },
	} as Parameters<CharacterStore['create']>[0])
	store.markNpc(created.id)
	return store.list().find((c) => c.id === created.id)!
}

const fresh = (store: CharacterStore, id: string): Character => store.list().find((c) => c.id === id)!

beforeAll(() => {
	vi.stubGlobal('fetch', async (url: string) => new Response(readFileSync(join(process.cwd(), url.replace(/^\//, '')), 'utf8')))
})

describe('NPC numbers from the sheet calculations (D438)', () => {
	it('reads AC, initiative, save bonuses and max HP of a seeded Fighter 3', async () => {
		const npc = seedNpc(new CharacterStore(new MemoryStorage()))
		const stats = await loadNpcStats(npc)
		expect(stats.initiative).toBe(2)
		expect(stats.ac).toBe(12)
		expect(stats.maxHp).toBe(25)
		expect(stats.saves.str).toEqual({ bonus: 4, proficient: true })
		expect(stats.saves.con).toEqual({ bonus: 3, proficient: true })
		expect(stats.saves.dex).toEqual({ bonus: 2, proficient: false })
	}, 30000)

	it('without ability scores the save and initiative bonuses are unknown (null), not +0', async () => {
		const store = new CharacterStore(new MemoryStorage())
		const created = store.create({ name: 'Blank', classes: [{ className: 'Fighter', classSource: 'XPHB', subclass: null, level: 3 }] } as Parameters<CharacterStore['create']>[0])
		const stats = await loadNpcStats(store.list().find((c) => c.id === created.id)!)
		expect(stats.initiative).toBeNull()
		expect(stats.saves.dex).toEqual({ bonus: null, proficient: false })
		const combat: Combat = { round: 1, turn: 0, order: [], hp: {}, conditions: {}, adv: {}, saveResults: {} }
		expect(rollSaves(combat, ['n1'], 'dex', 14, () => null, () => 10).saveResults.n1).toBeUndefined()
	}, 30000)

	it('War Caster gives its line for the Concentration save, Durable does not (D506)', async () => {
		const npc = seedNpc(new CharacterStore(new MemoryStorage()))
		const feat = (name: string, level: number) => ({ level, kind: 'feat' as const, name, source: 'XPHB' })
		const stats = await loadNpcStats({ ...npc, featAsiChoices: [feat('War Caster', 4), feat('Durable', 8)] })
		expect(stats.concentrationLines).toEqual(['Advantage on Constitution saves to maintain Concentration (War Caster)'])
	}, 30000)

	it('knows Evasion and Advantage on Initiative from the class, at the level that gives them (D512)', async () => {
		const npc = seedNpc(new CharacterStore(new MemoryStorage()))
		const as = (className: string, level: number, subclass: string | null = null) => loadNpcStats({ ...npc, classes: [{ className, classSource: 'XPHB', subclass, level }] })
		expect([await as('Rogue', 6), await as('Rogue', 7), await as('Monk', 7)].map((stats) => stats.evasion)).toEqual([false, true, true])
		expect([await as('Barbarian', 6), await as('Barbarian', 7), await as('Rogue', 3, 'Assassin')].map((stats) => stats.initiativeAdvantage)).toEqual([false, true, true])
		const rolls = [4, 16]
		expect(initiativeEntries([], [], () => 0, () => rolls.shift()!, [{ id: 'n1', bonus: 2, advantage: true }])[0]!.initiative).toBe(18)
	}, 30000)

	it('reads the save advantages of the sheet: Life Essence, Danger Sense, a species trait (D517)', async () => {
		const npc = seedNpc(new CharacterStore(new MemoryStorage()))
		const as = (className: string, level: number, more: Partial<Character> = {}, subclass: string | null = null) => loadNpcStats({ ...npc, classes: [{ className, classSource: 'XPHB', subclass, level }], ...more })
		const phantom = await as('Rogue', 9, {}, 'Phantom')
		expect(phantom.concentrationLines).toEqual(['Advantage on Constitution saves (Life Essence)'])
		expect(npcSaveMode(phantom, 'con', []).mode).toBe('advantage')
		expect(npcSaveMode(phantom, 'dex', []).mode).toBe('normal')
		const spent = await as('Rogue', 9, { play: { soulTrinkets: 0 } }, 'Phantom')
		expect(spent.concentrationLines).toEqual([])
		expect(npcSaveMode(spent, 'con', []).mode).toBe('normal')

		const barbarian = await as('Barbarian', 2)
		expect(['str', 'dex', 'con'].map((ability) => npcSaveMode(barbarian, ability as 'str', []).mode)).toEqual(['ask', 'advantage', 'normal'])
		expect(npcSaveMode(barbarian, 'dex', ['Restrained']).mode).toBe('cancelled')
		expect(npcSaveMode(barbarian, 'dex', ['Incapacitated']).mode).toBe('normal')

		const gnome = await as('Wizard', 1, { species: { name: 'Gnome', source: 'XPHB' } } as Partial<Character>)
		expect(['wis', 'con'].map((ability) => npcSaveMode(gnome, ability as 'wis', []).mode)).toEqual(['advantage', 'normal'])
		const elf = await as('Fighter', 3, { species: { name: 'Elf', source: 'XPHB' } } as Partial<Character>)
		expect(npcSaveMode(elf, 'wis', [])).toEqual({ mode: 'ask', lines: ['Advantage on saves to avoid or end Charmed (Fey Ancestry)'] })
	}, 30000)

	it('Armored Focus is a line of the Concentration reminder, not an Advantage (D517)', async () => {
		const npc = seedNpc(new CharacterStore(new MemoryStorage()))
		const { concentrationLines } = await loadNpcStats({ ...npc, classes: [{ className: 'Paladin', classSource: 'XPHB', subclass: 'Oath of the Spelldrinker', level: 15 }] })
		expect(concentrationLines).toHaveLength(1)
		expect(concentrationLines[0]).toMatch(/^No save is needed/)
	}, 30000)

	it('an advantage of its own rolls two d20 and leaves no second die to offer (D517)', () => {
		const combat: Combat = { round: 1, turn: 0, order: [], hp: {}, conditions: {}, adv: {}, saveResults: {} }
		const roll = (dice: number[], sure: boolean) => rollSaves(combat, ['n1'], 'con', 14, () => 0, () => dice.shift()!, () => true, () => sure).saveResults.n1
		expect(roll([3, 17], true)).toEqual({ ability: 'con', total: 17, success: true })
		expect(roll([3, 4], true)).toEqual({ ability: 'con', total: 4, success: false })
		expect(roll([3, 17], false)?.secondDie).toEqual({ dc: 14, bonus: 0 })
	})

	it('a hit asks for a Concentration save only while concentrating and still standing (D506)', () => {
		const store = new CharacterStore(new MemoryStorage())
		const { id } = seedNpc(store)
		store.setHitPoints(id, { currentHp: 25, temporaryHitPoints: 10 })
		expect(concentrationSave(fresh(store, id), 25, 24)).toBeNull()
		store.setConcentration(id, { name: 'Haste', source: 'XPHB' })
		expect(concentrationSave(fresh(store, id), 25, 24)).toEqual({ spell: 'Haste', dc: 12, damage: 24 })
		expect(concentrationSave(fresh(store, id), 25, 34)?.dc).toBe(17)
		expect(concentrationSave(fresh(store, id), 25, 35)).toBeNull()
		expect(concentrationSave(fresh(store, id), 25, 0)).toBeNull()
		expect(concentrationSave(fresh(store, id), null, 24)).toBeNull()
	})

	it('rolls initiative and saves with the sheet bonus', () => {
		expect(initiativeEntries([], [], () => 0, () => 10, [{ id: 'n1', bonus: 2 }])).toEqual([{ kind: 'npc', npcId: 'n1', initiative: 12, bonus: 2 }])
		const combat: Combat = { round: 1, turn: 0, order: [], hp: {}, conditions: {}, adv: {}, saveResults: {} }
		expect(rollSaves(combat, ['n1'], 'str', 14, () => 4, () => 10).saveResults.n1).toEqual({ ability: 'str', total: 14, success: true })
	})

	it('Next turn skips an NPC at 0 HP; removing an entry keeps the turn on the same creature', () => {
		const order: Combat['order'] = [
			{ kind: 'player', name: 'Ana', initiative: 15 },
			{ kind: 'npc', npcId: 'n1', initiative: 12, bonus: 2 },
			{ kind: 'player', name: 'Bo', initiative: 5 },
		]
		const combat: Combat = { round: 1, turn: 0, order, hp: {}, conditions: {}, adv: {}, saveResults: {} }
		expect(nextTurn(combat, [], (id) => id === 'n1').turn).toBe(2)
		expect(nextTurn(combat, [], () => false).turn).toBe(1)
		expect(removeEntry({ ...combat, turn: 2 }, 'n:n1', [])).toMatchObject({ turn: 1, order: [order[0], order[2]] })
	})

	it('D: removing the acting last entry starts the next round and refills legendary actions', () => {
		const dragon: EncounterGroup = { id: 'g1', monster: { name: 'Dragon', source: 'XMM' }, oneInitiative: true, members: [{ id: 'd1', name: 'Dragon' }] }
		const order: Combat['order'] = [
			{ kind: 'member', groupId: 'g1', memberId: 'd1', initiative: 20, bonus: 0 },
			{ kind: 'player', name: 'Ana', initiative: 15 },
			{ kind: 'npc', npcId: 'n1', initiative: 5, bonus: 0 },
		]
		const combat: Combat = { round: 3, turn: 2, order, hp: {}, conditions: {}, adv: {}, saveResults: {}, uses: { d1: { [LEGENDARY_ACTIONS_KEY]: 2 } } }
		const after = removeEntry(combat, 'n:n1', [dragon])
		expect(after).toMatchObject({ round: 4, turn: 0, order: [order[0], order[1]] })
		expect(usedCount(after, 'd1', LEGENDARY_ACTIONS_KEY)).toBe(0)
		// Acting first entry removed: the next one acts in the same round; a down NPC is skipped like Next turn does.
		const first = removeEntry({ ...combat, turn: 0, order: [order[2], order[1], order[0]] }, 'n:n1', [dragon])
		expect(first).toMatchObject({ round: 3, turn: 0 })
		expect(removeEntry({ ...combat, turn: 0, order: [order[1], order[2], order[0]] }, 'p:Ana', [dragon], () => true)).toMatchObject({ round: 3, turn: 1 })
	})

	it('E: uses are shown as at most the total after In lair lowers it', () => {
		const combat: Combat = { round: 1, turn: 0, order: [], hp: {}, conditions: {}, adv: {}, saveResults: {}, uses: { d1: { lr: 4 } } }
		expect(shownUsed(combat, 'd1', 'lr', 3)).toBe(3)
		expect(shownUsed(combat, 'd1', 'lr', 4)).toBe(4)
		expect(shownUsed(combat, 'd1', 'other', 3)).toBe(0)
	})

	it('F: damage to some targets keeps the other save results', () => {
		const result = { ability: 'dex' as const, total: 15, success: true }
		const combat: Combat = { round: 1, turn: 0, order: [], hp: {}, conditions: {}, adv: {}, saveResults: { w1: result, w2: result, w3: result, n1: result, n2: result } }
		const after = applyDamage(combat, ['w1', 'w2'], 10, true, 'half', () => 11, ['n1'])
		expect(after.hp).toEqual({ w1: 6, w2: 6 })
		expect(Object.keys(after.saveResults).sort()).toEqual(['n2', 'w3'])
	})
})

describe('NPC HP and conditions write the stored character (D438)', () => {
	it('damage spends temporary HP first and stops at 0; heal stops at the maximum', () => {
		const store = new CharacterStore(new MemoryStorage())
		const npc = seedNpc(store)
		store.setHitPoints(npc.id, { currentHp: 20, temporaryHitPoints: 3 })
		damageNpc(store, fresh(store, npc.id), 25, 5)
		expect(fresh(store, npc.id).currentHp).toBe(18)
		expect(fresh(store, npc.id).play?.temporaryHitPoints).toBeUndefined()
		healNpc(store, fresh(store, npc.id), 25, 100)
		expect(fresh(store, npc.id).currentHp).toBe(25)
		damageNpc(store, fresh(store, npc.id), 25, 40)
		expect(fresh(store, npc.id).currentHp).toBe(0)
	})

	it('damage at 0 HP shows as a failed death save (D517)', () => {
		const store = new CharacterStore(new MemoryStorage())
		const npc = seedNpc(store)
		store.setHitPoints(npc.id, { currentHp: 0 })
		expect(deathSaveLine(fresh(store, npc.id))).toBeNull()
		damageNpc(store, fresh(store, npc.id), 25, 4)
		expect(deathSaveLine(fresh(store, npc.id))).toBe('Death saves: 0/3 successes, 1/3 failures')
		damageNpc(store, fresh(store, npc.id), 25, 4)
		damageNpc(store, fresh(store, npc.id), 25, 4)
		expect(deathSaveLine(fresh(store, npc.id))).toBe('Dead')
	})

	it('an NPC without current HP starts at its maximum', () => {
		const store = new CharacterStore(new MemoryStorage())
		const npc = seedNpc(store)
		damageNpc(store, { ...npc, currentHp: undefined }, 25, 5)
		expect(fresh(store, npc.id).currentHp).toBe(20)
	})

	it('A: with max HP unknown (maxHp null) nothing is written and the HP is unknown without a current value', () => {
		const store = new CharacterStore(new MemoryStorage())
		const npc = seedNpc(store)
		expect(npcCurrentHp({ ...npc, currentHp: undefined }, null)).toBeNull()
		damageNpc(store, { ...npc, currentHp: undefined }, null, 7)
		expect(fresh(store, npc.id).currentHp).toBeUndefined()
		expect(fresh(store, npc.id).play?.deathSaves).toBeUndefined()
		store.setHitPoints(npc.id, { currentHp: 12 })
		expect(npcCurrentHp(fresh(store, npc.id), null)).toBe(12)
		damageNpc(store, fresh(store, npc.id), null, 5)
		healNpc(store, fresh(store, npc.id), null, 5)
		expect(fresh(store, npc.id).currentHp).toBe(12)
	})

	it('conditions and Exhaustion go to play.conditions and play.exhaustion', () => {
		const store = new CharacterStore(new MemoryStorage())
		const npc = seedNpc(store)
		addNpcCondition(store, npc, 'Prone')
		addNpcCondition(store, fresh(store, npc.id), 'Exhaustion')
		expect(fresh(store, npc.id).play).toMatchObject({ conditions: ['Prone'], exhaustion: 1 })
		expect(npcConditions(fresh(store, npc.id))).toEqual(['Prone', 'Exhaustion'])
		removeNpcCondition(store, fresh(store, npc.id), 'Exhaustion')
		removeNpcCondition(store, fresh(store, npc.id), 'Prone')
		expect(npcConditions(fresh(store, npc.id))).toEqual([])
	})
})
