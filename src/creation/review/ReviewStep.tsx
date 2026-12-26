import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { ABILITIES, type Ability } from '../../abilities/abilityScores'
import { AbilityScoreTable } from '../../abilities/AbilityScoreTable'
import { ABILITY_ABBREVIATIONS } from '../../calculation/abilityAbbreviations'
import { skillLabel } from '../../calculation/skills'
import type { FeatEffectEntry } from '../../calculation/featEffects'
import { featOriginLabel, type FeatInstance } from '../../featAsi/featInstances'
import { ResolvedEntries } from '../../featureResolver/ResolvedEntries'
import type { ResolverData } from '../../featureResolver'
import { StartingTable } from '../../inventory/StartingTable'
import type { LevelGains } from '../../levelUp/levelGains'
import { loadFeatEffectEntries } from '../../sheet/sheetData'
import { loadGrantedClassFeatures } from '../../sheet/grantedClassFeatures'
import { UnresolvedValue } from '../../sheet/ValueBreakdown'
import { countedNames, lostCopies } from '../../optionalFeatures/optionSwap'
import { bookPickFeatureNote } from '../../spells/wizardBookPicks'
import { choiceNames, type AbilityIncreaseMap, type Character, type CharacterInventoryItem, type FeatAsiChoice } from '../../storage/character'
import type { ClassFields, UnfinishedClass, WizardData, WizardStep } from '../wizardState'

/** W-9 (D295–D300): the Review step — a portrait header, then one card per part of the character. Display only; every value is computed by CharacterWizard. */
export interface ReviewProficiencies {
	skills: string[]
	expertise: string[]
	armor: string[]
	weapons: string[]
	tools: string[]
	languages: string[]
}

/** One class's own spell picks, as the Spells card lists them. */
export type ReviewSpellClass = Pick<ClassFields, 'spellChoices' | 'subclassSpellChoices' | 'classOptionalFeatureChoices' | 'fightingStyleSpells'> & { className: string }

/** Every spell one class's options and Fighting Style teach; `level` 1 stands for any leveled pick. */
function pickedOutsideTheList(cls: Omit<ReviewSpellClass, 'className'>): { option: { name: string; source: string; level: number }[]; style: { name: string; source: string; level: number }[] } {
	const leveled = (pick: { cantrips: readonly { name: string; source: string }[]; spells: readonly { name: string; source: string }[] }) => [
		...pick.cantrips.map((spell) => ({ ...spell, level: 0 })),
		...pick.spells.map((spell) => ({ ...spell, level: 1 })),
	]
	return {
		option: cls.classOptionalFeatureChoices.flatMap((entry) => (entry.spellChoices ?? []).flatMap(leveled)),
		style: cls.fightingStyleSpells ? leveled(cls.fightingStyleSpells) : [],
	}
}

function spellRows(cls: ReviewSpellClass, speciesCantrip: string | null): { label: string; names: string[] }[] {
	const { option, style } = pickedOutsideTheList(cls)
	const levels = [...new Set(cls.spellChoices.filter((pick) => pick.level > 0).map((pick) => pick.level))].sort((a, b) => a - b)
	return [
		{
			label: 'Cantrips',
			names: [...[...cls.spellChoices, ...option, ...style].filter((pick) => pick.level === 0).map((pick) => pick.name), ...(speciesCantrip ? [speciesCantrip] : [])],
		},
		...levels.map((level) => ({ label: `Level ${level}`, names: cls.spellChoices.filter((pick) => pick.level === level).map((pick) => pick.name) })),
		{ label: 'From class options', names: option.filter((pick) => pick.level > 0).map((pick) => pick.name) },
		{ label: 'Subclass', names: cls.subclassSpellChoices.map((pick) => pick.name) },
	].filter((row) => row.names.length > 0)
}

function signed(value: number): string {
	return value >= 0 ? `+${value}` : `−${Math.abs(value)}`
}

function listOf(names: readonly string[]): string {
	return names.length > 0 ? names.join(', ') : '—'
}

