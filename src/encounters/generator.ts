import { monsterTypes, type Monster } from '../monsters/monsterData'
import type { MonsterLibraryEntry } from '../monsters/monsterLibrary'
import { monsterRefKey } from './encounterDifficulty'
import { addLibraryMonster, newGroup, setGroupCount } from './encounterEdit'
import { DANGERS, LENGTHS, type EncounterInput, type EncounterParty } from './encounterStore'
import { dieThreshold, estimateFight, monsterCombatant, type Combatant, type FightDanger, type FightEstimate, type FightLength } from './fightEstimate'
import type { CrStatRow } from './npcCr'
import { groupMonster, libraryMonster, type ScalingTables } from './scaleMonster'

/** [0, 1), like Math.random; injected so tests can seed it. */
export type Random = () => number

export type EncounterShape = 'Boss + minions' | 'Horde' | 'Solo boss' | 'Mixed group'

export { DANGERS, LENGTHS, SHAPES } from './encounterStore'

export interface PoolEntry {
	/** The stat block it fights with: scaled and renamed for a library entry or a scaled part. */
	monster: Monster
	/** The bestiary entry the encounter group refers to. */
	base: Monster
	library?: MonsterLibraryEntry
	combatant: Combatant
	/** Index of the monster's CR in the CR statistics list. */
	step: number
}

export interface CandidatePart {
	entry: PoolEntry
	count: number
	/** D447: the CR before the generator scaled this part. */
	scaledFrom?: string
}

/** Bestiary lookup and CR tables for library entries and scaling (D446, D447). */
export interface ScalingSource {
	index: Map<string, Monster>
	tables: ScalingTables
}

const sortedRows = (rows: CrStatRow[]): CrStatRow[] => [...rows].sort((a, b) => a.crNumber - b.crNumber)

const passesFilters = (monster: Monster, type: string | null, environment: string | null): boolean =>
	(type === null || monsterTypes(monster).includes(type)) && (environment === null || (monster.environment?.some((env) => env === environment || env === 'any') ?? false))

/** null filter = Any. A monster whose environment list says "any" matches every environment. Library entries are filtered by their base monster. */
export function monsterPool(monsters: Monster[], rows: CrStatRow[], type: string | null, environment: string | null, library?: { entries: MonsterLibraryEntry[]; source: ScalingSource }): PoolEntry[] {
	const steps = sortedRows(rows).map((row) => row.crNumber)
	const entry = (monster: Monster, base: Monster, libraryEntry?: MonsterLibraryEntry): PoolEntry[] => {
		const combatant = monsterCombatant(monster, rows)
		const step = steps.indexOf(monster.crNumber)
		return combatant && step !== -1 ? [{ monster, base, ...(libraryEntry ? { library: libraryEntry } : {}), combatant, step }] : []
	}
	const own = monsters.flatMap((monster) => (passesFilters(monster, type, environment) ? entry(monster, monster) : []))
	const mine = (library?.entries ?? []).flatMap((libraryEntry) => {
		const base = library!.source.index.get(monsterRefKey(libraryEntry.base))
		const monster = base && passesFilters(base, type, environment) ? libraryMonster(libraryEntry, library!.source.index, library!.source.tables) : undefined
		return base && monster ? entry(monster, base, libraryEntry) : []
	})
	return [...own, ...mine]
}

/** D448: the pool entries whose name (a library entry's own name) is in `names`. */
export const limitPool = (pool: PoolEntry[], names: string[]): PoolEntry[] => {
	const wanted = new Set(names.map((name) => name.toLowerCase()))
	return pool.filter((entry) => wanted.has(entry.monster.name.toLowerCase()))
}

const between = (random: Random, min: number, max: number): number => min + Math.floor(random() * (max - min + 1))
const pick = <T>(random: Random, list: T[]): T | undefined => list[Math.floor(random() * list.length)]

