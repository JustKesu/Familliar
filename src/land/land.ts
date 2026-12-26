import type { CharacterClass, CircleLand } from '../storage/character'

export const LAND_SUBCLASS = 'Circle of the Land'

export const LAND_NOT_CHOSEN = 'Choose your land to get Circle Spells'

export const LAND_NOT_CHOSEN_RESISTANCE = 'choose your land on the Spells tab to get its resistance'

export function isLandClass(cls: { className: string; classSource: string; subclass: string | null }): boolean {
	return cls.className === 'Druid' && cls.classSource === 'XPHB' && cls.subclass === LAND_SUBCLASS
}

export function hasLand(classes: readonly CharacterClass[]): boolean {
	return classes.some(isLandClass)
}

/** D455: the additionalSpells entry the Circle Spells read — the chosen land for Circle of the Land, nothing otherwise. */
export function landEntryFor(cls: { className: string; classSource: string; subclass: string | null }, land: CircleLand | undefined | null): CircleLand | null {
	return isLandClass(cls) ? (land ?? null) : null
}
