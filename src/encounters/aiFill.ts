import type { ResponseSchema } from '../ai/provider'
import type { FightDanger, FightLength } from './fightEstimate'
import { DANGERS, LENGTHS, SHAPES, type EncounterShape } from './generator'

/** A monster the AI may name: a bestiary entry or a library entry (`base` set). */
export interface AiMonsterOption {
	name: string
	cr: string
	type: string
	base?: string
}

export interface AiFillLists {
	types: string[]
	environments: string[]
	monsters: AiMonsterOption[]
}

/** D448: what the AI may fill; null = left empty. Never numbers for the fight itself. */
export interface AiFill {
	partySize: number | null
	partyLevel: number | null
	length: FightLength | null
	danger: FightDanger | null
	shape: EncounterShape | null
	type: string | null
	environment: string | null
	preferredMonsters: string[]
	/** Names the AI gave that are on neither list. */
	droppedMonsters: string[]
	mainGroupName: string | null
	encounterName: string | null
	question: string | null
}

const nullableEnum = (values: readonly string[]): ResponseSchema => ({ type: 'STRING', enum: [...values], nullable: true })
const nullableString: ResponseSchema = { type: 'STRING', nullable: true }

export function aiFillSchema(lists: Pick<AiFillLists, 'types' | 'environments'>): ResponseSchema {
	const properties: Record<string, ResponseSchema> = {
		partySize: { type: 'INTEGER', nullable: true },
		partyLevel: { type: 'INTEGER', nullable: true },
		length: nullableEnum(LENGTHS),
		danger: nullableEnum(DANGERS),
		shape: nullableEnum(SHAPES),
		type: nullableEnum(lists.types),
		environment: nullableEnum(lists.environments),
		preferredMonsters: { type: 'ARRAY', items: { type: 'STRING' } },
		mainGroupName: nullableString,
		encounterName: nullableString,
		question: nullableString,
	}
	return { type: 'OBJECT', properties, required: Object.keys(properties) }
}

export function aiFillPrompt(description: string, lists: AiFillLists): string {
	const bestiary = lists.monsters.filter((monster) => monster.base === undefined)
	const mine = lists.monsters.filter((monster) => monster.base !== undefined)
	return [
		'You fill in the form of a D&D 5e (2024 rules) encounter generator from the Dungeon Master\'s description. The description can be in any language, Czech included.',
		'Rules:',
		'- Use only values from the lists below. Set a field to null when the description does not say it or clearly imply it. Never guess the party size or level.',
		'- partySize = number of player characters (1-20), partyLevel = their level (1-20).',
		'- danger: easy = "Nobody should drop", medium = "Someone might drop", hard = "Someone will likely drop", deadly = "Party could die".',
		'- length: quick fight = "Short", normal = "Medium", long or attrition fight = "Long".',
		'- shape: one strong enemy = "Solo boss", a leader with followers = "Boss + minions", many of one kind = "Horde", several different kinds = "Mixed group".',
		'- preferredMonsters: up to 6 exact names copied from the Monsters or My monsters list that fit the description; an empty array when none fits. For "Boss + minions" include a weaker monster for the minions, for "Mixed group" at least two monsters.',
		'- mainGroupName: a short name for the boss or the main enemy when the description gives or suggests one (e.g. "Pyromancer Zara"), else null.',
		'- encounterName: a short title for the encounter.',
		'- question: one short question to the Dungeon Master only when something the generator needs is missing (e.g. the party level), else null.',
		'- Write mainGroupName, encounterName and question in the language of the description.',
		'',
		`Lengths: ${LENGTHS.join(', ')}`,
		`Dangers: ${DANGERS.join(', ')}`,
		`Shapes: ${SHAPES.join(', ')}`,
		`Types: ${lists.types.join(', ')}`,
		`Environments: ${lists.environments.join(', ')}`,
		'Monsters (name | CR | type):',
		...bestiary.map((monster) => `${monster.name} | ${monster.cr} | ${monster.type}`),
		...(mine.length > 0 ? ['My monsters (name | CR | based on):', ...mine.map((monster) => `${monster.name} | ${monster.cr} | ${monster.base}`)] : []),
		'',
		'Description:',
		description.trim(),
	].join('\n')
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const fromList = <T extends string>(value: unknown, list: readonly T[]): T | null => {
	if (typeof value !== 'string') return null
	const wanted = value.trim().toLowerCase()
	return list.find((item) => item.toLowerCase() === wanted) ?? null
}

const level = (value: unknown): number | null => (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 20 ? value : null)

const text = (value: unknown, max: number): string | null => {
	if (typeof value !== 'string') return null
	const trimmed = value.replace(/\s+/g, ' ').trim()
	return trimmed === '' ? null : trimmed.slice(0, max)
}

/** null = not an object at all. Unknown fields are ignored and invalid ones become null. */
export function validateAiFill(raw: unknown, lists: AiFillLists): AiFill | null {
	if (!isRecord(raw)) return null
	const names = new Map(lists.monsters.map((monster) => [monster.name.toLowerCase(), monster.name]))
	const preferred: string[] = []
	const dropped: string[] = []
	for (const value of Array.isArray(raw.preferredMonsters) ? raw.preferredMonsters : []) {
		const name = text(value, 100)
		if (name === null) continue
		const known = names.get(name.toLowerCase())
		if (known === undefined) {
			if (!dropped.includes(name)) dropped.push(name)
		} else if (!preferred.includes(known)) preferred.push(known)
	}
	return {
		partySize: level(raw.partySize),
		partyLevel: level(raw.partyLevel),
		length: fromList(raw.length, LENGTHS),
		danger: fromList(raw.danger, DANGERS),
		shape: fromList(raw.shape, SHAPES),
		type: fromList(raw.type, lists.types),
		environment: fromList(raw.environment, lists.environments),
		preferredMonsters: preferred.slice(0, 6),
		droppedMonsters: dropped,
		mainGroupName: text(raw.mainGroupName, 60),
		encounterName: text(raw.encounterName, 80),
		question: text(raw.question, 300),
	}
}
