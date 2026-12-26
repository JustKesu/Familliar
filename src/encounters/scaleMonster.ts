import type { MonsterLibraryEntry } from '../monsters/monsterLibrary'
import { loadMonsterData, monsterProficiencyBonus, type Monster, type MonsterData, type MonsterEntryBlock } from '../monsters/monsterData'
import { loadEncounterRules, monsterRefKey, type CrXpRow } from './encounterDifficulty'
import type { EncounterGroup } from './encounterStore'
import { loadCrStatistics, type CrStatRow } from './npcCr'
import { plainName, withoutParens } from './trackedUses'

export interface ScalingTables {
	crStats: CrStatRow[]
	xpByCr: CrXpRow[]
}

export interface ScaledMonsterData extends MonsterData {
	scaling: ScalingTables
}

export async function loadScalingTables(): Promise<ScalingTables> {
	const [crStats, rules] = await Promise.all([loadCrStatistics(), loadEncounterRules()])
	return { crStats, xpByCr: rules.xpByCr }
}

export async function loadScaledMonsterData(): Promise<ScaledMonsterData> {
	const [data, scaling] = await Promise.all([loadMonsterData(), loadScalingTables()])
	return { ...data, scaling }
}

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const WORD = NUMBER_WORDS.slice(1).join('|')
const ONE_TYPE = new RegExp(`\\bmakes (${WORD}) ([^.,]+?) attacks?\\b`)
const ANOTHER_COUNT = new RegExp(`\\b(${WORD})\\b[^.]*\\battacks?\\b`)
const ANY_COUNT = new RegExp(`\\b(${WORD})\\b`)
const DAMAGE = /(?:(\d+) \()?\{@damage (\d+)d(\d+)(?: ([+-]) (\d+))?\}/g
const FLAT_HIT = /(\{@h\}|\bplus |\bextra )(\d+) (?=\w+ damage)/g
/** D489: rule numbers that are the same at every CR: Undead Fortitude, Incorporeal Movement, Water Susceptibility. */
const FIXED = /(\{@dc 5\} plus the damage|\d+ \(\{@damage [^}]*\}\) \w+ damage (?:if it ends its turn inside an object|for every 5 feet))/i
const HP_FORMULA = /^(\d+)d(\d+)(?: ([+-]) (\d+))?$/

const mid = (min: number, max: number): number => (min + max) / 2
const signed = (value: number): string => (value < 0 ? `-${-value}` : `+${value}`)
const dice = (count: number, sides: number, flat: number): string => `${count}d${sides}${flat > 0 ? ` + ${flat}` : flat < 0 ? ` - ${-flat}` : ''}`
const isMultiattack = (block: MonsterEntryBlock): boolean => /^Multiattack\b/.test(block.name ?? '')

/** D445: 1 attack below CR 2, 2 for CR 2-7, 3 from CR 8. */
export function targetAttackCount(crNumber: number): number {
	return crNumber < 2 ? 1 : crNumber < 8 ? 2 : 3
}

interface MultiattackInfo {
	index: number
	count: number
	/** The one attack the wording names with a number word; null = any other wording, whose count is never changed. */
	attack: string | null
	phrase: string
}

export function readMultiattack(actions: MonsterEntryBlock[]): MultiattackInfo | null {
	const index = actions.findIndex(isMultiattack)
	if (index < 0) return null
	const first = actions[index]!.entries?.[0]
	const sentence = (typeof first === 'string' ? first : '').split('.')[0]!
	const anyCount = ANY_COUNT.exec(sentence)
	const fallback = { index, count: anyCount ? NUMBER_WORDS.indexOf(anyCount[1]!) : 1, attack: null, phrase: '' }
	const match = ONE_TYPE.exec(sentence)
	if (!match || / and | or /.test(match[2]!)) return fallback
	if (ANOTHER_COUNT.test(sentence.slice(match.index + match[0].length))) return fallback
	return { index, count: NUMBER_WORDS.indexOf(match[1]!), attack: match[2]!, phrase: match[0] }
}

/** D445 step 4; the printed average is the floor of the exact one, as in the data ("5 ({@damage 1d6 + 2})"). */
export function scaleDamage(count: number, sides: number, flat: number, factor: number): { count: number; flat: number; average: number } {
	const die = (sides + 1) / 2
	const goal = (count * die + flat) * factor
	const next = Math.max(1, Math.round((goal - flat) / die))
	let nextFlat = flat
	if (next === 1 && die + flat > goal) nextFlat = Math.max(Math.ceil(1 - die), Math.floor(goal - die))
	return { count: next, flat: nextFlat, average: Math.max(1, Math.floor(next * die + nextFlat)) }
}

function scaleText(text: string, hit: number, dc: number, factor: number): string {
	// split() with a capture group puts the fixed phrases at the odd places.
	return text.split(FIXED).map((part, i) => (i % 2 === 1 ? part : scalePart(part, hit, dc, factor))).join('')
}

