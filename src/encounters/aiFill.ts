import type { ResponseSchema } from '../ai/provider'
import type { FightDanger, FightLength } from './fightEstimate'
import { DANGERS, LENGTHS, SHAPES, type EncounterShape } from './generator'

/** A monster the AI may name: a bestiary entry or a library entry (`mine`). */
export interface AiMonsterOption {
	name: string
	cr: string
	mine?: boolean
}

export interface AiFillLists {
	types: string[]
	environments: string[]
	monsters: AiMonsterOption[]
}

/** The form as it is when the AI is asked; '' = not set, type and environment '' = Any. */
export interface AiFormValues {
	players: string
	level: string
	sheets: number
	length: FightLength
	danger: FightDanger
	shape: EncounterShape
	type: string
	environment: string
	mainGroupName: string
}

/** "Change it": the answer being changed and what the DM wants different. */
export interface AiChange {
	previous: unknown
	request: string
}

/** D448: what the AI may fill; null = keep the form. Never numbers for the fight itself. */
export interface AiFill {
	partySize: number | null
	partyLevel: number | null
	length: FightLength | null
	danger: FightDanger | null
	shape: EncounterShape | null
	/** '' = Any. */
	type: string | null
	environment: string | null
	/** D450: the creatures resolved to names on the lists, a boss first. */
	preferredMonsters: string[]
	boss: string | null
	/** Creatures that match no name. */
	droppedMonsters: string[]
	mainGroupName: string | null
	encounterName: string | null
	question: string | null
}

const ROLES = ['boss', 'minion', 'any']

const nullableEnum = (values: readonly string[]): ResponseSchema => ({ type: 'STRING', enum: [...values], nullable: true })
const nullableString: ResponseSchema = { type: 'STRING', nullable: true }

export function aiFillSchema(lists: Pick<AiFillLists, 'types' | 'environments'>): ResponseSchema {
	const creature: Record<string, ResponseSchema> = {
		description: { type: 'STRING' },
		role: { type: 'STRING', enum: ROLES },
		bestiaryName: nullableString,
	}
	const properties: Record<string, ResponseSchema> = {
		partySize: { type: 'INTEGER', nullable: true },
		partyLevel: { type: 'INTEGER', nullable: true },
		length: nullableEnum(LENGTHS),
		danger: nullableEnum(DANGERS),
		shape: nullableEnum(SHAPES),
		type: nullableEnum(['Any', ...lists.types]),
		environment: nullableEnum(['Any', ...lists.environments]),
		creatures: { type: 'ARRAY', items: { type: 'OBJECT', properties: creature, required: Object.keys(creature) } },
		mainGroupName: nullableString,
		encounterName: nullableString,
		question: nullableString,
	}
	return { type: 'OBJECT', properties, required: Object.keys(properties) }
}

export function aiFillPrompt(description: string, lists: AiFillLists, form: AiFormValues, change?: AiChange): string {
	const line = (monster: AiMonsterOption) => `${monster.name} | ${monster.cr}`
	const bestiary = lists.monsters.filter((monster) => !monster.mine)
	const mine = lists.monsters.filter((monster) => monster.mine)
	return [
		'You fill in the form of a D&D 5e (2024 rules) encounter generator from the Dungeon Master\'s description. The description can be in any language, Czech included.',
		'Rules:',
		'- The current form is given below. Keep its values unless the description or the requested change says otherwise: answer null for every field you keep.',
		'- Use only values from the lists below. Never guess the party size or level.',
		'- partySize = number of player characters (1-20), partyLevel = their level (1-20).',
		'- danger: easy = "Nobody should drop", medium = "Someone might drop", hard = "Someone will likely drop", deadly = "Party could die".',
		'- length: quick fight = "Short", normal = "Medium", long or attrition fight = "Long".',
		'- shape: one strong enemy = "Solo boss", a leader with followers = "Boss + minions", many of one kind = "Horde", several different kinds = "Mixed group".',
		'- type and environment: "Any" removes the current filter.',
		'- creatures: every kind of enemy in the fight, at most 6; an empty array only when the description names no creature.',
		'  - description: the creature in English as the DM described it, singular and without counts (e.g. "giant crab", "swarm of mosquitoes").',
		'  - role: "boss" for the leader, "minion" for followers, else "any".',
		'  - bestiaryName: the name from the Monsters or My monsters list that fits best, copied exactly; null when none fits.',
		'  - For "Boss + minions" include a weaker creature for the minions, for "Mixed group" at least two creatures.',
		'- mainGroupName: a short name for the boss or the main enemy when the description gives or suggests one (e.g. "Pyromancer Zara"), else null.',
		'- encounterName: a short title for the encounter.',
		'- question: one short question to the Dungeon Master only when the generator still lacks something after the current form and the description. It needs only the party size and level, and neither when party sheets are picked. Else null.',
		'- Write mainGroupName, encounterName and question in the language of the description.',
		'',
		`Lengths: ${LENGTHS.join(', ')}`,
		`Dangers: ${DANGERS.join(', ')}`,
		`Shapes: ${SHAPES.join(', ')}`,
		`Types: Any, ${lists.types.join(', ')}`,
		`Environments: Any, ${lists.environments.join(', ')}`,
		'Monsters (name | CR):',
		...bestiary.map(line),
		...(mine.length > 0 ? ['My monsters (name | CR):', ...mine.map(line)] : []),
		'',
		'Current form:',
		`Players: ${form.players || 'not set'}`,
		`Level: ${form.level || 'not set'}`,
		`Party sheets picked: ${form.sheets}`,
		`Length: ${form.length}`,
		`Danger: ${form.danger}`,
		`Shape: ${form.shape}`,
		`Type: ${form.type || 'Any'}`,
		`Environment: ${form.environment || 'Any'}`,
		`Main group name: ${form.mainGroupName || 'not set'}`,
		'',
		'Description:',
		description.trim() || '(none)',
		...(change
			? [
					'',
					'Previous answer:',
					JSON.stringify(change.previous),
					'',
					'Requested change (return the full answer again with this change applied; repeat the creatures it does not touch; the current form wins over the previous answer):',
					change.request.trim(),
				]
			: []),
	].join('\n')
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const fromList = <T extends string>(value: unknown, list: readonly T[]): T | null => {
	if (typeof value !== 'string') return null
	const wanted = value.trim().toLowerCase()
	return list.find((item) => item.toLowerCase() === wanted) ?? null
}

const filterValue = (value: unknown, list: string[]): string | null => (fromList(value, ['Any']) ? '' : fromList(value, list))

const level = (value: unknown): number | null => (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 20 ? value : null)

const text = (value: unknown, max: number): string | null => {
	if (typeof value !== 'string') return null
	const trimmed = value.replace(/\s+/g, ' ').trim()
	return trimmed === '' ? null : trimmed.slice(0, max)
}

const words = (value: string): string[] => value.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word !== '' && !['a', 'an', 'the'].includes(word))

