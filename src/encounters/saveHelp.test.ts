import { describe, expect, it } from 'vitest'
import type { Character } from '../storage/character'
import { isCombat, resistLegendary, rollSaves, rollSecondDie, usedCount, type Combat } from './combat'
import { slotLine } from './npcStats'

const base: Combat = { round: 1, turn: 0, order: [], hp: {}, conditions: {}, adv: {}, saveResults: {} }
const failed = (combat = base, magic = true) => rollSaves(combat, ['a'], 'dex', 15, () => 2, () => 5, () => magic)

describe('help with a failed save (D470)', () => {
	it('offers the second d20 only for a failure with Magic Resistance and without ADV', () => {
		expect(failed().saveResults.a).toEqual({ ability: 'dex', total: 7, success: false, secondDie: { dc: 15, bonus: 2 } })
		expect(failed(base, false).saveResults.a.secondDie).toBeUndefined()
		expect(failed({ ...base, adv: { a: true } }).saveResults.a.secondDie).toBeUndefined()
		expect(rollSaves(base, ['a'], 'dex', 7, () => 2, () => 5, () => true).saveResults.a.secondDie).toBeUndefined()
		expect(isCombat(failed())).toBe(true)
	})

	it('the higher d20 counts and the second one is rolled once', () => {
		expect(rollSecondDie(failed(), 'a', () => 1).saveResults.a).toEqual({ ability: 'dex', total: 7, success: false })
		const saved = rollSecondDie(failed(), 'a', () => 13)
		expect(saved.saveResults.a).toEqual({ ability: 'dex', total: 15, success: true })
		expect(rollSecondDie(saved, 'a', () => 20)).toBe(saved)
	})

	it('Legendary Resistance spends one use, and nothing when none is left', () => {
		const once = resistLegendary(failed(), 'a', 'lr', 1)
		expect(once.saveResults.a.success).toBe(true)
		expect(usedCount(once, 'a', 'lr')).toBe(1)
		const again = failed(once)
		expect(resistLegendary(again, 'a', 'lr', 1)).toBe(again)
	})

	it('writes the slot line, with spent slots clamped to the maximum', () => {
		const slots = { ordinary: [4, 2, 0, 0, 0, 0, 0, 0, 0], pact: 2, pactSlotLevel: 1, casterLevel: null, ordinaryBreakdown: [] }
		const character = { play: { spentSpellSlots: { ordinary: { 1: 9 } } } } as unknown as Character
		expect(slotLine(character, slots)).toBe('Slots used: 1st 4/4 · 2nd 0/2 · Pact 1st 0/2')
		expect(slotLine(character, { ...slots, ordinary: [0], pact: 0 })).toBeNull()
		expect(slotLine(character, null)).toBeNull()
	})
})
