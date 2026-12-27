import { plainText, type ResourceFeature } from './resources'

export interface PoolRefresh {
	/** The resource that pays, under its resolved name. */
	pool: string
	cost: number
	/** What the button says it takes. */
	price: string
}

/** Not a resource of its own: the count is `play.soulTrinkets` (D516). */
export const SOUL_TRINKET_POOL = 'Soul trinket'

interface PoolRefreshRow extends PoolRefresh {
	/** The held text must say this (D21). */
	sentence: RegExp
}

const restoredFor = (price: string) => new RegExp(`\\bunless you (?:expend|spend) ${price} \\(no action required\\) to restore your use of it\\b`, 'i')
const RAGE: PoolRefreshRow = { pool: 'Rage', cost: 1, price: '1 Rage', sentence: restoredFor('a use of your Rage') }
const PSIONIC_DIE: PoolRefreshRow = { pool: 'Psionic Energy Die', cost: 1, price: '1 Psionic Energy Die', sentence: restoredFor('a Psionic Energy Die') }
const sorceryPoints = (cost: number): PoolRefreshRow => ({ pool: 'Sorcery Point', cost, price: `${cost} Sorcery Points`, sentence: restoredFor(`${cost} Sorcery Points`) })

/**
 * D515: uses another pool buys back, keyed by the feature. The price is the text's: `consumes` of Crown of Spellfire says 7, its rule 5.
 * The row of such a feature carries its own use, not the pool its `consumes` names, because the first use is free.
 */
export const POOL_REFRESHES: Record<string, PoolRefreshRow> = {
	'Beguiling Magic': { pool: 'Bardic Inspiration', cost: 1, price: '1 Bardic Inspiration', sentence: /\brestore your use of it by expending one use of your Bardic Inspiration\b/i },
	'Intimidating Presence': RAGE,
	'Zealous Presence': RAGE,
	'Know Your Enemy': { pool: 'Superiority Die', cost: 1, price: '1 Superiority Die', sentence: /\brestore a use of the feature by expending one Superiority Die\b/i },
	'Telekinetic Movement': PSIONIC_DIE,
	'Psi-Powered Leap': PSIONIC_DIE,
	'Bulwark of Force': PSIONIC_DIE,
	'Telekinetic Master': PSIONIC_DIE,
	'Psychic Veil': PSIONIC_DIE,
	'Rend Mind': { pool: 'Psionic Energy Die', cost: 3, price: '3 Psionic Energy Dice', sentence: restoredFor('three Psionic Energy Dice') },
	'Dragon Wings': sorceryPoints(3),
	'Trance of Order': sorceryPoints(5),
	'Warping Implosion': sorceryPoints(5),
	'Crown of Spellfire': sorceryPoints(5),
	'Umbral Form': sorceryPoints(6),
	'Clockwork Cavalcade': sorceryPoints(7),
	'Ghost Walk': { pool: SOUL_TRINKET_POOL, cost: 1, price: '1 soul trinket', sentence: /\bunless you destroy one of your soul trinkets\b[^.]*\bto restore your use of it\b/i },
}

export interface HeldPoolRefresh extends PoolRefresh {
	/** The class whose share of a split pool pays (D336). */
	className: string | null
}

/** The held features whose use another pool buys back, by feature name. */
export function poolRefreshes(features: readonly ResourceFeature[]): Map<string, HeldPoolRefresh> {
	return new Map(
		Object.entries(POOL_REFRESHES).flatMap(([name, { sentence, ...refresh }]) => {
			const feature = features.find((held) => held.name === name && sentence.test(plainText(held.entries).join(' ')))
			return feature ? [[name, { ...refresh, className: feature.className ?? null }] as const] : []
		}),
	)
}
