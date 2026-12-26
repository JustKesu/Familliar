import { useEffect, useState, type ReactNode } from 'react'
import { loadFightingStyleGrantLevel, fightingStyleOptions, type FightingStyleOption } from './fightingStyleData'
import { Entries } from '../markup'
import { SearchableOptionList, type SearchableOption } from '../pickers/SearchableOptionList'
import { ReplaceNamedPickControl } from '../optionalFeatures/ReplaceOptionControl'
import { loadResolverData, ResolvedEntries, type ResolverData } from '../featureResolver'
import { FilterChoiceSpellSubPicker } from '../featAsi/FeatAsiPicker'
import { isFilterChoiceFeat } from '../spells/featSpellChoiceData'
import type { KnownSpell } from '../spells/knownSpells'
import type { FilterChoiceSpellsChoice } from '../storage/character'

/*
 * Fighting style picker. Its 10 options are the same feats.json category-FS
 * pool College of Swords offers through OptionalFeaturePicker — kept on
 * SearchableOptionList too, so the same 10 options don't render as a plain
 * checkbox wall via one path and a searchable list via the other.
 */

type LoadState =
	| { status: 'loading' }
	| { status: 'ready'; grantLevel: number | null; options: FightingStyleOption[] }
	| { status: 'error'; message: string }

function optionKey(option: FightingStyleOption): string {
	return `${option.name}|${option.source}`
}

/**
 * Lets the player pick one fighting style, for classes that grant one.
 * Displays `value` — the choice as the caller currently has it — and
 * reports every change upward via `onChange` rather than owning the
 * selection itself, matching ClassSkillPicker, ClassPicker, SpeciesPicker
 * and BackgroundPicker (see D8): a picker that owns its own state loses the
 * selection when the wizard navigates away from and back to its step.
 *
 * Renders nothing if the class grants no Fighting Style, or if `level` is
 * below the level it's granted at.
 */
export function FightingStylePicker({
	className,
	classSource,
	level,
	value,
	onChange,
	heldStyle = null,
	takenStyles = [],
	spells = null,
	onSpellsChange = () => {},
	alreadyKnown = [],
	characterLevel = level,
}: {
	className: string
	classSource: string
	level: number
	value: string | null
	onChange: (style: string | null) => void
	/** D345: the style a level up already holds; the picker then offers "Replace one" and shows the list only while it is being replaced. */
	heldStyle?: string | null
	/** Styles the character already has from elsewhere, with where from; shown disabled. */
	takenStyles?: readonly { name: string; from: string }[]
	/** D419: the cantrips of a chosen style that teaches some (Blessed/Druidic Warrior). */
	spells?: FilterChoiceSpellsChoice | null
	onSpellsChange?: (spells: FilterChoiceSpellsChoice) => void
	alreadyKnown?: readonly KnownSpell[]
	characterLevel?: number
}): ReactNode {
	const [state, setState] = useState<LoadState>({ status: 'loading' })
	const [resolverData, setResolverData] = useState<ResolverData | null>(null)

	useEffect(() => {
		let cancelled = false
		setState({ status: 'loading' })
		Promise.all([loadFightingStyleGrantLevel(className, classSource), fightingStyleOptions(className, classSource)])
			.then(([grantLevel, options]) => {
				if (!cancelled) setState({ status: 'ready', grantLevel, options })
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
	}, [className, classSource])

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

	if (state.status === 'loading') return <p>Loading fighting styles…</p>
	if (state.status === 'error') {
		return <p className="error">Could not load fighting styles: {state.message}</p>
	}

	const { grantLevel, options } = state.grantLevel !== null ? state : { grantLevel: null, options: [] }
	if (grantLevel === null || level < grantLevel) return null

	// The wizard holds the style by name and saveCharacter records the first same-named row's source (D318), so only that row reads as chosen; the other cannot be picked over it.
	const chosenOption = options.find((option) => option.name === value)
	const searchableOptions: SearchableOption[] = options.map((option) => {
		const taken = option === chosenOption ? undefined : takenStyles.find((style) => style.name === option.name)
		return {
		key: optionKey(option),
		name: option.name,
		book: option.source,
		detail: resolverData ? <ResolvedEntries entries={option.entries} data={resolverData} /> : <Entries entries={option.entries} />,
		selected: option === chosenOption,
		disabled: option !== chosenOption && (option.name === value || option.name === heldStyle || taken !== undefined),
		...(option !== chosenOption && option.name === heldStyle ? { disabledReason: 'Being replaced in this level up.' } : taken ? { disabledReason: `Already have it from ${taken.from}.` } : {}),
		}
	})

	return (
		<div className="fighting-style-picker">
			{heldStyle !== null && (
				<ReplaceNamedPickControl label="Fighting Styles" held={[heldStyle]} value={value === null ? [] : [value]} count={1} onChange={(names) => onChange(names[0] ?? null)} />
			)}
			{(heldStyle === null || value !== heldStyle) && (
			<SearchableOptionList
				legend="Fighting style"
				name="fighting-style"
				inputType="radio"
					variant="choose"
				options={searchableOptions}
				required={1}
				renderCount={({ chosen }) => (chosen === 0 ? 'Choose a fighting style.' : 'Fighting style chosen.')}
				onToggle={(key) => {
					const option = options.find((candidate) => optionKey(candidate) === key)
					if (option) onChange(option.name)
				}}
			/>
			)}
			{chosenOption && isFilterChoiceFeat(chosenOption) && (
				<div className="fighting-style-picker__cantrips">
					<div className="fighting-style-picker__cantrips-heading">{chosenOption.name} cantrips</div>
					<FilterChoiceSpellSubPicker
						featName={chosenOption.name}
						featSource={chosenOption.source}
						blockName={undefined}
						characterLevel={characterLevel}
						chosenAbility={undefined}
						alreadyKnown={alreadyKnown}
						filterChoiceSpells={spells}
						onChange={onSpellsChange}
					/>
				</div>
			)}
		</div>
	)
}
