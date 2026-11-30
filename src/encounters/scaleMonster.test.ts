import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { extractMonsters, monsterInitiative, type Monster } from '../monsters/monsterData'
import { encounterXp, extractEncounterRules, monsterIndex } from './encounterDifficulty'
import { newGroup } from './encounterEdit'
import { extractCrStatistics } from './npcCr'
import { groupMonster, readMultiattack, scaleDamage, scaleMonster, targetAttackCount } from './scaleMonster'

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

	it('lowers the flat bonus of a single die to stay under the target average, keeping average 1', () => {
		expect(scaleDamage(1, 6, 2, 0.1)).toEqual({ count: 1, flat: -2, average: 1 })
		expect(scaleDamage(1, 6, 2, 1)).toEqual({ count: 1, flat: 2, average: 5 })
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
