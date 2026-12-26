import type { SpellDetail, SpellDuration } from './spellDetailData'

/*
 * D488 hand table: what a higher slot changes besides tagged dice. The data has
 * it only in the prose of entriesHigherLevel; spellAtSlot.test.ts fails when a
 * spell with such prose is missing here.
 */
const lasting = (amount: number, type: string, concentration = false): SpellDuration[] => [{ type: 'timed', duration: { type, amount }, ...(concentration ? { concentration } : {}) }]
const UNTIL_DISPELLED: SpellDuration[] = [{ type: 'permanent', ends: ['dispel'] }]

/** The duration at a slot level, or null where the slot does not change it. */
const DURATION_AT_SLOT: Record<string, (slot: number) => SpellDuration[] | null> = {
	'Animal Messenger': (slot) => lasting(24 + 48 * (slot - 2), 'hour'),
	'Bestow Curse': (slot) => (slot >= 9 ? UNTIL_DISPELLED : slot >= 7 ? lasting(24, 'hour') : slot >= 5 ? lasting(8, 'hour') : slot === 4 ? lasting(10, 'minute', true) : null),
	'Dominate Beast': (slot) => (slot >= 7 ? lasting(8, 'hour', true) : slot === 6 ? lasting(1, 'hour', true) : slot === 5 ? lasting(10, 'minute', true) : null),
	'Dominate Monster': (slot) => (slot >= 9 ? lasting(8, 'hour', true) : null),
	'Dominate Person': (slot) => (slot >= 8 ? lasting(8, 'hour', true) : slot === 7 ? lasting(1, 'hour', true) : slot === 6 ? lasting(10, 'minute', true) : null),
	// At level 9 only the spells its text names end it, so "Until dispelled" would be wrong.
	Geas: (slot) => (slot >= 9 ? [{ type: 'special' }] : slot >= 7 ? lasting(365, 'day') : null),
	Hex: (slot) => (slot >= 5 ? lasting(24, 'hour', true) : slot >= 3 ? lasting(8, 'hour', true) : slot === 2 ? lasting(4, 'hour', true) : null),
	"Hunter's Mark": (slot) => (slot >= 5 ? lasting(24, 'hour', true) : slot >= 3 ? lasting(8, 'hour', true) : null),
	'Magic Circle': (slot) => lasting(1 + (slot - 3), 'hour'),
	'Major Image': (slot) => (slot >= 4 ? UNTIL_DISPELLED : null),
	'Mass Suggestion': (slot) => (slot >= 9 ? lasting(366, 'day') : slot === 8 ? lasting(30, 'day') : slot === 7 ? lasting(10, 'day') : null),
	'Planar Binding': (slot) => (slot >= 9 ? lasting(366, 'day') : slot === 8 ? lasting(180, 'day') : slot === 7 ? lasting(30, 'day') : slot === 6 ? lasting(10, 'day') : null),
}

/** SCC Vortex Warp: 30 feet more per slot level above 2. */
const RANGE_AT_SLOT: Record<string, (slot: number) => number> = { 'Vortex Warp': (slot) => 90 + 30 * (slot - 2) }

/** Damage that a higher slot replaces instead of raising by a tagged increment. */
const DICE_AT_SLOT: Record<string, (slot: number) => string> = {
	'Shadow Blade': (slot) => (slot >= 7 ? '5d8' : slot >= 5 ? '4d8' : slot >= 3 ? '3d8' : '2d8'),
	'Elemental Weapon': (slot) => (slot >= 7 ? '3d4' : slot >= 5 ? '2d4' : '1d4'),
}

/** Separate hits of one casting; the dice shown are for ONE of them. */
const HITS_AT_SLOT: Record<string, { word: string; count: (slot: number) => number }> = {
	'Magic Missile': { word: 'darts', count: (slot) => 2 + slot },
	'Scorching Ray': { word: 'rays', count: (slot) => 1 + slot },
	'Spellfire Flare': { word: 'blasts', count: (slot) => slot },
}

export const CHANGED_BY_SLOT: readonly string[] = [...Object.keys(DURATION_AT_SLOT), ...Object.keys(RANGE_AT_SLOT), ...Object.keys(DICE_AT_SLOT), ...Object.keys(HITS_AT_SLOT)]

/** The spell as cast with a slot of `slotLevel`: its duration, Concentration and range. The same object when the slot changes none of them. */
export function detailAtSlot(detail: SpellDetail, slotLevel: number): SpellDetail {
	if (slotLevel <= detail.level) return detail
	const duration = DURATION_AT_SLOT[detail.name]?.(slotLevel)
	if (duration) return { ...detail, duration, concentration: duration.some((part) => part.concentration === true) }
	const feet = RANGE_AT_SLOT[detail.name]?.(slotLevel)
	return feet === undefined ? detail : { ...detail, range: { type: 'point', distance: { type: 'feet', amount: feet } } }
}

export function diceAtSlot(detail: Pick<SpellDetail, 'name'>, slotLevel: number): string | null {
	return DICE_AT_SLOT[detail.name]?.(slotLevel) ?? null
}

/** "4 darts", or null for a spell that hits once. */
export function hitsAtSlot(detail: Pick<SpellDetail, 'name'>, slotLevel: number): string | null {
	const hits = HITS_AT_SLOT[detail.name]
	const count = hits?.count(slotLevel) ?? 1
	return hits && count > 1 ? `${count} ${hits.word}` : null
}

/** RHW Second Skin: "When you cast Alter Self without a spell slot using this feature, it doesn't require Concentration." */
export function detailOfFreeCast(detail: SpellDetail, sourceName: string): SpellDetail {
	if (sourceName !== 'Second Skin' || detail.name !== 'Alter Self') return detail
	return { ...detail, concentration: false, duration: detail.duration.map((part) => ({ ...part, concentration: false })) }
}
