import { proficiencyBonusForLevel } from '../calculation/proficiencyBonus'
import type { Monster } from '../monsters/monsterData'
import type { CrStatRow, NpcOffence, SpellTurn } from './npcCr'

/** One side's member as the estimate sees it (D441). */
export interface Combatant {
	hp: number
	ac: number
	dpr: number
	bonus: number
	kind: 'attack' | 'save'
	/** D476: an NPC spends its slots in this one fight, the strongest spells first. */
	spells?: SpellTurn[]
}

export type FightLength = 'Short' | 'Medium' | 'Long'
export type FightDanger = 'Party could die' | 'Someone will likely drop' | 'Someone might drop' | 'Nobody should drop'

export interface FightEstimate {
	rounds: number
	length: FightLength
	danger: FightDanger
	partyDpr: number
	enemyHp: number
	enemyDamage: number
	partyHp: number
	weakestHp: number
}

export function hitChance(bonus: number, ac: number, kind: 'attack' | 'save'): number {
	if (kind === 'save') return 0.65
	return Math.min(0.95, Math.max(0.05, (21 + bonus - ac) / 20))
}

const midpoint = (row: CrStatRow): number => (row.dprMin + row.dprMax) / 2

/** Monster: its own HP average and first AC, DPR and bonus from its CR's row. null = no row, no HP average or no AC. */
export function monsterCombatant(monster: Pick<Monster, 'hp' | 'ac' | 'crNumber'>, rows: CrStatRow[]): Combatant | null {
	const row = rows.find((r) => r.crNumber === monster.crNumber)
	const first = monster.ac[0]
	const ac = typeof first === 'number' ? first : first?.ac
	if (!row || monster.hp.average === undefined || ac === undefined) return null
	return { hp: monster.hp.average, ac, dpr: midpoint(row), bonus: row.attackBonus, kind: 'attack' }
}

/** NPC or party sheet: null when the sheet cannot give max HP, AC or any damage option. */
export function sheetCombatant(stats: { maxHp: number | null; ac: number | null }, offence: NpcOffence | null, spells: SpellTurn[] = []): Combatant | null {
	if (stats.maxHp === null || stats.maxHp <= 0 || stats.ac === null || offence === null) return null
	return { hp: stats.maxHp, ac: stats.ac, dpr: offence.dpr, bonus: offence.bonus, kind: offence.kind, ...(spells.length > 0 ? { spells } : {}) }
}

/** Party member without a sheet: 8 HP per level, AC 13 + PB, half the DPR of the CR = level row. */
export function estimatedMember(level: number, rows: CrStatRow[]): Combatant | null {
	const row = rows.find((r) => r.crNumber === level)
	if (!row) return null
	return { hp: 8 * level, ac: 13 + proficiencyBonusForLevel(level), dpr: midpoint(row) / 2, bonus: row.attackBonus, kind: 'attack' }
}

const average = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length
const expectedDpr = (side: Combatant[], ac: number): number => side.reduce((sum, c) => sum + c.dpr * hitChance(c.bonus, ac, c.kind), 0)

/** DMG 2014 counts an area spell on two targets. */
const AREA_TARGETS = 2

/**
 * The damage of a side that dies one by one: round k is dealt by (rounds − k + 1) / rounds of it, which for equal rounds
 * is the D441 formula DPR × (rounds + 1) / 2.
 */
function damageOver(side: Combatant[], ac: number, targets: number, rounds: number): number {
	return side.reduce((sum, c) => {
		const atWill = expectedDpr([c], ac)
		const spells = (c.spells ?? []).map((spell) => spell.dpr * hitChance(spell.bonus, ac, spell.kind) * (spell.area ? Math.min(AREA_TARGETS, targets) : 1)).sort((a, b) => b - a)
		const turns = Array.from({ length: rounds }, (_, k) => Math.max(atWill, spells[k] ?? 0) * (rounds - k))
		return sum + turns.reduce((total, turn) => total + turn, 0) / rounds
	}, 0)
}

/** D444: the 2× weakest floor keeps the "likely drop" band open for parties of 1–2. */
export const dieThreshold = (partyHp: number, weakestHp: number): number => Math.max(0.75 * partyHp, 2 * weakestHp)

