import type { ReactNode } from 'react'
import type { SpellSlotsEntry } from '../calculation/spellSlots'
import { ordinalLevel } from '../sheet/spellsTabData'
import { useClassSpellPool } from '../spells/classSpellPool'
import { filterSpellsByLevel } from '../spells/spellLevelFilter'
import { spellIdentityKey } from '../spells/subclassPreparedSpells'
import type { DivineSoulAffinity } from '../storage/character'
import { compareText } from '../text/compareText'
import { AFFINITY_SPELLS } from './divineSoul'

export interface AffinitySwapControl {
	affinity: DivineSoulAffinity
	/** The Cleric spell now held instead; null = the affinity's own spell. */
	value: { name: string; source: string } | null
	onChange: (spell: { name: string; source: string } | null) => void
}

/** D465 (XGE Divine Magic): the affinity spell may be replaced, but only by a Cleric spell. Like other swaps, when is not checked (D208). */
export function AffinitySpellSwap({ affinity, value, onChange, spellSlots, isHeld }: AffinitySwapControl & {
	spellSlots: SpellSlotsEntry | undefined
	/** True for a spell the character already has, so it is not worth the swap. */
	isHeld: (spell: { name: string; source: string }) => boolean
}): ReactNode {
	const pool = useClassSpellPool({ className: 'Cleric', classSource: 'XPHB' })
	const own = AFFINITY_SPELLS[affinity]
	const valueKey = value ? spellIdentityKey(value.name, value.source) : ''
	const offered = pool.status === 'ready' ? filterSpellsByLevel(pool.spells, spellSlots).filter((spell) => spell.level > 0 && spell.name !== own) : []
	const levels = [...new Set(offered.map((spell) => spell.level))].sort((a, b) => a - b)
	const listed = offered.some((spell) => spellIdentityKey(spell.name, spell.source) === valueKey)
	return (
		<div className="manage-spells__affinity">
			<label>
				Affinity spell ({affinity}){' '}
				<select
					value={valueKey}
					disabled={pool.status !== 'ready'}
					onChange={(event) => {
						const spell = offered.find((candidate) => spellIdentityKey(candidate.name, candidate.source) === event.target.value)
						onChange(spell ? { name: spell.name, source: spell.source } : null)
					}}
				>
					<option value="">{own}</option>
					{value && !listed && <option value={valueKey}>{value.name}</option>}
					{levels.map((level) => (
						<optgroup key={level} label={`${ordinalLevel(level)} level`}>
							{offered
								.filter((spell) => spell.level === level)
								.sort((a, b) => compareText(a.name, b.name))
								.map((spell) => {
									const key = spellIdentityKey(spell.name, spell.source)
									const held = key !== valueKey && isHeld(spell)
									return (
										<option key={key} value={key} disabled={held}>
											{spell.name}
											{held ? ' (already have it)' : ''}
										</option>
									)
								})}
						</optgroup>
					))}
				</select>
			</label>
			{pool.status === 'error' && <p className="error">Could not load Cleric spells: {pool.message}</p>}
			<p className="manage-spells__empty">When you gain a Sorcerer level, you can replace this spell with a Cleric spell.</p>
		</div>
	)
}
