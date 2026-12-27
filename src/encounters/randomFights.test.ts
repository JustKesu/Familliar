import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { extractMonsters, hasInitiativeAdvantage, monsterInitiative, monsterSave, type Monster } from '../monsters/monsterData'
import { CharacterStore, type KeyValueStorage } from '../storage/characterStore'
import { AI_SUMMON_KEY, summonedGroup } from './aiSummon'
import {
	addCondition,
	addToOrder,
	applyDamage,
	applyHeal,
	COMBAT_CONDITIONS,
	currentHp,
	damageTaken,
	dismissSummoned,
	dropStaleRounds,
	entryKey,
	entryMemberIds,
	fightGroups,
	initiativeEntries,
	isInLair,
	keepDamageTaken,
	mayRise,
	missingFromOrder,
	missingKey,
	monsterMaxHp,
	nextTurn,
	removeAbsent,
	removeCondition,
	removeEntry,
	resistLegendary,
	RISES_KEY,
	rollRecharge,
	rollSaves,
	rollSecondDie,
	SAVE_ABILITIES,
	setConditionRounds,
	setUsed,
	shownUsed,
	startCombat,
	summonIntoFight,
	tickConditions,
	toggleLair,
	toggleUseBox,
	usedCount,
	type Combat,
} from './combat'
import { addMonster, setGroupCount } from './encounterEdit'
import { EncounterStore, type Encounter, type EncounterGroup } from './encounterStore'
import { addNpcCondition, damageNpc, healNpc, npcConditions, npcCurrentHp, removeNpcCondition } from './npcCharacter'
import { dropsToZero, regenerationDue, regenerationOf } from './survival'
import { evasionTrait, hasMagicResistance, LEGENDARY_ACTIONS_KEY, legendaryResistance, trackedUses } from './trackedUses'

/* Seeded random fights through the same calls the fight screen makes, saved and read back after every step, compared with a second, simpler
   account of whose turn it is, who has how many HP and how many rounds are left. */
const FIGHTS = 200
const STEPS = 60

class MemoryStorage implements KeyValueStorage {
	private data = new Map<string, string>()
	getItem = (key: string): string | null => this.data.get(key) ?? null
	setItem = (key: string, value: string): void => void this.data.set(key, value)
	removeItem = (key: string): void => void this.data.delete(key)
}

function randomFrom(seed: number): () => number {
	let a = seed
	return () => {
		a = (a + 0x6d2b79f5) | 0
		let t = Math.imul(a ^ (a >>> 15), 1 | a)
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296
	}
}

const monsters = extractMonsters(JSON.parse(readFileSync(join(process.cwd(), 'data', 'monsters.json'), 'utf8')))
/** Half of the picks have a trait the fight treats specially. */
const special = monsters.filter((m) => regenerationOf(m) || hasMagicResistance(m) || (m.legendary ?? []).length > 0 || (m.trait ?? []).some((t) => /Fortitude|Evasion|Avoidance/.test(t.name ?? '')))
const byKey = new Map(monsters.map((m) => [`${m.name}|${m.source}`, m]))
const NPC_MAX = 28

interface Creature {
	hp: number
	max: number
	rises: boolean
	rounds: Record<string, number>
	conditions: string[]
}