/** D307: a lost proficiency is worded as before; the other two reasons name what is actually wrong. */
function staleExpertiseText(stale: readonly { skill: string; reason: 'proficiency' | 'taken' | 'restricted' }[]): string {
	const of = (reason: 'proficiency' | 'taken' | 'restricted') => stale.filter((entry) => entry.reason === reason).map((entry) => skillLabel(entry.skill))
	const lost = of('proficiency')
	const taken = of('taken')
	const restricted = of('restricted')
	return [
		lost.length > 0 ? `Expertise in ${lost.join(' and ')} needs ${lost.length === 1 ? 'a proficiency' : 'proficiencies'} you no longer have.` : '',
		taken.length > 0 ? `${taken.join(' and ')} already has Expertise from another source.` : '',
		restricted.length > 0 ? `Expertise in ${restricted.join(' and ')} is not in this class's allowed list.` : '',
	]
		.filter((sentence) => sentence !== '')
		.join(' ')
}

function Row({ label, children }: { label: string; children: ReactNode }): ReactNode {
	return (
		<div className="review__row">
			<div className="review__label">{label}</div>
			<div className="review__text">{children}</div>
		</div>
	)
}

/** D298: the heading is a button only while its step is in this walk; a level up leaves out the steps it adds nothing to. */
function CardHeading({ title, step, steps, onGoTo }: { title: string; step: WizardStep; steps: readonly WizardStep[]; onGoTo: (step: WizardStep) => void }): ReactNode {
	return (
		<h3>
			{steps.includes(step) ? (
				<button type="button" className="review__heading-link" onClick={() => onGoTo(step)}>
					{title}
				</button>
			) : (
				title
			)}
		</h3>
	)
}

/** The sheet's Features & Traits row (same classes, same ResolvedEntries), without use boxes. */
function NewFeatureRow({
	name,
	note,
	entries,
	loading,
	resolverData,
}: {
	name: string
	note?: string | null
	entries: unknown[] | undefined
	loading: boolean
	resolverData: ResolverData
}): ReactNode {
	const [open, setOpen] = useState(false)
	return (
		<li className="sheet__group-row">
			<div className="sheet__group-row-line">
				<button type="button" className="sheet__group-row-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
					<span className="sheet__group-row-arrow" aria-hidden="true">
						{open ? '▾' : '▸'}
					</span>
					<span className="sheet__group-row-name">{name}</span>
				</button>
				{note && <span className="review__feature-note">{note}</span>}
			</div>
			{open && (
				<div className="sheet__group-row-text">
					{entries ? <ResolvedEntries entries={entries} data={resolverData} /> : loading ? <p>Loading…</p> : <UnresolvedValue reason={`No text found for "${name}".`} />}
				</div>
			)}
		</li>
	)
}

