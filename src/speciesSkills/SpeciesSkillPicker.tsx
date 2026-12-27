import { useEffect, useState, type ReactNode } from 'react'
import { skillLabel } from '../calculation/skills'
import { loadSpeciesSkillProficiencies, type SpeciesSkillProficiencies } from './speciesSkillData'
import type { DisabledSkill } from '../classSkills/ClassSkillPicker'

/*
 * Species skill proficiency picker. Mirrors ClassSkillPicker (D8): state
 * lives in the wizard, this component only displays `value` and reports
 * changes upward. Renders nothing at all when the species grants no skill
 * (task instructions, point 2) — there's nothing to show or pick.
 */

type LoadState =
	| { status: 'loading' }
	| { status: 'ready'; species: string; proficiencies: SpeciesSkillProficiencies | null }
	| { status: 'error'; message: string }

function findDisabled(skill: string, disabledSkills: DisabledSkill[]): DisabledSkill | undefined {
	return disabledSkills.find((d) => d.skill.toLowerCase() === skill.toLowerCase())
}

function sameSkills(a: string[], b: string[]): boolean {
	return a.length === b.length && a.every((skill, i) => skill === b[i])
}

/**
 * Lets the player pick species skill proficiencies. For a fixed grant
 * (`{ stealth: true }`, or two such keys) there's no choice — this reports
 * the fixed skills upward itself as soon as they're known, so the wizard's
 * saved character carries them without the player doing anything.
 *
 * `disabledSkills` (D18, D44) lists skills already granted from elsewhere
 * (class skills chosen so far, or the background's fixed pair if already
 * chosen) — shown, not hidden, and not selectable, each labelled with its
 * source.
 */
export function SpeciesSkillPicker({
	speciesName,
	speciesSource,
	value,
	onChange,
	disabledSkills = [],
}: {
	speciesName: string
	speciesSource: string
	value: string[]
	onChange: (skills: string[]) => void
	disabledSkills?: DisabledSkill[]
}): ReactNode {
	const species = `${speciesName}|${speciesSource}`
	const [loaded, setState] = useState<LoadState>({ status: 'loading' })
	// The render right after a species change still holds the previous one's skills; reporting those would hand them to the new species.
	const state: LoadState = loaded.status === 'ready' && loaded.species !== species ? { status: 'loading' } : loaded
	const fixedSkills = state.status === 'ready' && state.proficiencies?.kind === 'fixed' ? state.proficiencies.skills : null

	useEffect(() => {
		let cancelled = false
		setState({ status: 'loading' })
		loadSpeciesSkillProficiencies(speciesName, speciesSource)
			.then((proficiencies) => {
				if (!cancelled) setState({ status: 'ready', species: `${speciesName}|${speciesSource}`, proficiencies })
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
	}, [speciesName, speciesSource])

	useEffect(() => {
		if (fixedSkills && !sameSkills(value, fixedSkills)) onChange(fixedSkills)
	}, [fixedSkills, value, onChange])

	if (state.status === 'loading') return null
	if (state.status === 'error') {
		return <p className="error">Could not load species skills: {state.message}</p>
	}
	if (state.proficiencies === null) return null

	if (state.proficiencies.kind === 'fixed') {
		return (
			<div className="species-skill-picker">
				<p className="species-skill-picker__fixed">
					Species grants: {state.proficiencies.skills.map(skillLabel).join(', ')}
				</p>
			</div>
		)
	}

	const { count, options } = state.proficiencies
	const remaining = count - value.length
	// The count is owed either way, so a list with too few skills left opens the held ones instead of blocking the step.
	const enoughLeft = options.filter((skill) => !value.includes(skill) && !findDisabled(skill, disabledSkills)).length >= remaining

	function toggle(skill: string): void {
		if (value.includes(skill)) {
			onChange(value.filter((s) => s !== skill))
			return
		}
		if (remaining <= 0) return
		onChange([...value, skill])
	}

	return (
		<div className="species-skill-picker">
			<p className="species-skill-picker__remaining">
				{remaining > 0
					? `Choose ${remaining} more skill${remaining === 1 ? '' : 's'} (${value.length} of ${count} chosen).`
					: `All ${count} skill${count === 1 ? '' : 's'} chosen.`}
			</p>
			<ul className="species-skill-picker__list">
				{options.map((skill) => {
					const disabled = findDisabled(skill, disabledSkills)
					const checked = value.includes(skill)
					const atLimit = !checked && remaining <= 0
					return (
						<li key={skill} className="species-skill-picker__item">
							<label>
								<input
									type="checkbox"
									checked={checked}
									// D461: a pick made before the other source granted it can still be taken off.
									disabled={!checked && ((Boolean(disabled) && enoughLeft) || atLimit)}
									onChange={() => toggle(skill)}
								/>
								{skillLabel(skill)}
								{disabled && (
									<span className="species-skill-picker__disabled-reason">
										{' '}
										(already granted by {disabled.source})
									</span>
								)}
							</label>
						</li>
					)
				})}
			</ul>
		</div>
	)
}
