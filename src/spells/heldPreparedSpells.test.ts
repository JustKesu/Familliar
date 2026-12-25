import { describe, expect, it, vi } from 'vitest'
import { loadHeldClassPrepared, preparedByOtherClass } from './heldPreparedSpells'
import { loadSpellSlotsClassData } from './spellSlotsClassData'
import { spellIdentityKey } from './subclassPreparedSpells'

vi.mock('../dataLoader/dataLoader', () => ({
	loadDataFile: vi.fn(async (path: string) => {
		const fs = await import('fs')
		const nodePath = await import('path')
		return JSON.parse(fs.readFileSync(nodePath.join(__dirname, '..', '..', path), 'utf8'))
	}),
}))

describe('loadHeldClassPrepared (D454)', () => {
	it('finds a held Genie Warlock 5 patron spell through the pact table and the stored genie kind, as the sheet does', async () => {
		const genie = { className: 'Warlock', classSource: 'XPHB', subclass: 'The Genie', level: 5 }
		const has = (groups: Awaited<ReturnType<typeof loadHeldClassPrepared>>) => groups[0]!.spells.some((spell) => spell.name === 'Fireball')
		expect(has(await loadHeldClassPrepared([genie], await loadSpellSlotsClassData(), 'Efreeti'))).toBe(true)
		expect(has(await loadHeldClassPrepared([genie], null, 'Efreeti'))).toBe(false)
	})

	it('finds a held Divine Soul spell of the chosen affinity only (D459)', async () => {
		const divineSoul = { className: 'Sorcerer', classSource: 'XPHB', subclass: 'Divine Soul', level: 3 }
		const names = async (affinity: 'Law' | null) => (await loadHeldClassPrepared([divineSoul], null, null, undefined, affinity))[0]!.spells.map((spell) => spell.name)
		expect(await names('Law')).toEqual(['Bless'])
		expect(await names(null)).toEqual([])
	})
})

const groups = [
	{ className: 'Wizard', spells: [{ name: 'Shield', source: 'XPHB' }] },
	{ className: 'Cleric', spells: [{ name: 'Burning Hands', source: 'XPHB' }] },
	{ className: 'Warlock', spells: [{ name: 'Burning Hands', source: 'XPHB' }] },
]

describe('preparedByOtherClass (D331)', () => {
	it('maps a spell another class has always prepared to that class, the first one when several do', () => {
		const forWizard = preparedByOtherClass(groups, 'Wizard')
		expect(forWizard.get(spellIdentityKey('Burning Hands', 'XPHB'))).toBe('Cleric')
		expect(forWizard.has(spellIdentityKey('Shield', 'XPHB'))).toBe(false)
	})

	it('never reports a class to itself, and is empty for a single class', () => {
		expect(preparedByOtherClass(groups, 'Cleric').get(spellIdentityKey('Burning Hands', 'XPHB'))).toBe('Warlock')
		expect(preparedByOtherClass([groups[0]!], 'Wizard').size).toBe(0)
	})
})
