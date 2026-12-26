import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildEquippedGear } from '../sheet/armourClassData'
import { computeWeaponAttacks } from '../calculation/weaponAttacks'
import { RESOLVER } from '../levelUp/levelGains.fixtures'
import { levelRemovalPlan } from '../levelUp/levelRemoval'
import type { ItemRef } from '../inventory/inventoryData'
import { ARMOR_MODELS, CURRENT_SCHEMA_VERSION, type ArmorModel, type Character } from '../storage/character'
import { CharacterStore, type KeyValueStorage } from '../storage/characterStore'
import { armorModelSpeed, armorModelWeapon, gearInArmorModel } from './armorModel'

const STORAGE_KEY = 'familliar:characters'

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

/* D482: the Armorer's armor model and its special weapon. */
const plate = { name: 'Plate Armor', source: 'XPHB', typeCode: 'HA', ac: 18 } as unknown as ItemRef
const cls = (level: number, subclass = 'Armorer') => ({ className: 'Artificer', classSource: 'EFA', subclass, level })
const gearOf = (character: Character) => buildEquippedGear(character.inventory ?? [], [plate])

function armorer(level: number, model?: ArmorModel, worn = true, scores: Record<string, number> = {}): Character {
	return {
		id: '1',
		name: 'Aria',
		classes: [cls(level)],
		abilityScores: { method: 'roll', scores: { strength: 10, dexterity: 12, constitution: 14, intelligence: 18, wisdom: 10, charisma: 10, ...scores } },
		inventory: [{ name: 'Plate Armor', source: 'XPHB', quantity: 1, ...(worn ? { equipped: 'worn' } : {}) }],
		...(model ? { play: { armorModel: model } } : {}),
	} as Character
}

function lineOf(character: Character) {
	const weapon = armorModelWeapon(character, gearOf(character))!
	const [attack] = computeWeaponAttacks(character, [weapon], [{ kind: 'category', category: 'simple' }])
	return { name: attack!.name, kind: attack!.kind, range: attack!.range, toHit: attack!.toHit.status === 'known' ? attack!.toHit.value : null, damage: attack!.damage.status === 'known' ? attack!.damage.value.text : null }
}

describe('armor model weapons', () => {
	it('uses Intelligence and the die of the model', () => {
		expect(lineOf(armorer(3, 'Dreadnaught'))).toEqual({ name: 'Force Demolisher', kind: 'melee', range: null, toHit: 6, damage: '1d10 + 4 force' })
		expect(lineOf(armorer(3, 'Guardian'))).toEqual({ name: 'Thunder Pulse', kind: 'melee', range: null, toHit: 6, damage: '1d8 + 4 thunder' })
		expect(lineOf(armorer(3, 'Infiltrator'))).toEqual({ name: 'Lightning Launcher', kind: 'ranged', range: '90/300', toHit: 6, damage: '1d6 + 4 lightning' })
	})

	it('keeps the usual ability when it is higher', () => {
		expect(lineOf(armorer(3, 'Guardian', true, { strength: 20 })).damage).toBe('1d8 + 5 thunder')
	})

	it('adds +1 from level 9 and the larger dice from level 15', () => {
		expect(lineOf(armorer(8, 'Guardian')).damage).toBe('1d8 + 4 thunder')
		expect(lineOf(armorer(9, 'Guardian'))).toMatchObject({ toHit: 9, damage: '1d8 + 5 thunder' })
		expect(ARMOR_MODELS.map((model) => lineOf(armorer(15, model)).damage)).toEqual(['2d6 + 5 force', '1d10 + 5 thunder', '2d6 + 5 lightning'])
	})

	it('needs a model, worn armor and Artificer level 3', () => {
		for (const character of [armorer(3), armorer(3, 'Guardian', false), armorer(2, 'Guardian')]) expect(armorModelWeapon(character, gearOf(character))).toBeNull()
	})

	it('only Infiltrator cancels the Stealth disadvantage of the armor', () => {
		const loud = (character: Character) => ({ ...gearOf(character), armour: { ...gearOf(character).armour!, stealthDisadvantage: true } })
		expect(ARMOR_MODELS.map((model) => gearInArmorModel(armorer(3, model), loud(armorer(3, model))).armour!.stealthDisadvantage)).toEqual([true, true, false])
	})

	it('only Infiltrator raises Speed', () => {
		expect(ARMOR_MODELS.map((model) => armorModelSpeed(armorer(3, model), gearOf(armorer(3, model))).length)).toEqual([0, 0, 1])
	})
})

describe('armor model in storage', () => {
	it('sets, replaces and clears it, and a Long Rest keeps it', () => {
		const backing = new MemoryStorage()
		const store = new CharacterStore(backing)
		const { id } = store.create({ name: 'Aria', classes: [cls(3)] })
		store.setArmorModel(id, 'Guardian')
		store.setArmorModel(id, 'Infiltrator')
		store.applyRest(id, { currentHp: 30, resourceUses: {}, spentSpellSlots: {}, spentHitDice: {}, concentratingOn: null })
		expect(new CharacterStore(backing).list()[0]!.play?.armorModel).toBe('Infiltrator')
		store.setArmorModel(id, null)
		expect(new CharacterStore(backing).list()[0]!.play?.armorModel).toBeUndefined()
	})

	it('is not stored for another subclass, and a change of subclass drops it', () => {
		const store = new CharacterStore(new MemoryStorage())
		const { id } = store.create({ name: 'Smith', classes: [cls(3, 'Battle Smith')] })
		store.setArmorModel(id, 'Guardian')
		expect(store.list()[0]!.play).toBeUndefined()
		const other = store.create({ name: 'Aria', classes: [cls(3)], play: { armorModel: 'Guardian' } })
		expect(store.list()[1]!.play?.armorModel).toBe('Guardian')
		store.update(other.id, { name: 'Aria', classes: [cls(3, 'Alchemist')], play: { armorModel: 'Guardian' } })
		expect(store.list()[1]!.play).toBeUndefined()
	})

	it('rejects an unknown model in stored data', () => {
		const stored = (armorModel: string) => {
			const backing = new MemoryStorage()
			backing.setItem(STORAGE_KEY, JSON.stringify([{ schemaVersion: CURRENT_SCHEMA_VERSION, id: '1', name: 'Aria', classes: [cls(3)], play: { armorModel } }]))
			return new CharacterStore(backing).list()
		}
		expect(stored('Guardian')[0]?.play?.armorModel).toBe('Guardian')
		expect(stored('Juggernaut')).toEqual([])
	})

	it('goes with the subclass when level 3 is removed', () => {
		const result = levelRemovalPlan({ ...armorer(3, 'Guardian'), createdAtLevel: 1 }, JSON.parse(readFileSync('data/classes.json', 'utf8')), { ...RESOLVER, classFeatures: JSON.parse(readFileSync('data/class-features.json', 'utf8')) }, null)
		if ('reason' in result) throw new Error(result.reason)
		expect(result.dropped).toContain('Armor model: Guardian')
		expect(result.result.play?.armorModel).toBeUndefined()
	})
})
