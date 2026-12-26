import type { CrXpRow, DifficultyLabel, Thresholds } from './encounterDifficulty'
import type { EncounterParty } from './encounterStore'

export type FightDifficulty = Exclude<DifficultyLabel, 'Above High'>
export const FIGHT_DIFFICULTIES: FightDifficulty[] = ['Low', 'Moderate', 'High']

/** D475, index = level - 1: the 2014 books' spellcasting humanoids state both a class level and a CR (DATA.md), about two thirds of the level. */
const CR_BY_LEVEL = ['1/4', '1/2', '1', '2', '3', '4', '4', '5', '6', '7', '7', '8', '9', '9', '10', '11', '11', '12', '13', '13']
const MAX_LEVEL = CR_BY_LEVEL.length

export const crForLevel = (level: number): string => CR_BY_LEVEL[Math.min(MAX_LEVEL, Math.max(1, level)) - 1]!

const xpForLevel = (level: number, crXp: CrXpRow[]): number | undefined => crXp.find((row) => row.cr === crForLevel(level))?.xp

/** How well an NPC of the level fills the XP: 'low' = even level 20 leaves a whole CR unspent, 'high' = even level 1 costs more. */
export interface LevelForXp {
	level: number
	limit: 'low' | 'high' | null
}

/** The lowest level of the highest CR the XP pays for; levels that share a CR are not told apart, so the milder one is taken. */
export function levelForXp(xp: number, crXp: CrXpRow[]): LevelForXp {
	let best = 0
	for (let level = 1; level <= MAX_LEVEL; level++) {
		const cost = xpForLevel(level, crXp)
		if (cost === undefined || cost > xp) break
		if (best === 0 || crForLevel(level) !== crForLevel(best)) best = level
	}
	if (best === 0) return { level: 1, limit: 'high' }
	if (crForLevel(best) !== crForLevel(MAX_LEVEL)) return { level: best, limit: null }
	const next = crXp[crXp.findIndex((row) => row.cr === crForLevel(MAX_LEVEL)) + 1]
	return next && next.xp <= xp ? { level: MAX_LEVEL, limit: 'low' } : { level: best, limit: null }
}

/** What the NPC is made for; party null = only the description can name one. */
export interface NpcFight {
	party: EncounterParty | null
	difficulty: FightDifficulty
	/** Enemies this strong in the fight, the NPC included. */
	enemies: number
}

export interface FittedLevel extends LevelForXp {
	party: EncounterParty
	difficulty: FightDifficulty
	enemies: number
}

export const budgetOf = (thresholds: Thresholds, difficulty: FightDifficulty): number => thresholds[difficulty.toLowerCase() as keyof Thresholds]

export function fittedLevelText({ level, limit, party, difficulty, enemies }: FittedLevel): string {
	const side = enemies === 1 ? 'alone' : `one of ${enemies} equal enemies`
	const extra = limit === 'low' ? ' Even level 20 is weaker than that fight allows.' : limit === 'high' ? ' Even level 1 is stronger than that fight allows.' : ''
	return `Level ${level}, about CR ${crForLevel(level)}: ${side} in a ${difficulty} fight for ${party.size} player${party.size === 1 ? '' : 's'} of level ${party.level}.${extra}`
}

/** "Low 3 · Moderate 8 · High 11": the level that brings the whole fight to each difficulty; `otherXp` = everyone else. */
export function levelsForFight(thresholds: Thresholds, otherXp: number, crXp: CrXpRow[]): string {
	return FIGHT_DIFFICULTIES.map((difficulty) => {
		const { level, limit } = levelForXp(budgetOf(thresholds, difficulty) - otherXp, crXp)
		return `${difficulty} ${limit === 'high' ? '—' : limit === 'low' ? '20+' : level}`
	}).join(' · ')
}