function playFight(seed: number): string[] {
	const random = randomFrom(seed)
	const int = (from: number, to: number) => from + Math.floor(random() * (to - from + 1))
	const pick = <T,>(list: readonly T[]): T => list[int(0, list.length - 1)]!
	const d20 = () => int(1, 20)
	const log: string[] = []

	const characters = new CharacterStore(new MemoryStorage())
	const store = new EncounterStore(new MemoryStorage())
	const pickMonster = (): Monster => pick(random() < 0.5 ? special : monsters)
	let groups: EncounterGroup[] = []
	for (let i = int(0, 3); i >= 0; i--) groups = addMonster(groups, pickMonster())
	groups = groups.map((g) => {
		const sized = random() < 0.5 ? setGroupCount(g, int(2, 6)) : g
		return random() < 0.4 ? { ...sized, oneInitiative: !sized.oneInitiative } : sized
	})
	groups[0] = { ...groups[0]!, aiSummon: { name: 'Call', text: 'Calls.', monster: { name: 'Wolf', source: 'XMM' }, count: int(1, 4) } }
	const npcs = Array.from({ length: int(0, 2) }, (_, i) => {
		const made = characters.create({ name: `Npc ${i}`, classes: [{ className: 'Fighter', classSource: 'XPHB', subclass: null, level: 3 }] } as Parameters<CharacterStore['create']>[0])
		return { id: `n${i}`, characterId: made.id, name: made.name, cr: null }
	})
	let players = Array.from({ length: int(0, 4) }, (_, i) => `Player ${i}`)
	let encounter: Encounter = store.save(null, { name: 'Random', party: null, players, groups, npcs })

	const monsterOf = (g: EncounterGroup) => byKey.get(`${g.monster.name}|${g.monster.source}`)
	const maxOfGroup = (g: EncounterGroup) => monsterMaxHp(monsterOf(g))
	const all = () => fightGroups(encounter.groups, encounter.combat)
	const groupOf = (id: string) => all().find((g) => g.members.some((m) => m.id === id))
	const monster = (id: string) => monsterOf(groupOf(id)!)
	const maxOf = (id: string) => maxOfGroup(groupOf(id)!)
	const npcSheet = (id: string) => {
		const npc = encounter.npcs.find((n) => n.id === id)
		return npc && characters.list().find((c) => c.id === npc.characterId)
	}
	const npcDown = (id: string) => {
		const sheet = npcSheet(id)
		return !sheet || npcCurrentHp(sheet, NPC_MAX) === 0
	}

	const started = initiativeEntries(encounter.groups, players, (g) => (monsterOf(g) ? monsterInitiative(monsterOf(g)!) : 0), d20, npcs.map((n) => ({ id: n.id, bonus: 2 })), (g) => hasInitiativeAdvantage(monsterOf(g)))
	encounter = store.setCombat(encounter.id, startCombat(started.map((e) => (e.kind === 'player' && random() < 0.8 ? { ...e, initiative: d20() } : e)), encounter.groups, maxOfGroup))

	// The second account: creatures by id, the order as keys with the ids behind them.
	const model = new Map<string, Creature>()
	let turnKey = entryKey(encounter.combat!.order[0]!)
	let round = 1
	const enlist = (id: string, max: number) => model.set(id, { hp: max, max, rises: false, rounds: {}, conditions: [] })
	for (const g of encounter.groups) for (const m of g.members) enlist(m.id, maxOfGroup(g))
	for (const n of npcs) enlist(n.id, NPC_MAX)

	const fight = (): Combat => encounter.combat!
	const idsAt = (combat: Combat, i: number): string[] => {
		const entry = combat.order[i]!
		return entry.kind === 'player' ? [] : entry.kind === 'npc' ? [entry.npcId] : entryMemberIds(entry, all())
	}
	const out = (combat: Combat, i: number) => combat.order[i]!.kind !== 'player' && idsAt(combat, i).every((id) => model.get(id)!.hp === 0 && !model.get(id)!.rises)
	const pass = (combat: Combat, i: number) => {
		for (const id of idsAt(combat, i)) for (const [name, left] of Object.entries(model.get(id)!.rounds)) model.get(id)!.rounds[name] = Math.max(0, left - 1)
	}
	/** From place `at` on, the first creature that can act; those passed over end their turns too. */
	const advance = (combat: Combat, at: number) => {
		const count = combat.order.length
		const anyone = combat.order.some((_, i) => !out(combat, i))
		let i = at
		for (;;) {
			if (i === count) {
				i = 0
				round++
			}
			if (!anyone || !out(combat, i)) break
			pass(combat, i)
			i++
		}
		turnKey = entryKey(combat.order[i]!)
	}

	const problems: string[] = []
	const check = (label: string) => {
		log.push(label)
		const combat = fight()
		const bad = (text: string) => problems.push(`seed ${seed} step ${log.length} ${label}: ${text}`)
		const read = store.read()
		if (read.skipped || read.error || JSON.stringify(read.encounters[0]) !== JSON.stringify(encounter)) bad('differs after a reload')
		if (new Set(combat.order.map(entryKey)).size !== combat.order.length) bad('an entry is twice in the order')
		const covered = combat.order.flatMap((_, i) => idsAt(combat, i))
		if (new Set(covered).size !== covered.length) bad('a creature is twice in the order')
		if (combat.order.length > 0 && entryKey(combat.order[combat.turn]!) !== turnKey) bad(`turn of ${entryKey(combat.order[combat.turn]!)}, expected ${turnKey}`)
		if (combat.round !== round) bad(`round ${combat.round}, expected ${round}`)
		for (const [id, want] of model) {
			const sheet = npcSheet(id)
			if (!sheet && !groupOf(id)) continue
			const hp = sheet ? npcCurrentHp(sheet, NPC_MAX) : currentHp(combat, id, maxOf(id))
			if (hp !== want.hp) bad(`${id} has ${hp} HP, expected ${want.hp}`)
			if (!(hp! >= 0 && hp! <= want.max && Number.isInteger(hp))) bad(`${id} has ${hp} of ${want.max} HP`)
			const conditions = sheet ? npcConditions(sheet) : (combat.conditions[id] ?? [])
			if ([...conditions].sort().join() !== [...want.conditions].sort().join()) bad(`${id} has ${conditions.join()}, expected ${want.conditions.join()}`)
			const rounds = combat.conditionRounds?.[id] ?? {}
			const sorted = (r: Record<string, number>) => JSON.stringify(Object.entries(r).sort())
			if (sorted(rounds) !== sorted(want.rounds)) bad(`${id} counts ${sorted(rounds)}, expected ${sorted(want.rounds)}`)
			if (!sheet && mayRise(combat, id) !== (want.hp === 0 && want.rises)) bad(`${id} rises ${mayRise(combat, id)}`)
		}
	}
	const set = (combat: Combat) => {
		encounter = store.setCombat(encounter.id, combat)
	}
	const saveSetup = (next: EncounterGroup[], left = encounter.npcs) => {
		const old = fight()
		const combat = removeAbsent(keepDamageTaken(old, encounter.groups, next, maxOfGroup), next, left.map((n) => n.id), players, (id) => !left.some((n) => n.id === id) || npcDown(id))
		encounter = store.save(encounter.id, { name: encounter.name, party: null, players, groups: next, npcs: left, combat })
		const kept = new Set(combat.order.map(entryKey))
		const place = old.order.slice(0, old.turn).filter((e) => kept.has(entryKey(e))).length
		if (!kept.has(turnKey) && combat.order.length > 0) advance(combat, place)
	}
	const targets = () => {
		const inFight = fight().order.flatMap((_, i) => idsAt(fight(), i)).filter((id) => groupOf(id) || npcSheet(id))
		const chosen = inFight.filter(() => random() < 0.35)
		return { memberIds: chosen.filter((id) => groupOf(id)), npcIds: chosen.filter((id) => !groupOf(id)) }
	}

	check('start')
	for (let step = 0; step < STEPS && problems.length === 0; step++) {
		const combat = fight()
		const act = random()
		const { memberIds, npcIds } = targets()
		if (act < 0.35) {
			if (combat.order.length === 0) continue
			pass(combat, combat.turn)
			advance(combat, combat.turn + 1)
			const fresh = encounter.npcs.reduce((next, n) => dropStaleRounds(next, n.id, npcConditions(npcSheet(n.id)!)), combat)
			set(nextTurn(tickConditions(fresh, all(), npcDown), all(), npcDown))
			for (const id of idsAt(fight(), fight().turn)) {
				if (usedCount(fight(), id, LEGENDARY_ACTIONS_KEY) !== 0) problems.push(`seed ${seed}: ${id} starts its turn without its legendary actions`)
				const due = groupOf(id) && regenerationDue(fight(), id, monster(id), maxOf(id))
				if (!due || random() < 0.3) continue
				const state = model.get(id)!
				if (random() < 0.7) {
					set(setUsed(applyHeal(fight(), [id], due.amount, maxOf), id, RISES_KEY, 0))
					state.hp = Math.min(state.max, state.hp + due.amount)
				} else if (state.hp === 0) set(setUsed(fight(), id, RISES_KEY, 0))
				else continue
				state.rises = false
			}
			check('next turn')
		} else if (act < 0.55) {
			const ability = random() < 0.6 ? pick(SAVE_ABILITIES) : null
			let rolled = combat
			if (ability) {
				rolled = rollSaves(combat, [...memberIds, ...npcIds.filter((id) => !npcDown(id))], ability, int(8, 20), (id) => (groupOf(id) ? (monster(id) ? monsterSave(monster(id)!, ability).bonus : 0) : 2), d20, (id) => groupOf(id) !== undefined && hasMagicResistance(monster(id)))
				for (const id of memberIds) {
					if (random() < 0.5) rolled = rollSecondDie(rolled, id, d20)
					const use = monster(id) && legendaryResistance(trackedUses(monster(id)!, isInLair(rolled, id)))
					const before = use ? usedCount(rolled, id, use.key) : 0
					if (use && random() < 0.5) rolled = resistLegendary(rolled, id, use.key, use.total)
					// Leaving the lair lowers the total under what is already used.
					if (use && usedCount(rolled, id, use.key) > Math.max(before, use.total)) problems.push(`seed ${seed}: Legendary Resistance over its limit`)
				}
			}
			const amount = pick([1, int(2, 12), int(10, 60), 500])
			const onSuccess = pick(['half', 'none'] as const)
			const evades = (id: string) => rolled.saveResults[id] !== undefined && evasionTrait(monster(id), rolled.saveResults[id]!.ability) !== null
			for (const id of [...memberIds, ...npcIds]) {
				const state = model.get(id)!
				const success = ability !== null && rolled.saveResults[id]?.success === true
				let taken = success ? (onSuccess === 'half' ? Math.floor(amount / 2) : 0) : amount
				if (ability !== null && groupOf(id) && rolled.saveResults[id] && onSuccess === 'half' && evades(id)) taken = success ? 0 : Math.floor(amount / 2)
				if (state.hp > 0 && taken >= state.hp && groupOf(id) && regenerationOf(monster(id))?.atZero) state.rises = true
				state.hp = Math.max(0, state.hp - taken)
			}
			for (const id of npcIds) damageNpc(characters, npcSheet(id)!, NPC_MAX, damageTaken(rolled, id, amount, ability !== null, onSuccess))
			const damaged = applyDamage(rolled, memberIds, amount, ability !== null, onSuccess, maxOf, npcIds, evades)
			set(dropsToZero(rolled, damaged, memberIds, monster, maxOf, (id) => damageTaken(rolled, id, amount, ability !== null, onSuccess, evades(id))).combat)
			check(`damage ${amount}`)
		} else if (act < 0.63) {
			const amount = pick([1, int(2, 30), 1000])
			for (const id of npcIds) healNpc(characters, npcSheet(id)!, NPC_MAX, amount)
			for (const id of [...memberIds, ...npcIds]) model.get(id)!.hp = Math.min(model.get(id)!.max, model.get(id)!.hp + amount)
			set(applyHeal(combat, memberIds, amount, maxOf))
			check(`heal ${amount}`)
		} else if (act < 0.76) {
			const name = pick(COMBAT_CONDITIONS)
			const rounds = random() < 0.7 ? int(1, 5) : null
			const stale = npcIds.filter((id) => !npcConditions(npcSheet(id)!).includes(name))
			for (const id of npcIds) addNpcCondition(characters, npcSheet(id)!, name)
			const added = addCondition(combat, memberIds, name)
			set(rounds === null ? setConditionRounds(added, stale, name, null) : setConditionRounds(added, [...memberIds, ...npcIds], name, rounds))
			for (const id of [...memberIds, ...npcIds]) {
				const state = model.get(id)!
				if (!state.conditions.includes(name)) state.conditions.push(name)
				if (rounds !== null) state.rounds[name] = rounds
			}
			check(`${name} for ${rounds}`)
		} else if (act < 0.81) {
			for (const id of [...memberIds, ...npcIds]) {
				const state = model.get(id)!
				const name = state.conditions[0]
				if (!name) continue
				if (groupOf(id)) set(removeCondition(fight(), id, name))
				else {
					removeNpcCondition(characters, npcSheet(id)!, name)
					set(setConditionRounds(fight(), [id], name, null))
				}
				state.conditions.shift()
				delete state.rounds[name]
			}
			check('conditions off')
		} else if (act < 0.87) {
			for (const id of memberIds) {
				if (random() < 0.3) set(toggleLair(fight(), id))
				const uses = monster(id) ? trackedUses(monster(id)!, isInLair(fight(), id)) : []
				if (uses.length === 0) continue
				const use = pick(uses)
				set(use.recharge !== undefined && usedCount(fight(), id, use.key) > 0 ? rollRecharge(fight(), id, use.key, use.recharge, () => int(1, 6)).combat : toggleUseBox(fight(), id, use.key, int(0, use.total - 1)))
				if (shownUsed(fight(), id, use.key, use.total) > use.total) problems.push(`seed ${seed}: ${use.name} over its limit`)
			}
			check('uses')
		} else if (act < 0.91) {
			const summoner = encounter.groups.find((g) => g.aiSummon)?.members[0]
			if (!summoner || !combat.order.some((e) => entryMemberIds(e, all()).includes(summoner.id))) continue
			const summoned = summonedGroup(encounter.groups.find((g) => g.aiSummon)!.aiSummon!, summoner.id, all())
			set(summonIntoFight(setUsed(combat, summoner.id, AI_SUMMON_KEY, 1), summoned, all(), maxOfGroup(summoned)))
			for (const m of summoned.members) enlist(m.id, maxOfGroup(summoned))
			check('summon')
		} else if (act < 0.94) {
			// Taken out: a summoned group is dismissed, a deleted NPC removed.
			const summoned = fight().summoned?.[0]
			const npc = encounter.npcs[0]
			if (!summoned && !npc) continue
			const at = combat.order.findIndex((e) => (summoned ? e.kind !== 'player' && e.kind !== 'npc' && e.groupId === summoned.id : e.kind === 'npc' && e.npcId === npc!.id))
			const acting = at === combat.turn
			const before = all()
			const after = summoned ? dismissSummoned(combat, summoned.id, before, npcDown) : removeEntry(combat, `n:${npc!.id}`, before, npcDown)
			if (acting && after.order.length > 0) advance(after, at)
			if (summoned) set(after)
			else encounter = store.save(encounter.id, { name: encounter.name, party: null, players, groups: encounter.groups, npcs: encounter.npcs.slice(1), combat: after })
			check('taken out')
		} else if (act < 0.97) {
			let next = encounter.groups
			if (random() < 0.4) next = addMonster(next, pickMonster())
			else next = next.map((g) => (random() < 0.5 ? setGroupCount(g, int(1, 6)) : g))
			if (next.length > 1 && random() < 0.3) next = next.slice(1)
			for (const g of next) for (const m of g.members) if (!model.has(m.id)) enlist(m.id, maxOfGroup(g))
			if (random() < 0.4) players = random() < 0.5 ? players.slice(1) : [...players, `Late ${step}`]
			saveSetup(next, random() < 0.2 ? encounter.npcs.slice(1) : encounter.npcs)
			if (fight().order.some((e, i) => e.kind !== 'player' && idsAt(fight(), i).length === 0)) problems.push(`seed ${seed}: a removed creature stays in the order`)
			check('setup changed')
		} else {
			for (let guard = 0; guard < 50; guard++) {
				const missing = missingFromOrder(fight(), all(), encounter.npcs.map((n) => n.id), players)[0]
				if (!missing) break
				const group = missing.kind === 'npc' || missing.kind === 'player' ? undefined : all().find((g) => g.id === missing.groupId)
				const empty = fight().order.length === 0
				const joined = missing.kind === 'join' && turnKey === missing.into ? `g:${missing.groupId}` : null
				set(addToOrder(fight(), missing, missing.kind === 'player' && random() < 0.3 ? null : d20(), group && monsterOf(group) ? monsterInitiative(monsterOf(group)!) : 0))
				if (joined) turnKey = joined
				if (empty) turnKey = entryKey(fight().order[0]!)
				check(`added ${missingKey(missing)}`)
			}
			if (missingFromOrder(fight(), all(), encounter.npcs.map((n) => n.id), players).length > 0) problems.push(`seed ${seed}: somebody cannot be added`)
		}
	}
	return problems
}

describe('seeded random fights', () => {
	it('keep the turn order, HP, conditions and rounds, also after a reload', () => {
		const problems = Array.from({ length: FIGHTS }, (_, seed) => playFight(seed + 1)).flat()
		expect({ count: problems.length, first: problems.slice(0, 12) }).toEqual({ count: 0, first: [] })
	}, 120_000)
})
