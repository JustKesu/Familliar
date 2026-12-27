import { describe, expect, it } from 'vitest'
import type { Monster } from '../monsters/monsterData'
import { monsterIndex } from './encounterDifficulty'
import { estimatedMember, type Combatant } from './fightEstimate'
import { candidateKey, generateEncounter, limitPool, monsterPool, proposalEncounter, sampleCandidate, scoreEstimate, secondaryScore, type Proposal, type Random } from './generator'
import type { CrStatRow } from './npcCr'

function seeded(seed: number): Random {
	let a = seed
	return () => {
		a = (a + 0x6d2b79f5) | 0
		let t = Math.imul(a ^ (a >>> 15), 1 | a)
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296
	}
}

const row = (crNumber: number, dpr: number): CrStatRow => ({ cr: String(crNumber), crNumber, ac: 13, hpMin: 1, hpMax: 2, attackBonus: 0, dprMin: dpr, dprMax: dpr, saveDc: 13 })
const ROWS: CrStatRow[] = [row(5, 2), row(0.25, 2), row(0.5, 2), row(1, 2), row(2, 2), row(3, 40)]

function monster(name: string, crNumber: number, hp: number | undefined, extra: Partial<Monster> = {}): Monster {
	return { name, source: 'XMM', size: ['M'], type: 'beast', ac: [10], hp: { average: hp }, speed: {}, str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, cr: String(crNumber), crNumber, environment: ['forest'], ...extra }
}

// Four members at AC 10 hitting 95 %: party DPR 38; weakest 20 HP.
const PARTY: Combatant[] = Array.from({ length: 4 }, () => ({ hp: 20, ac: 10, dpr: 10, bonus: 10, kind: 'attack' }))
const entry = (m: Monster) => monsterPool([m], ROWS, null, null)[0]!

describe('monsterPool', () => {
	it('filters by type and environment, "any" matching every environment, and needs a CR row and HP', () => {
		const monsters = [
			monster('Wolf', 0.25, 11),
			monster('Goblin', 0.25, 7, { type: { type: 'humanoid', tags: ['goblinoid'] } }),
			monster('Rat', 0, 1, { environment: ['any'] }),
			monster('Crab', 0.25, 2, { environment: ['coastal'] }),
			monster('Shade', 1, undefined),
			monster('Elder', 30, 400),
			monster('Owl', 0.25, 1, { environment: ['any'] }),
		]
		expect(monsterPool(monsters, ROWS, 'beast', 'forest').map((e) => e.monster.name)).toEqual(['Wolf', 'Owl'])
		expect(monsterPool(monsters, ROWS, null, null).map((e) => e.monster.name)).toEqual(['Wolf', 'Goblin', 'Crab', 'Owl'])
		expect(monsterPool(monsters, ROWS, 'humanoid', null).map((e) => e.monster.name)).toEqual(['Goblin'])
		expect(entry(monster('Bear', 1, 30)).step).toBe(2)
	})
})

