import { useEffect, useState, type ReactNode } from 'react'
import type { Ability } from '../abilities/abilityScores'
import { upgradesHeldSkill } from '../calculation/featEffects'
import { skillLabel } from '../calculation/skills'
import { ALL_SKILLS } from '../classSkills/classSkillData'
import type { DisabledSkill } from '../classSkills/ClassSkillPicker'
import { featureLanguageOptions } from '../languages/classFeatureLanguages'
import { loadClassSpellList, type ClassSpellListSpell } from '../spells/classSpellListData'
import { featSpellPickerKey, knownSpellNote, knownSpellReason, type KnownSpell } from '../spells/knownSpells'
import { isWeaponMasterFeat } from '../masteries/weaponMaster'
import { loadWeaponMasterPool, type WeaponMasterPool } from '../masteries/weaponMasterPool'
import { compareText } from '../text/compareText'
import type { Character, FeatChoiceDetails, FeatChoiceProficiencies, MagicInitiateChoice } from '../storage/character'
import { ELEMENTAL_ADEPT_TYPES, featOptionChoice, isElementalAdept, type FeatOptionChoice } from './featOptionChoices'
import { loadFeatOptionPool, type FeatOptionCandidate } from './featOptionPool'
import { featOriginLabel, type FeatInstance } from './featInstances'
import { toolChoiceOptions } from '../toolProficiencies/classToolChoices'
import {
	isMagicInitiateFamily,
	loadFeatProficiencyChoice,
	magicInitiateFixedClass,
	MAGIC_INITIATE_ABILITY_OPTIONS,
	MAGIC_INITIATE_CLASS_OPTIONS,
	type FeatProficiencyChoice,
} from './featAsiData'

export const LATER_CHOICE_NOTE = 'You can make this choice later in Manage Feats.'

const ABILITY_LABEL: Record<Ability, string> = {
	strength: 'Strength',
	dexterity: 'Dexterity',
	constitution: 'Constitution',
	intelligence: 'Intelligence',
	wisdom: 'Wisdom',
	charisma: 'Charisma',
}

/** What the character has from everywhere except the feat being edited (D160). */
export interface FeatChoiceHeld {
	heldSkills: DisabledSkill[]
	heldExpertise: string[]
	heldTools: string[]
	knownLanguages: string[]
	/** The class lists the character's other Magic Initiate instances use, by origin label (XPHB Repeatable: a different list each time). */
	magicInitiateLists?: readonly { className: string; origin: string }[]
	/** D495, Weapon Master: whose proficiencies decide the pool, and the weapon kinds mastered elsewhere. */
	mastery?: { character: Character; chosen: readonly string[] }
	/** D502: the Fighting Styles, Metamagic options and invocations held elsewhere, and the types of other Elemental Adept feats. */
	options?: readonly string[]
	damageTypes?: readonly string[]
}

const NOTHING_HELD: FeatChoiceHeld = { heldSkills: [], heldExpertise: [], heldTools: [], knownLanguages: [] }

/** For FeatChoiceHeld.magicInitiateLists: `others` are every feat instance except the one being edited. */
export function magicInitiateListsOf(others: readonly FeatInstance[]): { className: string; origin: string }[] {
	return others.flatMap((instance) => {
		if (!isMagicInitiateFamily(instance)) return []
		const className = instance.magicInitiate?.className ?? magicInitiateFixedClass(instance)?.className
		return className ? [{ className, origin: featOriginLabel(instance) }] : []
	})
}

/** Slot `index` set to `pick` (or emptied); the list stays gap-free. */
function setAt<T>(list: readonly T[], index: number, pick: T | null): T[] {
	const next: (T | null)[] = [...list]
	next[index] = pick
	return next.filter((entry): entry is T => entry !== null && entry !== undefined)
}

type LoadState = { key: string; choice: FeatProficiencyChoice | null } | { key: string; error: string } | null

/**
 * A feat's own sub-choices (task A3): Magic Initiate's spells and ability, and
 * the skill / tool / language / expertise picks of the 10 feats that offer one.
 * D8: edits `value` through `onChange`, holds no store; shared by the wizard's
 * ASI and background steps and, later, Manage Feats (D179).
 */
