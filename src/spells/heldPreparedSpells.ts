import type { ClassSpellSlotsData } from '../calculation/spellSlots'
import { genieEntryFor } from '../genie/genie'
import { landEntryFor } from '../land/land'
import { affinityEntryFor, affinitySwapFor } from '../divineSoul/divineSoul'
import { loadSubclassSource } from '../sheet/sheetData'
import type { CharacterClass, CharacterDivineSoulSpell, CircleLand, DivineSoulAffinity, GenieKind } from '../storage/character'
import { preparedSubclassGrants } from './alsoCastableWithSlot'
import { loadClassAlwaysPreparedSpells, loadSubclassAlwaysPreparedSpells, spellIdentityKey, type AlwaysPreparedSpell } from './subclassPreparedSpells'

export interface ClassPreparedSpells {
	className: string
	spells: readonly { name: string; source: string }[]
}

/** D331: spell identity key to the name of the other class that already has it always prepared (the first one when several do). */
export function preparedByOtherClass(groups: readonly ClassPreparedSpells[], selfClassName: string): Map<string, string> {
	const result = new Map<string, string>()
	for (const group of groups) {
		if (group.className === selfClassName) continue
		for (const spell of group.spells) {
			const key = spellIdentityKey(spell.name, spell.source)
			if (!result.has(key)) result.set(key, group.className)
		}
	}
	return result
}

/**
 * A held class's class-record and subclass always-prepared spells; a failed load gives an empty list, the notice is only a hint.
 * D454: the same inputs as combinedSpells.ts (pact table, Genie entry), so expanded patron grants are found too.
 */
export async function loadHeldClassPrepared(
	classes: readonly CharacterClass[],
	spellSlotsClassData: readonly ClassSpellSlotsData[] | null,
	genieKind: GenieKind | null | undefined,
	circleLand?: CircleLand,
	divineSoulAffinity?: DivineSoulAffinity | null,
	divineSoulSpell?: CharacterDivineSoulSpell | null,
): Promise<ClassPreparedSpells[]> {
	return Promise.all(
		classes.map(async (held) => {
			const spells: AlwaysPreparedSpell[] = []
			try {
				spells.push(...(await loadClassAlwaysPreparedSpells(held.className, held.classSource, held.level)))
				const source = held.subclass ? await loadSubclassSource(held.className, held.classSource, held.subclass) : null
				if (held.subclass && source) {
					const pactSlotsByLevel = spellSlotsClassData?.find((d) => d.className === held.className && d.classSource === held.classSource)?.pactSlotsByLevel ?? undefined
					spells.push(...preparedSubclassGrants(await loadSubclassAlwaysPreparedSpells(held.subclass, source, held.className, held.classSource, held.level, pactSlotsByLevel, genieEntryFor(held, genieKind) ?? landEntryFor(held, circleLand) ?? affinityEntryFor(held, divineSoulAffinity), affinitySwapFor(held, divineSoulAffinity, divineSoulSpell)), held.subclass))
				}
			} catch {
				/* Best-effort: the row simply shows no notice. */
			}
			return { className: held.className, spells }
		}),
	)
}
