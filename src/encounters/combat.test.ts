import { describe, expect, it } from 'vitest'
import {
	addCondition,
	addToOrder,
	applyDamage,
	missingFromOrder,
	removeAbsent,
	removeEntry,
	saveWarning,
	applyHeal,
	entryKey,
	flipSave,
	initiativeEntries,
	isCombat,
	keepDamageTaken,
	nextTurn,
	removeCondition,
	setConditionRounds,
	tickConditions,
	dropStaleRounds,
	rollSaves,
	sortInitiative,
	startCombat,
	toggleAdv,
	type Combat,
	type InitiativeEntry,
} from './combat'
import { isIncapacitated } from '../conditions/conditions'
import type { EncounterGroup } from './encounterStore'

const wolves: EncounterGroup = {
	id: 'gw',
	monster: { name: 'Wolf', source: 'XMM' },
	oneInitiative: true,
	members: [1, 2, 3].map((n) => ({ id: `w${n}`, name: `Wolf ${n}` })),
}
describe('keepDamageTaken (D464)', () => {
	const combat = (hp: Record<string, number>): Combat => ({ round: 1, turn: 0, order: [], hp, conditions: {}, adv: {}, saveResults: {} })
	const maxOf = (group: EncounterGroup): number => (group.cr === '3' ? 27 : 11)
	const big = { ...wolves, cr: '3' }

	it('moves HP by the change of the maximum, both ways, and leaves a down member down', () => {
		expect(keepDamageTaken(combat({ w1: 11, w2: 4, w3: 0 }), [wolves], [big], maxOf).hp).toEqual({ w1: 27, w2: 20, w3: 0 })
		expect(keepDamageTaken(combat({ w1: 27, w2: 20, w3: 5 }), [big], [wolves], maxOf).hp).toEqual({ w1: 11, w2: 4, w3: 0 })
	})

	it('changes nothing for a group with the same CR', () => {
		expect(keepDamageTaken(combat({ w1: 7 }), [wolves], [wolves], maxOf).hp).toEqual({ w1: 7 })
	})
})

const alpha: EncounterGroup = { id: 'gd', monster: { name: 'Dire Wolf', source: 'XMM' }, oneInitiative: false, members: [{ id: 'd1', name: 'Alpha' }] }
const groups = [wolves, alpha]
const sequence = (...values: number[]) => () => values.shift() ?? 10

describe('initiative', () => {
	it('one entry per one-roll group, one per member otherwise, players blank', () => {
		const entries = initiativeEntries(groups, ['Ana'], (group) => (group.id === 'gw' ? 2 : 3), sequence(10, 15))
		expect(entries).toEqual([
			{ kind: 'group', groupId: 'gw', initiative: 12, bonus: 2 },
			{ kind: 'member', groupId: 'gd', memberId: 'd1', initiative: 18, bonus: 3 },
			{ kind: 'player', name: 'Ana', initiative: null },
		])
		const split = initiativeEntries([{ ...wolves, oneInitiative: false }], [], () => 0, sequence(1, 2, 3))
		expect(split.map(entryKey)).toEqual(['m:w1', 'm:w2', 'm:w3'])
	})

	it('sorts by total, ties by higher bonus, then players first; blank players last in list order', () => {
		const entries: InitiativeEntry[] = [
			{ kind: 'player', name: 'Blank1', initiative: null },
			{ kind: 'member', groupId: 'a', memberId: 'low', initiative: 14, bonus: 1 },
			{ kind: 'player', name: 'Ana', initiative: 14 },
			{ kind: 'member', groupId: 'a', memberId: 'high', initiative: 14, bonus: 3 },
			{ kind: 'player', name: 'Blank2', initiative: null },
			{ kind: 'player', name: 'Bor', initiative: 20 },
		]
		expect(sortInitiative(entries).map(entryKey)).toEqual(['p:Bor', 'p:Ana', 'm:high', 'm:low', 'p:Blank1', 'p:Blank2'])
	})

	it('starts at round 1, turn 0, every member at max HP, and validates', () => {
		const combat = startCombat(initiativeEntries(groups, ['Ana'], () => 2, sequence(5, 18)), groups, (group) => (group.id === 'gw' ? 11 : 22))
		expect(combat.order.map(entryKey)).toEqual(['m:d1', 'g:gw', 'p:Ana'])
		expect(combat.hp).toEqual({ w1: 11, w2: 11, w3: 11, d1: 22 })
		expect(combat.round).toBe(1)
		expect(isCombat(combat)).toBe(true)
		expect(isCombat({ ...combat, turn: 3 })).toBe(false)
	})
})

function combatOf(order: InitiativeEntry[], hp: Record<string, number>): Combat {
	return { round: 1, turn: 0, order, hp, conditions: {}, adv: {}, saveResults: {} }
}

