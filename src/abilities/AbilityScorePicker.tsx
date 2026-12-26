import type { ReactNode } from 'react'
import {
	ABILITIES,
	POINT_BUY_BUDGET,
	POINT_BUY_MAX,
	POINT_BUY_MIN,
	STANDARD_ARRAY,
	assignWithSwap,
	pointBuyCost,
	pointBuyTotal,
	randomDie,
	rollSixAbilityScores,
	usesStandardArrayExactly,
	type Ability,
	type AbilityScoreMethod,
	type AbilityScores,
	type CharacterAbilityScores,
	type RolledSet,
} from './abilityScores'
import { AbilityScoreTable } from './AbilityScoreTable'
import type { AbilityBonusMap } from '../storage/character'

const ABILITY_LABELS: Record<Ability, string> = {
	strength: 'Strength',
	dexterity: 'Dexterity',
	constitution: 'Constitution',
	intelligence: 'Intelligence',
	wisdom: 'Wisdom',
	charisma: 'Charisma',
}

const METHOD_LABELS: Record<AbilityScoreMethod, string> = {
	standardArray: 'Standard Array',
	pointBuy: 'Point Buy',
	roll: 'Manual / Rolled',
}

const MIN_ROLLED = 3
const MAX_ROLLED = 18

type Nullable = Record<Ability, number | null>

function perAbility<T>(make: (ability: Ability) => T): Record<Ability, T> {
	return Object.fromEntries(ABILITIES.map((ability) => [ability, make(ability)])) as Record<Ability, T>
}

interface RollDraft {
	sets: RolledSet[] | null
	/** Which rolled set each ability holds. */
	setFor: Nullable
	/** What is typed or assigned per ability, unfinished input included. */
	values: Record<Ability, string>
}

/** D461: every method's input, finished or not. The caller keeps it, so neither another method nor another step throws a roll away. */
export interface AbilityScoreDraft {
	method: AbilityScoreMethod
	standardArray: Nullable
	pointBuy: AbilityScores
	roll: RollDraft
}

function draftFrom(value: CharacterAbilityScores | null): AbilityScoreDraft {
	const rolled = value?.method === 'roll' ? value : null
	return {
		method: value?.method ?? 'standardArray',
		standardArray: perAbility((a) => (value?.method === 'standardArray' ? value.scores[a] : null)),
		pointBuy: value?.method === 'pointBuy' ? value.scores : perAbility(() => POINT_BUY_MIN),
		roll: {
			sets: rolled?.rolledSets ?? null,
			setFor: reconstructSets(rolled?.rolledSets, rolled?.scores),
			values: perAbility((a) => (rolled ? String(rolled.scores[a]) : '')),
		},
	}
}

/** The scores of the draft's selected method; null while they are incomplete. */
function resultOf({ method, standardArray, pointBuy, roll }: AbilityScoreDraft): CharacterAbilityScores | null {
	if (method === 'pointBuy') return { method, scores: { ...pointBuy } }
	if (method === 'standardArray') {
		const complete = ABILITIES.every((a) => standardArray[a] !== null) && usesStandardArrayExactly(standardArray as AbilityScores)
		return complete ? { method, scores: standardArray as AbilityScores } : null
	}
	const parsed = perAbility((a) => (roll.values[a].trim() === '' ? NaN : Number(roll.values[a])))
	const valid = ABILITIES.every((a) => Number.isInteger(parsed[a]) && parsed[a] >= MIN_ROLLED && parsed[a] <= MAX_ROLLED)
	return valid ? { method, scores: parsed, ...(roll.sets ? { rolledSets: roll.sets } : {}) } : null
}

interface MethodProps<T> {
	input: T
	onInput: (input: T) => void
	background: AbilityBonusMap | undefined
}

