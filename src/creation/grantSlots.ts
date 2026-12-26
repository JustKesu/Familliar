import type { ClassLevelChoice } from '../classes/ClassPicker'
import type { LeveledChoice } from '../storage/character'
import { loadExpertiseEligibility } from '../expertise/expertiseData'
import { loadMasteryCountFor } from '../masteries/masteryData'
import { loadClassOptionalFeatureGroups, loadOptionalFeatureChoicesFor } from '../optionalFeatures/optionalFeatureData'
import { grantSlots } from './heldClassPicks'

/** D461: the character level each pick slot of one class came at, ascending, one entry per pick. */
export interface ClassGrantSlots {
	expertise: number[]
	masteries: number[]
	/** Keyed by featureType, the class's own progressions and its subclass's one. */
	options: Record<string, number[]>
}

type ClassRef = Pick<ClassLevelChoice, 'className' | 'classSource'>

export async function loadClassGrantSlots(cls: ClassLevelChoice, subclass: { name: string; source: string; featureType: string | null } | null, levelOrder: readonly ClassRef[]): Promise<ClassGrantSlots> {
	const { className, classSource } = cls
	const levels = Array.from({ length: cls.level }, (_, index) => index + 1)
	const [expertise, masteries, groups, subclassOptions] = await Promise.all([
		Promise.all(levels.map((level) => loadExpertiseEligibility(className, classSource, level))),
		Promise.all(levels.map((level) => loadMasteryCountFor(className, classSource, level))),
		Promise.all(levels.map((level) => loadClassOptionalFeatureGroups(className, classSource, level))),
		subclass?.featureType ? Promise.all(levels.map((level) => loadOptionalFeatureChoicesFor(className, classSource, subclass.name, subclass.source, level))) : [],
	])
	const slotsOf = (countsByLevel: (number | null)[]): number[] => grantSlots({ className, classSource, countsByLevel, allowed: null }, levelOrder)
	const featureTypes = [...new Set(groups.flat().map((group) => group.featureType))]
	return {
		expertise: slotsOf(expertise.map((entry) => entry?.count ?? null)),
		masteries: slotsOf(masteries),
		options: {
			...Object.fromEntries(featureTypes.map((type) => [type, slotsOf(groups.map((atLevel) => atLevel.find((group) => group.featureType === type)?.count ?? null))])),
			...(subclass?.featureType ? { [subclass.featureType]: slotsOf(subclassOptions.map((entry) => entry?.count ?? null)) } : {}),
		},
	}
}

/**
 * D461: picks of a class or subclass first taken in an Edit, stamped as if they had been made on the way up: the k-th pick
 * gets the level of the k-th slot. A slot the creation run covered stays unstamped, like every creation pick (D97).
 */
export function stampFromSlots<T extends Omit<LeveledChoice, 'level'> & { level?: number }>(picks: readonly T[], slots: readonly number[] | undefined, createdAtLevel: number | undefined): T[] {
	return picks.map((pick, index) => {
		const { level: _old, ...unstamped } = pick
		const at = slots?.[index]
		return (at === undefined || createdAtLevel === undefined || at <= createdAtLevel ? unstamped : { ...unstamped, level: at }) as T
	})
}