describe('sampleCandidate', () => {
	const pool = [0.25, 0.5, 1, 2, 3, 5].map((cr, i) => entry(monster(`M${i}`, cr, 10)))
	const random = seeded(1)
	const samples = (shape: Parameters<typeof sampleCandidate>[1]) => Array.from({ length: 300 }, () => sampleCandidate(pool, shape, random)).filter((c) => c !== null)

	it('Solo boss is one monster; Horde is 4-12 of one kind', () => {
		for (const c of samples('Solo boss')) expect(c).toEqual([expect.objectContaining({ count: 1 })])
		const counts = samples('Horde').map((c) => (expect(c).toHaveLength(1), c[0]!.count))
		expect(Math.min(...counts)).toBe(4)
		expect(Math.max(...counts)).toBe(12)
	})

	it('Boss + minions: one boss and 2-8 of one lower-CR kind', () => {
		const all = samples('Boss + minions')
		for (const [boss, minions] of all) {
			expect(boss!.count).toBe(1)
			expect(minions!.entry.monster.crNumber).toBeLessThan(boss!.entry.monster.crNumber)
			expect(minions!.count).toBeGreaterThanOrEqual(2)
			expect(minions!.count).toBeLessThanOrEqual(8)
		}
		expect(Math.max(...all.map((c) => c[1]!.count))).toBe(8)
		expect(sampleCandidate([pool[0]!], 'Boss + minions', random)).toBeNull()
	})

	it('Mixed group: 2-3 distinct kinds, 1-4 each, CRs within 2 steps', () => {
		const all = samples('Mixed group')
		for (const c of all) {
			expect(c.length).toBeGreaterThanOrEqual(2)
			expect(c.length).toBeLessThanOrEqual(3)
			expect(new Set(c.map((p) => p.entry.monster.name)).size).toBe(c.length)
			for (const p of c) expect([1, 2, 3, 4]).toContain(p.count)
			const steps = c.map((p) => p.entry.step)
			expect(Math.max(...steps) - Math.min(...steps)).toBeLessThanOrEqual(2)
		}
		expect(all.some((c) => c.length === 3)).toBe(true)
	})

	it('D498: the named boss is the solo boss and leads a mixed group alone', () => {
		for (let i = 0; i < 50; i++) {
			expect(sampleCandidate(pool, 'Solo boss', random, 'M2', true)!.map((p) => p.entry.monster.name)).toEqual(['M2'])
			const mixed = sampleCandidate(pool, 'Mixed group', random, 'M2', true)!
			expect([mixed[0]!.entry.monster.name, mixed[0]!.count]).toEqual(['M2', 1])
			expect(mixed.length).toBeGreaterThanOrEqual(2)
		}
	})

	it('D498: monsters the description named mix whatever their CRs', () => {
		const far = [pool[0]!, pool[5]!]
		expect(sampleCandidate(far, 'Mixed group', random)).toBeNull()
		expect(sampleCandidate(far, 'Mixed group', random, null, true)).toHaveLength(2)
	})
})

describe('scoreEstimate', () => {
	it('length steps plus 2 x danger steps', () => {
		const estimate = { rounds: 1, length: 'Short' as const, danger: 'Party could die' as const, partyDpr: 1, enemyHp: 1, enemyDamage: 1, partyHp: 4, weakestHp: 1 }
		expect(scoreEstimate(estimate, 'Short', 'Party could die')).toBe(0)
		expect(scoreEstimate(estimate, 'Long', 'Someone might drop')).toBe(2 + 2 * 2)
	})
})

describe('secondaryScore', () => {
	const at = (rounds: number, enemyDamage: number) => ({ rounds, length: 'Long' as const, danger: 'Party could die' as const, partyDpr: 1, enemyHp: 1, enemyDamage, partyHp: 100, weakestHp: 20 })

	it('half the rounds off the length center plus the damage ratio off the danger center', () => {
		expect(secondaryScore(at(6, 90), 'Long', 'Party could die')).toBeCloseTo(0.25)
		expect(secondaryScore(at(3, 22), 'Medium', 'Someone might drop')).toBeCloseTo(0.25 + 0)
		expect(secondaryScore(at(1, 8), 'Short', 'Nobody should drop')).toBeCloseTo(0.25)
		expect(secondaryScore(at(2, 36), 'Short', 'Someone will likely drop')).toBeCloseTo(0.25)
		// D444: party of 2 x 20 HP, the threshold is 2 x weakest = 40, so 48 sits on the 1.2 center.
		expect(secondaryScore({ ...at(6, 48), partyHp: 40 }, 'Long', 'Party could die')).toBeCloseTo(0.25)
	})

	it('orders a near fit before an overshoot', () => {
		const scores = [6, 9, 17].map((rounds) => secondaryScore(at(rounds, 90 + (rounds - 6) * 10), 'Long', 'Party could die'))
		expect([...scores].sort((a, b) => a - b)).toEqual(scores)
	})
})

