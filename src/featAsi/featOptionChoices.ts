import { itemFeatGrants, itemInvocationGrants, type ItemInvocationGrant } from '../inventory/customItemGrants'
import type { Character } from '../storage/character'

/*
 * D502: what these feats let the player choose stands only in their text (the TCE feats point at the 2014 option lists,
 * the app offers the options it has).
 */

/** Elemental Adept (XPHB): "Choose one of the following damage types … a different damage type each time". */
export const ELEMENTAL_ADEPT_TYPES: readonly string[] = ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder']

export const isElementalAdept = (feat: { name: string; source: string }): boolean => feat.name === 'Elemental Adept' && feat.source === 'XPHB'

export interface FeatOptionChoice {
	featureType: 'FS' | 'MM' | 'EI'
	count: number
	/** One option, as the select and the "not made yet" note name it. */
	label: string
}

const FEAT_OPTION_CHOICES: Record<string, FeatOptionChoice> = {
	'Fighting Initiate|TCE': { featureType: 'FS', count: 1, label: 'Fighting Style' },
	'Metamagic Adept|TCE': { featureType: 'MM', count: 2, label: 'Metamagic' },
	'Eldritch Adept|TCE': { featureType: 'EI', count: 1, label: 'invocation' },
}

export const featOptionChoice = (feat: { name: string; source: string }): FeatOptionChoice | null => FEAT_OPTION_CHOICES[`${feat.name}|${feat.source}`] ?? null

export interface FeatOptionGrant {
	name: string
	source: string
	featName: string
	featureType: FeatOptionChoice['featureType']
}

export type FeatHolder = Pick<Character, 'featAsiChoices' | 'grantedFeats' | 'inventory'>

/** The options the character's feats chose. Read straight from storage: featInstances itself asks which invocations are held. */
export function featOptionGrants(character: FeatHolder): FeatOptionGrant[] {
	const feats = [
		...(character.featAsiChoices ?? []).flatMap((choice) => (choice.kind === 'feat' ? [choice] : [])),
		...(character.grantedFeats ?? []).filter((feat) => feat.origin === 'manual'),
		...itemFeatGrants(character.inventory).map(({ feat }) => feat),
	]
	return feats.flatMap((feat) => {
		const choice = featOptionChoice(feat)
		return choice ? (feat.options ?? []).slice(0, choice.count).map((option) => ({ ...option, featName: feat.name, featureType: choice.featureType })) : []
	})
}

/** Every invocation held without a Warlock pick: from an item (D218) or from Eldritch Adept, named by what grants it. */
export function grantedInvocations(character: FeatHolder): (ItemInvocationGrant & { fromFeat?: true })[] {
	return [
		...itemInvocationGrants(character.inventory),
		...featOptionGrants(character).flatMap(({ name, source, featName, featureType }) => (featureType === 'EI' ? [{ name, source, itemName: featName, fromFeat: true as const }] : [])),
	]
}