export function FeatSubChoicePicker({
	feat,
	value,
	onChange,
	held = NOTHING_HELD,
	alreadyKnown = [],
	magicInitiateRequired = false,
	laterNote = false,
	legend,
	idPrefix,
}: {
	feat: { name: string; source: string }
	value: FeatChoiceDetails
	onChange: (details: FeatChoiceDetails) => void
	held?: FeatChoiceHeld
	alreadyKnown?: readonly KnownSpell[]
	/** The ASI step still requires base Magic Initiate's spells; everything else may wait (D179). */
	magicInitiateRequired?: boolean
	/** D179: tell the player the choice can wait for Edit Character. */
	laterNote?: boolean
	legend?: string
	idPrefix: string
}): ReactNode {
	const key = `${feat.name}|${feat.source}`
	const [loaded, setLoaded] = useState<LoadState>(null)

	useEffect(() => {
		let cancelled = false
		loadFeatProficiencyChoice(feat.name, feat.source)
			.then((choice) => {
				if (!cancelled) setLoaded({ key: `${feat.name}|${feat.source}`, choice })
			})
			.catch((error: unknown) => {
				if (!cancelled) setLoaded({ key: `${feat.name}|${feat.source}`, error: error instanceof Error ? error.message : String(error) })
			})
		return () => {
			cancelled = true
		}
	}, [feat.name, feat.source])

	const current = loaded?.key === key ? loaded : null
	const loadError = current && 'error' in current ? current.error : null
	const choice = current && 'choice' in current ? current.choice : null
	const shape = choice?.shape
	const hasProficiencyChoice = !!shape && (shape.skills !== null || shape.tools !== null || shape.skillsOrTools > 0 || shape.languages > 0 || shape.expertise > 0)
	const magicInitiate = isMagicInitiateFamily(feat)
	const spellAbilityOptions = choice?.spellcastingAbilityOptions ?? null
	const weaponMaster = isWeaponMasterFeat(feat)
	const elementalAdept = isElementalAdept(feat)
	const optionChoice = featOptionChoice(feat)
	if (!magicInitiate && !weaponMaster && !elementalAdept && !optionChoice && !hasProficiencyChoice && !spellAbilityOptions && loadError === null) return null

	const showNote = laterNote && (hasProficiencyChoice || weaponMaster || elementalAdept || optionChoice !== null || (magicInitiate && !magicInitiateRequired))

	return (
		<fieldset className="feat-sub-choices">
			{legend && <legend>{legend}</legend>}
			{showNote && <p className="feat-sub-choices__later">{LATER_CHOICE_NOTE}</p>}
			{magicInitiate && (
				<MagicInitiateSubPicker
					fixedClass={magicInitiateFixedClass(feat)}
					magicInitiate={value.magicInitiate ?? null}
					chosenAbility={value.chosenAbility}
					alreadyKnown={alreadyKnown}
					listsTaken={held.magicInitiateLists ?? []}
					ownPickerKey={featSpellPickerKey(feat.name)}
					radioName={`${idPrefix}-magic-initiate-class`}
					onChangeMagicInitiate={(magicInitiate) => onChange({ ...value, magicInitiate })}
					onSelectAbility={(chosenAbility) => onChange({ ...value, chosenAbility })}
				/>
			)}
			{spellAbilityOptions && (
				<label className="feat-asi-picker__feat-ability">
					Spellcasting ability
					<select value={value.chosenAbility ?? ''} onChange={(event) => onChange({ ...value, chosenAbility: event.target.value as Ability })}>
						<option value="" disabled>
							Choose an ability
						</option>
						{spellAbilityOptions.map((ability) => (
							<option key={ability} value={ability}>
								{ABILITY_LABEL[ability]}
							</option>
						))}
					</select>
				</label>
			)}
			{loadError !== null && <p className="error">Could not load this feat&rsquo;s choices: {loadError}</p>}
			{choice && hasProficiencyChoice && <ProficiencySlots feat={feat} choice={choice} value={value} onChange={onChange} held={held} />}
			{weaponMaster && <WeaponMasterSelect value={value} onChange={onChange} mastery={held.mastery} />}
			{elementalAdept && <DamageTypeSelect value={value} onChange={onChange} taken={held.damageTypes ?? []} />}
			{optionChoice && <FeatOptionSelects choice={optionChoice} value={value} onChange={onChange} held={held} alreadyKnown={alreadyKnown} />}
		</fieldset>
	)
}

