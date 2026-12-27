import type { SaveAdvantage } from '../sheet/saveAdvantageTypes'
import type { CharacterClass } from '../storage/character'

type TrinketClass = Pick<CharacterClass, 'className' | 'classSource' | 'subclass' | 'level'>

/** The feature whose row carries the trinkets. */
export const TOKENS_OF_THE_DEPARTED = 'Tokens of the Departed'

/** RHW: gained with the feature, and what a Long Rest fills them up to, also where the maximum is higher (D516). */
export const STARTING_SOUL_TRINKETS = 2
export const MOST_SOUL_TRINKETS = 4

/** RHW Tokens of the Departed: at most two from Rogue 9, three from 13, four from 17; 0 without the feature. */
export function maxSoulTrinkets(classes: readonly TrinketClass[]): number {
	const phantom = classes.find((c) => c.className === 'Rogue' && c.classSource === 'XPHB' && c.subclass === 'Phantom')
	if (!phantom || phantom.level < 9) return 0
	return phantom.level >= 17 ? MOST_SOUL_TRINKETS : phantom.level >= 13 ? 3 : 2
}

/** How many the character holds now; a stored count above a lowered maximum is cut to it. */
export function heldSoulTrinkets(stored: number | undefined, classes: readonly TrinketClass[]): number {
	return Math.min(stored ?? STARTING_SOUL_TRINKETS, maxSoulTrinkets(classes))
}

/** The count to store: absent without the feature. */
export function soulTrinketsWithin(stored: number | undefined, classes: readonly TrinketClass[]): number | undefined {
	return stored === undefined || maxSoulTrinkets(classes) === 0 ? undefined : heldSoulTrinkets(stored, classes)
}

export function isSoulTrinketCount(value: unknown): value is number {
	return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MOST_SOUL_TRINKETS
}

/** RHW Life Essence: "While you have at least one soul trinket, you have Advantage on Death Saving Throws and Constitution saving throws." */
export function lifeEssenceSaveAdvantages(held: number): SaveAdvantage[] {
	if (held === 0) return []
	return [
		{ line: 'Advantage on Death Saving Throws (Life Essence)', abilities: [] },
		{ line: 'Advantage on Constitution saves (Life Essence)', abilities: ['constitution'], applies: 'always' },
	]
}