const ORDER: InitiativeEntry[] = [
	{ kind: 'player', name: 'Ana', initiative: 20 },
	{ kind: 'group', groupId: 'gw', initiative: 15, bonus: 2 },
	{ kind: 'member', groupId: 'gd', memberId: 'd1', initiative: 10, bonus: 2 },
]

describe('add to initiative (D444)', () => {
	it('lists members, groups and NPCs not in the order; a one-roll group that grew joins its own entry', () => {
		const grown: EncounterGroup = { ...alpha, oneInitiative: true, members: [...alpha.members, { id: 'd2', name: 'Alpha 2' }] }
		const pack: EncounterGroup = { ...wolves, id: 'gp', members: [{ id: 'p1', name: 'Wolf 7' }, { id: 'p2', name: 'Wolf 8' }] }
		const solo: EncounterGroup = { ...alpha, id: 'gs', members: [{ id: 's1', name: 'Solo' }] }
		const combat = { ...combatOf(ORDER, {}), turn: 1 }
		const missing = missingFromOrder(combat, [wolves, grown, pack, solo], ['n1'])
		expect(missing).toEqual([
			{ kind: 'join', groupId: 'gd', memberIds: ['d2'], into: 'm:d1' },
			{ kind: 'group', groupId: 'gp' },
			{ kind: 'member', groupId: 'gs', memberId: 's1' },
			{ kind: 'npc', npcId: 'n1' },
		])
		const joined = addToOrder(combat, missing[0], 0, 0)
		expect(joined.order[2]).toEqual({ kind: 'group', groupId: 'gd', initiative: 10, bonus: 2 })
		expect(joined.turn).toBe(1)
	})

	it('inserts by initiative without changing whose turn it is or the round', () => {
		const combat = { ...combatOf(ORDER, {}), turn: 1, round: 3 }
		const early = addToOrder(combat, { kind: 'npc', npcId: 'n1' }, 18, 1)
		expect(early.order.map(entryKey)).toEqual(['p:Ana', 'n:n1', 'g:gw', 'm:d1'])
		expect(early.order[early.turn]).toEqual(ORDER[1])
		expect(early.round).toBe(3)
		const late = addToOrder(combat, { kind: 'member', groupId: 'gs', memberId: 's1' }, 10, 1)
		expect(late.order.map(entryKey)).toEqual(['p:Ana', 'g:gw', 'm:d1', 'm:s1'])
		expect(late.turn).toBe(1)
	})
})

describe('the setup changed during the fight (D511)', () => {
	it('a player missing from the order can be added, without a number as the last one', () => {
		const combat = { ...combatOf(ORDER, {}), turn: 1 }
		expect(missingFromOrder(combat, [wolves, alpha], [], ['Ana', 'Cid'])).toEqual([{ kind: 'player', name: 'Cid' }])
		expect(addToOrder(combat, { kind: 'player', name: 'Cid' }, null, 0).order.map(entryKey)).toEqual(['p:Ana', 'g:gw', 'm:d1', 'p:Cid'])
		const tied = addToOrder(combat, { kind: 'player', name: 'Cid' }, 15, 0)
		expect(tied.order.map(entryKey)).toEqual(['p:Ana', 'p:Cid', 'g:gw', 'm:d1'])
		expect(tied.order[tied.turn]).toEqual(ORDER[1])
	})

	it('whoever left the setup leaves the order; the turn passes on only when the acting one left', () => {
		const combat = { ...combatOf(ORDER, {}), turn: 1, round: 2 }
		const without = removeAbsent(combat, [wolves, alpha], [], [])
		expect(without.order.map(entryKey)).toEqual(['g:gw', 'm:d1'])
		expect(without.turn).toBe(0)
		const passed = removeAbsent(combat, [alpha], [], ['Ana'])
		expect(passed.order[passed.turn]).toEqual(ORDER[2])
		expect(passed.round).toBe(2)
		const wrapped = removeAbsent({ ...combat, turn: 2 }, [wolves], [], ['Ana'])
		expect([wrapped.turn, wrapped.round]).toEqual([0, 3])
		expect(removeAbsent(combat, [wolves, alpha], [], ['Ana'])).toEqual(combat)
	})
})