/** D495: one weapon kind; the feat lets the player change it after a Long Rest, so Manage Feats keeps it editable. */
function WeaponMasterSelect({ value, onChange, mastery }: { value: FeatChoiceDetails; onChange: (details: FeatChoiceDetails) => void; mastery: FeatChoiceHeld['mastery'] }): ReactNode {
	const [loaded, setLoaded] = useState<{ pool: WeaponMasterPool } | { error: string } | null>(null)
	useEffect(() => {
		let cancelled = false
		loadWeaponMasterPool()
			.then((pool) => {
				if (!cancelled) setLoaded({ pool })
			})
			.catch((error: unknown) => {
				if (!cancelled) setLoaded({ error: error instanceof Error ? error.message : String(error) })
			})
		return () => {
			cancelled = true
		}
	}, [])

	if (loaded && 'error' in loaded) return <p className="error">Could not load the weapons: {loaded.error}</p>
	const own = value.masteryWeapon
	const weapons = loaded && mastery ? loaded.pool(mastery.character) : []
	return (
		<label className="feat-asi-picker__feat-ability">
			Weapon mastery
			<select
				value={own ?? ''}
				onChange={(event) => {
					const { masteryWeapon: _previous, ...rest } = value
					onChange(event.target.value ? { ...rest, masteryWeapon: event.target.value } : rest)
				}}
			>
				<option value="">— weapon not chosen —</option>
				{own !== undefined && !weapons.some((weapon) => weapon.name === own) && (
					<option value={own}>
						{own}
						{loaded ? ' (not proficient)' : ''}
					</option>
				)}
				{weapons.map(({ name, masteryFull }) => {
					const taken = name !== own && mastery!.chosen.includes(name)
					return (
						<option key={name} value={name} disabled={taken}>
							{name} — {masteryFull}
							{taken ? ' (already mastered)' : ''}
						</option>
					)
				})}
			</select>
		</label>
	)
}

function DamageTypeSelect({ value, onChange, taken }: { value: FeatChoiceDetails; onChange: (details: FeatChoiceDetails) => void; taken: readonly string[] }): ReactNode {
	return (
		<label className="feat-asi-picker__feat-ability">
			Damage type
			<select
				value={value.damageType ?? ''}
				onChange={(event) => {
					const { damageType: _previous, ...rest } = value
					onChange(event.target.value ? { ...rest, damageType: event.target.value } : rest)
				}}
			>
				<option value="">— damage type not chosen —</option>
				{ELEMENTAL_ADEPT_TYPES.map((type) => {
					const held = type !== value.damageType && taken.includes(type)
					return (
						<option key={type} value={type} disabled={held}>
							{type}
							{held ? ' (already chosen)' : ''}
						</option>
					)
				})}
			</select>
		</label>
	)
}

