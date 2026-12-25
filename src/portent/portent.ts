import type { CharacterClass, CharacterPortentDie } from '../storage/character'

type PortentClass = Pick<CharacterClass, 'className' | 'classSource' | 'subclass' | 'level'>
export type PortentDice = readonly (CharacterPortentDie | null)[]

export const PORTENT = 'Portent'

/** XPHB Portent (Diviner 3) rolls two d20s; Greater Portent (Diviner 14) three (D459). */
export function portentDieCount(classes: readonly PortentClass[]): number {
	const diviner = classes.find((c) => c.className === 'Wizard' && c.classSource === 'XPHB' && c.subclass === 'Diviner')
	if (!diviner || diviner.level < 3) return 0
	return diviner.level >= 14 ? 3 : 2
}

/** The dice the classes still have room for, without trailing empty places; undefined when none is left. */
export function portentDiceWithin(dice: PortentDice | undefined, classes: readonly PortentClass[]): (CharacterPortentDie | null)[] | undefined {
	const kept = (dice ?? []).slice(0, portentDieCount(classes)).map((die) => (die ? { value: die.value, ...(die.used ? { used: true as const } : {}) } : null))
	while (kept.length > 0 && kept[kept.length - 1] === null) kept.pop()
	return kept.length > 0 ? kept : undefined
}

export function isPortentValue(value: unknown): value is number {
	return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 20
}
