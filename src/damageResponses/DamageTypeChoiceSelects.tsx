import type { ReactNode } from 'react'
import { damageTypeLabel } from '../calculation/damageResponses'
import { damageTypeOptionLabel, ENERGY_BOON, ENERGY_BOON_COUNT, ENERGY_BOON_TYPES, type DamageTypeChoice, type DamageTypeChoices } from './damageTypeChoices'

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

/** D474: the boon's two picks; a type taken in one select is not offered in the other. */
export function EnergyBoonSelects({ chosen, onChange }: { chosen: readonly string[]; onChange?: (types: string[]) => void }): ReactNode {
	return (
		<div className="sheet__damage-type-choice">
			{Array.from({ length: ENERGY_BOON_COUNT }, (_, n) => (
				<label key={n}>
					{ENERGY_BOON} {n + 1}{' '}
					<select
						value={chosen[n] ?? ''}
						disabled={!onChange}
						onChange={(event) => {
							const next = [...chosen]
							next[n] = event.target.value
							onChange?.(next.filter(Boolean))
						}}
					>
						<option value="">—</option>
						{ENERGY_BOON_TYPES.filter((type) => type === chosen[n] || !chosen.includes(type)).map((type) => (
							<option key={type} value={type}>
								{damageTypeLabel(type)}
							</option>
						))}
					</select>
				</label>
			))}
			<p className="sheet__damage-type-choice-note">Can change after a Long Rest.</p>
		</div>
	)
}
