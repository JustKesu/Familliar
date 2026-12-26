import { describe, expect, it } from 'vitest'
import { allowedTrait, validateAiNotes } from './aiNotes'

const trait = (text: string, name = 'Tide pools') => ({ name, text })

describe('allowedTrait (D451)', () => {
	it('keeps advantage, cover and distances in ft or feet', () => {
		for (const text of ['Advantage on Stealth checks in the surf.', 'Can move 10 ft through the pools.', 'Half cover within 5 feet of a rock.', 'Difficult terrain in a 15-ft strip; attacks to hit it have disadvantage.']) {
			expect(allowedTrait(trait(text))).toEqual(trait(text))
		}
	})

	it('rejects dice, DC, attack bonuses, hit points and other numbers', () => {
		for (const text of ['Deals 2d6 damage.', 'A d6 of water.', 'DC 13 to climb out.', 'Beats the dc of the check.', '+2 to hit from the rocks.', 'Gains an attack bonus here.', 'Regains hit points in water.', 'Gains HP here.', 'Hidden for 2 rounds.', 'Moves 10-20 ft.', 'Half of ½ speed.']) {
			expect(allowedTrait(trait(text)), text).toBeNull()
		}
		expect(allowedTrait(trait('Fine.', 'Rule 5'))).toBeNull()
	})

	it('rejects an empty or too long name or text', () => {
		expect(allowedTrait(trait('x', 'n'.repeat(40)))).not.toBeNull()
		expect(allowedTrait(trait('x', 'n'.repeat(41)))).toBeNull()
		expect(allowedTrait(trait('x'.repeat(301)))).toBeNull()
		expect(allowedTrait(trait('  '))).toBeNull()
		expect(allowedTrait({ name: 'No text' })).toBeNull()
	})
})

describe('validateAiNotes', () => {
	it('maps groups by number, keeps two traits and counts the rest as dropped', () => {
		const values = validateAiNotes(
			{ notes: ' Flank. ', groups: [{ group: 1, traits: [trait('a'), trait('DC 13'), trait('b'), trait('c')] }, { group: 9, traits: [trait('d')] }] },
			['g1', 'g2'],
		)
		expect(values).toEqual({ notes: 'Flank.', traits: { g1: [trait('a'), trait('b')] }, dropped: 2, summons: {}, summonDropped: false })
	})

	it('has no answer without notes', () => {
		expect(validateAiNotes({ notes: '', groups: [] }, [])).toBeNull()
		expect(validateAiNotes([], [])).toBeNull()
	})
})
