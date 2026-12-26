/*
 * Initiative (build order step 4/4a): DEX modifier, plus the Proficiency Bonus
 * when the character has Alert (F-5, from any origin), plus subclass and item bonuses.
 */

import type { Character } from '../storage/character'
import { computeAbilityScore } from './abilityScores'
import type { FeatEffectEntry } from './featEffects'
import { characterFeats } from './featEffects'
import { featureNotes, initiativeFeatureBonuses } from './featureModifierBonuses'
import { hasSubclass } from './featureGrants'
import type { ItemAbilityGrant } from './itemAbilityScores'
import { computeProficiencyBonus } from './proficiencyBonus'
import { type Calculated, type Contribution, known, unknown } from './types'

/**
 * XPHB Alert (feats.json has no other Alert, DATA.md) and the Harengon's Hare-Trigger add the Proficiency Bonus itself, which
 * the rules allow once per roll. Aura of the Sentinel (Watchers 7) is "a bonus equal to" it, so it stacks with either.
 */
function proficiencyInitiative(character: Character, feats: readonly FeatEffectEntry[]): Contribution[] {
	const once = [
		...(characterFeats(character, feats).some((feat) => feat.name === 'Alert' && feat.source === 'XPHB') ? ['feat (Alert)'] : []),
		...(character.species?.name === 'Harengon' && character.species.source === 'MPMM' ? ['Hare-Trigger (Harengon)'] : []),
	]
	const sentinel = hasSubclass(character, 'Paladin', 'Oath of the Watchers', 7) ? ['Aura of the Sentinel'] : []
	const bonus = computeProficiencyBonus(character.classes)
	return [...once, ...sentinel].map((source, index) => {
		if (bonus.status === 'unknown') return { source, amount: 0, note: `Proficiency Bonus not known: ${bonus.reason}` }
		if (index > 0 && index < once.length) return { source, amount: 0, note: 'the Proficiency Bonus is already added' }
		return { source, amount: bonus.value }
	})
}

/** `itemBonuses`: the items' initiative bonuses (R14a1) and, since an Initiative roll is a Dexterity check, their bonuses to every ability check (D482). */
export function computeInitiative(
	character: Character,
	feats: FeatEffectEntry[] = [],
	itemBonuses: Contribution[] = [],
	itemAbilityGrants: readonly ItemAbilityGrant[] = [],
): Calculated<number> {
	const dexterity = computeAbilityScore('dexterity', character, feats, itemAbilityGrants)
	if (dexterity.status === 'unknown') return unknown(dexterity.reason)

	const breakdown: Contribution[] = [
		{ source: 'dexterity modifier', amount: dexterity.value.modifier },
		...proficiencyInitiative(character, feats),
		...initiativeFeatureBonuses(character, feats, itemAbilityGrants),
		...itemBonuses,
		...featureNotes('initiative', character),
	]
	const total = breakdown.reduce((sum, contribution) => sum + contribution.amount, 0)
	return known(total, breakdown)
}
