import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { CharacterStore } from '../storage/characterStore'
import { loadNpcLists, notesText, validateConcept, validatePicks, type NpcLists } from './aiNpc'
import { currentJob } from './npcJobState'
import { mergeInventory } from './npcGear'
import { changeNpc, conceptOf, createNpc, itemsAddedByHand, storedNames, undoNpcChange } from './npcJob'

const SETTINGS = { apiKey: 'k', model: 'test-model' }
const answers: unknown[] = []
const prompts: string[] = []
const memory = new Map<string, string>()
let lists: NpcLists

beforeAll(async () => {
	vi.stubGlobal('localStorage', { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => void memory.set(key, value), removeItem: (key: string) => void memory.delete(key) })
	vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
		if (!url.startsWith('https://')) return new Response(readFileSync(join(process.cwd(), url.replace(/^\//, '')), 'utf8'))
		prompts.push(JSON.parse(String(init!.body)).contents[0].parts[0].text)
		const answer = answers.shift()
		return typeof answer === 'number' ? new Response('{}', { status: answer }) : new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] }))
	})
	lists = await loadNpcLists()
})

beforeEach(() => {
	answers.length = 0
	prompts.length = 0
	memory.clear()
})

const ZARA = {
	name: 'Zara',
	level: 10,
	levelStated: true,
	className: 'Sorcerer',
	subclass: 'Draconic Sorcery',
	species: 'Tiefling: Infernal',
	background: 'Sage',
	abilityPriority: ['charisma', 'constitution', 'dexterity', 'wisdom', 'intelligence', 'strength'],
}
const TEXTS = { appearance: 'Ash-grey hair.', personality: 'Proud.', tactics: 'Opens with Fireball.', remember: ['Metamagic', '- Shield'] }

/** Answers by the numbered choices of the prompt, the way the model has to. */
const picksFor = (prompt: string, picks: Record<string, string[]>) =>
	Object.entries(picks).map(([label, names]) => ({ choice: Number(prompt.split('\n').find((line) => line.replace(/^\d+\. /, '').startsWith(label))!.split('.')[0]), names }))

/** The second answer depends on the prompt it gets, so it is filled in once the first call has been made. */
async function runWith(work: () => Promise<boolean>, concept: unknown, picks: Record<string, string[]>, texts: unknown = TEXTS, ...later: unknown[]): Promise<boolean> {
	answers.push(concept, { get picks() { return picksFor(prompts.at(-1)!, picks) }, ...(texts as object) }, ...later)
	return work()
}

const only = () => new CharacterStore().list()[0]!

describe('validateConcept', () => {
	it('keeps legal answers and replaces the others by name', () => {
		const good = validateConcept(ZARA, lists)!
		expect(good.replaced).toEqual([])
		expect(good.concept).toMatchObject({ name: 'Zara', level: 10, className: 'Sorcerer', subclass: { name: 'Draconic Sorcery' }, background: { name: 'Sage' } })
		expect(good.concept.species.name).toMatch(/Tiefling/)

		const bad = validateConcept({ ...ZARA, subclass: 'Pyromancer', species: 'Balrog', background: 'Arsonist', level: 40 }, lists)!
		expect(bad.concept.level).toBe(20)
		expect(validateConcept({ ...ZARA, level: 'ten' }, lists)).toMatchObject({ levelStated: false, concept: { level: 5 } })
		expect(bad.concept.species.name).toBe('Human')
		expect(lists.backgrounds.find((entry) => entry.name === bad.concept.background.name)!.abilities).toContain('charisma')
		expect(bad.replaced.map((line) => line.split(' ')[0])).toEqual(['Pyromancer', 'Balrog', 'Arsonist', 'Level'])
		expect(validateConcept({ ...ZARA, className: 'Pyromancer' }, lists)).toBeNull()
		expect(validateConcept('Zara', lists)).toBeNull()
	})
})

describe('validatePicks', () => {
	const offers = [
		{ label: 'Class skills', count: 2, options: ['arcana', 'stealth', 'insight'] },
		{ label: 'Expertise', count: 1, options: ['stealth', 'arcana'] },
		{ label: 'Magic items (rare)', count: 1, options: ['Staff of Fire (attunement by a wizard)', 'Potion of Healing (greater)'] },
	]
	it('puts Expertise first, strips the attunement note, cuts to the count and names what is on no list', () => {
		const picks = [
			{ choice: 1, names: ['arcana', 'cooking', 'stealth', 'insight'] },
			{ choice: 2, names: ['stealth'] },
			{ choice: 3, names: ['Staff of Fire (attunement by a wizard)'] },
			{ choice: 9, names: ['x'] },
		]
		expect(validatePicks({ picks }, offers)
			).toMatchObject({ wanted: ['stealth', 'arcana', 'Staff of Fire'], invalid: ['cooking'] })
		expect(validatePicks({}, offers)).toBeNull()
	})
})

