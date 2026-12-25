import type { ReactNode } from 'react'
import { DIVINE_SOUL_AFFINITIES, type DivineSoulAffinity } from '../storage/character'
import { AFFINITY_SPELLS } from './divineSoul'

export function DivineSoulAffinityChoice({ value, onChange }: { value: DivineSoulAffinity | null; onChange: (affinity: DivineSoulAffinity) => void }): ReactNode {
	return (
		<fieldset className="feat-sub-choices">
			<legend>Affinity (Divine Soul): choose the source of your divine power, it grants one extra spell</legend>
			{DIVINE_SOUL_AFFINITIES.map((affinity) => (
				<label key={affinity}>
					<input type="radio" name="divine-soul-affinity" checked={value === affinity} onChange={() => onChange(affinity)} /> {affinity} ({AFFINITY_SPELLS[affinity]})
				</label>
			))}
		</fieldset>
	)
}
