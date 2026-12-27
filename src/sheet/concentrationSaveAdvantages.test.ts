import { describe, expect, it } from 'vitest'
import { armoredFocusLines, concentrationSaveAdvantageLines } from './concentrationSaveAdvantages'

it('Armored Focus speaks up from Paladin 15 of its own oath only', () => {
	const paladin = (subclass: string, level: number) => ({ id: 'a', name: 'a', classes: [{ className: 'Paladin', classSource: 'XPHB', subclass, level }] })
	expect(armoredFocusLines(paladin('Oath of the Spelldrinker', 15))).toHaveLength(1)
	expect(armoredFocusLines(paladin('Oath of the Spelldrinker', 14))).toEqual([])
	expect(armoredFocusLines(paladin('Oath of Devotion', 15))).toEqual([])
})

describe('concentrationSaveAdvantageLines', () => {
	it('Eldritch Mind and War Caster each give a line, invocation first', () => {
		expect(concentrationSaveAdvantageLines([{ name: 'Eldritch Mind' }], [{ name: 'War Caster', source: 'XPHB' }])).toEqual([
			'Advantage on Constitution saves to maintain Concentration (Eldritch Mind)',
			'Advantage on Constitution saves to maintain Concentration (War Caster)',
		])
	})

	it('Durable gives its own line about death saves', () => {
		expect(concentrationSaveAdvantageLines([], [{ name: 'Durable', source: 'XPHB' }])).toEqual(['Advantage on Death Saving Throws (Durable)'])
	})

	it('other sources and other names give none', () => {
		expect(concentrationSaveAdvantageLines([{ name: 'Eldritch Mind', source: 'PHB' }, { name: 'Agonizing Blast', source: 'XPHB' }], [{ name: 'War Caster', source: 'PHB' }])).toEqual([])
	})
})
