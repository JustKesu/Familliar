import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Character } from '../storage/character'
import { attackRiders, FEATURE_VALUES, featureValue, type ValuedFeature } from './featureValues'
import { plainText } from './resources'

type Row = Record<string, unknown>
const read = (name: string): Row[] => JSON.parse(readFileSync(`data/${name}.json`, 'utf8')) as Row[]
const records = [...read('class-features'), ...read('subclass-features')] as unknown as (ValuedFeature & { source: string; level: number })[]
const classes = read('classes')

const inputs = { modifiers: { strength: 3, dexterity: 4, constitution: 2, intelligence: 1, wisdom: 3, charisma: 5 }, martialArtsDie: '1d8', bardicDie: '1d10' }
const recordOf = (name: string, className: string, subclass?: string) =>
	records.filter((record) => record.name === name && record.className === className && record.subclassShortName === subclass && (FEATURE_VALUES.find((row) => row.name === name && row.className === className && row.subclass === subclass)?.says.test(plainText(record.entries).join(' ')) ?? false))
const at = (name: string, className: string, level: number, subclass?: string) =>
	featureValue(recordOf(name, className, subclass)[0], [{ className, classSource: 'XPHB', subclass: null, level }], inputs)?.line

/** The cells of one class or subclass table column, level 1 to 20, as "2d6" or the raw cell. */
function column(entryName: string, label: string): string[] {
	const entry = classes.find((row) => row['name'] === entryName && (row['classTableGroups'] || row['subclassTableGroups']))!
	for (const group of (entry['classTableGroups'] ?? entry['subclassTableGroups']) as { colLabels: string[]; rows: unknown[][] }[]) {
		const index = group.colLabels.findIndex((text) => text.includes(label))
		if (index >= 0) {
			return group.rows.map((row) => {
				const cell = row[index] as { toRoll?: { number: number; faces: number }[]; value?: number } | string
				if (typeof cell === 'string') return cell
				return cell.toRoll ? `${cell.toRoll[0].number}d${cell.toRoll[0].faces}` : String(cell.value)
			})
		}
	}
	throw new Error(`${entryName}: no column ${label}`)
}

