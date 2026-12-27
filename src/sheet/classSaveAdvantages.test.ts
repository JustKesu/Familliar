import { describe, expect, it } from 'vitest'
import { classSaveAdvantages } from './classSaveAdvantages'

const cls = (className: string, level: number, subclass: string | null = null, classSource = 'XPHB') => ({ className, classSource, level, subclass })

const lines = (of: Parameters<typeof classSaveAdvantages>[0]) => classSaveAdvantages(of).map(({ line }) => line)

describe('classSaveAdvantages', () => {
	it('gates on class level: Barbarian 1 has Rage only, Barbarian 2 adds Danger Sense', () => {
		expect(lines([cls('Barbarian', 1)])).toEqual(['Advantage on Strength saves while raging (Rage)'])
		expect(lines([cls('Barbarian', 2)])).toEqual(['Advantage on Strength saves while raging (Rage)', 'Advantage on Dexterity saves unless Incapacitated (Danger Sense)'])
	})

	it('gates on subclass and source', () => {
		expect(lines([cls('Wizard', 14, 'Abjurer')])).toEqual(['Advantage on saves against spells (Spell Resistance)'])
		expect(lines([cls('Wizard', 14, 'Diviner')])).toEqual([])
		expect(lines([cls('Barbarian', 2, null, 'PHB')])).toEqual([])
	})
})
