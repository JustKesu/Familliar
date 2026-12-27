import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Character } from '../storage/character'
import { CharacterStore, type KeyValueStorage } from '../storage/characterStore'
import { crTitle, diceLineAverage, estimateCr, extractCrStatistics, loadNpcCr, loadNpcOffence, loadNpcTurns, withLevelCr } from './npcCr'
import { loadNpcStats } from './npcStats'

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

/* data/cr-statistics.json rows used below: 0 hp 1-6 dpr 0-1; 1/8 ac 13 hp 7-35 atk 3 dpr 2-3; 1/4 ac 13 hp 36-49 dpr 4-5;
   1 ac 13 hp 71-85 atk 3 dpr 9-14 dc 13; 2 ac 13 hp 86-100 atk 3 dpr 15-20 dc 13; 3 hp 101-115; 30 hp 805-850. */
const rows = extractCrStatistics(JSON.parse(readFileSync(join(process.cwd(), 'data/cr-statistics.json'), 'utf8')))

function seed(classes: Character['classes'], scores: Record<string, number>, extra: Record<string, unknown> = {}): Character {
	const store = new CharacterStore(new MemoryStorage())
	const created = store.create({ name: 'N', classes, abilityScores: { method: 'standardArray', scores }, ...extra } as Parameters<CharacterStore['create']>[0])
	return store.list().find((c) => c.id === created.id)!
}

