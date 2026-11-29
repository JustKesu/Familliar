import { monsterTypes, type Monster } from '../monsters/monsterData'
import { monsterRefKey } from './encounterDifficulty'
import { newGroup, setGroupCount } from './encounterEdit'
import type { EncounterInput, EncounterParty } from './encounterStore'
import { dieThreshold, estimateFight, monsterCombatant, type Combatant, type FightDanger, type FightEstimate, type FightLength } from './fightEstimate'
import type { CrStatRow } from './npcCr'

/** [0, 1), like Math.random; injected so tests can seed it. */
export type Random = () => number

export type EncounterShape = 'Boss + minions' | 'Horde' | 'Solo boss' | 'Mixed group'

export const LENGTHS: FightLength[] = ['Short', 'Medium', 'Long']
export const DANGERS: FightDanger[] = ['Nobody should drop', 'Someone might drop', 'Someone will likely drop', 'Party could die']
export const SHAPES: EncounterShape[] = ['Boss + minions', 'Horde', 'Solo boss', 'Mixed group']

export interface PoolEntry {
	monster: Monster
	combatant: Combatant
	/** Index of the monster's CR in the CR statistics list. */
	step: number
}

export interface CandidatePart {
	entry: PoolEntry
	count: number
}

/** null filter = Any. A monster whose environment list says "any" matches every environment. */
export function monsterPool(monsters: Monster[], rows: CrStatRow[], type: string | null, environment: string | null): PoolEntry[] {
	const steps = [...rows].sort((a, b) => a.crNumber - b.crNumber).map((row) => row.crNumber)
	return monsters.flatMap((monster): PoolEntry[] => {
		if (type !== null && !monsterTypes(monster).includes(type)) return []
		if (environment !== null && !monster.environment?.some((env) => env === environment || env === 'any')) return []
		const combatant = monsterCombatant(monster, rows)
		const step = steps.indexOf(monster.crNumber)
		return combatant && step !== -1 ? [{ monster, combatant, step }] : []
	})
}

const between = (random: Random, min: number, max: number): number => min + Math.floor(random() * (max - min + 1))
const pick = <T>(random: Random, list: T[]): T | undefined => list[Math.floor(random() * list.length)]

/** One random candidate of the shape; null when the pool cannot form it this time. */
export function sampleCandidate(pool: PoolEntry[], shape: EncounterShape, random: Random): CandidatePart[] | null {
	const first = pick(random, pool)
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
	const parts: CandidatePart[] = [{ entry: first, count: between(random, 1, 4) }]
	let rest = pool.filter((entry) => entry.step >= low && entry.step <= low + 2 && entry.monster !== first.monster)
	while (parts.length < kinds && rest.length > 0) {
		const next = pick(random, rest)!
		parts.push({ entry: next, count: between(random, 1, 4) })
		rest = rest.filter((entry) => entry.monster !== next.monster)
	}
	return parts.length >= 2 ? parts : null
}

export const candidateKey = (parts: CandidatePart[]): string =>
	parts
		.map((part) => `${monsterRefKey(part.entry.monster)}×${part.count}`)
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
	/** Keys of combinations already shown on this screen. */
	shown: Set<string>
	random: Random
	samples?: number
}

export interface Proposal {
	parts: CandidatePart[]
	estimate: FightEstimate
	exact: boolean
	key: string
}

export function generateEncounter(input: GenerateInput): Proposal | { error: string } {
	if (input.party.length === 0) return { error: 'Add party size and level or party sheets.' }
	if (input.pool.length === 0) return { error: 'No monsters with stats match this type and environment.' }
	const found = new Map<string, Proposal & { score: number; secondary: number }>()
	for (let i = 0; i < (input.samples ?? 400); i++) {
		const parts = sampleCandidate(input.pool, input.shape, input.random)
		if (!parts) continue
		const key = candidateKey(parts)
		if (input.shown.has(key)) continue
		const estimate = estimateFight(
			input.party,
			parts.flatMap((part) => Array.from({ length: part.count }, () => part.entry.combatant)),
		)
		if (!estimate) continue
		const score = scoreEstimate(estimate, input.length, input.danger)
		found.set(key, { parts, estimate, exact: score === 0, key, score, secondary: secondaryScore(estimate, input.length, input.danger) })
	}
	const all = [...found.values()]
	const bestScore = Math.min(...all.map((c) => c.score))
	const closest = all.filter((c) => c.score === bestScore).sort((a, b) => a.secondary - b.secondary).slice(0, 5)
	const chosen = pick(input.random, closest)
	return chosen ? { parts: chosen.parts, estimate: chosen.estimate, exact: chosen.exact, key: chosen.key } : { error: input.shown.size > 0 ? 'No other combination found for this shape.' : 'No combination of this shape can be built from these monsters.' }
}

/** Use this: a normal encounter with one group per monster kind (setGroupCount numbers members and sets one initiative). */
export function proposalEncounter(proposal: Pick<Proposal, 'parts'>, name: string, party: EncounterParty | null, partySheets: { id: string; name: string }[]): EncounterInput {
	return {
		name: name.trim() || 'Untitled encounter',
		party,
		players: [...new Set(partySheets.map((sheet) => sheet.name))],
		partySheets: partySheets.map((sheet) => sheet.id),
		groups: proposal.parts.map((part) => setGroupCount(newGroup(part.entry.monster), part.count)),
		npcs: [],
	}
}
