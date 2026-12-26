import type { Character } from '../storage/character'

/** Fields the wizard never edits, only carries over; everything else is the build it saves whole. */
const CARRIED = ['currentHp', 'maxHpOverride', 'play', 'familiar', 'inventory', 'currencyCopper', 'appearance', 'backstory', 'notes'] as const satisfies readonly (keyof Character)[]
const isCarried = (key: string): boolean => (CARRIED as readonly string[]).includes(key)

const partOf = (character: Character, carried: boolean): Partial<Character> => Object.fromEntries(Object.entries(character).filter(([key]) => isCarried(key) === carried))

/** D493: the build as text; two equal texts mean nobody changed it in between. */
export const buildText = (character: Character): string => JSON.stringify(partOf(character, false))

/** D493: the character the wizard opened, with hit points, inventory and notes as they are stored now. */
export const withCarriedFrom = (opened: Character, stored: Character): Character => ({ ...partOf(opened, false), ...partOf(stored, true) }) as Character
