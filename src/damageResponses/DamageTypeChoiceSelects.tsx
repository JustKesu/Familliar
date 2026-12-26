import type { ReactNode } from 'react'
import { damageTypeOptionLabel, type DamageTypeChoice, type DamageTypeChoices } from './damageTypeChoices'

/** D473: one select per feature whose resisted damage type the player picks; saved at once, no rest check (as D455's land). */
export function DamageTypeChoiceSelects({
	offered,
	chosen,
	onChange,
}: {
	offered: readonly DamageTypeChoice[]
	chosen: DamageTypeChoices | undefined
	onChange?: (feature: string, option: string | null) => void
}): ReactNode {
	return offered.map((choice) => (
		<div key={choice.feature} className="sheet__damage-type-choice">
			<label>
				{choice.feature}{' '}
				<select value={chosen?.[choice.feature] ?? ''} disabled={!onChange} onChange={(event) => onChange?.(choice.feature, event.target.value || null)}>
					<option value="">—</option>
					{Object.keys(choice.options).map((option) => (
						<option key={option} value={option}>
							{damageTypeOptionLabel(choice, option)}
						</option>
					))}
				</select>
			</label>
			<p className="sheet__damage-type-choice-note">{choice.changes}</p>
		</div>
	))
}
