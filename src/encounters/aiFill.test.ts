import { describe, expect, it } from 'vitest'
import { aiFillPrompt, aiFillSchema, resolveCreature, validateAiFill, type AiFillLists, type AiFormValues } from './aiFill'

const LISTS: AiFillLists = {
	types: ['beast', 'humanoid'],
	environments: ['forest', 'urban'],
	monsters: [
		{ name: 'Mage', cr: '6' },
		{ name: 'Mage Apprentice', cr: '2' },
		{ name: 'Wolf', cr: '1/4' },
		{ name: 'Crab', cr: '0' },
		{ name: 'Giant Crab', cr: '1/8' },
		{ name: 'Frog', cr: '0' },
		{ name: 'Swarm of Insects', cr: '1/2' },
		{ name: 'Shadow Wolf', cr: '3', mine: true },
	],
}

const FORM: AiFormValues = { players: '4', level: '', sheets: 0, length: 'Medium', danger: 'Someone might drop', shape: 'Horde', type: 'beast', environment: '', mainGroupName: '' }

describe('aiFillPrompt', () => {
	it('sends both monster lists as name | CR, the current form and the description unchanged, Czech included', () => {
		const prompt = aiFillPrompt('  Ohnivá čarodějka pro 4 hráče na 8. úrovni, těžké  ', LISTS, FORM)
		expect(prompt).toContain('Shapes: Boss + minions, Horde, Solo boss, Mixed group')
		expect(prompt).toContain('Types: Any, beast, humanoid')
		expect(prompt).toContain('\nMage | 6\n')
		expect(prompt).toContain('My monsters (name | CR):\nShadow Wolf | 3')
		expect(prompt).toContain('Current form:\nPlayers: 4\nLevel: not set\nParty sheets picked: 0\nLength: Medium\nDanger: Someone might drop\nShape: Horde\nType: beast\nEnvironment: Any\nMain group name: not set')
		expect(prompt.endsWith('Description:\nOhnivá čarodějka pro 4 hráče na 8. úrovni, těžké')).toBe(true)
	})

	it('appends the previous answer and the requested change', () => {
		const prompt = aiFillPrompt('x', LISTS, FORM, { previous: { shape: 'Horde' }, request: ' harder ' })
		expect(prompt).toContain('Previous answer:\n{"shape":"Horde"}')
		expect(prompt.endsWith('\nharder')).toBe(true)
	})

	it('omits the My monsters list when the library is empty', () => {
		expect(aiFillPrompt('x', { ...LISTS, monsters: LISTS.monsters.slice(0, 3) }, FORM)).not.toContain('My monsters (name')
	})
})

describe('aiFillSchema', () => {
	it('requires every field and limits the enums to the generator lists', () => {
		const schema = aiFillSchema(LISTS)
		expect(schema.required).toEqual(['partySize', 'partyLevel', 'length', 'danger', 'shape', 'type', 'environment', 'creatures', 'mainGroupName', 'encounterName', 'question'])
		expect(schema.properties!.environment).toEqual({ type: 'STRING', enum: ['Any', 'forest', 'urban'], nullable: true })
		expect(schema.properties!.creatures!.items!.required).toEqual(['description', 'role', 'bestiaryName'])
		expect(schema.properties!.danger!.enum).toContain('Party could die')
	})
})

describe('resolveCreature', () => {
	const resolve = (description: string, name: string | null = null) => resolveCreature(description, name, LISTS.monsters)

	it('takes the exact bestiary name first, case-insensitive, My monsters included', () => {
		expect(resolve('a big dog', 'shadow wolf')).toBe('Shadow Wolf')
		expect(resolve('giant crab', 'Mage')).toBe('Mage')
	})

	it('reads a name copied with its CR, and falls back to a near miss of the bestiary name (D498)', () => {
		expect(resolve('fire woman', 'Mage | 6')).toBe('Mage')
		expect(resolve('fire woman', 'Mages')).toBe('Mage')
		expect(resolve('', 'Giant Crabs')).toBe('Giant Crab')
		expect(resolve('fire woman', 'Pyro Queen')).toBeNull()
	})

	it('matches all description words in a name, shortest first, singular and plural alike', () => {
		expect(resolve('giant crabs')).toBe('Giant Crab')
		expect(resolve('a giant crab', 'Crab King')).toBe('Giant Crab')
		expect(resolve('swarm of insect')).toBe('Swarm of Insects')
		expect(resolve('mage')).toBe('Mage')
		expect(resolve('wolves')).toBe('Wolf')
	})

	it('else matches a whole name inside the description', () => {
		expect(resolve('a few strange frogs')).toBe('Frog')
		expect(resolve('swarm of mosquitoes')).toBeNull()
		expect(resolve('damage dealer')).toBeNull()
		expect(resolve('')).toBeNull()
	})
})

describe('validateAiFill', () => {
	const creature = (description: string, role = 'any', bestiaryName: string | null = null) => ({ description, role, bestiaryName })

	it('keeps valid fields, resolves creatures with the boss first, and drops unknown or invalid ones', () => {
		const fill = validateAiFill(
			{
				partySize: 4,
				partyLevel: 21,
				length: 'medium',
				danger: 'Very hard',
				shape: 'Solo boss',
				type: 'Humanoid',
				environment: 'volcano',
				creatures: [creature('frogs', 'minion'), creature('dragon queen'), 7, creature('frog'), creature('fire caster', 'boss', 'mage')],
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
			preferredMonsters: ['Mage', 'Frog'],
			boss: 'Mage',
			droppedMonsters: ['dragon queen'],
			mainGroupName: 'Pyromancer Zara',
			encounterName: null,
			question: null,
		})
	})

	it('reads "Any" as an empty filter', () => {
		expect(validateAiFill({ type: 'any', environment: 'Any' }, LISTS)).toMatchObject({ type: '', environment: '' })
	})

	it('keeps at most 6 creatures', () => {
		const creatures = LISTS.monsters.map((monster) => creature(monster.name))
		expect(validateAiFill({ creatures }, LISTS)!.preferredMonsters).toHaveLength(6)
	})

	it('rejects an answer that is not an object and treats missing fields as empty', () => {
		expect(validateAiFill(['Mage'], LISTS)).toBeNull()
		expect(validateAiFill('x', LISTS)).toBeNull()
		expect(validateAiFill({}, LISTS)).toMatchObject({ partySize: null, preferredMonsters: [], boss: null, droppedMonsters: [], question: null })
	})

	it('rejects non-integer party numbers', () => {
		expect(validateAiFill({ partySize: 4.5, partyLevel: '8' }, LISTS)).toMatchObject({ partySize: null, partyLevel: null })
	})
})
