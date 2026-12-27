import { loadDataFile } from '../dataLoader/dataLoader'
import { evaluateOptionalFeaturePrerequisites, featOptions, type OptionalFeatureOption } from '../optionalFeatures/optionalFeatureData'
import { loadClassSpellList } from '../spells/classSpellListData'
import { damagingAttackCantripsAmong, damagingCantripsAmong, loadSpellDetails } from '../spells/spellDetailData'
import type { Character } from '../storage/character'
import type { FeatOptionChoice } from './featOptionChoices'
import { heldInvocations } from './featInstances'

export interface FeatOptionCandidate {
	option: OptionalFeatureOption
	/** Why the character cannot take it, or null. */
	reason: string | null
}

/**
 * What the feat's select offers. Eldritch Adept: "If the invocation has a prerequisite of any kind, you can choose that
 * invocation only if you're a warlock who meets the prerequisite."
 */
export async function loadFeatOptionPool(choice: FeatOptionChoice, character: Character | undefined, knownSpells: readonly { name: string; source: string }[]): Promise<FeatOptionCandidate[]> {
	const options = featOptions(await loadDataFile('data/optional-features.json'), await loadDataFile('data/feats.json'), choice.featureType)
	if (choice.featureType !== 'EI') return options.map((option) => ({ option, reason: null }))
	const warlock = character?.classes.find((cls) => cls.className === 'Warlock')
	if (!character || !warlock) return options.map((option) => ({ option, reason: option.prerequisite?.length ? 'only for a Warlock' : null }))

	const [details, warlockList] = await Promise.all([loadSpellDetails(), loadClassSpellList(warlock.className, warlock.classSource)])
	const onList = knownSpells.filter((spell) => warlockList.some((entry) => entry.name === spell.name)).map(({ name, source }) => ({ name, source }))
	const ctx = {
		classLevels: character.classes.map((cls) => ({ className: cls.className, level: cls.level, subclassName: cls.subclass })),
		knownSpellNames: knownSpells.map((spell) => spell.name),
		chosenOptions: heldInvocations(character).map((option) => ({ name: option.name, source: option.source ?? 'XPHB' })),
		availableOptions: options.map(({ name, source }) => ({ name, source })),
		hasFightingStyleFeature: false,
		damagingCantripsByClass: { Warlock: damagingCantripsAmong(details, onList) },
		damagingAttackCantripsByClass: { Warlock: damagingAttackCantripsAmong(details, onList) },
	}
	return options.map((option) => {
		const { eligible, reasons } = evaluateOptionalFeaturePrerequisites(option, ctx)
		return { option, reason: eligible ? null : reasons.join(' ') }
	})
}
