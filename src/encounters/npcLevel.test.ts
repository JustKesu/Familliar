import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { extractEncounterRules, partyThresholds } from './encounterDifficulty'
import { crForLevel, fittedLevelText, levelForXp, levelsForFight } from './npcLevel'

/* XP: CR 1/4 50, 1 200, 4 1100, 7 2900, 8 3900, 10 5900, 13 10000, 14 11500. Level 8 budget per character: 1000 / 1700 / 2100. */
const rules = extractEncounterRules(JSON.parse(readFileSync(join(process.cwd(), 'data/encounter-rules.json'), 'utf8')))

describe('NPC level for a fight (D475)', () => {
	it('every level has a CR from the XP table and a higher level never a lower one', () => {
		const xp = Array.from({ length: 20 }, (_, i) => rules.xpByCr.find((row) => row.cr === crForLevel(i + 1))!.xp)
		expect(xp).toEqual([...xp].sort((a, b) => a - b))
	})

	it('takes the lowest level of the highest CR the XP pays for', () => {
		expect(levelForXp(6800, rules.xpByCr)).toEqual({ level: 15, limit: null })
		expect(levelForXp(3400, rules.xpByCr)).toEqual({ level: 10, limit: null })
		expect(levelForXp(1100, rules.xpByCr)).toEqual({ level: 6, limit: null })
	})

	it('says when no level fits', () => {
		expect(levelForXp(49, rules.xpByCr)).toEqual({ level: 1, limit: 'high' })
		expect(levelForXp(10000, rules.xpByCr)).toEqual({ level: 19, limit: null })
		expect(levelForXp(11500, rules.xpByCr)).toEqual({ level: 20, limit: 'low' })
	})

	it('writes the level for each difficulty, without the XP of the other enemies', () => {
		const thresholds = partyThresholds(rules, { size: 4, level: 8 })!
		expect(levelsForFight(thresholds, 0, rules.xpByCr)).toBe('Low 12 · Moderate 15 · High 18')
		expect(levelsForFight(thresholds, 5000, rules.xpByCr)).toBe('Low — · Moderate 8 · High 10')
	})

	it('names the party and the difficulty', () => {
		const party = { size: 4, level: 8 }
		expect(fittedLevelText({ level: 10, limit: null, party, difficulty: 'Moderate', enemies: 2 })).toBe('Level 10, about CR 7: one of 2 equal enemies in a Moderate fight for 4 players of level 8.')
		expect(fittedLevelText({ level: 20, limit: 'low', party, difficulty: 'High', enemies: 1 })).toContain('alone in a High fight for 4 players of level 8. Even level 20 is weaker')
	})
})
