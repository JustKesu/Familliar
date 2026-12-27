import { ABILITIES, type Ability } from '../abilities/abilityScores'
import { ABILITY_ABBREVIATIONS } from '../calculation/abilityAbbreviations'
import { firstClass } from '../calculation/characterLevel'
import type { Character } from '../storage/character'
import { featSpellcastingAbilityOptions, type FeatEntry } from './featAsiData'
import type { FeatInstance, FeatRef } from './featInstances'

/** D501: what narrows a feat's ability choice in its `entry` text only, not in its `from` list. */
export interface FeatAbilityLimits {
	/** Resilient: "one ability in which you lack saving throw proficiency". */
	classSaves: readonly Ability[]
	/** Potent Dragonmark: "the spellcasting ability score used by your Dragonmark feat"; null while no held mark has one. */
	markAbility: Ability | null
}

export const NO_ABILITY_LIMITS: FeatAbilityLimits = { classSaves: [], markAbility: null }

/** D321: only the first class gives saving throw proficiencies. */
function classSavesOf(character: Pick<Character, 'classes' | 'levelOrder'>, rawClasses: unknown): Ability[] {
	const start = firstClass(character)
	if (!start || !Array.isArray(rawClasses)) return []
	const entry = (rawClasses as { entryType?: unknown; name?: unknown; source?: unknown; proficiency?: unknown }[]).find(
		(candidate) => candidate.entryType === 'class' && candidate.name === start.className && candidate.source === start.classSource,
	)
	const saves: unknown[] = Array.isArray(entry?.proficiency) ? entry.proficiency : []
	return ABILITIES.filter((ability) => saves.includes(ABILITY_ABBREVIATIONS[ability]))
}

export function featAbilityLimits(character: Pick<Character, 'classes' | 'levelOrder'>, rawClasses: unknown, feats: readonly FeatEntry[], instances: readonly FeatInstance[]): FeatAbilityLimits {
	const mark = instances.flatMap((instance) => {
		const entry = feats.find((feat) => feat.name === instance.name && feat.source === instance.source)
		return entry?.category === 'D' ? [{ instance, entry }] : []
	})[0]
	// Aberrant Dragonmark names Constitution outright; the other marks let the player choose.
	const markAbility = !mark ? null : featSpellcastingAbilityOptions(mark.entry) ? (mark.instance.chosenAbility ?? null) : fixedSpellAbility(mark.entry)
	return { classSaves: classSavesOf(character, rawClasses), markAbility }
}

function fixedSpellAbility(feat: FeatEntry): Ability | null {
	const [first] = Array.isArray(feat.additionalSpells) ? (feat.additionalSpells as { ability?: unknown }[]) : []
	return ABILITIES.find((ability) => ABILITY_ABBREVIATIONS[ability] === first?.ability) ?? null
}

/** Why the feat may not raise `ability`, for the option's text, or null. */
export function featAbilityBlocked(feat: FeatRef, ability: Ability, limits: FeatAbilityLimits): string | null {
	if (feat.name === 'Resilient' && limits.classSaves.includes(ability)) return 'already proficient in this save'
	if (feat.name === 'Potent Dragonmark' && limits.markAbility !== null && limits.markAbility !== ability) return 'not your Dragonmark’s ability'
	return null
}