describe('generateEncounter', () => {
	// Short/Nobody (38 HP, 1 round); Medium/Nobody (152 HP, 4 rounds); Medium/Someone will likely drop (CR 3 row deals 40).
	const short = entry(monster('Short', 1, 38, { xp: 200 }))
	const medium = entry(monster('Medium', 2, 152, { xp: 450 }))
	const deadly = entry(monster('Deadly', 3, 114, { xp: 700 }))
	const base = { party: PARTY, shape: 'Solo boss' as const, length: 'Medium' as const, danger: 'Nobody should drop' as const, shown: new Set<string>(), random: seeded(7) }

	it('chooses the exact label match, not the monster nearest any XP budget', () => {
		const result = generateEncounter({ ...base, pool: [short, deadly, medium] })
		expect(result).toMatchObject({ exact: true, parts: [{ entry: medium, count: 1 }] })
	})

	it('returns the closest match when none is exact', () => {
		const result = generateEncounter({ ...base, pool: [short, deadly] })
		expect(result).toMatchObject({ exact: false, parts: [{ entry: short }] })
	})

	it('Try another skips combinations already shown', () => {
		const shown = new Set([candidateKey([{ entry: medium, count: 1 }])])
		expect(generateEncounter({ ...base, pool: [short, medium], shown })).toMatchObject({ parts: [{ entry: short }] })
		shown.add(candidateKey([{ entry: short, count: 1 }]))
		expect(generateEncounter({ ...base, pool: [short, medium], shown })).toEqual({ error: 'No other combination found for this shape.' })
	})

	it('Long + Party could die for a level 2 party of 4 picks a close fit, not a 17-round overshoot', () => {
		// Party DPR 2.2 against AC 10; the CR 3 row deals 12 a round against AC 15: Long + Party could die from 7 rounds.
		const party = Array.from({ length: 4 }, () => estimatedMember(2, ROWS)!)
		const pool = [['A', 15], ['B', 16], ['C', 17], ['D', 18], ['E', 17], ['F', 26], ['G', 37]].map(([name, hp]) => entry(monster(name as string, 3, hp as number)))
		for (let seed = 1; seed <= 20; seed++) {
			const result = generateEncounter({ ...base, party, pool, length: 'Long', danger: 'Party could die', random: seeded(seed) })
			expect(result).toMatchObject({ exact: true })
			expect((result as Proposal).estimate.rounds).toBeLessThanOrEqual(8)
		}
	})

	it('equal fits still vary between seeds', () => {
		const pool = ['A', 'B', 'C', 'D', 'E'].map((name) => entry(monster(name, 2, 152)))
		const names = new Set(Array.from({ length: 20 }, (_, seed) => (generateEncounter({ ...base, pool, random: seeded(seed + 1) }) as Proposal).parts[0]!.entry.monster.name))
		expect(names.size).toBeGreaterThan(1)
	})

	it('explains an empty pool or a missing party', () => {
		expect(generateEncounter({ ...base, pool: [] })).toEqual({ error: 'No monsters with stats match this type and environment.' })
		expect(generateEncounter({ ...base, pool: [short], party: [] })).toEqual({ error: 'Add party size and level or party sheets.' })
	})
})

