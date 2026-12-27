import { hasSubclass } from '../calculation/featureGrants'
import type { Character } from '../storage/character'
import type { ItemRef } from './inventoryData'

const NOTE = 'Nimble Lancer: 1d12 also on the hit right after Launch. While mounted the lance deals 1d10 instead'

/** Steel Hawk 3, Nimble Lancer: "Lances have the versatile property for you while you're not mounted, dealing 1d8 piercing damage … with one hand and 1d12 … with two." Hands, grip and attacks all read the ref, so the change is made there. */
export function itemRefsFor(character: Pick<Character, 'classes'>, refs: ItemRef[]): ItemRef[] {
	if (!hasSubclass(character, 'Fighter', 'Steel Hawk', 3)) return refs
	return refs.map((ref) =>
		ref.name === 'Lance' && ref.source === 'XPHB'
			? { ...ref, dmg1: '1d8', dmg2: '1d12', propertyFull: [...(ref.propertyFull ?? []).filter((property) => property !== 'Two-Handed'), 'Versatile'], attackNote: NOTE }
			: ref,
	)
}