/** The word and every singular it could be the plural of; two words are alike when these overlap. */
const forms = (word: string): string[] =>
	word.length < 3
		? [word]
		: [word, word.replace(/s$/, ''), word.replace(/es$/, ''), word.replace(/ies$/, 'y'), word.replace(/ves$/, 'f'), word.replace(/ves$/, 'fe'), word.replace(/men$/, 'man')]

const alike = (a: string, b: string): boolean => {
	const other = forms(b)
	return forms(a).some((form) => other.includes(form))
}

/** D450: the exact name, else a name holding every word of the description, else a name inside the description; the shortest wins. */
export function resolveCreature(description: string, bestiaryName: string | null, monsters: AiMonsterOption[]): string | null {
	// The list the AI copies from reads "Mage | 6".
	const copied = bestiaryName?.split('|')[0]!.trim().toLowerCase()
	const exact = copied && monsters.find((monster) => monster.name.toLowerCase() === copied)
	if (exact) return exact.name
	return byWords(description, monsters) ?? (copied ? byWords(copied, monsters) : null)
}

function byWords(description: string, monsters: AiMonsterOption[]): string | null {
	const wanted = words(description)
	if (wanted.length === 0) return null
	const names = monsters.map((monster) => ({ name: monster.name, words: words(monster.name) })).sort((a, b) => a.name.length - b.name.length)
	const found =
		names.find((candidate) => wanted.every((word) => candidate.words.some((other) => alike(word, other)))) ??
		names.find((candidate) => candidate.words.length > 0 && wanted.some((_, start) => candidate.words.every((word, i) => start + i < wanted.length && alike(word, wanted[start + i]!))))
	return found?.name ?? null
}

/** The main group name of a raw answer, also one kept in a saved snapshot. */
export const aiMainGroupName = (raw: unknown): string | null => (isRecord(raw) ? text(raw.mainGroupName, 60) : null)

/** null = not an object at all. Unknown fields are ignored and invalid ones become null. */
export function validateAiFill(raw: unknown, lists: AiFillLists): AiFill | null {
	if (!isRecord(raw)) return null
	const resolved: { name: string; boss: boolean }[] = []
	const dropped: string[] = []
	for (const value of Array.isArray(raw.creatures) ? raw.creatures : []) {
		if (!isRecord(value)) continue
		const description = text(value.description, 100)
		const bestiaryName = text(value.bestiaryName, 100)
		const label = description ?? bestiaryName
		if (label === null) continue
		const name = resolveCreature(description ?? '', bestiaryName, lists.monsters)
		const boss = fromList(value.role, ROLES) === 'boss'
		const known = resolved.find((creature) => creature.name === name)
		if (name === null) {
			if (!dropped.includes(label)) dropped.push(label)
		} else if (known) known.boss ||= boss
		else resolved.push({ name, boss })
	}
	resolved.sort((a, b) => Number(b.boss) - Number(a.boss))
	return {
		partySize: level(raw.partySize),
		partyLevel: level(raw.partyLevel),
		length: fromList(raw.length, LENGTHS),
		danger: fromList(raw.danger, DANGERS),
		shape: fromList(raw.shape, SHAPES),
		type: filterValue(raw.type, lists.types),
		environment: filterValue(raw.environment, lists.environments),
		preferredMonsters: resolved.slice(0, 6).map((creature) => creature.name),
		boss: resolved[0]?.boss ? resolved[0].name : null,
		droppedMonsters: dropped,
		mainGroupName: aiMainGroupName(raw),
		encounterName: text(raw.encounterName, 80),
		question: text(raw.question, 300),
	}
}