describe('NPC from a sentence', () => {
	it('saves a full NPC with the picks and the notes', { timeout: 60_000 }, async () => {
		expect(await runWith(() => createNpc('ohnivá čarodějka, level 10', SETTINGS), ZARA, { 'Spells (level': ['Fireball', 'Shield', 'Wall of Fire'], 'Magic items (uncommon)': ['+1 Weapon'] })).toBe(true)
		expect(prompts).toHaveLength(2)
		expect(prompts[0]).toContain('ohnivá čarodějka, level 10')
		const npc = only()
		expect(npc).toMatchObject({ npc: true, name: 'Zara', appearance: 'Ash-grey hair.', classes: [{ className: 'Sorcerer', level: 10 }] })
		expect(npc.notes).toBe('Personality:\nProud.\n\nTactics:\nOpens with Fireball.\n\nRemember:\n- Metamagic\n- Shield')
		// Shield goes to the Sage's Magic Initiate, which chooses before the class does.
		expect(storedNames(npc)).toEqual(expect.arrayContaining(['Fireball', 'Shield', 'Wall of Fire']))
		const enchanted = npc.inventory!.filter((row) => row.magicBonus)
		expect(enchanted).toEqual([expect.objectContaining({ magicBonus: 1, equipped: 'held', quantity: 1 })])
	})

	it('takes the level from the party and the difficulty unless the sentence states one (D475)', { timeout: 60_000 }, async () => {
		const fight = { party: { size: 4, level: 8 }, difficulty: 'Moderate' as const, enemies: 2 }
		const make = async (concept: object, given: Parameters<typeof createNpc>[3] = fight) => {
			memory.clear()
			await runWith(() => createNpc('mage', SETTINGS, 'npc', given), { ...ZARA, ...concept }, {})
			return only().classes[0]!.level
		}
		// 4 × 1700 XP for two enemies = 3400 each → CR 7 → level 10.
		expect(await make({ level: 3, levelStated: false })).toBe(10)
		expect(await make({ level: 3, levelStated: true })).toBe(3)
		// The party of the sentence wins: 4 × 1100 (level 5, High) alone = 4400 → CR 8 → level 12.
		expect(await make({ level: 3, levelStated: false, partySize: 0, partyLevel: 5 }, { ...fight, difficulty: 'High', enemies: 1 })).toBe(12)
		expect(await make({ level: 3, levelStated: false }, { ...fight, party: null })).toBe(3)
		expect(await make({ level: 3, levelStated: false }, null)).toBe(3)
	})

	it('has the notes corrected when they name a pick the rules refused', { timeout: 60_000 }, async () => {
		const wish = { ...TEXTS, tactics: 'Casts Wish.' }
		await runWith(() => createNpc('mage', SETTINGS), ZARA, { 'Spells (level': ['Wish', 'Fireball'] }, wish, TEXTS)
		expect(prompts).toHaveLength(3)
		expect(prompts[2]).toContain('Does not have: Wish')
		expect(only().notes).not.toContain('Wish')
	})

	it('saves nothing when a call fails', { timeout: 60_000 }, async () => {
		answers.push(ZARA, 429)
		expect(await createNpc('mage', SETTINGS)).toBe(false)
		expect(new CharacterStore().list()).toEqual([])
	})
})