/** D502: the Fighting Style, the two Metamagic options or the invocation a TCE feat teaches. */
function FeatOptionSelects({
	choice,
	value,
	onChange,
	held,
	alreadyKnown,
}: {
	choice: FeatOptionChoice
	value: FeatChoiceDetails
	onChange: (details: FeatChoiceDetails) => void
	held: FeatChoiceHeld
	alreadyKnown: readonly KnownSpell[]
}): ReactNode {
	const [loaded, setLoaded] = useState<{ pool: FeatOptionCandidate[] } | { error: string } | null>(null)
	const character = held.mastery?.character
	// The draft is rebuilt on every render; only these parts decide which invocations are open.
	const poolKey = JSON.stringify([choice.featureType, character?.classes, character?.optionalFeatureChoices, alreadyKnown.map((spell) => spell.name)])
	useEffect(() => {
		let cancelled = false
		loadFeatOptionPool(choice, character, alreadyKnown)
			.then((pool) => {
				if (!cancelled) setLoaded({ pool })
			})
			.catch((error: unknown) => {
				if (!cancelled) setLoaded({ error: error instanceof Error ? error.message : String(error) })
			})
		return () => {
			cancelled = true
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps -- read through poolKey.
	}, [poolKey])

	if (loaded && 'error' in loaded) return <p className="error">Could not load the options: {loaded.error}</p>
	const chosen = value.options ?? []
	const pool = [...(loaded?.pool ?? [])].sort((a, b) => compareText(a.option.name, b.option.name))
	const keyOf = (option: { name: string; source: string }) => `${option.name}|${option.source}`
	const title = choice.label.charAt(0).toUpperCase() + choice.label.slice(1)
	return Array.from({ length: choice.count }, (_, index) => {
		const own = chosen[index]
		return (
			<label key={index} className="feat-asi-picker__feat-ability">
				{choice.count > 1 ? `${title} ${index + 1}` : title}
				<select
					value={own ? keyOf(own) : ''}
					onChange={(event) => {
						const picked = pool.find(({ option }) => keyOf(option) === event.target.value)?.option
						const options = setAt(chosen, index, picked ? { name: picked.name, source: picked.source } : null)
						const { options: _previous, ...rest } = value
						onChange(options.length > 0 ? { ...rest, options } : rest)
					}}
				>
					<option value="">— {choice.label} not chosen —</option>
					{own && !pool.some(({ option }) => keyOf(option) === keyOf(own)) && <option value={keyOf(own)}>{own.name}</option>}
					{pool.map(({ option, reason }) => {
						const isOwn = own !== undefined && keyOf(own) === keyOf(option)
						const taken = !isOwn && (chosen.some((other) => other.name === option.name) || (held.options ?? []).includes(option.name))
						const note = taken ? 'already chosen' : reason
						return (
							<option key={keyOf(option)} value={keyOf(option)} disabled={!isOwn && note !== null}>
								{option.name}
								{note ? ` (${note})` : ''}
							</option>
						)
					})}
				</select>
			</label>
		)
	})
}

function ProficiencySlots({
	feat,
	choice,
	value,
	onChange,
	held,
}: {
	feat: { name: string; source: string }
	choice: FeatProficiencyChoice
	value: FeatChoiceDetails
	onChange: (details: FeatChoiceDetails) => void
	held: FeatChoiceHeld
}): ReactNode {
	const { shape, toolOptions, languages } = choice
	const picks = value.proficiencies ?? {}
	const skills = picks.skills ?? []
	const tools = picks.tools ?? []
	const chosenLanguages = picks.languages ?? []
	const expertise = picks.expertise ?? []
	const heldSkill = (skill: string) => held.heldSkills.find((entry) => entry.skill.toLowerCase() === skill)
	const takenTools = (own: string | undefined) => new Set([...held.heldTools, ...tools.filter((tool) => tool !== own)].map((tool) => tool.toLowerCase()))

	function update(next: FeatChoiceProficiencies): void {
		// D159: expertise may sit on this feat's own skill, but not on one it no longer grants.
		const proficient = new Set([...held.heldSkills.map((entry) => entry.skill.toLowerCase()), ...shape.fixedSkills, ...(next.skills ?? [])])
		const kept: FeatChoiceProficiencies = {
			...(next.skills?.length ? { skills: next.skills } : {}),
			...(next.tools?.length ? { tools: next.tools } : {}),
			...(next.languages?.length ? { languages: next.languages } : {}),
			...(next.expertise?.filter((skill) => proficient.has(skill)).length ? { expertise: next.expertise.filter((skill) => proficient.has(skill)) } : {}),
		}
		const { proficiencies: _dropped, ...rest } = value
		onChange(Object.keys(kept).length > 0 ? { ...rest, proficiencies: kept } : rest)
	}

	function skillOptions(from: readonly string[], own: string | undefined): ReactNode {
		return from.map((skill) => {
			const source = heldSkill(skill)
			// D501: Keen Mind and Observant turn a held skill into Expertise; one that already has it gains nothing.
			const upgrade = upgradesHeldSkill(feat) && source !== undefined && !heldExpertise.includes(skill)
			return (
				<option key={skill} value={skill} disabled={skill !== own && ((source !== undefined && !upgrade) || skills.includes(skill))}>
					{skillLabel(skill)}
					{source ? ` (from ${source.source}${upgrade ? ', gives Expertise' : ''})` : ''}
				</option>
			)
		})
	}

	const slot = (label: string, count: number, index: number) => `${feat.name} ${label}${count > 1 ? ` ${index + 1}` : ''}`
	const range = (count: number) => Array.from({ length: count }, (_, index) => index)

	const mixed = [...skills.map((skill) => `skill:${skill}`), ...tools.map((tool) => `tool:${tool}`)]
	const heldExpertise = held.heldExpertise.map((skill) => skill.toLowerCase())
	const expertisePool = ALL_SKILLS.filter(
		(skill) => (heldSkill(skill) !== undefined || shape.fixedSkills.includes(skill) || skills.includes(skill)) && !heldExpertise.includes(skill),
	)

	return (
		<ul className="feat-sub-choices__slots">
			{shape.skills &&
				range(shape.skills.count).map((index) => (
					<li key={`skill-${index}`}>
						<select aria-label={slot('skill', shape.skills!.count, index)} value={skills[index] ?? ''} onChange={(event) => update({ ...picks, skills: setAt(skills, index, event.target.value || null) })}>
							<option value="">— skill not chosen —</option>
							{skillOptions(shape.skills!.from, skills[index])}
						</select>
					</li>
				))}
			{shape.tools &&
				range(shape.tools.count).map((index) => (
					<li key={`tool-${index}`}>
						<select aria-label={slot('tool', shape.tools!.count, index)} value={tools[index] ?? ''} onChange={(event) => update({ ...picks, tools: setAt(tools, index, event.target.value || null) })}>
							<option value="">— tool not chosen —</option>
							{toolChoiceOptions(toolOptions, takenTools(tools[index]), tools[index]).map((tool) => (
								<option key={tool} value={tool}>
									{tool}
								</option>
							))}
						</select>
					</li>
				))}
			{range(shape.skillsOrTools).map((index) => {
				const own = mixed[index]
				const choose = (key: string): void => {
					const next = setAt(mixed, index, key || null)
					update({ ...picks, skills: next.filter((k) => k.startsWith('skill:')).map((k) => k.slice(6)), tools: next.filter((k) => k.startsWith('tool:')).map((k) => k.slice(5)) })
				}
				return (
					<li key={`mixed-${index}`}>
						<select aria-label={slot('skill or tool', shape.skillsOrTools, index)} value={own ?? ''} onChange={(event) => choose(event.target.value)}>
							<option value="">— skill or tool not chosen —</option>
							<optgroup label="Skill">
								{ALL_SKILLS.map((skill) => {
									const source = heldSkill(skill)
									return (
										<option key={skill} value={`skill:${skill}`} disabled={own !== `skill:${skill}` && (source !== undefined || skills.includes(skill))}>
											{skillLabel(skill)}
											{source ? ` (from ${source.source})` : ''}
										</option>
									)
								})}
							</optgroup>
							<optgroup label="Tool">
								{toolChoiceOptions(toolOptions, takenTools(own?.slice(5)), own?.startsWith('tool:') ? own.slice(5) : undefined).map((tool) => (
									<option key={tool} value={`tool:${tool}`}>
										{tool}
									</option>
								))}
							</optgroup>
						</select>
					</li>
				)
			})}
			{range(shape.languages).map((index) => {
				const own = chosenLanguages[index]
				const taken = new Set([...held.knownLanguages, ...chosenLanguages.filter((language) => language !== own).map((language) => language.name)].map((name) => name.toLowerCase()))
				return (
					<li key={`language-${index}`}>
						<select
							aria-label={slot('language', shape.languages, index)}
							value={own ? `${own.name}|${own.source}` : ''}
							onChange={(event) => {
								const entry = languages.find((language) => `${language.name}|${language.source}` === event.target.value)
								update({ ...picks, languages: setAt(chosenLanguages, index, entry ? { name: entry.name, source: entry.source } : null) })
							}}
						>
							<option value="">— language not chosen —</option>
							{featureLanguageOptions(languages, taken, own?.name).map((language) => (
								<option key={`${language.name}|${language.source}`} value={`${language.name}|${language.source}`}>
									{language.name}
								</option>
							))}
						</select>
					</li>
				)
			})}
			{range(shape.expertise).map((index) => (
				<li key={`expertise-${index}`}>
					<select aria-label={slot('expertise', shape.expertise, index)} value={expertise[index] ?? ''} onChange={(event) => update({ ...picks, expertise: setAt(expertise, index, event.target.value || null) })}>
						<option value="">— expertise not chosen —</option>
						{expertisePool.map((skill) => (
							<option key={skill} value={skill} disabled={skill !== expertise[index] && expertise.includes(skill)}>
								{skillLabel(skill)}
							</option>
						))}
					</select>
				</li>
			))}
		</ul>
	)
}

type MagicInitiateLoadState =
	| { status: 'loading' }
	| { status: 'ready'; spells: ClassSpellListSpell[] }
	| { status: 'error'; message: string }

/**
 * Magic Initiate's own picker (slice d5b-2): choose ONE class list, then
 * exactly 2 cantrips + 1 level-1 spell from that same list — the SpellPicker/
 * slice d2 pattern, reused here with the feat's own fixed counts instead of
 * spell-slot-derived ones. Guided (task instructions): only the chosen
 * class's cantrips/level-1 spells are ever offered. The ability choice reuses
 * the shared `chosenAbility` slot on the feat entry (D57), just with its own
 * narrower int/wis/cha option set (MAGIC_INITIATE_ABILITY_OPTIONS) rather
 * than the half-feat ABILITIES list, since it lives in `additionalSpells`,
 * not the half-feat `ability` field featAbilityChoiceOptions reads.
 */
function MagicInitiateSubPicker({
	fixedClass,
	magicInitiate: stored,
	chosenAbility,
	alreadyKnown,
	listsTaken,
	ownPickerKey,
	radioName,
	onChangeMagicInitiate,
	onSelectAbility,
}: {
	/** A background's "Magic Initiate; <Class>" names its list; base Magic Initiate leaves it to the player. */
	fixedClass: { className: string; classSource: string } | null
	magicInitiate: MagicInitiateChoice | null
	chosenAbility: Ability | undefined
	alreadyKnown: readonly KnownSpell[]
	listsTaken: readonly { className: string; origin: string }[]
	ownPickerKey: string
	radioName: string
	onChangeMagicInitiate: (value: MagicInitiateChoice) => void
	onSelectAbility: (ability: Ability) => void
}): ReactNode {
	const [state, setState] = useState<MagicInitiateLoadState>({ status: 'loading' })
	const magicInitiate = stored ?? (fixedClass ? { ...fixedClass, cantrips: [], spell: null } : null)
	const className = magicInitiate?.className ?? null
	const classSource = magicInitiate?.classSource ?? null

	useEffect(() => {
		if (!className || !classSource) return
		let cancelled = false
		setState({ status: 'loading' })
		loadClassSpellList(className, classSource)
			.then((spells) => {
				if (!cancelled) setState({ status: 'ready', spells })
			})
			.catch((error: unknown) => {
				if (!cancelled) setState({ status: 'error', message: error instanceof Error ? error.message : String(error) })
			})
		return () => {
			cancelled = true
		}
	}, [className, classSource])

	function selectClass(option: { className: string; classSource: string }): void {
		// A new class list clears any picks made against the previous one — they're not valid against this list.
		onChangeMagicInitiate({ className: option.className, classSource: option.classSource, cantrips: [], spell: null })
	}

	const cantrips = magicInitiate?.cantrips ?? []
	const chosenSpell = magicInitiate?.spell ?? null

	function toggleCantrip(candidate: ClassSpellListSpell): void {
		if (!magicInitiate) return
		const isChosen = cantrips.some((c) => c.name === candidate.name && c.source === candidate.source)
		if (isChosen) {
			onChangeMagicInitiate({
				...magicInitiate,
				cantrips: cantrips.filter((c) => !(c.name === candidate.name && c.source === candidate.source)),
			})
			return
		}
		if (cantrips.length >= 2) return
		onChangeMagicInitiate({ ...magicInitiate, cantrips: [...cantrips, { name: candidate.name, source: candidate.source }] })
	}

	function toggleSpell(candidate: ClassSpellListSpell): void {
		if (!magicInitiate) return
		const isChosen = chosenSpell !== null && chosenSpell.name === candidate.name && chosenSpell.source === candidate.source
		onChangeMagicInitiate({ ...magicInitiate, spell: isChosen ? null : { name: candidate.name, source: candidate.source } })
	}

	return (
		<div className="feat-asi-picker__magic-initiate">
			{!fixedClass && (
				<fieldset>
					<legend>Class list</legend>
					{MAGIC_INITIATE_CLASS_OPTIONS.map((option) => {
						const takenBy = listsTaken.filter((list) => list.className === option.className).map((list) => list.origin)
						const checked = className === option.className
						return (
							<label key={option.className}>
								<input type="radio" name={radioName} checked={checked} disabled={!checked && takenBy.length > 0} onChange={() => selectClass(option)} />
								{option.className}
								{takenBy.length > 0 && <span className="feat-asi-picker__already-known"> (already chosen: {takenBy.join(', ')})</span>}
							</label>
						)
					})}
				</fieldset>
			)}

			{magicInitiate && state.status === 'ready' && (
				<>
					<div className="feat-asi-picker__magic-initiate-section">
						<p>{cantrips.length} of 2 cantrips chosen.</p>
						<ul className="feat-asi-picker__magic-initiate-list">
							{state.spells
								.filter((candidate) => candidate.level === 0)
								.map((candidate) => {
									const checked = cantrips.some((c) => c.name === candidate.name && c.source === candidate.source)
									const atLimit = !checked && cantrips.length >= 2
									const known = knownSpellReason(alreadyKnown, candidate, ownPickerKey)
									return (
										<li key={`${candidate.name}|${candidate.source}`}>
											<label>
												<input type="checkbox" checked={checked} disabled={!checked && (atLimit || known !== null)} onChange={() => toggleCantrip(candidate)} />
												{candidate.name}
												{known !== null && <span className="feat-asi-picker__already-known"> {knownSpellNote(known)}</span>}
											</label>
										</li>
									)
								})}
						</ul>
					</div>

					<div className="feat-asi-picker__magic-initiate-section">
						<p>{chosenSpell ? 1 : 0} of 1 level-1 spell chosen.</p>
						<ul className="feat-asi-picker__magic-initiate-list">
							{state.spells
								.filter((candidate) => candidate.level === 1)
								.map((candidate) => {
									const checked = chosenSpell !== null && chosenSpell.name === candidate.name && chosenSpell.source === candidate.source
									const atLimit = !checked && chosenSpell !== null
									const known = knownSpellReason(alreadyKnown, candidate, ownPickerKey)
									return (
										<li key={`${candidate.name}|${candidate.source}`}>
											<label>
												<input type="checkbox" checked={checked} disabled={!checked && (atLimit || known !== null)} onChange={() => toggleSpell(candidate)} />
												{candidate.name}
												{known !== null && <span className="feat-asi-picker__already-known"> {knownSpellNote(known)}</span>}
											</label>
										</li>
									)
								})}
						</ul>
					</div>
				</>
			)}

			{magicInitiate && state.status === 'error' && <p className="error">Could not load spells: {state.message}</p>}

			<label className="feat-asi-picker__feat-ability">
				Ability
				<select value={chosenAbility ?? ''} onChange={(event) => onSelectAbility(event.target.value as Ability)}>
					<option value="" disabled>
						Choose an ability
					</option>
					{MAGIC_INITIATE_ABILITY_OPTIONS.map((ability) => (
						<option key={ability} value={ability}>
							{ABILITY_LABEL[ability]}
						</option>
					))}
				</select>
			</label>
		</div>
	)
}
