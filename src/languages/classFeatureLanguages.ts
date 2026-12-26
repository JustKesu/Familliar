import type { CharacterClass, CharacterLanguage, FeatureLanguageSource } from '../storage/character'

export interface ClassFeatureLanguageGrant {
	className: string
	/** Set for a subclass feature: held once the class is at `level` with this subclass. */
	subclass?: string
	featureName: string
	level: number
	fixed?: string
	/** D172: free picks, stored in Character.languages under `grantedBy`. */
	choice?: { count: number; grantedBy: FeatureLanguageSource; from?: readonly string[] }
}

// D171: XPHB class features that grant languages — prose only (DATA.md), hence a hand table. D176: Mastermind (XGE), D203: Banneret (FRHoF), keyed by name as in classToolChoices.ts.
export const CLASS_FEATURE_LANGUAGE_GRANTS: readonly ClassFeatureLanguageGrant[] = [
	{ className: 'Druid', featureName: 'Druidic', level: 1, fixed: 'Druidic' },
	{ className: 'Bard', subclass: 'College of the Moon', featureName: 'Primal Lore', level: 3, fixed: 'Druidic' },
	{ className: 'Rogue', featureName: "Thieves' Cant", level: 1, fixed: "Thieves' Cant", choice: { count: 1, grantedBy: 'thievesCant' } },
	{ className: 'Ranger', featureName: 'Deft Explorer', level: 2, choice: { count: 2, grantedBy: 'deftExplorer' } },
	{ className: 'Rogue', subclass: 'Mastermind', featureName: 'Master of Intrigue', level: 3, choice: { count: 2, grantedBy: 'mastermind' } },
	// D203: the swap after a Long Rest is not modelled.
	{ className: 'Fighter', subclass: 'Banneret', featureName: 'Knightly Envoy', level: 3, choice: { count: 1, grantedBy: 'banneret' } },
	// D392: TGS2 homebrew subclass on the XPHB Barbarian.
	{ className: 'Barbarian', subclass: 'Path of the Infernal', featureName: 'Hellborn', level: 3, choice: { count: 1, grantedBy: 'hellborn', from: ['Abyssal', 'Infernal'] } },
]

/** D392: a `from` grant has a slot only for each of its languages not already `known`; both known means no slot. */
export function featureLanguageSlotCount(grant: ClassFeatureLanguageGrant, known: readonly string[]): number {
	if (!grant.choice) return 0
	const { count, from } = grant.choice
	if (!from) return count
	const knownLower = new Set(known.map((name) => name.toLowerCase()))
	return Math.min(count, from.filter((name) => !knownLower.has(name.toLowerCase())).length)
}

/** Names picked through feature grants other than `grantedBy`: known for the slot count of that grant. */
export function otherFeatureLanguageNames(languages: readonly CharacterLanguage[], grantedBy: string): string[] {
	return languages.filter((language) => language.grantedBy !== grantedBy).map((language) => language.name)
}

// D172: the picks come "from the language tables in chapter 2" — Standard AND Rare (DATA.md).
export const FEATURE_LANGUAGE_TYPES: readonly string[] = ['standard', 'rare']

// D173: secret class languages are never a free pick; an already stored one stays.
const SECRET_LANGUAGES: readonly string[] = ['Druidic', "Thieves' Cant"]

/** What a slot offers: not taken elsewhere, not secret; the slot's own current pick always stays. */
export function featureLanguageOptions<T extends { name: string }>(languages: readonly T[], taken: ReadonlySet<string>, current?: string): T[] {
	return languages.filter((language) => language.name === current || (!taken.has(language.name.toLowerCase()) && !SECRET_LANGUAGES.includes(language.name)))
}

/** The grants these classes hold at their current levels. */
export function classFeatureLanguageGrantsFor(classes: readonly Pick<CharacterClass, 'className' | 'classSource' | 'level' | 'subclass'>[]): ClassFeatureLanguageGrant[] {
	return CLASS_FEATURE_LANGUAGE_GRANTS.filter((grant) =>
		classes.some((cls) => cls.className === grant.className && cls.classSource === 'XPHB' && cls.level >= grant.level && (!grant.subclass || cls.subclass === grant.subclass)),
	)
}

/** Stored feature picks whose grant no longer applies (class changed or level lowered) are dropped. */
export function keepHeldFeatureLanguages(languages: readonly CharacterLanguage[], grants: readonly ClassFeatureLanguageGrant[]): CharacterLanguage[] {
	const held = new Set(grants.flatMap((grant) => (grant.choice ? [grant.choice.grantedBy] : [])))
	return languages.filter((language) => held.has(language.grantedBy as FeatureLanguageSource))
}