/** null when either side is empty or the party deals no damage. */
export function estimateFight(party: Combatant[], enemies: Combatant[]): FightEstimate | null {
	if (party.length === 0 || enemies.length === 0) return null
	const partyDpr = expectedDpr(party, average(enemies.map((e) => e.ac)))
	if (partyDpr <= 0) return null
	const enemyHp = enemies.reduce((sum, e) => sum + e.hp, 0)
	const rounds = Math.max(1, Math.round(enemyHp / partyDpr))
	const length: FightLength = rounds <= 2 ? 'Short' : rounds <= 4 ? 'Medium' : 'Long'
	const enemyDamage = damageOver(enemies, average(party.map((p) => p.ac)), party.length, rounds)
	const partyHp = party.reduce((sum, p) => sum + p.hp, 0)
	const weakest = Math.min(...party.map((p) => p.hp))
	const danger: FightDanger =
		enemyDamage >= dieThreshold(partyHp, weakest) ? 'Party could die' : enemyDamage >= 1.5 * weakest ? 'Someone will likely drop' : enemyDamage >= 0.75 * weakest ? 'Someone might drop' : 'Nobody should drop'
	return { rounds, length, danger, partyDpr, enemyHp, enemyDamage, partyHp, weakestHp: weakest }
}

const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`

export interface FightInput {
	rows: CrStatRow[]
	party: { size: number; level: number } | null
	/** Party sheets that still exist; null = the sheet cannot give its numbers. */
	sheets: (Combatant | null)[]
	deletedSheets: number
	/** One entry per monster on the field; undefined = not in the bestiary. */
	monsters: (Pick<Monster, 'hp' | 'ac' | 'crNumber'> | undefined)[]
	/** Enemy NPCs that still exist; null = the sheet cannot give its numbers. */
	npcs: (Combatant | null)[]
}

/** Sheets that give numbers, plus estimated members for the rest of the party size. */
export function partySide(rows: CrStatRow[], party: { size: number; level: number } | null, sheets: (Combatant | null)[]): Combatant[] {
	const estimated = party ? estimatedMember(party.level, rows) : null
	const extra = party && estimated ? Math.max(0, party.size - sheets.length) : 0
	return [...sheets.filter((c): c is Combatant => c !== null), ...Array.from({ length: extra }, () => estimated!)]
}

export const leftOutSheetsNote = (count: number): string => `${plural(count, 'party sheet', 'party sheets')} without max HP, AC or damage left out`

export function fightEstimate(input: FightInput): { estimate: FightEstimate | null; notes: string[] } {
	const notes: string[] = []
	if (input.deletedSheets > 0) notes.push(`${plural(input.deletedSheets, 'party sheet', 'party sheets')} deleted, ignored`)
	const sheets = input.sheets.filter((c): c is Combatant => c !== null)
	if (sheets.length < input.sheets.length) notes.push(leftOutSheetsNote(input.sheets.length - sheets.length))
	if (input.sheets.length === 0 && input.party === null) return { estimate: null, notes: [...notes, 'Add party size and level or party sheets'] }
	const party = partySide(input.rows, input.party, input.sheets)

	const monsters = input.monsters.map((m) => (m ? monsterCombatant(m, input.rows) : null))
	const unknownMonsters = monsters.filter((m) => m === null).length
	if (unknownMonsters > 0) notes.push(`${plural(unknownMonsters, 'monster', 'monsters')} without stats left out`)
	const npcs = input.npcs.filter((c): c is Combatant => c !== null)
	if (npcs.length < input.npcs.length) notes.push(`${plural(input.npcs.length - npcs.length, 'NPC', 'NPCs')} without max HP, AC or damage left out`)
	const enemies = [...monsters.filter((m): m is Combatant => m !== null), ...npcs]
	return { estimate: estimateFight(party, enemies), notes }
}

export const estimateLine = (estimate: FightEstimate): string => `~${estimate.rounds} round${estimate.rounds === 1 ? '' : 's'} (${estimate.length}) · ${estimate.danger}`

export const estimateDetails = (estimate: FightEstimate): string =>
	`Party DPR ${estimate.partyDpr.toFixed(1)} · Enemy HP ${estimate.enemyHp} · Enemy damage ${Math.round(estimate.enemyDamage)}`