describe('rounds of creatures at 0 HP (D485)', () => {
	const pair: InitiativeEntry[] = ['d1', 's1', 't1'].map((id) => ({ kind: 'member', groupId: `g-${id}`, memberId: id, initiative: 10, bonus: 0 }))
	const own = ['d1', 's1', 't1'].map((id): EncounterGroup => ({ ...alpha, id: `g-${id}`, members: [{ id, name: id }] }))
	const rounds = { d1: { Prone: 3 }, s1: { Prone: 3 }, t1: { Prone: 3 } }

	it('with everybody down only the acting one loses a round, as the turn moves by one place', () => {
		const combat = { ...combatOf(pair, { d1: 0, s1: 0, t1: 0 }), conditionRounds: rounds }
		expect(tickConditions(combat, own).conditionRounds).toEqual({ ...rounds, d1: { Prone: 2 } })
	})

	it('taking out the acting creature passes over a down one, whose round passes', () => {
		const combat = { ...combatOf(pair, { d1: 5, s1: 0, t1: 5 }), conditionRounds: rounds }
		const after = removeEntry(combat, 'm:d1', own)
		expect(entryKey(after.order[after.turn]!)).toBe('m:t1')
		expect(after.conditionRounds).toEqual({ ...rounds, s1: { Prone: 2 } })
	})
})

describe('save warnings (D444)', () => {
	it('auto-fail on STR and DEX for Paralyzed, Petrified, Stunned, Unconscious; Restrained gives DEX disadvantage', () => {
		expect(saveWarning('dex', ['Stunned'])).toBe('auto-fail (Stunned)')
		expect(saveWarning('str', ['Prone', 'Paralyzed'])).toBe('auto-fail (Paralyzed)')
		expect(saveWarning('con', ['Stunned'])).toBeNull()
		expect(saveWarning('dex', ['Restrained'])).toBe('disadvantage (Restrained)')
		expect(saveWarning('str', ['Restrained'])).toBeNull()
		expect(saveWarning('dex', ['Restrained', 'Unconscious'])).toBe('auto-fail (Unconscious)')
	})
})

describe('next turn', () => {
	it('advances and wraps into the next round', () => {
		const hp = { w1: 11, w2: 11, w3: 11, d1: 22 }
		let combat = combatOf(ORDER, hp)
		combat = nextTurn(combat, groups)
		expect([combat.turn, combat.round]).toEqual([1, 1])
		combat = nextTurn(nextTurn(combat, groups), groups)
		expect([combat.turn, combat.round]).toEqual([0, 2])
	})

	it('skips an entry whose every member is down, not one with a member standing', () => {
		const partly = combatOf(ORDER, { w1: 0, w2: 0, w3: 1, d1: 22 })
		expect(nextTurn(partly, groups).turn).toBe(1)
		const wolvesDown = combatOf(ORDER, { w1: 0, w2: 0, w3: 0, d1: 22 })
		expect(nextTurn(wolvesDown, groups).turn).toBe(2)
		const lastDown = { ...combatOf(ORDER, { w1: 5, w2: 0, w3: 0, d1: 0 }), turn: 1 }
		const wrapped = nextTurn(lastDown, groups)
		expect([wrapped.turn, wrapped.round]).toEqual([0, 2])
	})
})

describe('saves, damage and healing', () => {
	const max = (id: string) => (id === 'd1' ? 22 : 11)

	it('rolls with advantage, skips the down, compares to the DC', () => {
		const base = toggleAdv(combatOf(ORDER, { w1: 11, w2: 11, w3: 0, d1: 22 }), 'w2')
		const rolled = rollSaves(base, ['w1', 'w2', 'w3'], 'dex', 13, () => 2, sequence(10, 5, 12))
		expect(rolled.saveResults).toEqual({ w1: { ability: 'dex', total: 12, success: false }, w2: { ability: 'dex', total: 14, success: true } })
		expect(flipSave(rolled, 'w1').saveResults.w1.success).toBe(true)
	})

	it('failed takes full, succeeded half rounded down or none, no save full to all; results clear', () => {
		const withSaves: Combat = {
			...combatOf(ORDER, { w1: 11, w2: 11, w3: 11, d1: 22 }),
			saveResults: { w1: { ability: 'dex', total: 8, success: false }, w2: { ability: 'dex', total: 15, success: true } },
		}
		const half = applyDamage(withSaves, ['w1', 'w2', 'w3'], 7, true, 'half', max)
		expect(half.hp).toMatchObject({ w1: 4, w2: 8, w3: 4 })
		expect(half.saveResults).toEqual({})
		expect(applyDamage(withSaves, ['w2'], 7, true, 'none', max).hp.w2).toBe(11)
		expect(applyDamage(withSaves, ['w1', 'w2'], 7, false, 'half', max).hp).toMatchObject({ w1: 4, w2: 4 })
		expect(applyDamage(withSaves, ['d1'], 50, true, 'half', max).hp.d1).toBe(0)
	})

	it('heal clamps at max; conditions add once and remove', () => {
		const hurt = combatOf(ORDER, { w1: 3, d1: 20 })
		expect(applyHeal(hurt, ['w1', 'd1'], 5, max).hp).toMatchObject({ w1: 8, d1: 22 })
		const prone = addCondition(addCondition(hurt, ['w1', 'w2'], 'Prone'), ['w1'], 'Prone')
		expect(prone.conditions).toEqual({ w1: ['Prone'], w2: ['Prone'] })
		expect(removeCondition(prone, 'w1', 'Prone').conditions).toEqual({ w2: ['Prone'] })
	})
})