describe('featureValue against the generated data (D505)', () => {
	it.each(FEATURE_VALUES.map((row) => [row.name, row.className, row.subclass] as const))('%s (%s %s): the record says what the row reads', (name, className, subclass) => {
		expect(recordOf(name, className, subclass)).toHaveLength(1)
	})

	it('Sneak Attack and Rage Damage follow the class tables at every level', () => {
		const levels = Array.from({ length: 20 }, (_, index) => index + 1)
		expect(levels.map((level) => at('Sneak Attack', 'Rogue', level)!.split(' ')[0])).toEqual(column('Rogue', 'Sneak Attack'))
		expect(levels.map((level) => /\+(\d)/.exec(at('Rage', 'Barbarian', level)!)![1])).toEqual(column('Barbarian', 'Rage Damage').map((cell) => cell.replace('+', '')))
	})

	it.each([['Fighter', 'Psi Warrior'], ['Rogue', 'Soulknife']])('the energy die of %s %s follows the subclass table', (className, subclass) => {
		const cells = column(subclass, 'Die Size').map((cell) => /d\d+/i.exec(cell)?.[0].toLowerCase() ?? null)
		const levels = Array.from({ length: 18 }, (_, index) => index + 3)
		expect(levels.map((level) => at('Psionic Power', className, level, subclass)!.split(' ')[0].slice(1))).toEqual(levels.map((level) => cells[level - 1]))
	})

	it.each([
		['Improved Brutal Strike', /extra damage of your Brutal Strike increases to 2d10/, 17],
		['Improved Combat Superiority', /becomes a d10/, 10],
		['Ultimate Combat Superiority', /becomes a d12/, 18],
		["Stalker's Flurry", /Dreadful Strike becomes 2d8/, 11],
		['Mighty Swarm', /Gathered Swarm increases to 1d8/, 11],
		['Great Stature', /Giant's Might feature increases to 1d8/, 10],
		['Runic Juggernaut', /Giant's Might feature increases to 1d10/, 18],
		['Improved Defender', /Arcane Jolt both increase to 4d6/, 15],
		['Twinkling Constellations', /1d8 of the Archer and the Chalice becomes 2d8/, 10],
		['Improved Blessed Strikes', /Divine Strike increases to 2d8/, 14],
		['Improved Elemental Fury', /Primal Strike increases to 2d8/, 15],
	] as const)('the step written in another feature still stands: %s', (name, says, level) => {
		expect(records.some((record) => record.name === name && record.level === level && says.test(plainText(record.entries).join(' ')))).toBe(true)
	})

	it.each([
		['Second Wind', 'Fighter', undefined, 5, '1d10 + 5 healing'],
		['Divine Spark', 'Cleric', undefined, 13, '3d8 + 3 healing or damage'],
		['Combat Superiority', 'Fighter', 'Battle Master', 10, '1d10 Superiority Die'],
		['Deflect Attacks', 'Monk', undefined, 6, '1d10 + 10 less damage'],
		['Divine Fury', 'Barbarian', 'Zealot', 7, '1d6 + 3 necrotic or radiant'],
		['Frenzy', 'Barbarian', 'Berserker', 9, '3d6 extra damage'],
		['Arcane Ward', 'Wizard', 'Abjurer', 6, '13 Hit Points'],
		['Arcane Recovery', 'Wizard', undefined, 5, 'slots of 3 levels in total'],
		['Bardic Inspiration', 'Bard', undefined, 10, '1d10'],
		['Hellfire Claw', 'Barbarian', 'Infernal', 5, '1d6 fire'],
		['Hellfire Claw', 'Barbarian', 'Infernal', 14, '1d12 fire'],
		['Field Surgeon', 'Rogue', 'Grim Surgeon', 9, '5d6 healing'],
		['Transfusion', 'Rogue', 'Grim Surgeon', 12, '3 Temporary Hit Points'],
		['Transfusion', 'Rogue', 'Grim Surgeon', 13, '6 Temporary Hit Points'],
		['Hurricane', 'Ranger', 'Rocborne', 15, '15 bludgeoning, half on a save'],
		['Absorb Magic', 'Paladin', 'Spelldrinker', 3, 'stops spells up to level 2, Temporary Hit Points 5 × spell level + 5'],
		['Absorb Magic', 'Paladin', 'Spelldrinker', 20, 'stops spells up to level 6, Temporary Hit Points 5 × spell level + 5'],
	] as const)('%s', (name, className, subclass, level, line) => {
		expect(at(name, className, level, subclass)).toBe(line)
	})

	it('reads the level in its own class, and nothing from a differently worded record', () => {
		const sneak = recordOf('Sneak Attack', 'Rogue')[0]
		const mixed: Character['classes'] = [
			{ className: 'Rogue', classSource: 'XPHB', subclass: null, level: 3 },
			{ className: 'Fighter', classSource: 'XPHB', subclass: null, level: 9 },
		]
		expect(featureValue(sneak, mixed, inputs)?.line).toBe('2d6 extra damage')
		expect(featureValue({ ...sneak, entries: ['Something else.'] }, mixed, inputs)).toBeNull()
		expect(featureValue(sneak, mixed.slice(1), inputs)).toBeNull()
	})

	it('writes a negative modifier with the minus the roll button reads', () => {
		expect(featureValue(recordOf('Tireless', 'Ranger')[0], [{ className: 'Ranger', classSource: 'XPHB', subclass: null, level: 10 }], { ...inputs, modifiers: { wisdom: -1 } })?.line).toBe('1d8 − 1 Temporary Hit Points')
	})
})

describe('attackRiders (D505)', () => {
	const finesse = { unarmed: false, melee: true, ranged: false, finesse: true, strength: false }
	const maul = { ...finesse, finesse: false, strength: true }
	const fist = { ...finesse, unarmed: true, finesse: false, strength: true }
	const bow = { ...finesse, melee: false, ranged: true, finesse: false }
	const hero = (className: string, level: number, extra: Partial<Character> = {}): Character => ({ id: 'a', name: 'a', classes: [{ className, classSource: 'XPHB', subclass: null, level }], ...extra })
	const notes = (character: Character, features: ValuedFeature[], attack: typeof finesse) => attackRiders(character, features, inputs).filter((rider) => rider.applies(attack)).map((rider) => rider.note)

	it('Sneak Attack rides on Finesse and Ranged weapons only', () => {
		const features = recordOf('Sneak Attack', 'Rogue')
		expect(notes(hero('Rogue', 5), features, finesse)).toEqual(['Sneak Attack: +3d6 extra damage (once per turn, not included)'])
		expect(notes(hero('Rogue', 5), features, bow)).toHaveLength(1)
		expect(notes(hero('Rogue', 5), features, maul)).toEqual([])
		expect(notes(hero('Rogue', 5), features, fist)).toEqual([])
	})

	it('Rage Damage rides on Strength attacks, Radiant Strikes on melee ones', () => {
		const rage = recordOf('Rage', 'Barbarian')
		expect(notes(hero('Barbarian', 9), rage, maul)).toEqual(['Rage: +3 damage (while raging, not included)'])
		expect(notes(hero('Barbarian', 9), rage, fist)).toHaveLength(1)
		expect(notes(hero('Barbarian', 9), rage, bow)).toEqual([])
		const strikes = recordOf('Radiant Strikes', 'Paladin')
		expect([maul, fist, bow].map((attack) => notes(hero('Paladin', 11), strikes, attack).length)).toEqual([1, 1, 0])
	})

	it('Hellfire Claw rides on a weapon and on the empty claw', () => {
		const claw = recordOf('Hellfire Claw', 'Barbarian', 'Infernal')
		expect(notes(hero('Barbarian', 6), claw, maul)).toEqual(['Hellfire Claw: +1d8 fire (first hit with the claw hand on each of your turns while raging, not included)'])
		expect(notes(hero('Barbarian', 6), claw, fist)).toHaveLength(1)
	})

	it.each([
		['Cleric', 'Blessed Strikes', 'Divine Strike', 7, '1d8'],
		['Cleric', 'Blessed Strikes', 'Divine Strike', 14, '2d8'],
		['Druid', 'Elemental Fury', 'Primal Strike', 14, '1d8'],
		['Druid', 'Elemental Fury', 'Primal Strike', 15, '2d8'],
	])('%s %s: %s at %i is %s, only when picked', (className, featureName, optionName, level, dice) => {
		const picked = hero(className, level, { classFeatureChoices: [{ className, classSource: 'XPHB', featureName, grantedAtLevel: 7, optionName }] })
		expect(notes(picked, [], maul)[0]).toContain(`${optionName}: +${dice} `)
		expect(notes(picked, [], fist)).toEqual([])
		expect(notes(hero(className, level), [], maul)).toEqual([])
	})
})
