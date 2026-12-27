import { hasSubclass } from '../calculation/featureGrants'
import type { Character } from '../storage/character'

const CONCENTRATION_TEXT = 'Advantage on Constitution saves to maintain Concentration'

// D373: a text line only, the save roll itself is left alone.
const INVOCATION_SOURCES = [{ name: 'Eldritch Mind', source: 'XPHB' }] as const
const FEAT_SOURCES: readonly { name: string; source: string; text?: string }[] = [
	{ name: 'War Caster', source: 'XPHB' },
	{ name: 'Durable', source: 'XPHB', text: 'Advantage on Death Saving Throws' },
	{ name: 'Touch of Death', source: 'RHW', text: 'Disadvantage on Death Saving Throws' },
]

/** Oath of the Spelldrinker 15. Which class a spell was cast from is not stored, so the save is still offered and the line says when to skip it. */
export function armoredFocusLines(character: Character): string[] {
	return hasSubclass(character, 'Paladin', 'Oath of the Spelldrinker', 15) ? ['No save is needed for a Paladin spell: taking damage cannot break your Concentration on it (Armored Focus)'] : []
}

/** "Advantage on Constitution saves to maintain Concentration (Eldritch Mind)" — one line per invocation or feat that grants it. */
export function concentrationSaveAdvantageLines(
	invocations: readonly { name: string; source?: string }[],
	feats: readonly { name: string; source: string }[],
): string[] {
	const hasInvocation = (entry: { name: string; source: string }) =>
		invocations.some((invocation) => invocation.name === entry.name && (invocation.source ?? 'XPHB') === entry.source)
	const hasFeat = (entry: { name: string; source: string }) => feats.some((feat) => feat.name === entry.name && feat.source === entry.source)
	return [
		...INVOCATION_SOURCES.filter(hasInvocation).map((entry) => `${CONCENTRATION_TEXT} (${entry.name})`),
		...FEAT_SOURCES.filter(hasFeat).map((entry) => `${entry.text ?? CONCENTRATION_TEXT} (${entry.name})`),
	]
}
