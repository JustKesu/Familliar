import { describe, expect, it } from 'vitest'
import type { SpellTurn } from './npcCr'
import { dieThreshold, estimateFight, estimatedMember, fightEstimate, hitChance, monsterCombatant, sheetCombatant, type Combatant } from './fightEstimate'
import type { CrStatRow } from './npcCr'

// Rows as printed from data/cr-statistics.json by an investigation script (GEN-1).
const ROWS: CrStatRow[] = [
	{ cr: '1/4', crNumber: 0.25, ac: 13, hpMin: 36, hpMax: 49, attackBonus: 3, dprMin: 4, dprMax: 5, saveDc: 13 },
	{ cr: '1', crNumber: 1, ac: 13, hpMin: 71, hpMax: 85, attackBonus: 3, dprMin: 9, dprMax: 14, saveDc: 13 },
	{ cr: '2', crNumber: 2, ac: 13, hpMin: 86, hpMax: 100, attackBonus: 3, dprMin: 15, dprMax: 20, saveDc: 13 },
	{ cr: '5', crNumber: 5, ac: 15, hpMin: 131, hpMax: 145, attackBonus: 6, dprMin: 33, dprMax: 38, saveDc: 15 },
]
const WOLF = { hp: { average: 11, formula: '2d8+2' }, ac: [13], crNumber: 0.25 }
const save = (hp: number, dpr: number): Combatant => ({ hp, ac: 10, dpr, bonus: 0, kind: 'save' })

describe('hitChance', () => {
	it('is (21 + bonus - AC) / 20, clamped to 0.05-0.95; a save is 0.65', () => {
		expect(hitChance(3, 13, 'attack')).toBeCloseTo(0.55)
		expect(hitChance(30, 10, 'attack')).toBe(0.95)
		expect(hitChance(-10, 30, 'attack')).toBe(0.05)
		expect(hitChance(-10, 30, 'save')).toBe(0.65)
	})
})

describe('combatants', () => {
	it('monster: own HP average and AC, DPR midpoint and bonus from its CR row', () => {
		expect(monsterCombatant(WOLF, ROWS)).toEqual({ hp: 11, ac: 13, dpr: 4.5, bonus: 3, kind: 'attack' })
		expect(monsterCombatant({ ...WOLF, ac: [{ ac: 15, from: ['natural armor'] }] }, ROWS)?.ac).toBe(15)
		expect(monsterCombatant({ ...WOLF, hp: { formula: '2d8' } }, ROWS)).toBeNull()
		expect(monsterCombatant({ ...WOLF, crNumber: 30 }, ROWS)).toBeNull()
	})

	it('party member without a sheet: 8 x L HP, AC 13 + PB, half the CR = L midpoint', () => {
		expect(estimatedMember(2, ROWS)).toEqual({ hp: 16, ac: 15, dpr: 8.75, bonus: 3, kind: 'attack' })
		expect(estimatedMember(5, ROWS)).toEqual({ hp: 40, ac: 16, dpr: 17.75, bonus: 6, kind: 'attack' })
	})

	it('sheet: max HP, AC and offence; unknown max HP leaves it out', () => {
		expect(sheetCombatant({ maxHp: 20, ac: 12 }, { dpr: 7, bonus: 13, kind: 'save' })).toEqual({ hp: 20, ac: 12, dpr: 7, bonus: 13, kind: 'save' })
		expect(sheetCombatant({ maxHp: null, ac: 12 }, { dpr: 7, bonus: 5, kind: 'attack' })).toBeNull()
		expect(sheetCombatant({ maxHp: 0, ac: 12 }, { dpr: 7, bonus: 5, kind: 'attack' })).toBeNull()
	})
})

