import type { ReactNode } from 'react'
import type { SurvivalOption } from '../hitPoints/survivalTraits'

/** D508: shown at 0 Hit Points until the first death save, while a trait that prevents the drop still has its use. */
export function SurvivalReminder({ options, onUse }: { options: readonly SurvivalOption[]; onUse: (option: SurvivalOption) => void }): ReactNode {
	return (
		<div className="sheet__inventory-notice sheet__concentration-reminder" role="status" aria-label="Avoid dropping to 0 Hit Points">
			<p>
				<strong>0 Hit Points.</strong> You can stay up instead of making death saves:
			</p>
			<div className="sheet__concentration-reminder-actions">
				{options.map((option) => (
					<button key={option.name} type="button" onClick={() => onUse(option)}>
						{option.name}: {option.hitPoints} HP{option.condition && ` (${option.condition})`}
					</button>
				))}
			</div>
		</div>
	)
}