function StandardArrayMethod({ input: scores, onInput, background }: MethodProps<Nullable>): ReactNode {
	function choose(ability: Ability, score: number | null): void {
		onInput(assignWithSwap(scores, ability, score))
	}

	const inputs = perAbility((ability) => (
		<select
			aria-label={ABILITY_LABELS[ability]}
			className="ability-picker__control"
			value={scores[ability] ?? ''}
			onChange={(event) => choose(ability, event.target.value === '' ? null : Number(event.target.value))}
		>
			<option value="">—</option>
			{STANDARD_ARRAY.map((score) => (
				<option key={score} value={score}>
					{score}
				</option>
			))}
		</select>
	))

	return <AbilityScoreTable base={scores} background={background} inputs={inputs} />
}

function PointBuyMethod({ input: scores, onInput, background }: MethodProps<AbilityScores>): ReactNode {
	const remaining = POINT_BUY_BUDGET - pointBuyTotal(scores)

	function choose(ability: Ability, score: number): void {
		const next = { ...scores, [ability]: score }
		if (pointBuyTotal(next) > POINT_BUY_BUDGET) return
		onInput(next)
	}

	const options = Array.from({ length: POINT_BUY_MAX - POINT_BUY_MIN + 1 }, (_, i) => POINT_BUY_MIN + i)
	const inputs = perAbility((ability) => (
		<select
			aria-label={ABILITY_LABELS[ability]}
			className="ability-picker__control"
			value={scores[ability]}
			onChange={(event) => choose(ability, Number(event.target.value))}
		>
			{options.map((score) => (
				<option key={score} value={score} disabled={pointBuyCost(score) - pointBuyCost(scores[ability]) > remaining}>
					{score} ({pointBuyCost(score)})
				</option>
			))}
		</select>
	))

	return (
		<>
			<p className="ability-picker__budget">
				<span className="ability-picker__label">Points remaining</span>{' '}
				<span data-testid="points-remaining">
					{remaining} / {POINT_BUY_BUDGET}
				</span>
			</p>
			<AbilityScoreTable base={scores} background={background} inputs={inputs} />
		</>
	)
}

/** Which rolled set each ability holds, matched back from saved scores in ability order (duplicate totals take the first free set). */
function reconstructSets(sets: RolledSet[] | undefined, scores: AbilityScores | undefined): Nullable {
	const used = new Set<number>()
	return perAbility((ability) => {
		if (!sets || !scores) return null
		const index = sets.findIndex((set, i) => set.total === scores[ability] && !used.has(i))
		if (index === -1) return null
		used.add(index)
		return index
	})
}

function RollResultCard({
	set,
	index,
	holder,
	onAssign,
}: {
	set: RolledSet
	index: number
	holder: Ability | null
	onAssign: (ability: Ability | null) => void
}): ReactNode {
	const dropped = set.dice.indexOf(Math.min(...set.dice))
	return (
		<li className="ability-roll" aria-label={`Roll result ${index + 1}`}>
			<div className="ability-roll__dice">
				{set.dice.map((die, i) => (
					<span key={i} className={i === dropped ? 'ability-roll__die ability-roll__die--dropped' : 'ability-roll__die'}>
						{die}
					</span>
				))}
			</div>
			<div className="ability-roll__total">{set.total}</div>
			<select
				aria-label={`Assign result ${index + 1}`}
				className="ability-picker__control"
				value={holder ?? ''}
				onChange={(event) => onAssign(event.target.value === '' ? null : (event.target.value as Ability))}
			>
				<option value="">Assign to…</option>
				{ABILITIES.map((ability) => (
					<option key={ability} value={ability}>
						{ABILITY_LABELS[ability]}
					</option>
				))}
			</select>
		</li>
	)
}