function scalePart(text: string, hit: number, dc: number, factor: number): string {
	return scaleFlatHit(text, factor)
		.replace(/\{@hit (-?\d+)\}/g, (_, n: string) => `{@hit ${Number(n) + hit}}`)
		.replace(/\{@dc (\d+)\}/g, (_, n: string) => `{@dc ${Number(n) + dc}}`)
		.replace(DAMAGE, (_, average: string | undefined, x: string, y: string, sign: string | undefined, z: string | undefined) => {
			const scaled = scaleDamage(Number(x), Number(y), sign === '-' ? -Number(z) : Number(z ?? 0), factor)
			const tag = `{@damage ${dice(scaled.count, Number(y), scaled.flat)}}`
			return average === undefined ? tag : `${scaled.average} (${tag}`
		})
}

/** Tiny creatures print a plain number, "{@h}1 Piercing damage"; a few larger ones add one, "plus 1 Necrotic damage". */
const scaleFlatHit = (text: string, factor: number): string => text.replace(FLAT_HIT, (_, lead: string, n: string) => `${lead}${Math.max(1, Math.round(Number(n) * factor))} `)

function mapStrings(value: unknown, change: (text: string) => string): unknown {
	if (typeof value === 'string') return change(value)
	if (Array.isArray(value)) return value.map((item) => mapStrings(item, change))
	if (typeof value === 'object' && value !== null) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapStrings(item, change)]))
	return value
}

/** What the strongest attack of a CR 0 monster deals: the CR 0 row's 0-1 would multiply its dice by 23 on the way to CR 1. null = no attack with damage. */
function printedDamage(actions: MonsterEntryBlock[]): number | null {
	const totals = actions.flatMap((block) => {
		const text = JSON.stringify(block.entries ?? [])
		const hit = text.indexOf('{@h}')
		if (hit < 0) return []
		// "1 damage, or 2 damage if the goat moved": alternatives, not a sum.
		return text.slice(hit).split(', or ').map((part) => {
			const flat = [...part.matchAll(FLAT_HIT)].reduce((sum, match) => sum + Number(match[2]), 0)
			return [...part.matchAll(DAMAGE)].reduce((sum, [, , x, y, sign, z]) => sum + (Number(x) * (Number(y) + 1)) / 2 + (sign === '-' ? -1 : 1) * Number(z ?? 0), flat)
		})
	})
	const best = Math.max(0, ...totals)
	return best > 0 ? best : null
}

function scaleHp(hp: Monster['hp'], own: CrStatRow, target: CrStatRow): Monster['hp'] {
	if (hp.average === undefined) return hp
	const goal = Math.max(1, Math.round((hp.average * mid(target.hpMin, target.hpMax)) / mid(own.hpMin, own.hpMax)))
	const match = HP_FORMULA.exec(hp.formula ?? '')
	if (!match) return { ...hp, average: goal }
	const count = Number(match[1])
	const sides = Number(match[2])
	const perDie = (match[3] === '-' ? -Number(match[4]) : Number(match[4] ?? 0)) / count
	const perDieAverage = sides / 2 + 0.5 + perDie
	if (perDieAverage <= 0) return { ...hp, average: goal }
	const next = Math.max(1, Math.round(goal / perDieAverage))
	const flat = Math.round(next * perDie)
	return { average: Math.max(1, Math.floor((next * (sides + 1)) / 2 + flat)), formula: dice(next, sides, flat) }
}

function shiftBonuses(values: Record<string, string> | undefined, change: number): Record<string, string> | undefined {
	if (!values || change === 0) return values
	return Object.fromEntries(Object.entries(values).map(([key, text]) => [key, text.replace(/([+-])(\d+)/g, (_, sign: string, n: string) => signed((sign === '-' ? -1 : 1) * Number(n) + change))]))
}

