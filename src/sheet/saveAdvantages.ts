import type { Ability } from '../abilities/abilityScores'
import { isIncapacitated } from '../conditions/conditions'
import type { FeatEffectEntry } from '../calculation/featEffects'
import { characterFeats } from '../calculation/featEffects'
import { heldInvocations } from '../featAsi/featInstances'
import type { ItemRef } from '../inventory/inventoryData'
import { heldSoulTrinkets, lifeEssenceSaveAdvantages } from '../soulTrinkets/soulTrinkets'
import type { Character } from '../storage/character'
import { classSaveAdvantages } from './classSaveAdvantages'
import { armoredFocusLines, concentrationSaveAdvantageLines } from './concentrationSaveAdvantages'
import { buildFeatConditionGrants, buildFeatureConditionGrants } from './damageResponseData'
import { buildItemConditionGrants, conditionAdvantageLines, conditionsGranted, itemSaveAdvantageLines } from './itemProficiencyData'
import type { SaveAdvantage } from './saveAdvantageTypes'
import { speciesSaveAdvantages } from './speciesSaveAdvantages'

/** Every line under Saving Throws. The sheet and the DM's fight both read it, so they cannot differ (D517). */
export function saveAdvantages(character: Character, itemRefs: readonly ItemRef[], feats: readonly FeatEffectEntry[]): SaveAdvantage[] {
	const inventory = character.inventory ?? []
	const sometimes = (line: string): SaveAdvantage => ({ line })
	return [
		...conditionAdvantageLines(buildItemConditionGrants(inventory, itemRefs)).map(sometimes),
		...itemSaveAdvantageLines(inventory, itemRefs).map(sometimes),
		...speciesSaveAdvantages(character.species),
		...classSaveAdvantages(character.classes),
		...lifeEssenceSaveAdvantages(heldSoulTrinkets(character.play?.soulTrinkets, character.classes)),
		// Only a Concentration or a Death save, so on no list of abilities.
		...concentrationSaveAdvantageLines(heldInvocations(character), characterFeats(character, feats)).map((line): SaveAdvantage => ({ line, abilities: [] })),
	]
}

const holdsNow = ({ applies }: SaveAdvantage, conditions: readonly string[]): boolean => applies === 'always' || (applies === 'unlessIncapacitated' && !isIncapacitated(conditions))

/** What the advantages mean for one save: `certain` = two d20 without asking, `sometimes` = only the table knows whether the text fits. */
export function saveAdvantagesFor(advantages: readonly SaveAdvantage[], ability: Ability, conditions: readonly string[]): { certain: SaveAdvantage[]; sometimes: SaveAdvantage[] } {
	const covered = advantages.filter(({ abilities }) => abilities === undefined || abilities.includes(ability))
	return {
		certain: covered.filter((entry) => holdsNow(entry, conditions)),
		sometimes: covered.filter(({ applies }) => applies === undefined),
	}
}

/** The lines of the Concentration reminder (D487). */
export function concentrationReminderLines(character: Character, advantages: readonly SaveAdvantage[]): string[] {
	const applied = advantages.filter((entry) => entry.line.includes('Concentration') || (entry.abilities?.includes('constitution') && entry.applies === 'always'))
	return [...armoredFocusLines(character), ...applied.map(({ line }) => line)]
}

/** The conditions the character is immune to, with what grants each. */
export function characterConditionImmunities(character: Character, itemRefs: readonly ItemRef[], feats: readonly FeatEffectEntry[], featureNames: readonly string[]): { condition: string; sources: string[] }[] {
	return conditionsGranted(
		[...buildItemConditionGrants(character.inventory ?? [], itemRefs), ...buildFeatureConditionGrants(featureNames), ...buildFeatConditionGrants(characterFeats(character, feats), feats)],
		'immune',
	)
}
