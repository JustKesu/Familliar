import { useEffect, useState, type ReactNode } from 'react'
import { loadResolverData, type ResolverData } from '../featureResolver'
import { SearchableOptionList } from '../pickers/SearchableOptionList'
import { SpellDetailBody } from '../sheet/SpellList'
import { findSpellDetail, loadSpellDetails, type SpellDetail } from '../spells/spellDetailData'
import type { CharacterClassFeatureChoice } from '../storage/character'
import { isArcanumChoice, loadClassFeatureChoices, type ClassFeatureChoice } from './classFeatureChoiceData'

type LoadState = { status: 'loading' } | { status: 'ready'; choices: ClassFeatureChoice[]; details: SpellDetail[]; resolverData: ResolverData } | { status: 'error'; message: string }

const NONE_HELD: readonly CharacterClassFeatureChoice[] = []

const samePick = (a: CharacterClassFeatureChoice, b: CharacterClassFeatureChoice) => a.optionName === b.optionName && a.optionSource === b.optionSource

/** D463: one Warlock spell per Mystic Arcanum level. CONTROLLED (D8), over the same `value` as ClassFeatureChoicePicker. */
export function MysticArcanumPicker({
	className,
	classSource,
	level,
	value,
	onChange,
	heldChoices = NONE_HELD,
}: {
	className: string
	classSource: string
	level: number
	value: CharacterClassFeatureChoice[]
	onChange: (selection: CharacterClassFeatureChoice[]) => void
	/** The choices a level up started with; one of these spells may be replaced (PHB 2024). */
	heldChoices?: readonly CharacterClassFeatureChoice[]
}): ReactNode {
	const [state, setState] = useState<LoadState>({ status: 'loading' })

	useEffect(() => {
		let cancelled = false
		setState({ status: 'loading' })
		loadClassFeatureChoices(className, classSource, level)
			.then(async (all) => {
				const choices = all.filter((choice) => choice.spellLevel !== undefined)
				const [details, resolverData] = await Promise.all([choices.length > 0 ? loadSpellDetails() : [], loadResolverData()])
				if (!cancelled) setState({ status: 'ready', choices, details, resolverData })
			})
			.catch((error: unknown) => {
				if (!cancelled) setState({ status: 'error', message: error instanceof Error ? error.message : String(error) })
			})
		return () => {
			cancelled = true
		}
	}, [className, classSource, level])

	if (state.status === 'loading') return null
	if (state.status === 'error') return <p className="error">Could not load Mystic Arcanum spells: {state.message}</p>
	if (state.choices.length === 0) return null

	const { details, resolverData } = state
	const held = heldChoices.filter(isArcanumChoice)
	const pickOf = (featureName: string) => value.find((entry) => entry.featureName === featureName)
	const replaced = held.find((entry) => {
		const now = pickOf(entry.featureName)
		return now === undefined || !samePick(now, entry)
	})
	const without = (featureName: string) => value.filter((entry) => entry.featureName !== featureName)

	return (
		<div className="mystic-arcanum-picker">
			{held.length > 0 && (
				<fieldset className="replace-option">
					<legend>Replace one</legend>
					{replaced ? (
						<p>
							Replacing {replaced.optionName}. Pick the new spell in the list below.{' '}
							<button type="button" onClick={() => onChange([...without(replaced.featureName), replaced])}>
								Keep {replaced.optionName}
							</button>
						</p>
					) : (
						<>
							<p>You may replace one of your Mystic Arcanum spells with another one of the same level.</p>
							<ul className="replace-option__list">
								{held.map((entry) => (
									<li key={entry.featureName}>
										<button type="button" onClick={() => onChange(without(entry.featureName))}>
											Replace {entry.optionName}
										</button>
									</li>
								))}
							</ul>
						</>
					)}
				</fieldset>
			)}
			{state.choices.map((choice) => {
				const heldPick = held.find((entry) => entry.featureName === choice.featureName)
				if (heldPick && heldPick !== replaced) return null
				const pick = pickOf(choice.featureName)
				return (
					<SearchableOptionList
						key={choice.featureName}
						legend={choice.featureName}
						name={`mystic-arcanum-${choice.spellLevel}`}
						inputType="radio"
						variant="choose"
						required={1}
						renderCount={({ chosen }) => (chosen === 0 ? `Choose a level ${choice.spellLevel} spell.` : 'Spell chosen. Cast it once per Long Rest without a spell slot.')}
						options={choice.options.map((option) => {
							const detail = findSpellDetail(details, option.name, option.source ?? '')
							const old = heldPick?.optionName === option.name && heldPick.optionSource === option.source
							return {
								key: option.uid,
								name: option.name,
								book: option.source,
								detail: detail ? <SpellDetailBody detail={detail} resolverData={resolverData} /> : undefined,
								selected: pick?.optionName === option.name && pick.optionSource === option.source,
								...(old ? { disabled: true, disabledReason: 'Being replaced in this level up.' } : {}),
							}
						})}
						onToggle={(key) => {
							const option = choice.options.find((candidate) => candidate.uid === key)
							if (!option) return
							onChange([
								...without(choice.featureName),
								{
									className: choice.className,
									classSource: choice.classSource,
									featureName: choice.featureName,
									grantedAtLevel: choice.grantedAtLevel,
									optionName: option.name,
									...(option.source !== undefined ? { optionSource: option.source } : {}),
								},
							])
						}}
					/>
				)
			})}
		</div>
	)
}
