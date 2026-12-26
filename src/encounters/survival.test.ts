import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { extractMonsters, type Monster } from '../monsters/monsterData'
import { applyDamage, mayRise, nextTurn, RISES_KEY, setUsed, type Combat } from './combat'
import type { EncounterGroup } from './encounterStore'
import { dropsToZero, fortitudeOf, regenerationDue, regenerationOf, rollFortitude } from './survival'
import { plainName } from './trackedUses'

const monsters = extractMonsters(JSON.parse(readFileSync(join(process.cwd(), 'data', 'monsters.json'), 'utf8')))
const named = (name: string): Monster => monsters.find((monster) => monster.name === name)!

describe('traits read from data/monsters.json (D491)', () => {
	it('every Regeneration trait gives an amount; only four monsters regenerate from 0 HP', () => {
		const holders = monsters.filter((monster) => monster.trait?.some((trait) => /regeneration/i.test(trait.name ?? '')))
		expect(holders.length).toBeGreaterThan(10)
		for (const monster of holders) expect(regenerationOf(monster)?.amount, monster.name).toBeGreaterThan(0)
		expect(holders.filter((monster) => regenerationOf(monster)?.atZero).map((monster) => monster.name)).toEqual(['Relentless Juggernaut', 'Revenant', 'Troll', 'Troll Limb'])
	})

	it('Troll 15 HP with its exception, Oni 10 HP without one, Wolf nothing', () => {
		expect(regenerationOf(named('Troll'))).toEqual({ amount: 15, atZero: true, unless: "If the troll takes Acid or Fire damage, this trait doesn't function on the troll's next turn." })
		expect(regenerationOf(named('Oni'))).toEqual({ amount: 10, atZero: false, unless: null })
		expect(regenerationOf(named('Wolf'))).toBeNull()
	})

	it('every Fortitude trait has the DC and exceptions the reminder prints', () => {
		const holders = monsters.filter((monster) => monster.trait?.some((trait) => /fortitude/i.test(trait.name ?? '')))
		expect(holders.length).toBeGreaterThan(5)
		for (const monster of holders) {
			const name = fortitudeOf(monster)
			const text = plainName(JSON.stringify(monster.trait!.find((trait) => trait.name === name)?.entries))
			expect(text, monster.name).toMatch(/Constitution saving throw.*\b5 (plus|\+) the damage taken.*unless the damage is radiant or from a critical hit.*drops to 1 hit point/i)
		}
	})
})

const group = (id: string, name: string): EncounterGroup => ({ id: `g-${id}`, monster: { name, source: 'XMM' }, oneInitiative: false, members: [{ id, name }] })
const groups = [group('z', 'Zombie'), group('t', 'Troll'), group('w', 'Wolf')]
const fight: Combat = {
	round: 1,
	turn: 0,
	order: groups.map((g, i) => ({ kind: 'member', groupId: g.id, memberId: g.members[0]!.id, initiative: 20 - i, bonus: 0 })),
	hp: { z: 10, t: 10, w: 10 },
	conditions: {},
	adv: {},
	saveResults: {},
}
const monsterOf = (id: string) => named(groups.find((g) => g.members[0]!.id === id)!.monster.name)
const hit = (combat: Combat, amount: number, ids = ['z', 't', 'w']) => dropsToZero(combat, applyDamage(combat, ids, amount, false, 'half', () => 50), ids, monsterOf, () => 50, () => amount)

describe('at 0 HP', () => {
	it('a drop to 0 opens the save with DC 5 + the whole damage; damage at 0 HP or a survivor does not', () => {
		const { combat, saves } = hit(fight, 13)
		expect(saves).toEqual({ z: { trait: 'Undead Fortitude', dc: 18, bonus: 3 } })
		expect(hit(combat, 5).saves).toEqual({})
		expect(hit(fight, 9).saves).toEqual({})
	})

	it('rolls CON, with advantage the higher of two', () => {
		const rolls = [4, 15]
		expect(rollFortitude({ trait: 'Undead Fortitude', dc: 18, bonus: 3 }, true, () => rolls.shift()!).total).toBe(18)
	})

	it('a troll at 0 HP keeps its turn until it dies; a zombie and a wolf lose theirs', () => {
		const { combat } = hit(fight, 13)
		expect([mayRise(combat, 'z'), mayRise(combat, 't'), mayRise(combat, 'w')]).toEqual([false, true, false])
		const trollTurn = nextTurn(combat, groups)
		expect(trollTurn.turn).toBe(1)
		expect(regenerationDue(trollTurn, 't', named('Troll'), 94)?.amount).toBe(15)
		const alive = { ...setUsed(trollTurn, 't', RISES_KEY, 0), hp: { ...trollTurn.hp, w: 10 } }
		expect(regenerationDue(alive, 't', named('Troll'), 94)).toBeNull()
		expect(nextTurn({ ...alive, turn: 0 }, groups).turn).toBe(2)
	})

	it('no reminder at full HP', () => {
		expect(regenerationDue({ ...fight, hp: { t: 94 } }, 't', named('Troll'), 94)).toBeNull()
	})
})