/** One random candidate of the shape; null when the pool cannot form it this time. */
export function sampleCandidate(pool: PoolEntry[], shape: EncounterShape, random: Random, boss?: string | null, named = false): CandidatePart[] | null {
	// D450: the named boss leads "Boss + minions" when the pool holds a weaker monster for it.
	// D498: it also is the solo boss and leads a mixed group, otherwise its name lands on another monster.
	const canLead = (entry: PoolEntry): boolean =>
		shape === 'Solo boss' || (shape === 'Mixed group' ? pool.length > 1 : shape === 'Boss + minions' && pool.some((other) => other.monster.crNumber < entry.monster.crNumber))
	const bosses = boss ? pool.filter((entry) => entry.monster.name === boss && canLead(entry)) : []
	const first = pick(random, bosses.length > 0 ? bosses : pool)
	if (!first) return null
	if (shape === 'Solo boss') return [{ entry: first, count: 1 }]
	if (shape === 'Horde') return [{ entry: first, count: between(random, 4, 12) }]
	if (shape === 'Boss + minions') {
		const minion = pick(random, pool.filter((entry) => entry.monster.crNumber < first.monster.crNumber))
		return minion ? [{ entry: first, count: 1 }, { entry: minion, count: between(random, 2, 8) }] : null
	}
	// Mixed group: a 3-step CR window holding the first monster keeps every pair within 2 steps.
	const low = first.step - between(random, 0, 2)
	const kinds = between(random, 2, 3)
	const parts: CandidatePart[] = [{ entry: first, count: bosses.length > 0 ? 1 : between(random, 1, 4) }]
	// D498: monsters the description names go together whatever their CRs.
	let rest = pool.filter((entry) => (named || (entry.step >= low && entry.step <= low + 2)) && entry.monster !== first.monster)
	while (parts.length < kinds && rest.length > 0) {
		const next = pick(random, rest)!
		parts.push({ entry: next, count: between(random, 1, 4) })
		rest = rest.filter((entry) => entry.monster !== next.monster)
	}
	return parts.length >= 2 ? parts : null
}

export const candidateKey = (parts: CandidatePart[]): string =>
	parts
		.map((part) => `${part.entry.library ? `mine:${part.entry.library.id}` : monsterRefKey(part.entry.base)}${part.scaledFrom === undefined ? '' : `@${part.entry.monster.cr}`}×${part.count}`)
		.sort()
		.join(',')

/** 0 = both labels match; otherwise length steps plus 2 × danger steps. */
export function scoreEstimate(estimate: FightEstimate, length: FightLength, danger: FightDanger): number {
	return Math.abs(LENGTHS.indexOf(estimate.length) - LENGTHS.indexOf(length)) + 2 * Math.abs(DANGERS.indexOf(estimate.danger) - DANGERS.indexOf(danger))
}

const LENGTH_CENTER: Record<FightLength, number> = { Short: 1.5, Medium: 3.5, Long: 5.5 }
const DANGER_CENTER: Record<FightDanger, number> = { 'Nobody should drop': 0.4, 'Someone might drop': 1.1, 'Someone will likely drop': 1.8, 'Party could die': 1.2 }

/** D443: distance from the middle of the asked labels; breaks ties of scoreEstimate only. */
export function secondaryScore(estimate: FightEstimate, length: FightLength, danger: FightDanger): number {
	// D444: "could die" is measured against its own threshold.
	const ratio = estimate.enemyDamage / (danger === 'Party could die' ? dieThreshold(estimate.partyHp, estimate.weakestHp) : estimate.weakestHp)
	return Math.abs(estimate.rounds - LENGTH_CENTER[length]) / 2 + Math.abs(ratio - DANGER_CENTER[danger])
}

export interface GenerateInput {
	pool: PoolEntry[]
	party: Combatant[]
	shape: EncounterShape
	length: FightLength
	danger: FightDanger
	boss?: string | null
	/** The pool holds only monsters the description named (D498). */
	named?: boolean
	/** Keys of combinations already shown on this screen. */
	shown: Set<string>
	random: Random
	samples?: number
	/** Without it the generator never scales (D447). */
	scaling?: ScalingSource
}

export interface Proposal {
	parts: CandidatePart[]
	estimate: FightEstimate
	exact: boolean
	key: string
}

type Scored = Proposal & { score: number; secondary: number }

const SCALE_CANDIDATES = 20
const SCALE_SHIFTS = [-4, -3, -2, -1, 1, 2, 3, 4]

function scoreParts(input: GenerateInput, parts: CandidatePart[]): Scored | null {
	const estimate = estimateFight(
		input.party,
		parts.flatMap((part) => Array.from({ length: part.count }, () => part.entry.combatant)),
	)
	if (!estimate) return null
	const score = scoreEstimate(estimate, input.length, input.danger)
	return { parts, estimate, exact: score === 0, key: candidateKey(parts), score, secondary: secondaryScore(estimate, input.length, input.danger) }
}