beforeAll(() => {
	vi.stubGlobal('fetch', async (url: string) => new Response(readFileSync(join(process.cwd(), url.replace(/^\//, '')), 'utf8')))
})

describe('estimateCr (DMG 2014, D439)', () => {
	it('reads 34 rows', () => {
		expect(rows).toHaveLength(34)
		expect(rows[1]).toMatchObject({ cr: '1/8', crNumber: 0.125, ac: 13, hpMin: 7, hpMax: 35, attackBonus: 3, dprMin: 2, dprMax: 3, saveDc: 13 })
	})

	it('AC 1 below the row moves nothing; 2 above moves one step', () => {
		expect(estimateCr(rows, 25, 12, { dpr: 3, bonus: 4, kind: 'attack' })).toEqual({ cr: '1/8', defence: '1/8', offence: '1/8' })
		// HP 39 → 1/4 (AC 13); AC 17 is +4 → two steps → CR 1.
		expect(estimateCr(rows, 39, 17, { dpr: 3, bonus: 3, kind: 'attack' })?.defence).toBe('1')
	})

	it('averages defence and offence and rounds to the nearest CR', () => {
		// Defence 1/4; DPR 18 → CR 2 (atk 3), +5 is +2 → CR 3; (0.25 + 3) / 2 = 1.625 → 2.
		expect(estimateCr(rows, 39, 12, { dpr: 18, bonus: 5, kind: 'attack' })).toEqual({ cr: '2', defence: '1/4', offence: '3' })
		// 1/8 and 1/4 average to 0.1875, equally near both: rounds up.
		expect(estimateCr(rows, 25, 13, { dpr: 4, bonus: 3, kind: 'attack' })?.cr).toBe('1/4')
	})

	it('a save cantrip compares its DC with the row save DC', () => {
		// DPR 11 → CR 1 (DC 13); DC 15 is +2 → CR 2.
		expect(estimateCr(rows, 25, 12, { dpr: 11, bonus: 15, kind: 'save' })?.offence).toBe('2')
		// The same +15 as an attack bonus is +12 over atk 3 → six steps from CR 1 → CR 7.
		expect(estimateCr(rows, 25, 12, { dpr: 11, bonus: 15, kind: 'attack' })?.offence).toBe('7')
	})

	it('fractional DPR counts in the lower row; values outside the table clamp', () => {
		expect(estimateCr(rows, 25, 13, { dpr: 3.5, bonus: 3, kind: 'attack' })?.offence).toBe('1/8')
		expect(estimateCr(rows, 2000, 40, { dpr: 900, bonus: 30, kind: 'attack' })).toEqual({ cr: '30', defence: '30', offence: '30' })
		expect(estimateCr(rows, 0, 0, { dpr: 0, bonus: -10, kind: 'attack' })).toEqual({ cr: '0', defence: '0', offence: '0' })
	})

	it('nothing without max HP, AC or an offence', () => {
		expect(estimateCr(rows, null, 12, { dpr: 3, bonus: 4, kind: 'attack' })).toBeNull()
		expect(estimateCr(rows, 25, null, { dpr: 3, bonus: 4, kind: 'attack' })).toBeNull()
		expect(estimateCr(rows, 25, 12, null)).toBeNull()
	})

	it('tooltip text', () => {
		expect(crTitle(withLevelCr(rows, { cr: '1', defence: '1/8', offence: '2' }, 5))).toBe(
			'Estimate, the higher of two: level 5 counts as CR 3; the sheet gives CR 1 (DMG 2014 method: defence CR 1/8, offence CR 2, without spells of level 1+ and other features).',
		)
	})

	it('the higher of the sheet and the level counts (D475)', () => {
		const sheet = { cr: '9', defence: '9', offence: '9' }
		expect(withLevelCr(rows, sheet, 5)).toMatchObject({ cr: '9', sheetCr: '9', levelCr: '3' })
		expect(withLevelCr(rows, { ...sheet, cr: '1/8' }, 1)).toMatchObject({ cr: '1/4' })
	})
})

describe('NPC numbers for the estimate from the sheet calculations (D439)', () => {
	it('Fighter 5 with a held Greatsword: 2d6 + 2 = 9 × 2 attacks, +5 to hit; HP 39, AC 12 → CR 2, level 5 → CR 3', async () => {
		const fighter = seed([{ className: 'Fighter', classSource: 'XPHB', subclass: null, level: 5 }], { strength: 15, dexterity: 14, constitution: 13, intelligence: 8, wisdom: 12, charisma: 10 }, {
			inventory: [{ name: 'Greatsword', source: 'XPHB', quantity: 1, equipped: 'held' }],
		})
		expect(await loadNpcOffence(fighter)).toEqual({ dpr: 18, bonus: 5, kind: 'attack' })
		const stats = await loadNpcStats(fighter)
		expect([stats.maxHp, stats.ac]).toEqual([39, 12])
		expect(await loadNpcCr(fighter)).toMatchObject({ cr: '3', sheetCr: '2', levelCr: '3', defence: '1/4', offence: '3' })
	}, 30000)

	it('H: Thirsting Blade doubles only the weapon marked as the pact weapon', async () => {
		const scores = { strength: 15, dexterity: 14, constitution: 13, intelligence: 8, wisdom: 12, charisma: 10 }
		const invocations = { optionalFeatureChoices: [{ featureType: 'EI', choices: [{ name: 'Pact of the Blade', source: 'XPHB' }, { name: 'Thirsting Blade', source: 'XPHB' }] }] }
		const warlock = (pactWeapon: boolean) =>
			seed([{ className: 'Warlock', classSource: 'XPHB', subclass: null, level: 5 }], scores, {
				...invocations,
				inventory: [{ name: 'Greatsword', source: 'XPHB', quantity: 1, equipped: 'held', ...(pactWeapon ? { pactWeapon: true } : {}) }],
			})
		// Greatsword 2d6 + 2 (STR) = 9; marked: proficient (+2 STR +3 PB) and two attacks; unmarked: not proficient, one attack.
		expect(await loadNpcOffence(warlock(true))).toEqual({ dpr: 18, bonus: 5, kind: 'attack' })
		expect(await loadNpcOffence(warlock(false))).toEqual({ dpr: 9, bonus: 2, kind: 'attack' })
	}, 30000)

	it('Wizard 5 with Fire Bolt: 2d10 = 11, spell attack +5 beats the 0-damage Unarmed Strike; HP 27, AC 12 → CR 1, level 5 → CR 3', async () => {
		const wizard = seed([{ className: 'Wizard', classSource: 'XPHB', subclass: null, level: 5 }], { strength: 8, dexterity: 14, constitution: 13, intelligence: 15, wisdom: 12, charisma: 10 }, {
			spellChoices: [{ className: 'Wizard', classSource: 'XPHB', spells: [{ name: 'Fire Bolt', source: 'XPHB' }] }],
		})
		expect(await loadNpcOffence(wizard)).toEqual({ dpr: 11, bonus: 5, kind: 'attack' })
		const stats = await loadNpcStats(wizard)
		expect([stats.maxHp, stats.ac]).toEqual([27, 12])
		expect(await loadNpcCr(wizard)).toMatchObject({ cr: '3', sheetCr: '1', levelCr: '3', defence: '1/8', offence: '2' })
	}, 30000)

	it('D476: every slot carries the strongest prepared action spell, upcast; spells without damage do not count', async () => {
		const spells = ['Fire Bolt', 'Burning Hands', 'Hold Person', 'Fireball', 'Shield']
		const wizard = seed([{ className: 'Wizard', classSource: 'XPHB', subclass: null, level: 7 }], { strength: 8, dexterity: 14, constitution: 13, intelligence: 15, wisdom: 12, charisma: 10 }, {
			spellChoices: [{ className: 'Wizard', classSource: 'XPHB', spells: spells.map((name) => ({ name, source: 'XPHB' })) }],
		})
		const { atWill, spells: turns } = await loadNpcTurns(wizard)
		expect(atWill).toMatchObject({ dpr: 11 })
		// Wizard 7: 4 / 3 / 3 / 1 slots. Burning Hands 3d6 and 4d6, Fireball 8d6 and 9d6; DC 8 + 3 + 2.
		expect(turns).toHaveLength(11)
		expect(turns.map((turn) => turn.dpr)).toEqual([10.5, 10.5, 10.5, 10.5, 14, 14, 14, 28, 28, 28, 31.5])
		expect(turns[0]).toEqual({ dpr: 10.5, bonus: 13, kind: 'save', area: true })
	}, 30000)

	it('D479: a hit with two equal rolls counts both (Meteor Swarm 20d6 and 20d6)', async () => {
		const wizard = seed([{ className: 'Wizard', classSource: 'XPHB', subclass: null, level: 17 }], { strength: 8, dexterity: 14, constitution: 13, intelligence: 15, wisdom: 12, charisma: 10 }, {
			spellChoices: [{ className: 'Wizard', classSource: 'XPHB', spells: [{ name: 'Meteor Swarm', source: 'XPHB' }] }],
		})
		expect((await loadNpcTurns(wizard)).spells.map((turn) => turn.dpr)).toEqual([140])
	}, 30000)

	it.each([
		['Ice Storm', 7, 25],
		['Flame Strike', 9, 35],
		['Vitriolic Sphere', 7, 25],
	])('D486: %s counts what one hit deals at once', async (name, level, dpr) => {
		const wizard = seed([{ className: 'Wizard', classSource: 'XPHB', subclass: null, level }], { strength: 8, dexterity: 14, constitution: 13, intelligence: 15, wisdom: 12, charisma: 10 }, {
			spellChoices: [{ className: 'Wizard', classSource: 'XPHB', spells: [{ name, source: 'XPHB' }] }],
		})
		expect((await loadNpcTurns(wizard)).spells.map((turn) => turn.dpr)).toEqual([dpr])
	}, 30000)

	const CASTER = { strength: 8, dexterity: 14, constitution: 13, intelligence: 15, wisdom: 12, charisma: 10 }

	it('D519: every ray of Scorching Ray counts, one more per slot level', async () => {
		const wizard = seed([{ className: 'Wizard', classSource: 'XPHB', subclass: null, level: 5 }], CASTER, {
			spellChoices: [{ className: 'Wizard', classSource: 'XPHB', spells: [{ name: 'Scorching Ray', source: 'XPHB' }] }],
		})
		// Slots 4 / 3 / 2: none at level 1, three rays of 2d6 at level 2, four at level 3.
		expect((await loadNpcTurns(wizard)).spells).toEqual([21, 21, 21, 28, 28].map((dpr) => ({ dpr, bonus: 5, kind: 'attack', area: false })))
	}, 30000)

	it('D519: Booming Blade is one hit of the weapon in hand with the extra dice of its level', async () => {
		const wizard = (level: number, inventory: unknown[]) =>
			seed([{ className: 'Wizard', classSource: 'XPHB', subclass: null, level }], CASTER, {
				spellChoices: [{ className: 'Wizard', classSource: 'XPHB', spells: [{ name: 'Booming Blade', source: 'TCE' }] }],
				inventory,
			})
		const dagger = [{ name: 'Dagger', source: 'XPHB', quantity: 1, equipped: 'held' }]
		// Dagger 1d4 + 2 = 4.5; on a hit nothing more at level 1, 1d8 at 5, 2d8 at 11.
		expect(await loadNpcOffence(wizard(1, dagger))).toEqual({ dpr: 4.5, bonus: 4, kind: 'attack' })
		expect(await loadNpcOffence(wizard(5, dagger))).toEqual({ dpr: 9, bonus: 5, kind: 'attack' })
		expect(await loadNpcOffence(wizard(11, dagger))).toEqual({ dpr: 13.5, bonus: 6, kind: 'attack' })
		expect((await loadNpcOffence(wizard(5, [])))?.dpr).toBeLessThan(1)
	}, 30000)

	it('D520: True Strike is one hit with the spellcasting ability and its Radiant dice, for a proficient weapon only', async () => {
		const wizard = (level: number, weapon: string) =>
			seed([{ className: 'Wizard', classSource: 'XPHB', subclass: null, level }], CASTER, {
				spellChoices: [{ className: 'Wizard', classSource: 'XPHB', spells: [{ name: 'True Strike', source: 'XPHB' }] }],
				inventory: [{ name: weapon, source: 'XPHB', quantity: 1, equipped: 'held' }],
			})
		// Light Crossbow 1d8 + Intelligence 2 = 6.5; 1d6 more at level 5, 2d6 at 11.
		expect(await loadNpcOffence(wizard(1, 'Light Crossbow'))).toEqual({ dpr: 6.5, bonus: 4, kind: 'attack' })
		expect(await loadNpcOffence(wizard(5, 'Light Crossbow'))).toEqual({ dpr: 10, bonus: 5, kind: 'attack' })
		expect(await loadNpcOffence(wizard(11, 'Light Crossbow'))).toEqual({ dpr: 13.5, bonus: 6, kind: 'attack' })
		// Greatsword without proficiency: the plain swing 2d6 - 1, no True Strike.
		expect(await loadNpcOffence(wizard(5, 'Greatsword'))).toEqual({ dpr: 6, bonus: -1, kind: 'attack' })
	}, 30000)

	it('D522: Shillelagh gives every attack of the Attack action its die and ability, Booming Blade too', async () => {
		const druid = (level: number, weapon: string, spells: { name: string; source: string }[]) =>
			seed([{ className: 'Druid', classSource: 'XPHB', subclass: null, level }], { ...CASTER, wisdom: 16 }, {
				spellChoices: [{ className: 'Druid', classSource: 'XPHB', spells }],
				inventory: [{ name: weapon, source: 'XPHB', quantity: 1, equipped: 'held' }],
			})
		const shillelagh = { name: 'Shillelagh', source: 'XPHB' }
		// 1d8 + Wisdom 3, 1d10 at 5, 2d6 at 17.
		expect(await loadNpcOffence(druid(1, 'Quarterstaff', [shillelagh]))).toEqual({ dpr: 7.5, bonus: 5, kind: 'attack' })
		expect(await loadNpcOffence(druid(5, 'Club', [shillelagh]))).toEqual({ dpr: 8.5, bonus: 6, kind: 'attack' })
		expect(await loadNpcOffence(druid(17, 'Club', [shillelagh]))).toEqual({ dpr: 10, bonus: 9, kind: 'attack' })
		// Booming Blade adds 1d8 at level 5.
		expect(await loadNpcOffence(druid(5, 'Club', [shillelagh, { name: 'Booming Blade', source: 'TCE' }]))).toEqual({ dpr: 13, bonus: 6, kind: 'attack' })
	}, 30000)

	it('D519: subclass attacks count by what they cost: Magic Coin an action, Radiant Sun Bolt an attack, a Bonus Action one not at all', async () => {
		const offence = (className: string, subclass: string, level: number) => loadNpcOffence(seed([{ className, classSource: 'XPHB', subclass, level }], { ...CASTER, charisma: 15, intelligence: 10 }))
		// 2d12 at Bard 6; charisma +2 and proficiency +3.
		expect(await offence('Bard', 'College of Mercantile', 6)).toEqual({ dpr: 13, bonus: 5, kind: 'attack' })
		// 1d8 + 2, two attacks.
		expect(await offence('Monk', 'Way of the Sun Soul', 5)).toEqual({ dpr: 13, bonus: 5, kind: 'attack' })
		expect((await offence('Druid', 'Circle of the Stars', 5))?.dpr).toBeLessThan(1)
	}, 30000)

	it('D519: the claws of the Path of the Beast give one more attack', async () => {
		const barbarian = seed([{ className: 'Barbarian', classSource: 'XPHB', subclass: 'Path of the Beast', level: 5 }], { ...CASTER, strength: 15, intelligence: 8 })
		// Claws 1d6 + 2 three times beat Bite 1d8 + 2 twice.
		expect(await loadNpcOffence(barbarian)).toEqual({ dpr: 16.5, bonus: 5, kind: 'attack' })
	}, 30000)

	describe('D527: a cantrip in place of one attack', () => {
		const MARTIAL = { strength: 15, dexterity: 10, constitution: 13, intelligence: 14, wisdom: 12, charisma: 14 }
		const offence = (className: string, subclass: string | null, level: number, cantrip: { name: string; source: string }, weapon = 'Longsword') =>
			loadNpcOffence(
				seed([{ className, classSource: 'XPHB', subclass, level }], MARTIAL, {
					spellChoices: [{ className, classSource: 'XPHB', spells: [cantrip] }],
					inventory: [{ name: weapon, source: 'XPHB', quantity: 1, equipped: 'held' }],
				}),
			)
		const fireBolt = { name: 'Fire Bolt', source: 'XPHB' }
		const boomingBlade = { name: 'Booming Blade', source: 'TCE' }

		it('Eldritch Knight from level 7, one attack only', async () => {
			// Longsword 1d8 + 2 = 6.5. Level 6: two swings. Level 7: one swing and Fire Bolt 2d10, which deals more, so its bonus (+2 INT +3 PB) counts.
			expect(await offence('Fighter', 'Eldritch Knight', 6, fireBolt)).toEqual({ dpr: 13, bonus: 5, kind: 'attack' })
			expect(await offence('Fighter', 'Eldritch Knight', 7, fireBolt)).toEqual({ dpr: 17.5, bonus: 5, kind: 'attack' })
			// Level 11: two of three swings and 3d10.
			expect(await offence('Fighter', 'Eldritch Knight', 11, fireBolt)).toEqual({ dpr: 29.5, bonus: 6, kind: 'attack' })
			expect(await offence('Fighter', 'Champion', 7, fireBolt)).toEqual({ dpr: 13, bonus: 5, kind: 'attack' })
		}, 30000)

		it('Booming Blade and True Strike bring their weapon hit along', async () => {
			// 6.5 + (6.5 + 1d8); 6.5 + (1d8 + INT 2 + 1d6).
			expect(await offence('Fighter', 'Eldritch Knight', 7, boomingBlade)).toEqual({ dpr: 17.5, bonus: 5, kind: 'attack' })
			expect(await offence('Fighter', 'Eldritch Knight', 7, { name: 'True Strike', source: 'XPHB' })).toEqual({ dpr: 16.5, bonus: 5, kind: 'attack' })
		}, 30000)

		it('Bladesinger from level 6; a save cantrip that deals more gives the turn its DC', async () => {
			// Dagger 1d4 + 2 = 4.5, Mind Sliver 2d6 against a save.
			expect(await offence('Wizard', 'Bladesinger', 5, { name: 'Mind Sliver', source: 'XPHB' }, 'Dagger')).toEqual({ dpr: 7, bonus: 13, kind: 'save' })
			expect(await offence('Wizard', 'Bladesinger', 6, { name: 'Mind Sliver', source: 'XPHB' }, 'Dagger')).toEqual({ dpr: 11.5, bonus: 13, kind: 'save' })
		}, 30000)

		it('College of Valor takes any cantrip, the other two Wizard cantrips only', async () => {
			const viciousMockery = { name: 'Vicious Mockery', source: 'XPHB' }
			// 6.5 + 2d6; a Fighter holding the Bard cantrip keeps two swings.
			expect(await offence('Bard', 'College of Valor', 6, viciousMockery)).toEqual({ dpr: 13.5, bonus: 13, kind: 'save' })
			expect(await offence('Fighter', 'Eldritch Knight', 7, viciousMockery)).toEqual({ dpr: 13, bonus: 5, kind: 'attack' })
		}, 30000)
	})

	it('reads the dice lines of leveled spells', () => {
		expect(['8d6', '10d6 + 40', '1d8 − 1', '1d8 + mod', '2d8 + 2×1d6'].map(diceLineAverage)).toEqual([28, 75, 3.5, 4.5, 16])
		expect(diceLineAverage('half the damage')).toBeNull()
	})
})