describe('changing an NPC', () => {
	it('changes what was asked, keeps the rest with what the DM added, and undoes it', { timeout: 60_000 }, async () => {
		await runWith(() => createNpc('mage', SETTINGS), ZARA, { 'Spells (level': ['Fireball', 'Haste', 'Wall of Fire'], Cantrips: ['Fire Bolt', 'Light'] })
		const store = new CharacterStore()
		const { id } = only()
		store.setInventory(id, [...only().inventory!, { name: 'Greatclub', source: 'XPHB', quantity: 1 }, { name: 'Family Seal', source: 'custom', quantity: 1, custom: { name: 'Family Seal', kind: 'other' } }])
		store.setText(id, 'backstory', 'Written by hand.')
		const before = only()

		await runWith(() => changeNpc(id, 'více obranných kouzel', SETTINGS), { ...ZARA, levelStated: false }, { 'Spells (level': ['Shield', 'Counterspell'] })
		expect(prompts.at(-1)).toContain('Requested change: více obranných kouzel')
		expect(prompts.at(-1)).toMatch(/now: .*Fireball/)
		const after = only()
		expect(after).toMatchObject({ id, npc: true, backstory: 'Written by hand.' })
		expect(storedNames(after)).toEqual(expect.arrayContaining(['Shield', 'Counterspell', 'Fireball', 'Haste']))
		expect(after.inventory!.map((row) => row.name).sort()).toEqual(before.inventory!.map((row) => row.name).sort())
		expect(after.featAsiChoices).toEqual(before.featAsiChoices)
		expect(after.classSkills!.slice().sort()).toEqual(before.classSkills!.slice().sort())

		undoNpcChange()
		expect(only()).toEqual(before)
	})

	it('keeps the bonus typed on a starting weapon, rolled hit points and an even background bonus', { timeout: 60_000 }, async () => {
		const BRON = { ...ZARA, name: 'Bron', level: 5, className: 'Fighter', subclass: 'Champion', background: 'Soldier', abilityPriority: ['strength', 'constitution', 'dexterity', 'wisdom', 'charisma', 'intelligence'] }
		await runWith(() => createNpc('guard', SETTINGS), BRON, {})
		const store = new CharacterStore()
		const { id: _id, ...made } = only()
		const at = made.inventory!.findIndex((row) => row.equipped === 'held')
		const weapon = made.inventory![at]!
		const hitPointLevels = [2, 3, 4, 5].map((level) => ({ level, kind: 'roll' as const, dieResult: 10 }))
		const abilityBonus = { strength: 1, dexterity: 1, constitution: 1 }
		store.update(_id, { ...made, abilityBonus, hitPointLevels, inventory: made.inventory!.map((row, index) => (index === at ? { ...row, magicBonus: 3 as const } : row)) })
		const before = only()

		expect(await runWith(() => changeNpc(_id, 'level 7, more gloomy', SETTINGS), { ...BRON, level: 7 }, {})).toBe(true)
		const after = only()
		expect(after.classes[0]!.level).toBe(7)
		expect(after.abilityBonus).toEqual(abilityBonus)
		expect(after.hitPointLevels!.slice(0, 4)).toEqual(hitPointLevels)
		expect(after.hitPointLevels!.slice(4)).toEqual([6, 7].map((level) => ({ level, kind: 'average', dieResult: 6 })))
		expect(after.inventory!.filter((row) => row.magicBonus === 3)).toMatchObject([{ name: weapon.name, quantity: 1 }])
		expect(after.inventory!.map((row) => row.name).sort()).toEqual(before.inventory!.map((row) => row.name).sort())
	})

	/** Repeats what the prompt lists as "now", like the model is told to, with `more` in front of one choice. */
	const repeated = (prompt: string, more: Record<string, string[]> = {}) =>
		prompt.split('\n').flatMap((line) => {
			const [, choice, label, count, now] = /^(\d+)\. (.*?), pick (\d+)(?: \(now: (.*?)\))?: /.exec(line) ?? []
			return label ? [{ choice: Number(choice), names: [...(more[label] ?? []), ...(now?.split(', ') ?? [])].slice(0, Number(count)) }] : []
		})
	const answerWith = (concept: unknown, more?: Record<string, string[]>, texts: object = TEXTS) => answers.push(concept, { get picks() { return repeated(prompts.at(-1)!, more) }, ...texts })
	const featsOf = () => only().featAsiChoices!.map((choice) => (choice.kind === 'feat' ? choice.name : 'increase'))

	it('keeps every choice where it was, a repeatable feat of the background included, and puts a new feat in place of an increase', { timeout: 60_000 }, async () => {
		const RIN = { ...ZARA, name: 'Rin', level: 12, className: 'Rogue', subclass: 'Thief', species: 'Human', background: 'Charlatan', abilityPriority: ['dexterity', 'charisma', 'constitution', 'wisdom', 'intelligence', 'strength'] }
		await runWith(() => createNpc('thief', SETTINGS), RIN, { Feats: ['Skilled', 'Crafter'], 'Class skills': ['stealth', 'perception'], Expertise: ['stealth'] })
		// Skilled can be taken again, but one wish fills one level.
		expect(featsOf().filter((name) => name === 'Skilled')).toHaveLength(1)
		const { id } = only()
		const store = new CharacterStore()
		const [first, ...others] = only().inventory!.filter((row) => !row.equipped && !row.attuned && !row.magicBonus)
		store.setInventory(id, only().inventory!.flatMap((row) => (row === others[0] ? [] : row.name === first!.name ? [{ ...row, quantity: row.quantity + 4 }] : [row])))
		const before = only()

		for (const more of [undefined, {}]) {
			if (more) answerWith({ ...RIN, levelStated: false }, more)
			else answers.push({ ...RIN, levelStated: false }, { picks: [], ...TEXTS })
			expect(await changeNpc(id, 'more gloomy', SETTINGS)).toBe(true)
			expect({ ...only(), currentHp: 0 }).toEqual({ ...before, currentHp: 0 })
		}

		const feats = featsOf()
		answerWith({ ...RIN, levelStated: false }, { Feats: ['Mage Slayer'] })
		expect(await changeNpc(id, 'give it Mage Slayer', SETTINGS)).toBe(true)
		const at = featsOf().indexOf('Mage Slayer')
		expect(feats[at]).toBe('increase')
		expect(featsOf().filter((_, index) => index !== at)).toEqual(feats.filter((_, index) => index !== at))
	})

	it('keeps the prepared spells of a spellbook', { timeout: 60_000 }, async () => {
		const MAGE = { ...ZARA, className: 'Wizard', subclass: 'Evoker', abilityPriority: ['intelligence', 'constitution', 'dexterity', 'wisdom', 'charisma', 'strength'] }
		await runWith(() => createNpc('mage', SETTINGS), MAGE, { 'Spellbook spells': ['Web', 'Fly', 'Sleep', 'Fear'] })
		const before = only()
		answerWith({ ...MAGE, levelStated: false })
		await changeNpc(before.id, 'more gloomy', SETTINGS)
		expect(only().spellChoices).toEqual(before.spellChoices)
	})

	it('keeps what was edited while the AI was answering, and parts of the notes the answer leaves out', { timeout: 60_000 }, async () => {
		await runWith(() => createNpc('mage', SETTINGS), ZARA, {})
		const { id, notes } = only()
		const store = new CharacterStore()
		answers.push({ ...ZARA, levelStated: false }, { get picks() {
			store.setInventory(id, [...only().inventory!, { name: 'Greatclub', source: 'XPHB', quantity: 1 }])
			store.setText(id, 'backstory', 'Typed meanwhile.')
			return []
		}, ...TEXTS, tactics: '' })
		expect(await changeNpc(id, 'more gloomy', SETTINGS)).toBe(true)
		expect(only().inventory!.map((row) => row.name)).toContain('Greatclub')
		expect(only()).toMatchObject({ backstory: 'Typed meanwhile.', notes })
		expect(currentJob().result).toMatchObject({ textsMissing: true })

		answers.push({ ...ZARA, levelStated: false }, { get picks() {
			const { id: _id, npc: _npc, ...stored } = only()
			store.update(id, { ...stored, classes: [{ ...stored.classes[0]!, level: 9 }] })
			return []
		}, ...TEXTS })
		expect(await changeNpc(id, 'more gloomy', SETTINGS)).toBe(false)
		expect(currentJob().error?.message).toContain('changed on the sheet while AI was working')
		expect(only().classes[0]!.level).toBe(9)
	})

	it('changes nothing after an unusable answer or a failed call', { timeout: 60_000 }, async () => {
		await runWith(() => createNpc('mage', SETTINGS), ZARA, {})
		const before = only()
		for (const given of [['nonsense'], [{ ...ZARA, className: 'Pyromancer' }], [ZARA, { ...TEXTS }], [ZARA, null], [ZARA, 429], [500]]) {
			answers.length = 0
			answers.push(...given)
			expect(await changeNpc(before.id, 'x', SETTINGS)).toBe(false)
			expect(only()).toEqual(before)
		}
	})

	it('merges the inventory: counts, sold items and marks stay, a new weapon takes the hand', () => {
		const row = (name: string, quantity = 1, more: object = {}) => ({ name, source: 'XPHB', quantity, ...more })
		const base = [row('Mace', 1, { equipped: 'held' }), row('Rope'), row('Dart', 10)]
		const stored = [row('Mace', 1, { equipped: 'held', pactWeapon: true }), row('Dart', 14), row('Torch', 2)]
		expect(mergeInventory(stored, base, base)).toEqual(stored)
		expect(mergeInventory(stored, base, [row('Mace'), row('Rope'), row('Dart', 5), row('Whip', 1, { equipped: 'held' })])).toEqual([row('Mace', 1, { pactWeapon: true }), row('Dart', 9), row('Torch', 2), row('Whip', 1, { equipped: 'held' })])
	})

	it('names why an NPC cannot be changed', () => {
		const npc = { id: 'x', name: 'X', classes: [{ className: 'Fighter', classSource: 'XPHB', subclass: null, level: 1 }] } as never as Parameters<typeof conceptOf>[0]
		expect(conceptOf(npc, lists)).toMatch(/not finished/)
		expect(conceptOf({ ...npc, classes: [...npc.classes, ...npc.classes] }, lists)).toMatch(/one class/)
	})

	it('reads stored names without the texts and finds the rows a rebuild does not give', () => {
		expect(storedNames({ id: 'x', name: 'Zara', classes: [], notes: 'Fireball', classSkills: ['arcana'] } as never)).toEqual(expect.arrayContaining(['arcana']))
		expect(storedNames({ id: 'x', name: 'Zara', classes: [], notes: 'Fireball' } as never)).not.toContain('Fireball')
		const row = (name: string) => ({ name, source: 'XPHB', quantity: 1 })
		expect(itemsAddedByHand([row('Dagger'), row('Net')], [row('Dagger')])).toEqual([row('Net')])
	})
})

