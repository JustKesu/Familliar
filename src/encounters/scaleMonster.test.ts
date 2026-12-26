import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { extractMonsters, monsterInitiative, type Monster } from '../monsters/monsterData'
import { encounterXp, extractEncounterRules, monsterIndex } from './encounterDifficulty'
import { newGroup } from './encounterEdit'
import { extractCrStatistics } from './npcCr'
import { groupMonster, libraryMonster, readMultiattack, scaleDamage, scaleMonster, targetAttackCount } from './scaleMonster'

const read = (file: string): unknown => JSON.parse(readFileSync(join(process.cwd(), 'data', file), 'utf8'))
const crStats = extractCrStatistics(read('cr-statistics.json'))
const xpByCr = extractEncounterRules(read('encounter-rules.json')).xpByCr
const index = monsterIndex(extractMonsters(read('monsters.json')))
const WOLF = { name: 'Wolf', source: 'XMM' }
const REVENANT = { name: 'Haunting Revenant', source: 'XMM' }
const entry = (monster: Monster, name: string): string => monster.action!.find((block) => block.name === name)!.entries![0] as string

/* Checked in the data (SCL-1 survey): Wolf XMM CR 1/4, AC 12, HP 11 (2d8 + 2), Bite {@hit 4} 5 ({@damage 1d6 + 2}), no Multiattack.
   Haunting Revenant XMM CR 10, AC 20, HP 203 (14d20 + 56), saves CON/WIS +8, "makes two Object Slam attacks and uses Invitation",
   Object Slam {@hit 9} 27 ({@damage 5d8 + 5}). Rows: 1/4 hp 36-49 atk 3 dpr 4-5; 1 ac 13 hp 71-85 atk 3 dpr 9-14 xp 200;
   3 ac 13 hp 101-115 atk 4 dpr 21-26 xp 700; 10 ac 17 hp 206-220 atk 7 dpr 63-68. */
