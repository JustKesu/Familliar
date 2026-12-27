import type { ReactNode } from 'react'
import { STARTING_SOUL_TRINKETS } from './soulTrinkets'

/** D516: one box per trinket the character can hold, filled once it is destroyed like any spent use; clicking a filled one gains a trinket. */
export function SoulTrinketBoxes({ held, max, onChange }: { held: number; max: number; onChange?: (held: number) => void }): ReactNode {
	return (
		<span className="sheet__use-boxes" role="group" aria-label={`Soul trinkets: ${held} of ${max}`}>
			{Array.from({ length: max }, (_, index) => {
				const gone = index < max - held
				const label = gone ? 'Gain a soul trinket' : 'Destroy a soul trinket'
				return (
					<button
						key={index}
						type="button"
						className={gone ? 'sheet__use-box sheet__use-box--used' : 'sheet__use-box'}
						aria-label={label}
						title={label}
						aria-pressed={gone}
						disabled={!onChange}
						onClick={() => onChange?.(gone ? held + 1 : held - 1)}
					/>
				)
			})}
			<span className="sheet__use-recharge">{max > STARTING_SOUL_TRINKETS ? `/ Long Rest up to ${STARTING_SOUL_TRINKETS}` : '/ Long Rest'}</span>
		</span>
	)
}
