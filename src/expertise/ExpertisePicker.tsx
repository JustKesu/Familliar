import { useEffect, useState, type ReactNode } from 'react'
import { skillLabel } from '../calculation/skills'
import { loadExpertiseEligibility } from './expertiseData'
import type { DisabledSkill } from '../classSkills/ClassSkillPicker'

/*
 * Expertise picker. Mirrors SpeciesSkillPicker/ClassSkillPicker (D8): state
 * lives in the wizard, this component only displays `value` and reports
 * changes upward. Renders nothing when the class grants no expertise by
 * `level` — there's nothing to show or pick.
 */

type LoadState =
	| { status: 'loading' }
	| { status: 'ready'; count: number; restrictedTo: readonly string[] | null }
	| { status: 'none' }
	| { status: 'error'; message: string }

const NO_LOCKED_VALUES: readonly string[] = []

/**
 * Lets the player name which skill proficiencies (already granted from
 * class, background or species) become Expertise. `proficientSkills` is the
 * full union of proficiencies the character already has, each tagged with
 * where it came from — this picker can never offer anything else (task
 * instructions, point 3).
 *
 * If the class's expertise pool is restricted to a specific skill list
 * (Wizard's Scholar), the offered skills are further narrowed to that list.
 * If fewer proficient skills are available than the count calls for, every
 * available skill is offered and a plain-language note explains the
 * shortfall rather than the picker refusing to render.
 */
export function ExpertisePicker({
	className,
	classSource,
	level,
	proficientSkills,
	value,
	onChange,
	lockedValues = NO_LOCKED_VALUES,
	countOffset = 0,
	restrictionExempt = NO_LOCKED_VALUES,
	takenElsewhere = NO_LOCKED_VALUES,
}: {
	className: string
	classSource: string
	level: number
	proficientSkills: DisabledSkill[]
	value: string[]
	onChange: (skills: string[]) => void
	/** D108: during a level up, the picks the character already had — shown checked and not removable. */
	lockedValues?: readonly string[]
	/** D329: Expertise held from the character's other classes, added to this class's own count. */
	countOffset?: number
	/** D329: held picks another class granted, which this class's restriction (Scholar) does not apply to. */
	restrictionExempt?: readonly string[]
	/** D307: skills another source already gives Expertise in; a stale pick among them is worded as that, not as a lost proficiency. */
	takenElsewhere?: readonly string[]
}): ReactNode {
	const [state, setState] = useState<LoadState>({ status: 'loading' })

	useEffect(() => {
		let cancelled = false
		setState({ status: 'loading' })
		loadExpertiseEligibility(className, classSource, level)
			.then((eligibility) => {
				if (cancelled) return
				setState(
					eligibility
						? { status: 'ready', count: eligibility.count, restrictedTo: eligibility.restrictedTo }
						: { status: 'none' },
				)
			})
			.catch((error: unknown) => {
				if (!cancelled) {
					setState({
						status: 'error',
						message: error instanceof Error ? error.message : String(error),
					})
				}
			})
		return () => {
			cancelled = true
		}
	}, [className, classSource, level])

	if (state.status === 'loading' || state.status === 'none') return null
	if (state.status === 'error') {
		return <p className="error">Could not load expertise: {state.message}</p>
	}

	const count = state.count + countOffset
	const { restrictedTo } = state
	const pool = restrictedTo ? proficientSkills.filter((p) => restrictedTo.includes(p.skill) || restrictionExempt.includes(p.skill)) : proficientSkills
	// F-5: a stored pick outside the pool (not proficient any more) stays listed so it can be unchecked; the step stays incomplete until it is.
	const stale = value.filter((skill) => !pool.some((p) => p.skill === skill))

	const staleTaken = stale.filter((skill) => takenElsewhere.includes(skill))
	const staleLost = stale.filter((skill) => !takenElsewhere.includes(skill))

	if (pool.length === 0 && stale.length === 0) {
		return <p className="expertise-picker__empty">No skill proficiencies to grant Expertise in yet — choose class, background or species skills first.</p>
	}

	const effectiveCount = Math.min(count, pool.length)
	const remaining = effectiveCount - value.length

	function toggle(skill: string): void {
		if (lockedValues.includes(skill) && !stale.includes(skill)) return
		if (value.includes(skill)) {
			onChange(value.filter((s) => s !== skill))
			return
		}
		if (remaining <= 0) return
		onChange([...value, skill])
	}

	return (
		<div className="expertise-picker">
			{pool.length < count && (
				<p className="expertise-picker__shortfall">
					Only {pool.length} matching skill proficienc{pool.length === 1 ? 'y is' : 'ies are'} available — fewer
					than the {count} Expertise allows. Choose from what you have.
				</p>
			)}
			{stale.length > 0 ? (
				<p className="expertise-picker__stale" role="alert">
					{staleLost.length > 0 && `Not proficient in ${staleLost.map(skillLabel).join(', ')} any more`}
					{staleLost.length > 0 && staleTaken.length > 0 && '; '}
					{staleTaken.length > 0 && `${staleTaken.map(skillLabel).join(', ')} already has Expertise from another source`} — uncheck {stale.length === 1 ? 'it' : 'them'} and choose another skill for Expertise.
				</p>
			) : (
				<p className="expertise-picker__remaining">
					{remaining > 0
						? `Choose ${remaining} more skill${remaining === 1 ? '' : 's'} for Expertise (${value.length} of ${effectiveCount} chosen).`
						: `All ${effectiveCount} Expertise skill${effectiveCount === 1 ? '' : 's'} chosen.`}
				</p>
			)}
			<ul className="expertise-picker__list">
				{stale.map((skill) => (
					<li key={skill} className="expertise-picker__item">
						<label>
							<input type="checkbox" checked onChange={() => toggle(skill)} />
							{skillLabel(skill)}
							<span className="expertise-picker__source"> {staleTaken.includes(skill) ? '(Expertise from another source)' : '(not proficient)'}</span>
						</label>
					</li>
				))}
				{pool.map(({ skill, source }) => {
					const checked = value.includes(skill)
					const atLimit = !checked && remaining <= 0
					const locked = checked && lockedValues.includes(skill)
					return (
						<li key={skill} className="expertise-picker__item">
							<label>
								<input type="checkbox" checked={checked} disabled={atLimit || locked} onChange={() => toggle(skill)} />
								{skillLabel(skill)}
								{source && <span className="expertise-picker__source"> (from {source})</span>}
								{locked && <span className="expertise-picker__locked"> (chosen at an earlier level)</span>}
							</label>
						</li>
					)
				})}
			</ul>
		</div>
	)
}