function ManualRolledMethod({ input, onInput, background }: MethodProps<RollDraft>): ReactNode {
	const { sets, setFor, values } = input

	function update(nextValues: Record<Ability, string>, nextSetFor: Nullable, nextSets: RolledSet[] | null): void {
		onInput({ values: nextValues, setFor: nextSetFor, sets: nextSets })
	}

	function roll(): void {
		const rolled = rollSixAbilityScores(randomDie)
		update(perAbility((a) => (setFor[a] === null ? values[a] : '')), perAbility(() => null), rolled)
	}

	function assign(index: number, ability: Ability | null): void {
		if (!sets) return
		const holder = ABILITIES.find((a) => setFor[a] === index) ?? null
		if (ability === null) {
			if (holder) update({ ...values, [holder]: '' }, { ...setFor, [holder]: null }, sets)
			return
		}
		const nextValues = { ...values, [ability]: String(sets[index].total) }
		if (holder && holder !== ability) nextValues[holder] = values[ability]
		update(nextValues, assignWithSwap(setFor, ability, index), sets)
	}

	const inputs = perAbility((ability) => (
		<input
			type="number"
			aria-label={ABILITY_LABELS[ability]}
			min={MIN_ROLLED}
			max={MAX_ROLLED}
			className="ability-picker__control"
			value={values[ability]}
			onChange={(event) => update({ ...values, [ability]: event.target.value }, { ...setFor, [ability]: null }, sets)}
		/>
	))

	const base = perAbility((a) => {
		const n = Number(values[a])
		return values[a].trim() !== '' && Number.isInteger(n) && n >= MIN_ROLLED && n <= MAX_ROLLED ? n : null
	})

	return (
		<>
			<div className="ability-picker__roll-bar">
				<button type="button" className="ability-picker__roll" onClick={roll}>
					{sets ? 'Reroll' : 'Roll'}
				</button>
				<span className="ability-picker__hint">
					Type your own dice results ({MIN_ROLLED}–{MAX_ROLLED}) or roll 6 × 4d6, drop the lowest.
				</span>
			</div>
			{sets && (
				<ul className="ability-picker__rolls">
					{sets.map((set, index) => (
						<RollResultCard
							key={index}
							set={set}
							index={index}
							holder={ABILITIES.find((a) => setFor[a] === index) ?? null}
							onAssign={(ability) => assign(index, ability)}
						/>
					))}
				</ul>
			)}
			<AbilityScoreTable base={base} background={background} inputs={inputs} />
		</>
	)
}

/**
 * CONTROLLED COMPONENT (D8): `value` is the finished result and `draft` the input behind it (null = derive it from `value`);
 * both are reported upward, `onChange` with null while the selected method is incomplete.
 */
export function AbilityScorePicker({
	value,
	onChange,
	draft: storedDraft,
	onDraftChange,
	background,
}: {
	value: CharacterAbilityScores | null
	onChange: (result: CharacterAbilityScores | null) => void
	draft: AbilityScoreDraft | null
	onDraftChange: (draft: AbilityScoreDraft) => void
	background?: AbilityBonusMap
}): ReactNode {
	const draft = storedDraft ?? draftFrom(value)
	const { method } = draft

	function change(patch: Partial<AbilityScoreDraft>): void {
		const next = { ...draft, ...patch }
		onDraftChange(next)
		onChange(resultOf(next))
	}

	return (
		<div className="ability-picker">
			<div className="roll-mode ability-picker__methods" role="group" aria-label="Ability score method">
				{(Object.keys(METHOD_LABELS) as AbilityScoreMethod[]).map((option) => (
					<button
						key={option}
						type="button"
						className={option === method ? 'roll-mode__option roll-mode__option--active' : 'roll-mode__option'}
						aria-pressed={option === method}
						onClick={() => option !== method && change({ method: option })}
					>
						{METHOD_LABELS[option]}
					</button>
				))}
			</div>
			{method === 'standardArray' && <StandardArrayMethod input={draft.standardArray} onInput={(standardArray) => change({ standardArray })} background={background} />}
			{method === 'pointBuy' && <PointBuyMethod input={draft.pointBuy} onInput={(pointBuy) => change({ pointBuy })} background={background} />}
			{method === 'roll' && <ManualRolledMethod input={draft.roll} onInput={(roll) => change({ roll })} background={background} />}
		</div>
	)
}