describe('D485 condition rounds', () => {
	const order: InitiativeEntry[] = [
		{ kind: 'group', groupId: 'gw', initiative: 15, bonus: 2 },
		{ kind: 'npc', npcId: 'n1', initiative: 10, bonus: 0 },
	]
	const poisoned = setConditionRounds(addCondition(startCombat(order, [wolves], () => 11), ['w1', 'w2'], 'Poisoned'), ['w1', 'n1'], 'Poisoned', 1)

	it('counts down only for the creature whose turn ends, stops at 0 and never removes the condition', () => {
		const once = tickConditions(poisoned, [wolves])
		expect(once.conditionRounds).toEqual({ w1: { Poisoned: 0 }, n1: { Poisoned: 1 } })
		const twice = tickConditions(once, [wolves])
		expect(twice.conditionRounds).toEqual(once.conditionRounds)
		expect(twice.conditions).toEqual({ w1: ['Poisoned'], w2: ['Poisoned'] })
		expect(tickConditions({ ...once, turn: 1 }, [wolves]).conditionRounds).toEqual({ w1: { Poisoned: 0 }, n1: { Poisoned: 0 } })
	})

	it('a creature skipped because it is down loses its round too', () => {
		const down = (id: string) => id === 'n1'
		expect(tickConditions(poisoned, [wolves], down).conditionRounds).toEqual({ w1: { Poisoned: 0 }, n1: { Poisoned: 0 } })
	})

	it('a count whose condition is gone from the NPC sheet is dropped', () => {
		expect(dropStaleRounds(poisoned, 'n1', ['Poisoned'])).toBe(poisoned)
		expect(dropStaleRounds(poisoned, 'n1', []).conditionRounds).toEqual({ w1: { Poisoned: 1 } })
	})

	it('nextTurn alone does not count, so taking a creature out of the fight costs nobody a round', () => {
		expect(nextTurn(poisoned, [wolves]).conditionRounds).toEqual(poisoned.conditionRounds)
	})

	it('a removed condition takes its count with it', () => {
		const removed = removeCondition(poisoned, 'w1', 'Poisoned')
		expect(removed.conditionRounds).toEqual({ n1: { Poisoned: 1 } })
		expect('conditionRounds' in setConditionRounds(removed, ['n1'], 'Poisoned', null)).toBe(false)
	})

	it('isCombat accepts counts, their absence, and rejects a broken one', () => {
		expect(isCombat(poisoned)).toBe(true)
		expect(isCombat(startCombat(order, [wolves], () => 11))).toBe(true)
		expect(isCombat({ ...poisoned, conditionRounds: { w1: { Poisoned: -1 } } })).toBe(false)
	})
})

describe('monster traits in the fight (D489)', () => {
	const saved = (success: boolean): Combat => ({ round: 1, turn: 0, order: [], hp: { a: 50 }, conditions: {}, adv: {}, saveResults: { a: { ability: 'dex', total: 12, success } } })
	const hpAfter = (combat: Combat, onSuccess: 'half' | 'none', saveChosen = true) => applyDamage(combat, ['a'], 21, saveChosen, onSuccess, () => 50, [], () => true).hp.a

	it('Evasion: nothing on a success, half on a failure, and only where a success halves', () => {
		expect(hpAfter(saved(true), 'half')).toBe(50)
		expect(hpAfter(saved(false), 'half')).toBe(40)
		expect(hpAfter(saved(false), 'none')).toBe(29)
		expect(hpAfter(saved(false), 'half', false)).toBe(29)
	})

	it('Incapacitated covers the conditions that include it', () => {
		expect(isIncapacitated(['Prone', 'Stunned'])).toBe(true)
		expect(isIncapacitated(['Incapacitated'])).toBe(true)
		expect(isIncapacitated(['Prone', 'Restrained'])).toBe(false)
	})

	it('advantage on initiative rolls two d20 and keeps the higher', () => {
		const group = { id: 'g', monster: { name: 'First-Year Student', source: 'SCC' }, oneInitiative: false, members: [{ id: 'a', name: 'Student' }] }
		const rolls = [4, 17]
		expect(initiativeEntries([group], [], () => 1, () => rolls.shift()!, [], () => true)[0]!.initiative).toBe(18)
	})
})
