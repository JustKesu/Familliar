import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { extractSubclassAlwaysPreparedSpells } from '../spells/subclassPreparedSpells'
import { CIRCLE_LANDS } from '../storage/character'
import { landEntryFor } from './land'

/* LAND-1 (D455): Circle Spells come from the chosen land's entry only. Read against the generated data. */
const classes: unknown = JSON.parse(readFileSync('data/classes.json', 'utf8'))
const spells: unknown = JSON.parse(readFileSync('data/spells.json', 'utf8'))
const circleSpells = (level: number, land: string | null) =>
	extractSubclassAlwaysPreparedSpells(classes, spells, 'Circle of the Land', 'XPHB', 'Druid', 'XPHB', level, undefined, 3, land).map((s) => `${s.name}:${s.level}`)

const AT_DRUID_9: Record<string, string[]> = {
	'Arid Land': ['Blur:2', 'Burning Hands:1', 'Fire Bolt:0', 'Fireball:3', 'Blight:4', 'Wall of Stone:5'],
	'Polar Land': ['Fog Cloud:1', 'Hold Person:2', 'Ray of Frost:0', 'Sleet Storm:3', 'Ice Storm:4', 'Cone of Cold:5'],
	'Temperate Land': ['Misty Step:2', 'Shocking Grasp:0', 'Sleep:1', 'Lightning Bolt:3', 'Freedom of Movement:4', 'Tree Stride:5'],
	'Tropical Land': ['Acid Splash:0', 'Ray of Sickness:1', 'Web:2', 'Stinking Cloud:3', 'Polymorph:4', 'Insect Plague:5'],
}

describe('Circle of the Land Circle Spells', () => {
	it.each(CIRCLE_LANDS)('%s grants only its own spells', (land) => {
		expect(circleSpells(9, land).sort()).toEqual([...AT_DRUID_9[land]].sort())
	})

	it('Temperate at Druid 6 stops at the level-5 row', () => {
		expect(circleSpells(6, 'Temperate Land').sort()).toEqual(['Lightning Bolt:3', 'Misty Step:2', 'Shocking Grasp:0', 'Sleep:1'])
	})

	it('no land chosen grants no Circle Spells', () => {
		expect(circleSpells(20, null)).toEqual([])
	})

	it('landEntryFor answers only for Circle of the Land|XPHB Druid', () => {
		expect(landEntryFor({ className: 'Druid', classSource: 'XPHB', subclass: 'Circle of the Land' }, 'Arid Land')).toBe('Arid Land')
		expect(landEntryFor({ className: 'Druid', classSource: 'XPHB', subclass: 'Circle of the Moon' }, 'Arid Land')).toBeNull()
	})
})