describe('D447 scaling and library monsters', () => {
	// Solo Medium/Nobody wants ~152 HP (4 rounds at party DPR 38): "Small" (CR 1, 38 HP) only fits once scaled up.
	// HP row midpoints double per step: CR 1 = 40, CR 3 = 160.
	const scaleRows: CrStatRow[] = [0.25, 0.5, 1, 2, 3, 4, 5].map((cr, i) => ({ cr: String(cr), crNumber: cr, ac: 10, hpMin: 7.5 * 2 ** i, hpMax: 12.5 * 2 ** i, attackBonus: 0, dprMin: 2, dprMax: 2, saveDc: 13 }))
	const small = monster('Small', 1, 38, { hp: { average: 38, formula: '7d10' } })
	const source = { index: monsterIndex([small]), tables: { crStats: scaleRows, xpByCr: [] } }
	const base = { party: PARTY, shape: 'Solo boss' as const, length: 'Medium' as const, danger: 'Nobody should drop' as const, shown: new Set<string>(), random: seeded(3) }
	const pool = monsterPool([small], scaleRows, null, null)

	it('without an exact fit, shifts the CR and scores the scaled stat block', () => {
		expect(generateEncounter({ ...base, pool })).toMatchObject({ exact: false })
		const result = generateEncounter({ ...base, pool, scaling: source }) as Proposal
		expect(result.exact).toBe(true)
		expect(result.parts[0]).toMatchObject({ scaledFrom: '1', count: 1 })
		expect(result.parts[0]!.entry.monster.crNumber).toBeGreaterThan(1)
		expect(result.estimate.length).toBe('Medium')
		const group = proposalEncounter(result, 'x', null, []).groups[0]!
		expect(group).toMatchObject({ monster: { name: 'Small', source: 'XMM' }, cr: result.parts[0]!.entry.monster.cr })
	})

	it('keeps an exact unscaled fit unscaled', () => {
		const result = generateEncounter({ ...base, length: 'Short', pool, scaling: source }) as Proposal
		expect(result).toMatchObject({ exact: true, parts: [{ count: 1 }] })
		expect(result.parts[0]!.scaledFrom).toBeUndefined()
	})

	it('Boss + minions never scales the minions to the boss CR or above', () => {
		const boss = monster('Boss', 2, 60)
		const minion = monster('Minion', 1, 10)
		const both = { index: monsterIndex([boss, minion]), tables: { crStats: scaleRows, xpByCr: [] } }
		const result = generateEncounter({ ...base, shape: 'Boss + minions', length: 'Long', pool: monsterPool([boss, minion], scaleRows, null, null), scaling: both }) as Proposal
		expect(result.parts[1]!.entry.monster.crNumber).toBeLessThan(result.parts[0]!.entry.monster.crNumber)
	})

	it('library entries join the pool by their base filters, at their recipe CR, and Use this stores name, libraryId and cr', () => {
		const entry = { id: 'lib-1', name: 'Big Small', base: { name: 'Small', source: 'XMM' }, cr: '4', createdAt: '' }
		const withLibrary = monsterPool([small], scaleRows, 'beast', 'forest', { entries: [entry], source })
		expect(withLibrary.map((e) => [e.monster.name, e.monster.cr, e.library?.id])).toEqual([['Small', '1', undefined], ['Big Small', '4', 'lib-1']])
		expect(monsterPool([small], scaleRows, 'beast', 'desert', { entries: [entry], source })).toEqual([])
		const group = proposalEncounter({ parts: [{ entry: withLibrary[1]!, count: 2 }] }, 'x', null, []).groups[0]!
		expect(group).toMatchObject({ monster: { name: 'Small', source: 'XMM' }, name: 'Big Small', libraryId: 'lib-1', cr: '4' })
		expect(group.members.map((m) => m.name)).toEqual(['Big Small 1', 'Big Small 2'])
		expect(candidateKey([{ entry: withLibrary[1]!, count: 1 }])).not.toBe(candidateKey([{ entry: withLibrary[0]!, count: 1 }]))
	})
})

describe('proposalEncounter', () => {
	it('one group per kind, members numbered, one initiative from 2 members, sheet names as players', () => {
		const wolf = entry(monster('Wolf', 0.25, 11))
		const bear = entry(monster('Bear', 1, 34))
		const input = proposalEncounter({ parts: [{ entry: bear, count: 1 }, { entry: wolf, count: 3 }] }, ' Forest Boss + minions ', { size: 4, level: 3 }, [{ id: 's1', name: 'Ada' }])
		expect(input).toMatchObject({ name: 'Forest Boss + minions', party: { size: 4, level: 3 }, players: ['Ada'], partySheets: ['s1'], npcs: [] })
		expect(input.groups.map((g) => [g.monster, g.oneInitiative, g.members.map((m) => m.name)])).toEqual([
			[{ name: 'Bear', source: 'XMM' }, false, ['Bear']],
			[{ name: 'Wolf', source: 'XMM' }, true, ['Wolf 1', 'Wolf 2', 'Wolf 3']],
		])
	})

	it('D448: the main group name goes on the first group and its members only', () => {
		const wolf = entry(monster('Wolf', 0.25, 11))
		const bear = entry(monster('Bear', 1, 34))
		const input = proposalEncounter({ parts: [{ entry: bear, count: 2 }, { entry: wolf, count: 1 }] }, 'x', null, [], ' Old Ursa ')
		expect(input.groups.map((g) => [g.name, g.members.map((m) => m.name)])).toEqual([
			['Old Ursa', ['Old Ursa 1', 'Old Ursa 2']],
			[undefined, ['Wolf']],
		])
	})
})

describe('limitPool', () => {
	it('D448: keeps only the named monsters, case-insensitive; unknown names give an empty pool', () => {
		const pool = monsterPool([monster('Wolf', 0.25, 11), monster('Bear', 1, 34)], ROWS, null, null)
		expect(limitPool(pool, ['bear']).map((e) => e.monster.name)).toEqual(['Bear'])
		expect(limitPool(pool, ['Dragon'])).toEqual([])
	})
})