describe('a player character from a sentence (D471)', () => {
	it('starts at level 1 with the book equipment, a backstory and no NPC mark, and grows with the money and items of its new level', { timeout: 60_000 }, async () => {
		const texts = { ...TEXTS, backstory: 'Raised by a dragon cult.' }
		await runWith(() => createNpc('ohnivá čarodějka, level 1', SETTINGS, 'character'), { ...ZARA, level: 1, levelFrom: 'stated' }, { Cantrips: ['Fire Bolt'] }, texts)
		expect(prompts[0]).toContain('You design one player character')
		expect(prompts[1]).toContain('- backstory:')
		// Level 1 has no subclass yet, so the texts are not told of one.
		expect(prompts[1]).not.toContain('Draconic Sorcery')
		const made = only()
		expect(made.npc).toBeUndefined()
		expect(made).toMatchObject({ backstory: 'Raised by a dragon cult.', classes: [{ className: 'Sorcerer', level: 1, subclass: null }] })
		expect(made.notes).toContain('How to play:\nOpens with Fireball.')
		expect(prompts[1]).not.toContain('Magic items (common), pick 1')

		new CharacterStore().setCurrency(made.id, made.currencyCopper! - 100)
		await runWith(() => changeNpc(made.id, 'level 5', SETTINGS, 'character'), { ...ZARA, level: 5, levelFrom: 'stated', subclass: 'none yet' }, {}, texts)
		expect(prompts.at(-1)).toContain('Backstory now: Raised by a dragon cult.')
		const grown = only()
		expect(grown.npc).toBeUndefined()
		// The subclass picked for the first sentence comes in with level 3.
		expect(grown.classes).toMatchObject([{ level: 5, subclass: 'Draconic Sorcery' }])
		// 500 GP plus the average of 1d10 × 25 GP, on top of what was left.
		expect(grown.currencyCopper).toBe(made.currencyCopper! - 100 + 63_750)
	})

	it('makes nothing and asks for a level when the sentence says nothing about strength (D483)', async () => {
		const failed = async (concept: object) => {
			answers.push({ ...ZARA, ...concept })
			expect(await createNpc('ohnivá čarodějka', SETTINGS, 'character')).toBe(false)
		}
		await failed({ levelFrom: 'missing' })
		expect(currentJob().error?.message).toContain('names no level')
		await failed({ levelFrom: 'stated', level: 25 })
		expect(currentJob().error?.message).toContain('from 1 to 20, not 25')
		await failed({})
		// Only the first call is spent.
		expect(prompts).toHaveLength(3)
		expect(new CharacterStore().list()).toEqual([])
	})

	it('takes a level the AI proposes from the described strength, with its reason (D483)', () => {
		const read = (over: object) => validateConcept({ ...ZARA, ...over }, lists, undefined, true)!
		expect(read({ levelFrom: 'described', levelReason: 'It should beat a dragon alone.' })).toMatchObject({ levelStated: false, levelMissing: false, levelReason: 'It should beat a dragon alone.', concept: { level: 10 } })
		expect(read({ levelFrom: 'stated', levelReason: 'x' })).toMatchObject({ levelStated: true, levelReason: '' })
		// An NPC keeps its own rule.
		expect(validateConcept({ ...ZARA, levelStated: false }, lists)).toMatchObject({ levelMissing: false, concept: { level: 10 } })
		const now = { ...read({ levelFrom: 'stated' }).concept, level: 4 }
		expect(validateConcept({ ...ZARA, levelFrom: 'missing' }, lists, now)!.concept.level).toBe(4)
	})
})

it('leaves out the parts of the notes that are empty', () => {
	expect(notesText({ appearance: '', personality: '', tactics: 'Runs.', remember: [] })).toBe('Tactics:\nRuns.')
})
