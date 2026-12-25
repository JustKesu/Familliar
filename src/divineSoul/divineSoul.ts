import type { CharacterClass, DivineSoulAffinity } from '../storage/character'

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

/** D459: the additionalSpells entry Divine Magic reads — the chosen affinity for Divine Soul, nothing otherwise. */
export function affinityEntryFor(
	cls: { className: string; classSource: string; subclass: string | null },
	affinity: DivineSoulAffinity | undefined | null,
): DivineSoulAffinity | null {
	return isDivineSoulClass(cls) ? (affinity ?? null) : null
}