/** The part moved `shift` CR rows, clamped to the table; the stat block is what the group will fight with (groupMonster). */
function shiftPart(part: CandidatePart, shift: number, rows: CrStatRow[], scaling: ScalingSource): CandidatePart | null {
	const step = Math.max(0, Math.min(rows.length - 1, part.entry.step + shift))
	if (step === part.entry.step) return part
	const { base, library } = part.entry
	const monster = groupMonster({ monster: { name: base.name, source: base.source }, cr: rows[step]!.cr, name: library?.name }, scaling.index, scaling.tables)
	const combatant = monster && monsterCombatant(monster, scaling.tables.crStats)
	if (!monster || !combatant) return null
	return { entry: { ...part.entry, monster, combatant, step }, count: part.count, scaledFrom: part.entry.monster.cr }
}

/** D447: every group of the 20 best candidates shifted by the same s in ±1..4; the best by primary, secondary, then smaller |s|. */
function bestScaled(input: GenerateInput, ranked: Scored[], scaling: ScalingSource): Scored | null {
	const rows = sortedRows(scaling.tables.crStats)
	let best: { candidate: Scored; shift: number } | null = null
	for (const candidate of ranked.slice(0, SCALE_CANDIDATES)) {
		for (const shift of SCALE_SHIFTS) {
			const parts = candidate.parts.map((part) => shiftPart(part, shift, rows, scaling))
			if (parts.some((part) => part === null)) continue
			const shifted = parts as CandidatePart[]
			if (input.shape === 'Boss + minions' && shifted[1]!.entry.monster.crNumber >= shifted[0]!.entry.monster.crNumber) continue
			const scored = scoreParts(input, shifted)
			if (!scored || input.shown.has(scored.key)) continue
			const better =
				!best ||
				scored.score < best.candidate.score ||
				(scored.score === best.candidate.score && (scored.secondary < best.candidate.secondary || (scored.secondary === best.candidate.secondary && Math.abs(shift) < Math.abs(best.shift))))
			if (better) best = { candidate: scored, shift }
		}
	}
	return best?.candidate ?? null
}

const proposalOf = (scored: Scored): Proposal => ({ parts: scored.parts, estimate: scored.estimate, exact: scored.exact, key: scored.key })

export function generateEncounter(input: GenerateInput): Proposal | { error: string } {
	if (input.party.length === 0) return { error: 'Add party size and level or party sheets.' }
	if (input.pool.length === 0) return { error: 'No monsters with stats match this type and environment.' }
	const found = new Map<string, Scored>()
	for (let i = 0; i < (input.samples ?? 400); i++) {
		const parts = sampleCandidate(input.pool, input.shape, input.random, input.boss, input.named)
		if (!parts) continue
		const key = candidateKey(parts)
		if (input.shown.has(key)) continue
		const scored = scoreParts(input, parts)
		if (scored) found.set(key, scored)
	}
	const ranked = [...found.values()].sort((a, b) => a.score - b.score || a.secondary - b.secondary)
	const bestScore = ranked[0]?.score
	if (bestScore !== undefined && bestScore > 0 && input.scaling) {
		const scaled = bestScaled(input, ranked, input.scaling)
		if (scaled && scaled.score < bestScore) return proposalOf(scaled)
	}
	const closest = ranked.filter((c) => c.score === bestScore).slice(0, 5)
	const chosen = pick(input.random, closest)
	return chosen ? proposalOf(chosen) : { error: input.shown.size > 0 ? 'No other combination found for this shape.' : 'No combination of this shape can be built from these monsters.' }
}

/** Use this: a normal encounter with one group per monster kind (setGroupCount numbers members and sets one initiative). */
export function proposalEncounter(proposal: Pick<Proposal, 'parts'>, name: string, party: EncounterParty | null, partySheets: { id: string; name: string }[], mainGroupName?: string | null): EncounterInput {
	return {
		name: name.trim() || 'Untitled encounter',
		party,
		players: [...new Set(partySheets.map((sheet) => sheet.name))],
		partySheets: partySheets.map((sheet) => sheet.id),
		groups: proposal.parts.map((part, index) => {
			const { base, library, monster } = part.entry
			// D446: a library part becomes the same group as adding it from My monsters.
			let group = library ? addLibraryMonster([], library)[0]! : newGroup(base)
			if (part.scaledFrom !== undefined) group = { ...group, cr: monster.cr }
			// D448: the AI's name goes on the boss, which is always the first part.
			const main = index === 0 ? mainGroupName?.trim() : undefined
			if (main) group = { ...group, name: main, members: group.members.map((member) => ({ ...member, name: main })) }
			return setGroupCount(group, part.count)
		}),
		npcs: [],
	}
}
