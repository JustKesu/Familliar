import type { CharacterClass, CharacterDivineSoulSpell, DivineSoulAffinity } from '../storage/character'

export const DIVINE_SOUL_SUBCLASS = 'Divine Soul'

export const AFFINITY_NOT_CHOSEN = 'Divine Soul affinity not chosen yet — choose it in Edit Character.'

/** XGE Divine Magic: the spell each affinity grants, for the picker's labels; divineSoul.test.ts checks it against the data. */
export const AFFINITY_SPELLS: Record<DivineSoulAffinity, string> = {
	Good: 'Cure Wounds',
	Evil: 'Inflict Wounds',
	Law: 'Bless',
	Chaos: 'Bane',
	Neutrality: 'Protection from Evil and Good',
}

export function isDivineSoulClass(cls: { className: string; classSource: string; subclass: string | null }): boolean {
	return cls.className === 'Sorcerer' && cls.classSource === 'XPHB' && cls.subclass === DIVINE_SOUL_SUBCLASS
}

export function hasDivineSoul(classes: readonly CharacterClass[]): boolean {
	return classes.some(isDivineSoulClass)
}

/** D460: the additionalSpells entry Divine Magic reads — the chosen affinity for Divine Soul, nothing otherwise. */
export function affinityEntryFor(
	cls: { className: string; classSource: string; subclass: string | null },
	affinity: DivineSoulAffinity | undefined | null,
): DivineSoulAffinity | null {
	return isDivineSoulClass(cls) ? (affinity ?? null) : null
}

/** D465: the affinity spell arrives with the subclass at 3 and a swap needs a later Sorcerer level. */
export const AFFINITY_SWAP_LEVEL = 4

/** D465: the swapped spell while `cls` still holds the level it was swapped at, else null (the affinity's own spell counts). */
export function affinitySwapFor(
	cls: { className: string; classSource: string; subclass: string | null; level: number },
	affinity: DivineSoulAffinity | undefined | null,
	swap: CharacterDivineSoulSpell | undefined | null,
): CharacterDivineSoulSpell | null {
	if (!swap || !affinity || !isDivineSoulClass(cls) || cls.level < AFFINITY_SWAP_LEVEL || swap.grantedAtLevel > cls.level) return null
	return swap
}

/** D465: what a save may keep of the swap. */
export function storedAffinitySwap(
	classes: readonly CharacterClass[],
	affinity: DivineSoulAffinity | undefined | null,
	swap: CharacterDivineSoulSpell | undefined | null,
): CharacterDivineSoulSpell | undefined {
	const cls = classes.find(isDivineSoulClass)
	return (cls && affinitySwapFor(cls, affinity, swap)) ?? undefined
}
