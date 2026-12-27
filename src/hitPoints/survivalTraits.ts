import { plainText, type ResourceFeature } from '../calculation/resources'
import type { Character } from '../storage/character'

interface SurvivalRow {
	/** The held text must say this (D21). */
	sentence: RegExp
	/** Hit points regained on top of the 1. */
	regains: (context: { classes: Character['classes']; maximum: number }) => number
	/** What the app cannot see and the player has to know. */
	condition?: string
}

/**
 * D508: traits that turn 0 Hit Points into 1 without a roll. The ones that ask for a saving throw, a spent item or a form the
 * app does not track (Relentless Rage, Power of Shadow, Soul of Artifice, Ancient Might) stay with the player.
 */
export const SURVIVAL_TRAITS: Record<string, SurvivalRow> = {
	'Relentless Endurance': { sentence: /\breduced to 0 Hit Points but not killed outright, you can drop to 1 Hit Points? instead\b/i, regains: () => 0 },
	'Undying Sentinel': {
		sentence: /\bdrop to 1 Hit Points? instead, and you regain a number of Hit Points equal to three times your Paladin level\b/i,
		regains: ({ classes }) => 3 * (classes.find((cls) => cls.className === 'Paladin')?.level ?? 0),
	},
	'Boon of Recovery': { sentence: /\bdrop to 1 Hit Points? instead and regain a number of Hit Points equal to half your Hit Points? maximum\b/i, regains: ({ maximum }) => Math.floor(maximum / 2) },
	'Gift of the Protectors': { sentence: /\breduced to 0 Hit Points but not killed outright, the creature magically drops to 1 Hit Points? instead\b/i, regains: () => 0, condition: 'if your name is on its page' },
}

export interface SurvivalOption {
	name: string
	hitPoints: number
	condition?: string
}

export function survivalOptions(features: readonly ResourceFeature[], classes: Character['classes'], maximum: number): SurvivalOption[] {
	return Object.entries(SURVIVAL_TRAITS)
		.filter(([name, { sentence }]) => features.some((feature) => feature.name === name && sentence.test(plainText(feature.entries).join(' '))))
		.map(([name, { regains, condition }]) => ({ name, hitPoints: Math.min(maximum, 1 + regains({ classes, maximum })), ...(condition ? { condition } : {}) }))
}