/** D445: the monster restated at another CR from the DMG 2014 table; the own CR returns the monster itself. */
export function scaleMonster(monster: Monster, targetCr: string, crStats: CrStatRow[], xpByCr: CrXpRow[] = []): Monster {
	if (targetCr === monster.cr) return monster
	const own = crStats.find((row) => row.cr === monster.cr)
	const target = crStats.find((row) => row.cr === targetCr)
	if (!own || !target) return monster
	const hit = target.attackBonus - own.attackBonus
	const dc = target.saveDc - own.saveDc
	const proficiency = monsterProficiencyBonus(target) - monsterProficiencyBonus(monster)

	let actions = monster.action ?? []
	const multiattack = readMultiattack(actions)
	const current = multiattack?.count ?? 1
	const wanted = targetAttackCount(target.crNumber)
	const up = target.crNumber > monster.crNumber
	let count = current
	let sharedAttack: string | null = null
	if ((up && current < wanted) || (!up && current > wanted)) {
		if (multiattack === null) {
			const attack = actions.find((block) => block.name && /\{@hit /.test(JSON.stringify(block.entries ?? [])))
			if (attack?.name) {
				count = wanted
				sharedAttack = plainName(attack.name)
				actions = [{ name: 'Multiattack', entries: [`The ${monster.name} makes ${NUMBER_WORDS[count]} ${sharedAttack} attacks.`] }, ...actions]
			}
		} else if (multiattack.attack !== null) {
			count = wanted
			sharedAttack = multiattack.attack
			const phrase = `makes ${NUMBER_WORDS[count]} ${multiattack.attack} ${count === 1 ? 'attack' : 'attacks'}`
			actions = actions.map((block, index) =>
				index === multiattack.index ? { ...block, entries: (block.entries ?? []).map((entry, i) => (i === 0 && typeof entry === 'string' ? entry.replace(multiattack.phrase, phrase) : entry)) } : block,
			)
		}
	}

	const printed = own.crNumber === 0 ? printedDamage(monster.action ?? []) : null
	// A CR 0 monster that already hits harder than the target row keeps its damage.
	const damage = printed === null ? mid(target.dprMin, target.dprMax) / mid(own.dprMin, own.dprMax) : Math.max(1, mid(target.dprMin, target.dprMax) / (printed * current))
	const scaleBlocks = (blocks: MonsterEntryBlock[] | undefined): MonsterEntryBlock[] | undefined =>
		blocks?.map((block) => {
			// "Claw (Hunter Form Only)" is the "Claw" the Multiattack wording names.
			const shared = sharedAttack !== null && block.name !== undefined && (plainName(block.name) === sharedAttack || withoutParens(block.name) === sharedAttack)
			const factor = shared ? (damage * current) / count : damage
			return block.entries ? { ...block, entries: mapStrings(block.entries, (text) => scaleText(text, hit, dc, factor)) as unknown[] } : block
		})

	const scaled: Monster = {
		...monster,
		cr: target.cr,
		crNumber: target.crNumber,
		xp: xpByCr.find((row) => row.cr === target.cr)?.xp,
		ac: monster.ac.map((value) => (typeof value === 'number' ? value + target.ac - own.ac : { ...value, ac: value.ac + target.ac - own.ac })),
		hp: scaleHp(monster.hp, own, target),
		save: shiftBonuses(monster.save, proficiency),
		skill: shiftBonuses(monster.skill, proficiency),
		trait: scaleBlocks(monster.trait),
		// D446: the header carries the save DC and spell attack; the spell lists stay.
		spellcasting: monster.spellcasting?.map((block) => (block.headerEntries ? { ...block, headerEntries: mapStrings(block.headerEntries, (text) => scaleText(text, hit, dc, damage)) as unknown[] } : block)),
		action: scaleBlocks(actions.length > 0 ? actions : monster.action),
		bonus: scaleBlocks(monster.bonus),
		reaction: scaleBlocks(monster.reaction),
		legendary: scaleBlocks(monster.legendary),
		scaledFrom: monster.cr,
	}
	// Lair XP belongs to the printed CR.
	delete scaled.xpLair
	return scaled
}

const cache = new WeakMap<ScalingTables, WeakMap<Monster, Map<string, Monster>>>()

/** The monster a group fights with: the bestiary entry, scaled when the group has a CR (D445) and titled with a library name (D446); undefined = not in the bestiary. */
export function groupMonster(group: Pick<EncounterGroup, 'monster' | 'cr' | 'name'>, index: Map<string, Monster>, tables: ScalingTables): Monster | undefined {
	const monster = index.get(monsterRefKey(group.monster))
	if (!monster || (group.cr === undefined && group.name === undefined)) return monster
	let byMonster = cache.get(tables)
	if (!byMonster) cache.set(tables, (byMonster = new WeakMap()))
	let byCr = byMonster.get(monster)
	if (!byCr) byMonster.set(monster, (byCr = new Map()))
	const key = `${group.cr ?? ''}\n${group.name ?? ''}`
	let scaled = byCr.get(key)
	if (!scaled) {
		scaled = group.cr === undefined ? monster : scaleMonster(monster, group.cr, tables.crStats, tables.xpByCr)
		if (group.name !== undefined) scaled = { ...scaled, name: group.name }
		byCr.set(key, scaled)
	}
	return scaled
}

/** A library recipe (D446) as the stat block it stands for; undefined = its base monster is not in the bestiary. */
export function libraryMonster(entry: Pick<MonsterLibraryEntry, 'name' | 'base' | 'cr'>, index: Map<string, Monster>, tables: ScalingTables): Monster | undefined {
	return groupMonster({ monster: entry.base, cr: entry.cr, name: entry.name }, index, tables)
}
