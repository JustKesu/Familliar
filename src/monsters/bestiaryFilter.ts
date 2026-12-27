import { compareText } from '../text/compareText'
import { monsterTypes, type Monster } from './monsterData'
import { matchesSearch } from '../text/searchText'

export interface BestiaryFilter {
	query: string
	/** crNumber bounds, inclusive; null = no bound. */
	crMin: number | null
	crMax: number | null
	type: string
	environment: string
	source: string
	/** D446: the personal library instead of the bestiary. */
	mine: boolean
}

export const EMPTY_FILTER: BestiaryFilter = { query: '', crMin: null, crMax: null, type: '', environment: '', source: '', mine: false }

/** A monster whose environment list says "any" lives in every environment. */
export function livesIn(monster: Pick<Monster, 'environment'>, environment: string): boolean {
	return monster.environment?.some((env) => env === environment || env === 'any') ?? false
}

export function matchesFilter(monster: Monster, filter: BestiaryFilter): boolean {
	if (!matchesSearch(monster.name, filter.query)) return false
	if (filter.crMin !== null && monster.crNumber < filter.crMin) return false
	if (filter.crMax !== null && monster.crNumber > filter.crMax) return false
	if (filter.type !== '' && !monsterTypes(monster).includes(filter.type)) return false
	if (filter.environment !== '' && !livesIn(monster, filter.environment)) return false
	if (filter.source !== '' && monster.source !== filter.source) return false
	return true
}

export function filterMonsters(monsters: Monster[], filter: BestiaryFilter): Monster[] {
	return monsters.filter((monster) => matchesFilter(monster, filter)).sort((a, b) => compareText(a.name, b.name) || compareText(a.source, b.source))
}

export interface LibraryRow<E> {
	entry: E
	/** undefined = the base monster is no longer in the bestiary. */
	monster: Monster | undefined
}

/** Library rows sorted by their given name; a row without a stat block only answers the name search. */
export function filterLibrary<E extends { name: string }>(rows: LibraryRow<E>[], filter: BestiaryFilter): LibraryRow<E>[] {
	return rows
		.filter((row) => (row.monster ? matchesFilter(row.monster, filter) : matchesSearch(row.entry.name, filter.query)))
		.sort((a, b) => compareText(a.entry.name, b.entry.name))
}

export interface FilterOptions {
	cr: { value: number; label: string }[]
	types: string[]
	environments: string[]
	sources: string[]
}

export function filterOptions(monsters: Monster[]): FilterOptions {
	const cr = new Map<number, string>()
	const types = new Set<string>()
	const environments = new Set<string>()
	const sources = new Set<string>()
	for (const monster of monsters) {
		cr.set(monster.crNumber, monster.cr)
		for (const type of monsterTypes(monster)) types.add(type)
		for (const environment of monster.environment ?? []) if (environment !== 'any') environments.add(environment)
		sources.add(monster.source)
	}
	return {
		cr: [...cr.entries()].sort((a, b) => a[0] - b[0]).map(([value, label]) => ({ value, label })),
		types: [...types].sort(),
		environments: [...environments].sort(),
		sources: [...sources].sort(),
	}
}
