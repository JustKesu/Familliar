import { useEffect, useState, type ReactNode } from 'react'
import { loadOptionalFeatureChoicesFor, subclassOptionPrerequisites, type OptionalFeatureOption } from './optionalFeatureData'
import { Entries } from '../markup'
import { SearchableOptionList, type SearchableOption } from '../pickers/SearchableOptionList'
import { ReplaceNamedPickControl } from './ReplaceOptionControl'
import { loadResolverData, ResolvedEntries, type ResolverData } from '../featureResolver'

/*
 * General picker for subclass optionalfeatureProgression choices (D21) — one
 * component for all four in-scope subclasses (Battle Master, Rune Knight,
 * Arcane Archer, College of Swords), since all four share the same shape:
 * a count that grows with level, and a fixed pool of named options. Battle
 * Master alone offers 23 maneuvers with full rules text each — long enough
 * that the shared SearchableOptionList (collapsing + search + count, same
 * as ClassOptionalFeaturePicker, this component's own fork) replaces the
 * plain checkbox list every one of the four subclasses used to get.
 */

type LoadState =
	| { status: 'loading' }
	| { status: 'ready'; count: number | null; options: OptionalFeatureOption[] }
	| { status: 'error'; message: string }

const NO_LOCKED_VALUES: readonly string[] = []

const SUBCLASS_OPTION_NOUN: Record<string, string> = { 'Battle Master': 'Maneuvers', 'Rune Knight': 'Runes', Champion: 'Fighting Style', 'College of Swords': 'Fighting Style' }

function optionKey(option: OptionalFeatureOption): string {
	return `${option.name}|${option.source}`
}

/**
 * Lets the player pick from a subclass's optionalfeatureProgression options,
 * for subclasses that grant one at this level. CONTROLLED COMPONENT (D8): it
 * displays `value` — the selection as the caller currently has it — and
 * reports every change upward via `onChange` rather than owning the
 * selection itself.
 *
 * Renders nothing if the subclass has no optionalfeatureProgression, or
 * grants none yet at this level.
 */
export function OptionalFeaturePicker({
	className,
	classSource,
	subclassName,
	subclassSource,
	level,
	value,
	onChange,
	lockedValues = NO_LOCKED_VALUES,
	replaceable = false,
	takenOptions = [],
}: {
	className: string
	classSource: string
	subclassName: string
	subclassSource: string
	level: number
	value: string[]
	onChange: (choices: string[]) => void
	/** D108: during a level up, the picks the character already had — shown selected and not removable. */
	lockedValues?: readonly string[]
	/** D345: offer "Replace one" of the locked picks (Rune Knight runes, Battle Master maneuvers). */
	replaceable?: boolean
	/** Fighting Styles the character already has from elsewhere, with where from; shown disabled. */
	takenOptions?: readonly { name: string; from: string }[]
}): ReactNode {
	const [state, setState] = useState<LoadState>({ status: 'loading' })
	const [resolverData, setResolverData] = useState<ResolverData | null>(null)

	useEffect(() => {
		let cancelled = false
		setState({ status: 'loading' })
		loadOptionalFeatureChoicesFor(className, classSource, subclassName, subclassSource, level)
			.then((choice) => {
				if (!cancelled) setState({ status: 'ready', count: choice?.count ?? null, options: choice?.options ?? [] })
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
	}, [className, classSource, subclassName, subclassSource, level])

	useEffect(() => {
		let cancelled = false
		loadResolverData()
			.then((data) => {
				if (!cancelled) setResolverData(data)
			})
			.catch(() => {
				/* Falls back to unexpanded rendering below; the picker still works without it. */
			})
		return () => {
			cancelled = true
		}
	}, [])

	if (state.status === 'loading') return <p>Loading options…</p>
	if (state.status === 'error') {
		return <p className="error">Could not load options: {state.message}</p>
	}

	const { count, options } = state
	if (count === null) return null

	const remaining = count - value.length

	function toggle(optionName: string): void {
		if (lockedValues.includes(optionName)) return
		if (value.includes(optionName)) {
			onChange(value.filter((name) => name !== optionName))
		} else if (remaining > 0) {
			onChange([...value, optionName])
		}
	}

	const searchableOptions: SearchableOption[] = options.map((option) => {
		// The wizard holds picks by name and saveCharacter records the first same-named row's source (D318): only that row reads as chosen, the other stays unpickable.
		const taken = value.includes(option.name)
		const checked = taken && options.find((candidate) => candidate.name === option.name) === option
		const swappedOut = replaceable && !taken && lockedValues.includes(option.name)
		const elsewhere = checked ? undefined : takenOptions.find((candidate) => candidate.name === option.name)
		// D19/D461: an option above this level is shown with its reason; one already held stays uncheckable.
		const { eligible, reasons } = subclassOptionPrerequisites(option, className, level, subclassName)
		return {
			key: optionKey(option),
			name: option.name,
			book: option.source,
			detail: resolverData ? <ResolvedEntries entries={option.entries} data={resolverData} /> : <Entries entries={option.entries} />,
			selected: checked,
			disabled: !checked && (taken || remaining <= 0 || swappedOut || !eligible || elsewhere !== undefined),
			...(swappedOut ? { disabledReason: 'Being replaced in this level up.' } : elsewhere ? { disabledReason: `Already have it from ${elsewhere.from}.` } : eligible ? {} : { disabledReason: reasons.join(' or ') }),
			locked: checked && lockedValues.includes(option.name),
		}
	})

	const noun = SUBCLASS_OPTION_NOUN[subclassName]
	return (
		<div className="optional-feature-picker">
			{replaceable && <ReplaceNamedPickControl label={noun?.toLowerCase() ?? 'options'} held={lockedValues} value={value} count={count} onChange={onChange} />}
			<SearchableOptionList
				legend={noun ? `${noun} (${subclassName})` : 'Options'}
				name="optional-feature"
				inputType="checkbox"
					variant="choose"
				options={searchableOptions}
				required={count}
				renderCount={({ chosen, required }) => {
					const left = required - chosen
					return left > 0 ? `Choose ${left} more option${left === 1 ? '' : 's'}.` : 'All options chosen.'
				}}
				onToggle={(key) => {
					const option = options.find((candidate) => optionKey(candidate) === key)
					if (option) toggle(option.name)
				}}
			/>
		</div>
	)
}
