import type { Ability } from '../abilities/abilityScores'

/** Which rolls a save advantage covers. Both absent = any save, but only when the text fits (a spell, a condition, Rage). */
export interface SaveAdvantageScope {
	/** Absent = any ability; empty = no ability save, only a Death or a Concentration one. */
	abilities?: readonly Ability[]
	/** Absent = the app cannot tell whether it applies to this roll. */
	applies?: 'always' | 'unlessIncapacitated'
}

export interface SaveAdvantage extends SaveAdvantageScope {
	/** "Advantage on Dexterity saves unless Incapacitated (Danger Sense)" */
	line: string
}
