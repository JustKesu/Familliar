import { describe, expect, it } from 'vitest'
import { aiFillPrompt, aiFillSchema, validateAiFill, type AiFillLists } from './aiFill'

const LISTS: AiFillLists = {
	types: ['beast', 'humanoid'],
	environments: ['forest', 'urban'],
	monsters: [
		{ name: 'Mage', cr: '6', type: 'humanoid' },
		{ name: 'Wolf', cr: '1/4', type: 'beast' },
		{ name: 'Shadow Wolf', cr: '3', type: '', base: 'Wolf' },
	],
}

describe('aiFillPrompt', () => {
	it('sends the lists, both monster lists and the description unchanged, Czech included', () => {
		const prompt = aiFillPrompt('  Ohnivá čarodějka pro 4 hráče na 8. úrovni, těžké  ', LISTS)
		expect(prompt).toContain('Shapes: Boss + minions, Horde, Solo boss, Mixed group')
		expect(prompt).toContain('Types: beast, humanoid')
		expect(prompt).toContain('Mage | 6 | humanoid')
		expect(prompt).toContain('My monsters (name | CR | based on):\nShadow Wolf | 3 | Wolf')
		expect(prompt.endsWith('Description:\nOhnivá čarodějka pro 4 hráče na 8. úrovni, těžké')).toBe(true)
	})

	it('omits the My monsters list when the library is empty', () => {
		expect(aiFillPrompt('x', { ...LISTS, monsters: LISTS.monsters.slice(0, 2) })).not.toContain('My monsters (name')
	})
})

describe('aiFillSchema', () => {
	it('requires every field and limits the enums to the generator lists', () => {
		const schema = aiFillSchema(LISTS)
		expect(schema.required).toEqual(['partySize', 'partyLevel', 'length', 'danger', 'shape', 'type', 'environment', 'preferredMonsters', 'mainGroupName', 'encounterName', 'question'])
		expect(schema.properties!.environment).toEqual({ type: 'STRING', enum: ['forest', 'urban'], nullable: true })
		expect(schema.properties!.danger!.enum).toContain('Party could die')
	})
})

describe('validateAiFill', () => {
	it('keeps valid fields, canonical monster names, and drops unknown or invalid ones', () => {
		const fill = validateAiFill(
			{
				partySize: 4,
				partyLevel: 21,
				length: 'medium',
				danger: 'Very hard',
				shape: 'Solo boss',
				type: 'Humanoid',
				environment: 'volcano',
				preferredMonsters: ['mage', 'Mage', 'Dragon', 7, 'shadow wolf'],
				mainGroupName: '  Pyromancer   Zara ',
				encounterName: '',
				question: 42,
				extra: 'ignored',
			},
			LISTS,
		)
		expect(fill).toEqual({
			partySize: 4,
			partyLevel: null,
			length: 'Medium',
			danger: null,
			shape: 'Solo boss',
			type: 'humanoid',
			environment: null,
			preferredMonsters: ['Mage', 'Shadow Wolf'],
			droppedMonsters: ['Dragon'],
			mainGroupName: 'Pyromancer Zara',
			encounterName: null,
			question: null,
		})
	})

	it('rejects an answer that is not an object and treats missing fields as empty', () => {
		expect(validateAiFill(['Mage'], LISTS)).toBeNull()
		expect(validateAiFill('x', LISTS)).toBeNull()
		expect(validateAiFill({}, LISTS)).toMatchObject({ partySize: null, preferredMonsters: [], droppedMonsters: [], question: null })
	})

	it('rejects non-integer party numbers', () => {
		expect(validateAiFill({ partySize: 4.5, partyLevel: '8' }, LISTS)).toMatchObject({ partySize: null, partyLevel: null })
	})
})
