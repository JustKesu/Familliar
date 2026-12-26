import type { ReactNode } from 'react'
import type { SavingThrowValue } from '../calculation/savingThrows'
import type { Calculated } from '../calculation/types'
import { RollButton } from '../dice/RollButton'
import type { RollReport } from '../dice/RollHistory'
import { formatModifier } from './calculatedValue'
import { UnresolvedValue } from './ValueBreakdown'

/** XPHB Concentration: "The DC equals 10 or half the damage taken (round down), whichever number is higher, up to a maximum DC of 30." */
export function concentrationDc(damage: number): number {
	return Math.min(30, Math.max(10, Math.floor(damage / 2)))
}

/** D487: shown after Damage while concentrating. The roll and the end of the spell stay with the player. */
export function ConcentrationReminder({
	spell,
	damage,
	save,
	advantages,
	onRoll,
	onDrop,
	onDismiss,
}: {
	spell: string
	damage: number
	save: Calculated<SavingThrowValue>
	advantages: readonly string[]
	onRoll: (report: RollReport) => void
	onDrop?: () => void
	onDismiss: () => void
}): ReactNode {
	return (
		<div className="sheet__inventory-notice sheet__concentration-reminder" role="status" aria-label="Concentration save">
			<p>
				<strong>DC {concentrationDc(damage)} Constitution save</strong> to keep Concentration on {spell} ({damage} damage taken).
			</p>
			{advantages.map((line) => (
				<p key={line}>{line}</p>
			))}
			<div className="sheet__concentration-reminder-actions">
				{save.status === 'known' ? (
					<RollButton modifier={save.value.modifier} label="Concentration saving throw" onRoll={onRoll}>
						Roll {formatModifier(save.value.modifier)}
					</RollButton>
				) : (
					<UnresolvedValue reason={save.reason} />
				)}
				{onDrop && (
					<button type="button" onClick={onDrop}>
						Failed, end {spell}
					</button>
				)}
				<button type="button" onClick={onDismiss}>
					Dismiss
				</button>
			</div>
		</div>
	)
}
