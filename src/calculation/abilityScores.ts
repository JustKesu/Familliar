/*
 * Final ability scores and modifiers (build order step 4, D17): the sum
 * that D17 says belongs here first — raw ability score plus the
 * background bonus — computed once so saving throws, initiative and
 * everything later calls this instead of re-deriving it.
 */

import { ABILITIES, type Ability } from '../abilities/abilityScores'
import type { Character } from '../storage/character'
import { featAbilityScoreContributions, type FeatEffectEntry } from './featEffects'
import { itemAbilityScoreContributions, type ItemAbilityGrant } from './itemAbilityScores'
import { type Calculated, type Contribution, known, unknown } from './types'

export interface AbilityScoreValue {
	score: number
	modifier: number
}

/** D449: XPHB level-20 features — "increase by 4, to a maximum of 25". */
const CAPSTONES: { className: string; feature: string; abilities: Ability[] }[] = [
	{ className: 'Barbarian', feature: 'Primal Champion', abilities: ['strength', 'constitution'] },
	{ className: 'Monk', feature: 'Body and Mind', abilities: ['dexterity', 'wisdom'] },
]

export function abilityModifier(score: number): number {
	return Math.floor((score - 10) / 2)
}

/**
 * D42 — the final value is a list of contributions (base, background bonus,
 * ASI picks, feats), not a sum of two numbers. A zero/absent background
 * bonus is left out of the list entirely — its absence is the signal that
 * no bonus applies; the same holds for every ASI/feat contribution
 * (featAbilityScoreContributions only ever returns entries that apply).
 *
 * `feats` is optional (defaults to none); without it only ASI picks count,
 * no feat bonus. The ASI / Feat step's prerequisites read these scores below
 * each card's level (D253, featAsiLevels.ts).
 */
export function computeAbilityScore(
	ability: Ability,
	character: Character,
	feats: FeatEffectEntry[] = [],
	itemGrants: readonly ItemAbilityGrant[] = [],
): Calculated<AbilityScoreValue> {
	if (!character.abilityScores) {
		return unknown('Ability scores have not been set for this character yet.')
	}

	const base = character.abilityScores.scores[ability]
	const breakdown: Contribution[] = [{ source: 'base', amount: base }]

	const backgroundBonus = character.abilityBonus?.[ability]
	if (backgroundBonus) {
		breakdown.push({ source: 'background', amount: backgroundBonus })
	}

	breakdown.push(...featAbilityScoreContributions(ability, character, feats, base + (backgroundBonus ?? 0)))

	const sum = () => breakdown.reduce((total, contribution) => total + contribution.amount, 0)
	const capstone = CAPSTONES.find((entry) => entry.abilities.includes(ability) && character.classes.some((c) => c.className === entry.className && c.classSource === 'XPHB' && c.level >= 20))
	if (capstone) {
		const amount = Math.max(0, Math.min(4, 25 - sum()))
		breakdown.push({ source: `${capstone.feature} (${capstone.className} 20)`, amount, ...(amount < 4 ? { note: amount === 0 ? 'no effect: the score is already 25 or more' : 'capped at 25' } : {}) })
	}
	breakdown.push(...itemAbilityScoreContributions(ability, sum(), itemGrants))

	const score = sum()
	return known({ score, modifier: abilityModifier(score) }, breakdown)
}

export function computeAbilityScores(
	character: Character,
	feats: FeatEffectEntry[] = [],
	itemGrants: readonly ItemAbilityGrant[] = [],
): Record<Ability, Calculated<AbilityScoreValue>> {
	return Object.fromEntries(ABILITIES.map((ability) => [ability, computeAbilityScore(ability, character, feats, itemGrants)])) as Record<
		Ability,
		Calculated<AbilityScoreValue>
	>
}
