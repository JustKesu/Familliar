/*
 * The persistent header of the character sheet (persistent-header rebuild,
 * slice 1). A plain block at the top of the sheet — not sticky — carrying the
 * values the player reads at a glance: name, Armour Class, Initiative, Speed,
 * Proficiency bonus, and Hit points. Every one keeps its class name and its
 * breakdown-on-demand behaviour (D40/D41) so the sheet's own tests still reach
 * it.
 *
 * Slice 9b5 adds the two rest buttons here (SPEC section on the persistent
 * header), because a rest is taken from every tab and moves the hit points among
 * other things. What each one restores is not decided here.
 *
 * Rework R2 splits the output into three stacked blocks: the header row (name,
 * identity, rest buttons, roll history), the number strip (abilities and the
 * five values) and the status row (defenses, conditions, concentration).
 *
 * R4c: the HP card, death saves included, is a caller-built slot (HitPoints.tsx).
 */

import { useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { RollButton } from '../dice/RollButton'
import { type RollReport } from '../dice/RollHistory'
import { RollModeContext, RollModeSwitch } from '../dice/RollUi'
import { type ArmourClassValue } from '../calculation/armourClass'
import { type SpeedValue } from '../calculation/speciesTraits'
import { type Calculated } from '../calculation/types'
import { CalculatedValueOnly, formatModifier } from './calculatedValue'
import { UnresolvedValue } from './ValueBreakdown'
import { SheetPortrait } from '../portrait/SheetPortrait'

export type StatCard = 'proficiency' | 'speed' | 'initiative' | 'armour'

export function formatSpeed(speed: SpeedValue): string {
	const parts = [`${speed.walk} ft.`]
	// D360: a mode a condition dropped to 0 stays listed, as 0.
	if (speed.fly !== undefined) parts.push(`fly ${speed.fly} ft.`)
	if (speed.swim !== undefined) parts.push(`swim ${speed.swim} ft.`)
	if (speed.climb !== undefined) parts.push(`climb ${speed.climb} ft.`)
	return parts.join(', ')
}

/** The non-walking speeds, for the small line under the Speed value; empty when there are none. */
function otherSpeeds(speed: SpeedValue): string {
	return formatSpeed(speed).split(', ').slice(1).join(' · ')
}

/** Short flags for the AC card; the full sentences are in the drawer (ArmourClassNotes). */
function armourClassNote(ac: ArmourClassValue, formulaError: string | null): string {
	const flags: string[] = []
	if (ac.incomplete.length > 0 || ac.armourNotSet.length > 0 || formulaError) flags.push('⚠ incomplete')
	if (ac.untrained.length > 0) flags.push('⚠ no training')
	if (ac.stealthDisadvantage.length > 0) flags.push('Stealth disadv.')
	return flags.join(' · ')
}

/** The AC card's own messages, in full — moved out of the 86px card into its drawer view (D166). */
export function ArmourClassNotes({ armourClass, attackersDisadvantage, formulaError }: { armourClass: ArmourClassValue; attackersDisadvantage: readonly string[]; formulaError: string | null }): ReactNode {
	return (
		<>
			{armourClass.incomplete.length > 0 && (
				<p className="error">Incomplete — equipped but not found in the item data: {armourClass.incomplete.join(', ')}.</p>
			)}
			{/* A worn custom suit with no Armour Class on it. Named rather than left to read as "no armour equipped" (slice e2b). */}
			{armourClass.armourNotSet.length > 0 && <p className="error sheet__armour-not-set">Incomplete — {armourClass.armourNotSet.join('; ')}.</p>}
			{armourClass.untrained.map((line) => (
				<p key={line} className="error">
					{line}.
				</p>
			))}
			{/* A Stealth penalty is shown, never computed into anything. */}
			{armourClass.stealthDisadvantage.length > 0 && (
				<p className="sheet__stealth-note">Disadvantage on Stealth checks ({armourClass.stealthDisadvantage.join(', ')}).</p>
			)}
			{attackersDisadvantage.map((line) => (
				<p key={line}>{line}.</p>
			))}
			{formulaError && <p className="error">Could not check for alternative AC formulas: {formulaError}</p>}
		</>
	)
}

/** D183's flame, shared by the header SHORT REST and the drawer's Finish Short Rest (D184). */
export function FireIcon(): ReactNode {
	return (
		<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
			<path d="M12 2c.5 3-1.500 4.500-3 6.500S6 12 6 15a6 6 0 0 0 12 0c0-2.500-1-4-2-5.500-.3 1.500-1 2.500-2 2.500 1-3-.5-7-2-10Z" />
		</svg>
	)
}

export function MoonIcon(): ReactNode {
	return (
		<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
			<path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" />
		</svg>
	)
}

/** The card label is the button that opens its breakdown in the drawer; without a drawer to open it stays plain text. */
function CardLabel({ stat, text, aria, onOpen }: { stat: StatCard; text: string; aria: string; onOpen?: (stat: StatCard) => void }): ReactNode {
	if (!onOpen) return <h2>{text}</h2>
	return (
		<h2>
			<button type="button" className="sheet__card-label" aria-label={aria} onClick={() => onOpen(stat)}>
				{text}
			</button>
		</h2>
	)
}

export type SheetHeaderProps = {
	/** W-8: the stored portrait; absent shows the name's letter. */
	portrait?: string
	/** W3: absent on a read-only sheet — the frame then only shows. */
	onEditPortrait?: (portrait: string | null) => void
	/** R4b (D166): a card label opens that card's breakdown in the drawer. Absent leaves the labels plain text. */
	onOpenBreakdown?: (stat: StatCard) => void
	/** R4b (D167): a manual on/off. Absent handler shows it read-only. */
	heroicInspiration?: boolean
	onToggleHeroicInspiration?: (on: boolean) => void
	name: string
	/** Rework R2: the species/class/level line and the Edit/Level up controls beside it, built by the caller that holds the character. */
	identity?: ReactNode
	/** Rework R2: the ability modifiers leading the number strip. */
	abilities?: ReactNode
	/** R4c: the Defenses card of the status row. */
	defenses?: ReactNode
	/** R12 (D214): the Conditions card of the status row (Conditions.tsx). */
	conditions?: ReactNode
	/** R4c: the HP card closing the number strip (HitPointsCard). */
	hitPoints?: ReactNode
	armourClass: Calculated<ArmourClassValue>
	/** True only while the item list is still loading — the AC block says so rather than showing an unarmoured number it would then correct. */
	armourClassLoading: boolean
	acFormulaKeysError: string | null
	initiative: Calculated<number>
	speed: Calculated<SpeedValue>
	proficiencyBonus: Calculated<number>
	/** Slice 9d1: the spell being concentrated on. Null means none, shown as "—". */
	concentratingOn: string | null
	/** Absent on a read-only sheet — the card shows without its drop control. */
	onDropConcentration?: () => void
	/**
	 * Slice 9b5. What a rest restores is decided by the caller, which is the one
	 * that holds the resource list and the hit-point maximum; the header only says
	 * that a rest was taken. Absent on a read-only sheet.
	 */
	onShortRest?: () => void
	onLongRest?: () => void
	/** Why Long Rest cannot be taken right now (0 HP, data still loading); null when it can. */
	longRestBlockedReason?: string | null
	onRoll?: (report: RollReport) => void
}

function ProficiencyCard({ proficiencyBonus, onOpenBreakdown }: Pick<SheetHeaderProps, 'proficiencyBonus' | 'onOpenBreakdown'>): ReactNode {
	return (
		<section className="sheet__proficiency-bonus">
			<CardLabel stat="proficiency" text="Prof." aria="Proficiency bonus breakdown" onOpen={onOpenBreakdown} />
			<div className="sheet__card-value">
				<CalculatedValueOnly result={proficiencyBonus} format={formatModifier} />
			</div>
		</section>
	)
}

function SpeedCard({ speed, onOpenBreakdown }: Pick<SheetHeaderProps, 'speed' | 'onOpenBreakdown'>): ReactNode {
	return (
		<section className="sheet__speed">
			<CardLabel stat="speed" text="Speed" aria="Speed breakdown" onOpen={onOpenBreakdown} />
			<div className="sheet__card-value">
				{speed.status === 'unknown' ? (
					<UnresolvedValue reason={speed.reason} />
				) : (
					<>
						{speed.value.walk}
						<span className="sheet__card-unit"> ft</span>
					</>
				)}
			</div>
			{speed.status === 'known' && otherSpeeds(speed.value) && <p className="sheet__card-note">{otherSpeeds(speed.value)}</p>}
		</section>
	)
}

function InitiativeCard({ initiative, onRoll, onOpenBreakdown }: Pick<SheetHeaderProps, 'initiative' | 'onRoll' | 'onOpenBreakdown'>): ReactNode {
	return (
		<section className="sheet__initiative">
			<CardLabel stat="initiative" text="Initiative" aria="Initiative breakdown" onOpen={onOpenBreakdown} />
			<div className="sheet__card-value">
				{initiative.status === 'unknown' ? (
					<UnresolvedValue reason={initiative.reason} />
				) : (
					<RollButton modifier={initiative.value} label="initiative" onRoll={onRoll}>
						{formatModifier(initiative.value)}
					</RollButton>
				)}
			</div>
		</section>
	)
}

function ArmourClassCard({
	armourClass,
	armourClassLoading,
	acFormulaKeysError,
	onOpenBreakdown,
	label = 'Armour Class',
}: Pick<SheetHeaderProps, 'armourClass' | 'armourClassLoading' | 'acFormulaKeysError' | 'onOpenBreakdown'> & { label?: string }): ReactNode {
	return (
		<section className="sheet__armour-class">
			<CardLabel stat="armour" text={label} aria="Armour Class breakdown" onOpen={onOpenBreakdown} />
			{armourClassLoading ? (
				<p className="sheet__card-value">Loading…</p>
			) : armourClass.status === 'unknown' ? (
				<UnresolvedValue reason={armourClass.reason} />
			) : (
				<>
					<p className="sheet__card-value sheet__armour-class-value">{armourClass.value.value}</p>
					{armourClassNote(armourClass.value, acFormulaKeysError) && <p className="sheet__card-note">{armourClassNote(armourClass.value, acFormulaKeysError)}</p>}
				</>
			)}
		</section>
	)
}

function HeroicInspirationCard({ heroicInspiration, onToggleHeroicInspiration }: Pick<SheetHeaderProps, 'heroicInspiration' | 'onToggleHeroicInspiration'>): ReactNode {
	return (
		<section className="sheet__heroic-inspiration">
			<label>
				<input
					type="checkbox"
					aria-label="Heroic Inspiration"
					checked={heroicInspiration ?? false}
					disabled={!onToggleHeroicInspiration}
					onChange={(event) => onToggleHeroicInspiration?.(event.target.checked)}
				/>
				<span className="sheet__card-note" aria-hidden="true">
					HEROIC
					<br />
					INSPIRATION
				</span>
			</label>
		</section>
	)
}

function ConcentrationCard({ concentratingOn, onDropConcentration }: Pick<SheetHeaderProps, 'concentratingOn' | 'onDropConcentration'>): ReactNode {
	return (
		<section className="sheet__status-card sheet__concentration">
			<h2>Concentration</h2>
			<span className="sheet__status-text" title={concentratingOn ?? undefined}>{concentratingOn ?? '—'}</span>
			{concentratingOn !== null && onDropConcentration && (
				<button type="button" className="sheet__status-drop" aria-label="Drop concentration" onClick={onDropConcentration}>
					Drop
				</button>
			)}
		</section>
	)
}

function LongRestButton({
	onLongRest,
	longRestBlockedReason,
	className,
	ariaLabel,
	children,
}: {
	onLongRest: () => void
	longRestBlockedReason: string | null
	className: string
	ariaLabel?: string
	children: ReactNode
}): ReactNode {
	const [longRestBusy, setLongRestBusy] = useState(false)
	return (
		<button
			type="button"
			className={className}
			aria-label={ariaLabel}
			disabled={longRestBusy || longRestBlockedReason !== null}
			title={longRestBlockedReason ?? undefined}
			onClick={() => {
				// F-7b: Exhaustion −1 is the one non-idempotent part, so a second click must not land before the write has re-rendered.
				setLongRestBusy(true)
				window.setTimeout(() => setLongRestBusy(false), 600)
				onLongRest()
			}}
		>
			{children}
		</button>
	)
}

export function SheetHeader({
	name,
	armourClass,
	armourClassLoading,
	acFormulaKeysError,
	initiative,
	speed,
	proficiencyBonus,
	hitPoints,
	concentratingOn,
	onDropConcentration,
	onShortRest,
	onLongRest,
	longRestBlockedReason = null,
	onRoll,
	onOpenBreakdown,
	heroicInspiration,
	onToggleHeroicInspiration,
	identity,
	abilities,
	defenses,
	conditions,
	portrait,
	onEditPortrait,
}: SheetHeaderProps): ReactNode {
	const rollMode = useContext(RollModeContext)

	return (
		<>
		<header className="sheet__persistent-header">
			<div className="sheet__header-row">
				<SheetPortrait name={name} portrait={portrait} onChange={onEditPortrait} />
				<div className="sheet__header-main">
					<h1>{name}</h1>
					{identity}
				</div>
				<RollModeSwitch mode={rollMode.mode} onChange={rollMode.setMode} />
				{/* Both apply on the click, like every other control in this header — a rest is undone by the same buttons that spend, not by a dialog. */}
				{(onShortRest || onLongRest) && (
					<div className="sheet__rest" role="group" aria-label="Rest">
						{onShortRest && (
							<button type="button" className="btn--accent-outline" onClick={onShortRest}>
								<FireIcon />
								Short Rest
							</button>
						)}{' '}
						{onLongRest && (
							<LongRestButton className="btn--accent-outline" onLongRest={onLongRest} longRestBlockedReason={longRestBlockedReason}>
								<MoonIcon />
								Long Rest
							</LongRestButton>
						)}
					</div>
				)}
			</div>
		</header>

		<div className="sheet__strip">
			{abilities}
			<ProficiencyCard proficiencyBonus={proficiencyBonus} onOpenBreakdown={onOpenBreakdown} />
			<SpeedCard speed={speed} onOpenBreakdown={onOpenBreakdown} />
			<InitiativeCard initiative={initiative} onRoll={onRoll} onOpenBreakdown={onOpenBreakdown} />
			<ArmourClassCard armourClass={armourClass} armourClassLoading={armourClassLoading} acFormulaKeysError={acFormulaKeysError} onOpenBreakdown={onOpenBreakdown} />
			<HeroicInspirationCard heroicInspiration={heroicInspiration} onToggleHeroicInspiration={onToggleHeroicInspiration} />
			{hitPoints}
		</div>

		<div className="sheet__status-row">
			{defenses}
			{conditions}
			<ConcentrationCard concentratingOn={concentratingOn} onDropConcentration={onDropConcentration} />
		</div>
		</>
	)
}

/** D428: Edit / Level up / Remove level behind one button. Their dialogs are portals, so a click inside one must not close the menu that owns them. */
function MoreActionsMenu({ children }: { children: ReactNode }): ReactNode {
	const [open, setOpen] = useState(false)
	const wrapRef = useRef<HTMLDivElement>(null)
	const id = useId()

	useEffect(() => {
		if (!open) return
		function onPointerDown(event: PointerEvent): void {
			const target = event.target as Element | null
			if (!target || wrapRef.current?.contains(target) || target.closest('.confirm-dialog__backdrop')) return
			setOpen(false)
		}
		function onKeyDown(event: KeyboardEvent): void {
			if (event.key === 'Escape' && !document.querySelector('.confirm-dialog')) setOpen(false)
		}
		document.addEventListener('pointerdown', onPointerDown)
		document.addEventListener('keydown', onKeyDown)
		return () => {
			document.removeEventListener('pointerdown', onPointerDown)
			document.removeEventListener('keydown', onKeyDown)
		}
	}, [open])

	return (
		<div className="sheet__more-actions" ref={wrapRef}>
			<button
				type="button"
				className="sheet__more-actions-button"
				aria-label="More actions"
				aria-expanded={open}
				aria-controls={id}
				onClick={() => setOpen((was) => !was)}
			>
				<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
					<circle cx="12" cy="5" r="2" />
					<circle cx="12" cy="12" r="2" />
					<circle cx="12" cy="19" r="2" />
				</svg>
			</button>
			{/* Kept mounted while closed: a Level up or Remove level dialog lives inside it. */}
			<div id={id} className={open ? 'sheet__more-actions-menu sheet__more-actions-menu--open' : 'sheet__more-actions-menu'}>
				{children}
			</div>
		</div>
	)
}

/** D428: the phone header — name, HP / AC / Speed, damage and rests — always on screen. */
export function MobileSheetHeader({
	name,
	portrait,
	onEditPortrait,
	identityLine,
	moreActions,
	hitPoints,
	damageHealing,
	armourClass,
	armourClassLoading,
	acFormulaKeysError,
	speed,
	onOpenBreakdown,
	onShortRest,
	onLongRest,
	longRestBlockedReason = null,
}: SheetHeaderProps & { identityLine: ReactNode; moreActions: ReactNode; damageHealing: ReactNode }): ReactNode {
	return (
		<header className="sheet__persistent-header sheet__mobile-header">
			<div className="sheet__header-row">
				<SheetPortrait name={name} portrait={portrait} onChange={onEditPortrait} />
				<div className="sheet__header-main">
					<h1>{name}</h1>
					{identityLine}
				</div>
				{moreActions && <MoreActionsMenu>{moreActions}</MoreActionsMenu>}
			</div>
			<div className="sheet__strip sheet__mobile-numbers">
				{hitPoints}
				<ArmourClassCard label="AC" armourClass={armourClass} armourClassLoading={armourClassLoading} acFormulaKeysError={acFormulaKeysError} onOpenBreakdown={onOpenBreakdown} />
				<SpeedCard speed={speed} onOpenBreakdown={onOpenBreakdown} />
			</div>
			{(damageHealing || onShortRest || onLongRest) && (
				<div className="sheet__mobile-actions">
					{damageHealing}
					{(onShortRest || onLongRest) && (
						<div className="sheet__mobile-rest" role="group" aria-label="Rest">
							{onShortRest && (
								<button type="button" className="btn--accent-outline" aria-label="Short rest" title="Short rest" onClick={onShortRest}>
									<FireIcon />
								</button>
							)}
							{onLongRest && (
								<LongRestButton className="btn--accent-outline" ariaLabel="Long rest" onLongRest={onLongRest} longRestBlockedReason={longRestBlockedReason}>
									<MoonIcon />
								</LongRestButton>
							)}
						</div>
					)}
				</div>
			)}
		</header>
	)
}

/** D428: the top of the phone Stats view — what the desktop strip and status row carry besides HP, AC and Speed. */
export function MobileStatsTop({
	abilities,
	proficiencyBonus,
	initiative,
	onRoll,
	onOpenBreakdown,
	heroicInspiration,
	onToggleHeroicInspiration,
	defenses,
	conditions,
	concentratingOn,
	onDropConcentration,
}: SheetHeaderProps): ReactNode {
	const rollMode = useContext(RollModeContext)
	return (
		<div className="sheet__mobile-stats">
			<RollModeSwitch mode={rollMode.mode} onChange={rollMode.setMode} />
			{abilities}
			<div className="sheet__strip sheet__mobile-stat-cards">
				<ProficiencyCard proficiencyBonus={proficiencyBonus} onOpenBreakdown={onOpenBreakdown} />
				<InitiativeCard initiative={initiative} onRoll={onRoll} onOpenBreakdown={onOpenBreakdown} />
				<HeroicInspirationCard heroicInspiration={heroicInspiration} onToggleHeroicInspiration={onToggleHeroicInspiration} />
			</div>
			<div className="sheet__status-row">
				{defenses}
				{conditions}
				<ConcentrationCard concentratingOn={concentratingOn} onDropConcentration={onDropConcentration} />
			</div>
		</div>
	)
}
