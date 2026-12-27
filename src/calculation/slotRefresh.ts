import { plainText, type ResourceFeature } from './resources'

export interface SlotRefresh {
	/** The lowest slot level the text accepts, or with `exact` the only one ("a level 5 spell slot"). */
	level: number
	exact?: true
	/** "expend a Pact Magic spell slot": an ordinary slot does not count. */
	pactOnly?: true
	/** Only "if you have no uses left" (Wild Resurgence). */
	onlyWhenEmpty?: true
	/** Which limit of a two-limit feature (TWO_LIMIT_FEATURES) it gives back. */
	limit?: string
}

interface SlotRefreshRow extends SlotRefresh {
	/** The held text must say this (D21). */
	sentence: RegExp
	/** The feature that says it, when that is not the one with the uses. */
	grantedBy?: string
}

const ANY_SLOT: SlotRefreshRow = { level: 1, sentence: /\bunless you expend a spell slot\b[^.]*\bagain\b/i }
const CREATE_WITH_SLOT: SlotRefreshRow = { level: 1, sentence: /\bfinish a Long Rest or expend a spell slot to create one\b/i }
const PACT_SLOT: SlotRefreshRow = { level: 1, pactOnly: true, sentence: /\bunless you expend a Pact Magic spell slot\b[^.]*\brestore your use of it\b/i }
const LEVEL_5_SLOT: SlotRefreshRow = { level: 5, exact: true, sentence: /\brestore your use of it by expending a level 5 spell slot\b/i }

/** D507: uses a spell slot buys back, keyed by the feature row that carries the uses. slotRefresh.test.ts finds a new one in the data. */
export const SLOT_REFRESHES: Record<string, SlotRefreshRow> = {
	'Bardic Inspiration': { level: 1, grantedBy: 'Font of Inspiration', sentence: /\bexpend a spell slot\b[^.]*\bregain one expended use of Bardic Inspiration\b/i },
	'Wild Shape': { level: 1, onlyWhenEmpty: true, grantedBy: 'Wild Resurgence', sentence: /\bno uses of Wild Shape left\b[^.]*\bby expending a spell slot\b/i },
	'Universal Speech': ANY_SLOT,
	'Manifest Mind': { ...ANY_SLOT, limit: 'conjure' },
	'Eyes of Night': ANY_SLOT,
	'Eldritch Cannon': CREATE_WITH_SLOT,
	'Reanimated Companion': CREATE_WITH_SLOT,
	'Performance of Creation': { level: 2, sentence: /\bunless you expend a spell slot of 2nd level or higher\b/i },
	'Illusory Self': { level: 2, sentence: /\brestore your use of it by expending a level 2\+ spell slot\b/i },
	'Moonlight Step': { level: 2, sentence: /\bregain uses by expending a level 2\+ spell slot for each use\b/i },
	'Animating Performance': { level: 3, sentence: /\bunless you expend a spell slot of 3rd level or higher\b/i },
	'Mantle of Majesty': { level: 3, sentence: /\brestore your use of it by expending a level 3\+ spell slot\b/i },
	'Frozen Haunt': { level: 4, sentence: /\bunless you expend a level 4\+ spell slot\b/i },
	'Ancient Might': { level: 4, sentence: /\bexpend a level 4\+ spell slot\b[^.]*\brestore your use of this feature\b/i },
	'Divine Foreknowledge': { level: 6, sentence: /\brestore your use of this feature by expending a level 6\+ spell slot\b/i },
	'Divine Reaper': { level: 6, sentence: /\bunless you expend a level 6\+ spell slot\b/i },
	'Mortal Bulwark': { level: 5, exact: true, sentence: /\bunless you expend a 5th-level spell slot\b/i },
	'Avenging Angel': LEVEL_5_SLOT,
	'Elder Champion': LEVEL_5_SLOT,
	'Holy Nimbus': LEVEL_5_SLOT,
	'Living Legend': LEVEL_5_SLOT,
	'Noble Scion': LEVEL_5_SLOT,
	'Beguiling Defenses': PACT_SLOT,
	'Clairvoyant Combatant': PACT_SLOT,
	'Hurl Through Hell': PACT_SLOT,
}

/** The held features whose uses a slot buys back, by feature name. */
export function slotRefreshes(features: readonly ResourceFeature[]): Map<string, SlotRefresh> {
	return new Map(
		Object.entries(SLOT_REFRESHES).filter(([name, { grantedBy = name, sentence }]) =>
			features.some((feature) => feature.name === grantedBy && sentence.test(plainText(feature.entries).join(' '))),
		),
	)
}

export interface SlotOffer {
	pool: 'ordinary' | 'pact'
	level: number
	/** Every slot of this pool that would do is spent. */
	empty: boolean
}

/** What can pay for it: the lowest ordinary slot left that the text accepts, and the Pact Magic slot. A pool that never has such a slot is left out. */
export function slotOffers(
	{ level, exact, pactOnly }: SlotRefresh,
	maxima: { ordinary: readonly number[]; pact: number; pactSlotLevel: number },
	spent: { ordinary?: Record<number, number>; pact?: number },
): SlotOffer[] {
	const accepts = (slotLevel: number) => (exact ? slotLevel === level : slotLevel >= level)
	const offers: SlotOffer[] = []
	const ordinary = pactOnly ? [] : maxima.ordinary.flatMap((count, index) => (count > 0 && accepts(index + 1) ? [{ level: index + 1, left: count - (spent.ordinary?.[index + 1] ?? 0) }] : []))
	if (ordinary.length > 0) {
		const available = ordinary.find((slot) => slot.left > 0)
		offers.push({ pool: 'ordinary', level: (available ?? ordinary[0]).level, empty: available === undefined })
	}
	if (maxima.pact > 0 && accepts(maxima.pactSlotLevel)) offers.push({ pool: 'pact', level: maxima.pactSlotLevel, empty: maxima.pact - (spent.pact ?? 0) <= 0 })
	return offers
}

const MAGICAL_CUNNING = /\bregain expended Pact Magic spell slots but no more than a number equal to half your maximum \(round up\)/i
const ELDRITCH_MASTER = /\bwhen you use your Magical Cunning feature, you regain all your expended Pact Magic spell slots\b/i

/** D508: how many Pact Magic slots Magical Cunning gives back now; 0 without the feature or with none spent. */
export function magicalCunningSlots(features: readonly ResourceFeature[], maximum: number, spent: number): number {
	const says = (name: string, sentence: RegExp) => features.some((feature) => feature.name === name && sentence.test(plainText(feature.entries).join(' ')))
	if (!says('Magical Cunning', MAGICAL_CUNNING)) return 0
	return Math.min(spent, says('Eldritch Master', ELDRITCH_MASTER) ? maximum : Math.ceil(maximum / 2))
}
