import { describe, expect, it } from 'vitest'
import { itemAbilityScoreContributions, type ItemAbilityGrant } from '../calculation/itemAbilityScores'
import { familiarItemBonuses } from '../sheet/familiarItemBonuses'
import { buildItemAbilityGrants } from '../sheet/itemAbilityScoreData'
import { buildItemFlatBonusGrants } from '../sheet/itemFlatBonusData'
import type { CharacterInventoryItem } from '../storage/character'
import { spendAmmo, type AmmoEntry } from './ammunition'
import { itemFeatGrants, itemSpellGrants } from './customItemGrants'
import { inventoryRowKey, returnToStack, splitOneOff } from './inventoryData'

const spell = { name: 'Light', source: 'XPHB', caster: { kind: 'own' as const, ability: 'int' as const }, uses: { kind: 'perLongRest' as const, count: 2 } }
const wand: CharacterInventoryItem = {
	name: 'Wand',
	source: 'custom',
	quantity: 2,
	custom: { name: 'Wand', kind: 'other', requiresAttunement: true, feats: [{ name: 'Alert', source: 'XPHB' }], spells: [spell] },
	attuned: true,
	spellUses: { 'Light|XPHB': 1 },
}

describe('F-SI B: row keys see nested definition fields', () => {
	const ring = (amount: number): CharacterInventoryItem => ({ name: 'Ring', source: 'custom', quantity: 1, custom: { name: 'Ring', kind: 'other', bonuses: [{ target: 'armourClass', amount }] } })

	it('keeps items differing only in a bonus apart', () => {
		expect(inventoryRowKey(ring(1))).not.toBe(inventoryRowKey(ring(2)))
		expect(returnToStack([ring(1), ring(2)], [1])).toHaveLength(2)
	})
	it('ignores key order at every depth', () => {
		const reordered: CharacterInventoryItem = { ...ring(1), custom: { kind: 'other', bonuses: [{ amount: 1, target: 'armourClass' }], name: 'Ring' } }
		expect(inventoryRowKey(reordered)).toBe(inventoryRowKey(ring(1)))
	})
})

describe('F-SI D: split, grants and merge', () => {
	const split = splitOneOff([wand], 0).inventory

	it('leaves attunement and spent uses on the stack', () => {
		expect(split[0]).toMatchObject({ quantity: 1, attuned: true, spellUses: { 'Light|XPHB': 1 } })
		expect(split[1]).not.toHaveProperty('attuned')
		expect(split[1]).not.toHaveProperty('spellUses')
	})
	it('grants once per identical definition, with the first row’s spent uses', () => {
		const both = split.map((row) => ({ ...row, attuned: true as const }))
		expect(itemFeatGrants(both)).toHaveLength(1)
		expect(itemSpellGrants(both)).toMatchObject([{ row: 0, spent: 1 }])
	})
	it('merges back into the attuned stack', () => {
		expect(returnToStack(split, [1])).toEqual([wand])
	})
	it('keeps the higher spent count per spell', () => {
		const spent = [split[0]!, { ...split[1]!, spellUses: { 'Light|XPHB': 2 } }]
		expect(returnToStack(spent, [1])[0]!.spellUses).toEqual({ 'Light|XPHB': 2 })
	})
})

describe('D457: two rows of one item without attunement count once', () => {
	const charm: CharacterInventoryItem = {
		name: 'Charm',
		source: 'custom',
		quantity: 1,
		custom: {
			name: 'Charm',
			kind: 'other',
			bonuses: [{ target: 'armourClass', amount: 1 }, { target: 'familiarArmourClass', amount: 1 }],
			abilityScores: [{ ability: 'strength', kind: 'add', amount: 2, max: 20 }],
		},
	}
	const rows = [charm, { ...charm, equipped: 'held' as const }]

	it('flat bonus', () => {
		expect(buildItemFlatBonusGrants(rows, []).filter((grant) => !grant.withheldReason)).toHaveLength(1)
	})
	it('ability score', () => {
		expect(buildItemAbilityGrants(rows, []).filter((grant) => !grant.withheldReason)).toHaveLength(1)
	})
	it('familiar bonus', () => {
		expect(familiarItemBonuses(rows, [], 3).ac).toBe(1)
	})
})

describe('F-SI F: a negative ability score add', () => {
	const cursed: ItemAbilityGrant = { sourceName: 'Cursed Band', ability: 'strength', effect: { kind: 'add', amount: -2, max: 20 } }

	it('lowers the score', () => {
		expect(itemAbilityScoreContributions('strength', 15, [cursed])).toEqual([{ source: 'Cursed Band', amount: -2 }])
	})
	it('never below 1', () => {
		expect(itemAbilityScoreContributions('strength', 2, [cursed])).toEqual([{ source: 'Cursed Band', amount: -1 }])
	})
})

describe('F-SI H: opening a magic ammunition pack', () => {
	const entry: AmmoEntry = { kind: 'pack', index: 0, name: 'Arrows (20)', quantity: 1, pieces: 20, looseItem: { name: 'Arrow', source: 'XPHB' } }
	const pack: CharacterInventoryItem = { name: 'Arrows (20)', source: 'XPHB', quantity: 1, magicBonus: 1 }
	const plain: CharacterInventoryItem = { name: 'Arrow', source: 'XPHB', quantity: 5 }

	it('keeps the bonus and stays off the plain arrows', () => {
		expect(spendAmmo([pack, plain], entry)).toEqual([{ name: 'Arrow', source: 'XPHB', quantity: 19, magicBonus: 1 }, plain])
	})
	it('joins loose arrows of the same bonus', () => {
		expect(spendAmmo([pack, { ...plain, magicBonus: 1 }], entry)).toEqual([{ ...plain, magicBonus: 1, quantity: 24 }])
	})
})