describe('estimateFight', () => {
	it('6 wolves vs 4 x level 2', () => {
		const member = estimatedMember(2, ROWS)!
		const wolf = monsterCombatant(WOLF, ROWS)!
		const result = estimateFight([member, member, member, member], Array.from({ length: 6 }, () => wolf))!
		expect(result.partyDpr).toBeCloseTo(19.25)
		expect(result.enemyHp).toBe(66)
		expect(result.rounds).toBe(3)
		expect(result.length).toBe('Medium')
		expect(result.enemyDamage).toBeCloseTo(24.3)
		expect(result.danger).toBe('Someone will likely drop')
	})

	it('length labels from rounds = enemy HP / party DPR, at least 1', () => {
		const party = [save(100, 20)] // 13 expected DPR
		expect(estimateFight(party, [save(1, 1)])!.rounds).toBe(1)
		expect(estimateFight(party, [save(26, 1)])!.length).toBe('Short')
		expect(estimateFight(party, [save(39, 1)])).toMatchObject({ rounds: 3, length: 'Medium' })
		expect(estimateFight(party, [save(65, 1)])).toMatchObject({ rounds: 5, length: 'Long' })
	})

	it('danger labels from enemy damage x (rounds + 1) / 2 against party HP and the weakest member', () => {
		const party = [save(40, 10), save(20, 10)] // 1 round vs 13 HP, party HP 60, weakest 20
		const danger = (dpr: number) => estimateFight(party, [save(13, dpr)])!.danger
		expect(danger(100)).toBe('Party could die')
		expect(danger(50)).toBe('Someone will likely drop')
		expect(danger(30)).toBe('Someone might drop')
		expect(danger(10)).toBe('Nobody should drop')
	})

	it('D444: "could die" needs max(0.75 x party HP, 2 x weakest), so parties of 1 and 2 reach all four labels; 4 keep the old labels', () => {
		// Every party deals 13 expected DPR, so one 13 HP enemy falls in 1 round and enemy damage = 0.65 x its DPR.
		const labels = (party: Combatant[]) => [100, 50, 30, 10].map((dpr) => estimateFight(party, [save(13, dpr)])!.danger)
		const all = ['Party could die', 'Someone will likely drop', 'Someone might drop', 'Nobody should drop']
		expect(labels([save(20, 20)])).toEqual(all)
		expect(labels([save(20, 10), save(20, 10)])).toEqual(all)
		expect(labels(Array.from({ length: 4 }, () => save(20, 5)))).toEqual(all)
		// 4 x 20 HP: 52 damage is under 0.75 x 80 = 60, as before D444.
		expect(estimateFight(Array.from({ length: 4 }, () => save(20, 5)), [save(13, 80)])!.danger).toBe('Someone will likely drop')
		expect(dieThreshold(80, 20)).toBe(60)
		expect(dieThreshold(40, 20)).toBe(40)
	})

	it('no estimate with an empty side or no party damage', () => {
		expect(estimateFight([], [save(10, 1)])).toBeNull()
		expect(estimateFight([save(10, 1)], [])).toBeNull()
		expect(estimateFight([save(10, 0)], [save(10, 1)])).toBeNull()
	})
})

describe('fightEstimate', () => {
	const base = { rows: ROWS, party: null, sheets: [], deletedSheets: 0, monsters: [WOLF], npcs: [] }

	it('sheets plus estimated members for the rest of the party size', () => {
		const sheet: Combatant = { hp: 30, ac: 16, dpr: 10, bonus: 5, kind: 'attack' }
		const result = fightEstimate({ ...base, party: { size: 4, level: 2 }, sheets: [sheet, null], deletedSheets: 1 })
		// sheet 10 x 0.65 + 2 estimated x 8.75 x 0.55; the sheet without numbers still takes a seat
		expect(result.estimate!.partyDpr).toBeCloseTo(16.125)
		expect(result.notes).toEqual(['1 party sheet deleted, ignored', '1 party sheet without max HP, AC or damage left out'])
	})

	it('no sheets and no party gives no estimate', () => {
		expect(fightEstimate(base)).toEqual({ estimate: null, notes: ['Add party size and level or party sheets'] })
	})

	it('unknown monsters and NPCs without max HP are left out with a note', () => {
		const npc = sheetCombatant({ maxHp: null, ac: 12 }, { dpr: 5, bonus: 4, kind: 'attack' })
		const result = fightEstimate({ ...base, party: { size: 4, level: 2 }, monsters: [undefined, WOLF], npcs: [npc] })
		expect(result.estimate!.enemyHp).toBe(11)
		expect(result.notes).toEqual(['1 monster without stats left out', '1 NPC without max HP, AC or damage left out'])
	})
})

describe('spell slots of an enemy NPC (D476)', () => {
	const hero: Combatant = { hp: 50, ac: 15, dpr: 10, bonus: 14, kind: 'attack' }
	const mage = (spells: SpellTurn[]): Combatant => ({ hp: 54, ac: 15, dpr: 10, bonus: 13, kind: 'save', spells })
	const fireball: SpellTurn = { dpr: 28, bonus: 15, kind: 'save', area: true }

	it('spends the strongest spells first, an area on two targets, then falls back to its cantrip', () => {
		// The party deals 2 × 10 × 0.95 = 19 a round: 54 HP = 3 rounds. Rounds weigh 3/3, 2/3, 1/3.
		expect(estimateFight([hero, hero], [mage([])])!.enemyDamage).toBeCloseTo(6.5 * 2)
		expect(estimateFight([hero, hero], [mage([{ ...fireball, dpr: 14, area: false }, fireball])])!.enemyDamage).toBeCloseTo(36.4 + (9.1 * 2) / 3 + 6.5 / 3)
		// One hero: 54 / 9.5 = 6 rounds and the area hits only that one.
		expect(estimateFight([hero], [mage([fireball])])!.enemyDamage).toBeCloseTo(18.2 + (6.5 * 15) / 6)
	})

	it('a spell weaker than the at-will turn changes nothing', () => {
		expect(estimateFight([hero, hero], [mage([{ dpr: 5, bonus: 13, kind: 'save', area: false }])])!.enemyDamage).toBeCloseTo(13)
	})
})