/** The text of the features this level grants, by feature id — loaded for the draft character the same way the sheet loads it. */
function useFeatureEntries(draft: Character, wanted: boolean): { byId: Map<string, unknown[]>; loading: boolean } {
	const key = JSON.stringify(draft.classes)
	const [loaded, setLoaded] = useState<{ key: string; byId: Map<string, unknown[]> } | null>(null)
	useEffect(() => {
		if (!wanted) return
		let cancelled = false
		loadGrantedClassFeatures(draft)
			.then((features) => {
				if (!cancelled) setLoaded({ key, byId: new Map(features.map((feature) => [feature.id, feature.entries])) })
			})
			.catch(() => {
				// D43: the row says its text was not found rather than staying on "Loading…".
				if (!cancelled) setLoaded({ key, byId: new Map() })
			})
		return () => {
			cancelled = true
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the draft's classes (class, subclass, level), not the object rebuilt each render.
	}, [key, wanted])
	return { byId: loaded?.key === key ? loaded.byId : new Map(), loading: wanted && loaded?.key !== key }
}

function featLabel(instance: FeatInstance): string {
	return instance.origin === 'asi' ? `Level ${instance.level}` : featOriginLabel(instance)
}

export function ReviewStep({
	data,
	baseline,
	speciesLabel,
	levelUp,
	draft,
	abilityDraft,
	resolverData,
	proficiencies,
	feats,
	maxHp,
	hitDice,
	hpGain,
	maxHpOverride,
	startingInventory,
	staleExpertise,
	steps,
	onGoTo,
	saveError,
	classLine,
	unfinishedClasses = [],
	loadErrors = [],
	classOptionLabels = {},
	otherSpellClasses = null,
}: {
	/** The other classes of a multiclass character with their spell picks; null shows the one class without a heading. */
	otherSpellClasses?: readonly ReviewSpellClass[] | null
	/** D378: the option step's title per featureType ("Eldritch Invocations"); a type missing here or without a name reads "Class options". */
	classOptionLabels?: Readonly<Record<string, string | null>>
	/** D337: data a multiclass Edit could not load; any blocks the save. */
	loadErrors?: readonly string[]
	/** D329/D415: every class with its level and subclass after a multiclass level up ("Warlock 6 (Fiend Patron) / Sorcerer 4"); absent shows the wizard's one class. */
	classLine?: string
	/** D333: the held classes of a multiclass Edit whose own picks are unfinished; any blocks the save. */
	unfinishedClasses?: readonly UnfinishedClass[]
	data: WizardData
	/** The seeded data of an edit or level up, for "spells added in this level up". */
	baseline: WizardData
	speciesLabel: string
	levelUp?: LevelGains
	/** The draft character at the target class, subclass and level — what the new features' text is looked up for. */
	draft: Character
	/** The draft the Ability scores step's table reads (no item bonuses). */
	abilityDraft: Character
	resolverData: ResolverData
	proficiencies: ReviewProficiencies
	feats: readonly FeatInstance[]
	/** Null until the maximum has loaded. */
	maxHp: number | null
	hitDice: string | null
	/** Level up only: the maximum now minus the maximum before. */
	hpGain: number | null
	/** D305: a manual maximum is on both sides of a level up, so a gain would read +0. */
	maxHpOverride: number | null
	/** Creation only; null leaves the card out. */
	startingInventory: { inventory: CharacterInventoryItem[]; currencyCopper: number } | null
	/** Expertise picks that no longer fit the pool: proficiency lost, already given by a fixed source or a feat's choice, or outside the class's allowed list. */
	staleExpertise: { skill: string; reason: 'proficiency' | 'taken' | 'restricted' }[]
	steps: readonly WizardStep[]
	onGoTo: (step: WizardStep) => void
	saveError: string | null
}): ReactNode {
	const [featEffects, setFeatEffects] = useState<FeatEffectEntry[] | undefined>(undefined)
	useEffect(() => {
		let cancelled = false
		loadFeatEffectEntries()
			.then((entries) => {
				if (!cancelled) setFeatEffects(entries)
			})
			.catch(() => {
				/* The table's ASI / Feats row stays "—"; the Ability scores step shows no such row either. */
			})
		return () => {
			cancelled = true
		}
	}, [])
	const entries = useFeatureEntries(draft, levelUp !== undefined && levelUp.newFeatures.length > 0)

	const classChoice = data.classChoice
	const classLabel = classChoice ? `${classChoice.className} ${classChoice.level}${data.subclass ? ` (${data.subclass.name})` : ''}` : ''
	const identity = [speciesLabel, classLine ?? classLabel, data.backgroundChoice?.name ?? ''].filter((part) => part !== '')

	const pickKey = (pick: { name: string; source: string }) => `${pick.name}|${pick.source}`
	const speciesCantrip = data.speciesCantrip ? `${data.speciesCantrip.name} (${speciesLabel || 'species'})` : null
	// A multiclass character lists every class under its own name; the species cantrip, no class's own, gets its own block there.
	const spellGroups = [
		{ heading: otherSpellClasses ? (classChoice?.className ?? null) : null, rows: spellRows({ ...data, className: classChoice?.className ?? '' }, otherSpellClasses ? null : speciesCantrip) },
		...(otherSpellClasses ?? []).map((cls) => ({ heading: cls.className, rows: spellRows(cls, null) })),
		...(otherSpellClasses && speciesCantrip ? [{ heading: 'Species', rows: [{ label: 'Cantrips', names: [speciesCantrip] }] }] : []),
	].filter((group) => group.rows.length > 0)

	// D306: spells from class options and the Fighting Style (D419) taken at this level count too.
	const chosenSpells = (source: WizardData) => {
		const { option, style } = pickedOutsideTheList(source)
		return [...source.spellChoices, ...source.subclassSpellChoices, ...option, ...style]
	}
	const knownBefore = new Set(chosenSpells(baseline).map(pickKey))
	const spellsAdded = chosenSpells(data).filter((pick) => !knownBefore.has(pickKey(pick))).map((pick) => pick.name)

	const classOptions = data.classOptionalFeatureChoices
		.filter((entry) => entry.choices.length > 0)
		.map((entry) => ({ featureType: entry.featureType, label: classOptionLabels[entry.featureType] ?? 'Class options', names: countedNames(choiceNames(entry.choices)) }))
	// D382: per copy, so a second Lessons of the First Ones counts as added.
	// D391: symmetric with optionsRemoved below (runes, maneuvers, Fighting Style).
	const optionsAdded = countedNames([
		...data.classOptionalFeatureChoices.flatMap((entry) =>
			lostCopies(choiceNames(entry.choices), choiceNames(baseline.classOptionalFeatureChoices.find((before) => before.featureType === entry.featureType)?.choices)),
		),
		...lostCopies(data.optionalFeatureChoices, baseline.optionalFeatureChoices),
		...(data.fightingStyle !== null && baseline.fightingStyle !== data.fightingStyle ? [data.fightingStyle] : []),
		...lostCopies(data.classFeatureChoices.map((choice) => choice.optionName), baseline.classFeatureChoices.map((choice) => choice.optionName)),
	])

	// D390: what a swap took away, per copy; WizardData does not store which pick replaced which (D378).
	const optionsRemoved = countedNames([
		...baseline.classOptionalFeatureChoices.flatMap((before) =>
			lostCopies(choiceNames(before.choices), choiceNames(data.classOptionalFeatureChoices.find((entry) => entry.featureType === before.featureType)?.choices)),
		),
		...lostCopies(baseline.optionalFeatureChoices, data.optionalFeatureChoices),
		...(baseline.fightingStyle !== null && baseline.fightingStyle !== data.fightingStyle ? [baseline.fightingStyle] : []),
		...lostCopies(baseline.classFeatureChoices.map((choice) => choice.optionName), data.classFeatureChoices.map((choice) => choice.optionName)),
	])

	const increaseText = (increases: AbilityIncreaseMap): string =>
		Object.entries(increases)
			.map(([ability, amount]) => `${ABILITY_ABBREVIATIONS[ability as Ability].toUpperCase()} ${signed(amount)}`)
			.join(', ')
	const asiChoices = data.featAsiChoices.filter((choice): choice is Extract<FeatAsiChoice, { kind: 'asi' }> => choice.kind === 'asi')
	const levelChoice = levelUp ? data.featAsiChoices.find((choice) => choice.level === levelUp.level) : undefined
	const levelChoiceText = !levelChoice ? null : levelChoice.kind === 'asi' ? increaseText(levelChoice.increases) : levelChoice.name
	const base = Object.fromEntries(ABILITIES.map((ability) => [ability, data.abilityScores?.scores[ability] ?? null])) as Record<Ability, number | null>

	return (
		<div className="wizard__panel review" role="region" aria-label="Review">
			<div className="review__header">
				<div className="review__portrait">
					{data.portrait ? (
						<img src={data.portrait} alt={data.name.trim() ? `Portrait of ${data.name}` : 'Portrait'} />
					) : (
						data.name.trim() !== '' && <span aria-hidden="true">{data.name.trim().charAt(0).toUpperCase()}</span>
					)}
				</div>
				<div className="review__identity">
					<h2 className="review__name">{data.name}</h2>
					<p className="review__line">{identity.join(' · ')}</p>
				</div>
			</div>

			{staleExpertise.length > 0 && (
				<p className="expertise-picker__stale review__stale" role="alert">
					<span>{staleExpertiseText(staleExpertise)}</span>
					{/* D304: a level up without an Expertise step cannot reach it; the character is fixed in Edit Character. */}
					{steps.includes('expertise') ? (
						<button type="button" className="btn--accent-outline" onClick={() => onGoTo('expertise')}>
							Go to Expertise
						</button>
					) : (
						<span>Fix it in Edit Character.</span>
					)}
				</p>
			)}

			{loadErrors.map((message) => (
				<p key={message} className="review__unfinished" role="alert">
					{message}
				</p>
			))}

			{unfinishedClasses.map((cls) => (
				<p key={`${cls.className}|${cls.classSource}`} className="review__unfinished" role="alert">
					{cls.className} has unfinished choices: {cls.missing.join(', ')}. Switch to {cls.className} in step Class to finish them.
				</p>
			))}

			{levelUp && (
				<section className="review__card" aria-label={`Level ${levelUp.level} — What's new`}>
					<h3>Level {levelUp.level} — What&rsquo;s new</h3>
					{levelUp.newFeatures.length > 0 && (
						<ul className="review__features">
							{levelUp.newFeatures.map((feature) => (
								<NewFeatureRow
									key={feature.id}
									name={feature.name}
									note={bookPickFeatureNote(feature.name, levelUp.className, levelUp.classSource)}
									entries={entries.byId.get(feature.id)} loading={entries.loading} resolverData={resolverData} />
							))}
						</ul>
					)}
					{maxHpOverride !== null ? (
						<Row label="Hit points">{`Manual maximum: ${maxHpOverride}`}</Row>
					) : (
						hpGain !== null && maxHp !== null && <Row label="Hit points">{`${signed(hpGain)} → ${maxHp}`}</Row>
					)}
					{spellsAdded.length > 0 && <Row label="Spells added">{spellsAdded.join(', ')}</Row>}
					{optionsAdded.length > 0 && <Row label="Options added">{optionsAdded.join(', ')}</Row>}
					{optionsRemoved.length > 0 && <Row label="Options removed">{optionsRemoved.join(', ')}</Row>}
					{levelChoiceText && <Row label={levelChoice?.kind === 'asi' ? 'Ability score improvement' : 'Feat'}>{levelChoiceText}</Row>}
				</section>
			)}

			<section className="review__card" aria-label="Ability scores">
				<CardHeading title="Ability scores" step="abilities" steps={steps} onGoTo={onGoTo} />
				<AbilityScoreTable base={base} background={data.backgroundChoice?.abilityBonus} feats={featEffects} draft={abilityDraft} />
			</section>

			<section className="review__card" aria-label="Proficiencies">
				<CardHeading title="Proficiencies" step="languages" steps={steps} onGoTo={onGoTo} />
				<Row label="Skills">{listOf(proficiencies.skills.map(skillLabel))}</Row>
				<Row label="Expertise">{listOf(proficiencies.expertise.map(skillLabel))}</Row>
				<Row label="Armor">{listOf(proficiencies.armor)}</Row>
				<Row label="Weapons">{listOf(proficiencies.weapons)}</Row>
				<Row label="Tools">{listOf(proficiencies.tools)}</Row>
				<Row label="Languages">{listOf(proficiencies.languages)}</Row>
			</section>

			{spellGroups.length > 0 && (
				<section className="review__card" aria-label="Spells">
					<CardHeading title="Spells" step="spells" steps={steps} onGoTo={onGoTo} />
					{spellGroups.map((group) => (
						<Fragment key={group.heading ?? ''}>
							{group.heading && <h4 className="review__class">{group.heading}</h4>}
							{group.rows.map((row) => (
								<Row key={row.label} label={row.label}>
									{row.names.join(', ')}
								</Row>
							))}
						</Fragment>
					))}
				</section>
			)}

			{classOptions.length > 0 && (
				<section className="review__card" aria-label="Class options">
					<CardHeading title="Class options" step="classOptionalFeatures" steps={steps} onGoTo={onGoTo} />
					{classOptions.map((entry) => (
						<Row key={entry.featureType} label={entry.label}>
							{entry.names.join(', ')}
						</Row>
					))}
				</section>
			)}

			{(feats.length > 0 || asiChoices.length > 0) && (
				<section className="review__card" aria-label="Feats">
					<CardHeading title="Feats" step="featAsi" steps={steps} onGoTo={onGoTo} />
					{feats.map((feat) => (
						<div key={feat.key} className="review__row review__feat">
							<span className="review__feat-name">
								{feat.name}
								{feat.chosenAbility ? ` (${ABILITY_ABBREVIATIONS[feat.chosenAbility as Ability]?.toUpperCase() ?? feat.chosenAbility})` : ''}
							</span>
							<span className="review__origin">{featLabel(feat)}</span>
						</div>
					))}
					{asiChoices.map((choice) => (
						<div key={`asi:${choice.level}`} className="review__row review__feat">
							<span className="review__feat-name">
								Level {choice.level}: {increaseText(choice.increases)}
							</span>
						</div>
					))}
				</section>
			)}

			<section className="review__card" aria-label="Hit points">
				<CardHeading title="Hit points" step="hitPoints" steps={steps} onGoTo={onGoTo} />
				<Row label="Maximum">{maxHp ?? '—'}</Row>
				<Row label="Hit dice">{hitDice ?? '—'}</Row>
			</section>

			{startingInventory && (
				<StartingTable
					inventory={startingInventory.inventory}
					currencyCopper={startingInventory.currencyCopper}
					ariaLabel="Equipment"
					heading={<CardHeading title="Equipment" step="equipment" steps={steps} onGoTo={onGoTo} />}
				/>
			)}

			{saveError && <p className="error">{saveError}</p>}
		</div>
	)
}
