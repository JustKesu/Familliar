import { useMemo, useRef } from 'react'
import type { Character } from '../storage/character'

/** D514: what changes during play and no per-character load reads. A field a load starts to read must leave this list. */
function buildKeyOf(character: Character): string {
	const { currentHp: _hp, currencyCopper: _copper, appearance: _appearance, backstory: _backstory, notes: _notes, portrait: _portrait, play, ...build } = character
	const { temporaryHitPoints: _temp, deathSaves: _saves, resourceUses: _uses, spentSpellSlots: _slots, spentHitDice: _dice, concentratingOn: _spell, heroicInspiration: _inspiration, conditions: _conditions, exhaustion: _exhaustion, portentDice: _portent, soulTrinkets: _trinkets, ...choices } = play ?? {}
	return JSON.stringify([build, choices])
}

/** The character for the sheet's loads: every write yields a new `character`, but this one stays the same object while only play fields change. */
export function useCharacterBuild(character: Character): Character {
	const key = useMemo(() => buildKeyOf(character), [character])
	const kept = useRef({ key, character })
	if (kept.current.key !== key) kept.current = { key, character }
	return kept.current.character
}

export type SheetLoad = <T>(promise: Promise<T>, onLoaded: (value: T) => void, onFailed: (error: unknown) => void) => () => void

/**
 * D514: loads started together set their state together. Each on its own redrew the whole sheet, over ten times per click.
 * The last one to settle writes for all; when some still wait for the network, the finished ones do not wait for them.
 */
export function useSheetLoads(): SheetLoad {
	const batch = useRef({ waiting: 0, commits: [] as (() => void)[], timer: undefined as ReturnType<typeof setTimeout> | undefined })

	function flush(): void {
		clearTimeout(batch.current.timer)
		batch.current.timer = undefined
		for (const commit of batch.current.commits.splice(0)) commit()
	}

	return (promise, onLoaded, onFailed) => {
		let cancelled = false
		let settled = false
		batch.current.waiting++
		function settle(commit: () => void): void {
			if (cancelled) return
			settled = true
			batch.current.waiting--
			batch.current.commits.push(() => {
				if (!cancelled) commit()
			})
			if (batch.current.waiting === 0) flush()
			else batch.current.timer ??= setTimeout(flush, 0)
		}
		promise.then(
			(value) => settle(() => onLoaded(value)),
			(error: unknown) => settle(() => onFailed(error)),
		)
		return () => {
			cancelled = true
			if (!settled) batch.current.waiting--
		}
	}
}