describe('scaleMonster (D445)', () => {
	it('scales Wolf from CR 1/4 up to CR 3', () => {
		const wolf = index.get('Wolf|XMM')!
		const scaled = scaleMonster(wolf, '3', crStats, xpByCr)
		expect(scaled).toMatchObject({ cr: '3', crNumber: 3, xp: 700, scaledFrom: '1/4', ac: [12], hp: { average: 27, formula: '5d8 + 5' } })
		expect(scaled.skill).toEqual(wolf.skill)
		expect(monsterInitiative(scaled)).toBe(monsterInitiative(wolf))
		expect(scaled.action![0]).toEqual({ name: 'Multiattack', entries: ['The Wolf makes two Bite attacks.'] })
		// f = 23.5 / 4.5 halved by the new Multiattack; 5.5 → 14.36 → 4d6 + 2 (average 16).
		expect(entry(scaled, 'Bite')).toMatch(/^\{@atkr m\} \{@hit 5\}, reach 5 ft\. \{@h\}16 \(\{@damage 4d6 \+ 2\}\) Piercing damage\./)
		expect(wolf.action).toHaveLength(1)
	})

	it('scales Haunting Revenant from CR 10 down to CR 1', () => {
		const revenant = index.get('Haunting Revenant|XMM')!
		const scaled = scaleMonster(revenant, '1', crStats, xpByCr)
		expect(scaled).toMatchObject({ cr: '1', xp: 200, ac: [16], hp: { average: 72, formula: '5d20 + 20' }, save: { con: '+6', wis: '+6' } })
		expect(entry(scaled, 'Multiattack')).toBe('The revenant makes one Object Slam attack and uses Invitation.')
		// f = 11.5 / 65.5 doubled (two attacks become one); 27.5 → 9.66 → 1d8 + 5 (average 9).
		expect(entry(scaled, 'Object Slam')).toContain('{@hit 5}')
		expect(entry(scaled, 'Object Slam')).toContain('{@h}9 ({@damage 1d8 + 5}) Bludgeoning damage.')
		expect(scaled.xpLair).toBeUndefined()
	})

	it('returns the monster itself at its own CR', () => {
		const wolf = index.get('Wolf|XMM')!
		expect(scaleMonster(wolf, '1/4', crStats, xpByCr)).toBe(wolf)
		expect(groupMonster(newGroup(WOLF), index, { crStats, xpByCr })).toBe(wolf)
	})

	it('resolves a scaled group once and counts its XP', () => {
		const tables = { crStats, xpByCr }
		const group = { ...newGroup(WOLF), cr: '3' }
		const first = groupMonster(group, index, tables)
		expect(groupMonster(group, index, tables)).toBe(first)
		expect(encounterXp([group, newGroup(REVENANT)], (g) => groupMonster(g, index, tables))).toBe(700 + 5900)
	})

	/* Checked in the data (SCL-2 survey): Mage Apprentice XMM CR 2, header "spell save {@dc 13}, {@hit 5} to hit with spell attacks";
	   Dust Mephit XMM CR 1/2, trait Death Burst {@dc 10} 5 ({@damage 2d4}). Rows: 1/2 dc 13; 2 atk 3 dc 13; 5 atk 6 dc 15. */
	it('scales the spellcasting header and traits too, leaving the spell lists (D446)', () => {
		const mage = index.get('Mage Apprentice|XMM')!
		const scaled = scaleMonster(mage, '5', crStats, xpByCr)
		const header = JSON.stringify(scaled.spellcasting![0]!.headerEntries)
		expect(header).toContain('spell save {@dc 15}, {@hit 8} to hit with spell attacks')
		expect(scaled.spellcasting!.map(({ headerEntries: _, ...lists }) => lists)).toEqual(mage.spellcasting!.map(({ headerEntries: _, ...lists }) => lists))
		expect(JSON.stringify(mage.spellcasting![0]!.headerEntries)).toContain('{@dc 13}, {@hit 5}')

		const mephit = index.get('Dust Mephit|XMM')!
		const burst = JSON.stringify(scaleMonster(mephit, '5', crStats, xpByCr).trait!.find((block) => block.name === 'Death Burst')!.entries)
		expect(burst).toContain('{@actSave dex} {@dc 12}')
		expect(burst).not.toContain('5 ({@damage 2d4})')
	})

	it('titles a library group with its given name and keeps the scaled numbers (D446)', () => {
		const tables = { crStats, xpByCr }
		const shadow = libraryMonster({ name: 'Shadow Wolf', base: WOLF, cr: '3' }, index, tables)!
		expect(shadow).toMatchObject({ name: 'Shadow Wolf', cr: '3', scaledFrom: '1/4', hp: { average: 27 } })
		expect(libraryMonster({ name: 'Shadow Wolf', base: WOLF, cr: '3' }, index, tables)).toBe(shadow)
		const grey = libraryMonster({ name: 'Grey', base: WOLF, cr: '1/4' }, index, tables)!
		expect(grey).toMatchObject({ name: 'Grey', cr: '1/4' })
		expect(grey.scaledFrom).toBeUndefined()
		expect(index.get('Wolf|XMM')!.name).toBe('Wolf')
	})

	it('lowers the flat bonus of a single die to stay under the target average, keeping average 1', () => {
		expect(scaleDamage(1, 6, 2, 0.1)).toEqual({ count: 1, flat: -2, average: 1 })
		expect(scaleDamage(1, 6, 2, 1)).toEqual({ count: 1, flat: 2, average: 5 })
	})

	it('splits the damage of a new attack when the block name carries a form note', () => {
		// Vampire XMM CR 13 makes two "Grave Strike" attacks; the block is "Grave Strike (Vampire Form Only)".
		const vampire = index.get('Vampire|XMM')!
		const name = 'Grave Strike (Vampire Form Only)'
		const average = (monster: Monster): number => Number(/(\d+) \(\{@damage/.exec(entry(monster, name))![1])
		const scaled = scaleMonster(vampire, '14', crStats, xpByCr)
		expect(entry(scaled, 'Multiattack (Vampire Form Only)')).toContain('three Grave Strike')
		expect(average(scaled)).toBeLessThan(average(vampire))
	})

	/* Checked in the data (BUGS-dm2): CR 0 Commoner 2 ({@damage 1d4}), Badger "{@h}1 Piercing damage", Eagle 4 ({@damage 1d4 + 2}),
	   Spider 1 Piercing plus 2 ({@damage 1d4}) Poison. Rows: 1/8 dpr 2-3, 1 dpr 9-14, 2 dpr 15-20. */
	it('scales CR 0 damage from what the monster deals, flat numbers included', () => {
		const hit = (name: string, cr: string): string => {
			const text = JSON.stringify(scaleMonster(index.get(`${name}|XMM`) ?? index.get(`${name}|XPHB`)!, cr, crStats, xpByCr).action)
			return text.slice(text.indexOf('{@h}'))
		}
		expect(hit('Commoner', '1')).toContain('{@h}12 ({@damage 5d4}) Bludgeoning')
		expect(hit('Badger', '1')).toContain('{@h}12 Piercing')
		expect(hit('Badger', '2')).toContain('{@h}9 Piercing')
		expect(hit('Spider', '1')).toContain('{@h}3 Piercing damage plus 7 ({@damage 3d4}) Poison')
		expect(hit('Eagle', '1/8')).toContain('{@h}4 ({@damage 1d4 + 2})')
	})

	it('scales plain damage numbers of monsters above CR 0 too (D489)', () => {
		// Pixie CR 1/4 "{@h}1 Radiant damage", Cultist CR 1/8 "plus 1 Necrotic damage".
		const actions = (name: string): string => JSON.stringify(scaleMonster(index.get(`${name}|XMM`)!, '3', crStats, xpByCr).action)
		expect(actions('Pixie')).not.toContain('{@h}1 Radiant')
		expect(actions('Cultist')).toMatch(/plus [2-9] Necrotic damage/)
	})

	it('keeps rule numbers that do not depend on CR (D489)', () => {
		const traits = (name: string): string => JSON.stringify(scaleMonster(index.get(`${name}|XMM`)!, '10', crStats, xpByCr).trait)
		expect(traits('Zombie')).toContain('({@dc 5} plus the damage taken)')
		expect(traits('Ghost')).toContain('5 ({@damage 1d10}) Force damage if it ends its turn inside an object')
		expect(traits('Fire Elemental')).toContain('3 ({@damage 1d6}) Cold damage for every 5 feet')
	})

	it('changes the count only for wording that names one attack type', () => {
		expect(readMultiattack([{ name: 'Multiattack', entries: ['The giant makes two Club attacks and one Rock attack.'] }])).toMatchObject({ count: 2, attack: null })
		expect(readMultiattack([{ name: 'Multiattack', entries: ['The yeti makes two attacks, using Claw or Ice Throw in any combination.'] }])).toMatchObject({ count: 2, attack: null })
		expect(readMultiattack([{ name: 'Multiattack', entries: ['The cultist makes two Tentacle Lash attacks. It can replace any attack with a use of Mind Rot.'] }])).toMatchObject({
			count: 2,
			attack: 'Tentacle Lash',
		})
		expect([1, 2, 7, 8].map(targetAttackCount)).toEqual([1, 2, 2, 3])
	})
})
