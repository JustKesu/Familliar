import { useState, type ReactNode } from 'react'
import { rollDice } from '../dice/roll'
import type { RollReport } from '../dice/RollHistory'
import type { CharacterPortentDie } from '../storage/character'
import { isPortentValue, PORTENT, type PortentDice } from './portent'

function PortentDieField({ index, die, onChange }: { index: number; die: CharacterPortentDie | null; onChange?: (die: CharacterPortentDie | null) => void }): ReactNode {
	/* Text that is not a d20 result ("0", "21") stays unsaved UI state and gives way to the stored roll on blur (D116). */
	const [draft, setDraft] = useState<string | null>(null)
	const used = die?.used === true
	function edit(text: string): void {
		setDraft(text)
		const value = Number(text)
		if (text.trim() === '') onChange?.(null)
		else if (isPortentValue(value)) onChange?.({ ...die, value })
	}
	return (
		<span className={used ? 'sheet__portent-die sheet__portent-die--used' : 'sheet__portent-die'}>
			<input
				type="number"
				inputMode="numeric"
				min={1}
				max={20}
				step={1}
				placeholder="–"
				value={draft ?? die?.value ?? ''}
				disabled={!onChange}
				onChange={(event) => edit(event.target.value)}
				onBlur={() => setDraft(null)}
				aria-label={`${PORTENT} roll ${index + 1}`}
			/>
			<button
				type="button"
				className={used ? 'sheet__use-box sheet__use-box--used' : 'sheet__use-box'}
				aria-label={used ? `Undo use of ${PORTENT} roll ${index + 1}` : `Use ${PORTENT} roll ${index + 1}`}
				aria-pressed={used}
				disabled={!onChange || !die}
				onClick={() => die && onChange?.({ value: die.value, ...(used ? {} : { used: true }) })}
			/>
		</span>
	)
}

/** D459: the foretelling rolls of Portent — typed or rolled here, ticked off one by one, cleared by a Long Rest. */
export function PortentRolls({ count, dice, onChange, onRoll }: { count: number; dice: PortentDice | undefined; onChange?: (dice: (CharacterPortentDie | null)[]) => void; onRoll: (report: RollReport) => void }): ReactNode {
	const places = Array.from({ length: count }, (_, index) => dice?.[index] ?? null)
	const empty = places.filter((die) => die === null).length
	function rollEmpty(): void {
		const rolled = rollDice(empty, 20, 0).dice
		onRoll({ label: PORTENT, text: rolled.join(', ') })
		onChange?.(places.map((die) => die ?? { value: rolled.shift()! }))
	}
	return (
		<span className="sheet__use-boxes sheet__portent" role="group" aria-label={`${PORTENT} rolls`}>
			{places.map((die, index) => (
				<PortentDieField key={index} index={index} die={die} onChange={onChange ? (next) => onChange(places.map((place, at) => (at === index ? next : place))) : undefined} />
			))}
			{empty > 0 && onChange && (
				<button type="button" className="sheet__portent-roll" aria-label={`Roll ${PORTENT}`} onClick={rollEmpty}>
					Roll
				</button>
			)}
			<span className="sheet__use-recharge">/ Long Rest</span>
		</span>
	)
}
