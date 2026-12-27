import { useEffect, useState, type ReactNode } from 'react'
import { loadSubclassSpellChoiceOffers, type SubclassSpellChoiceOffer } from './subclassSpellChoiceData'
import { knownSpellNote, knownSpellReason, SUBCLASS_SPELL_CHOICE_PICKER_KEY, type KnownSpell } from './knownSpells'
import { spellIdentityKey } from './subclassPreparedSpells'
import type { CharacterSubclassSpellChoicePick } from '../storage/character'

/*
 * The subclass filter-choice spell picker (build order step 6, slice d6b —
 * the LAST picker of step 6). Covers the 5 subclasses
 * subclassSpellChoiceData.ts's SUBCLASS_SPELL_CHOICE_KEYS names: only
 * spells matching the subclass's own filter (school, or College of Lore's
 * other-class list) and level cap are offered, one spell per slot, exactly
 * the slots unlocked at the character's class level — nothing shown below
 * the subclass's own grant level(s) (renders null, same as
 * AlwaysPreparedSpellsList when there is nothing to show).
 *
 * A dropdown per slot rather than one shared checkbox list (unlike
 * FilterChoiceSpellSubPicker in FeatAsiPicker.tsx): the 5 subclasses here
 * grant several slots with DIFFERENT level caps at once (Evoker at
 * character level 7 has a level-3 slot capped 0-2 alongside a level-7 slot
 * capped 0-4), so each slot must offer only its own candidates, not the
 * union of every unlocked slot's.
 */

type LoadState =
	| { status: 'loading' }
	| { status: 'ready'; offers: SubclassSpellChoiceOffer[] }
	| { status: 'error'; message: string }

function pickKey(grantedAtLevel: number, slotIndex: number): string {
	return `${grantedAtLevel}|${slotIndex}`
}

// XPHB feature names and their free-spell wording, keyed like SUBCLASS_SPELL_CHOICE_KEYS.
const FEATURE_BY_SUBCLASS: Record<string, { name: string; note: string }> = {
	'College of Lore|XPHB': { name: 'Magical Discoveries', note: 'These spells are always prepared and count as Bard spells for you.' },
	'Abjurer|XPHB': { name: 'Abjuration Savant', note: 'These spells are added to your spellbook for free.' },
	'Diviner|XPHB': { name: 'Divination Savant', note: 'These spells are added to your spellbook for free.' },
	'Evoker|XPHB': { name: 'Evocation Savant', note: 'These spells are added to your spellbook for free.' },
	'Illusionist|XPHB': { name: 'Illusion Savant', note: 'These spells are added to your spellbook for free.' },
}

export function SubclassSpellChoicePicker({
	subclassName,
	subclassSource,
	className,
	classSource,
	classLevel,
	value,
	onChange,
	alreadyKnown = [],
	inSpellbook = [],
	lockedPicks = [],
}: {
	subclassName: string
	subclassSource: string
	className: string
	classSource: string
	classLevel: number
	value: CharacterSubclassSpellChoicePick[]
	onChange: (picks: CharacterSubclassSpellChoicePick[]) => void
	/** Spells the character already has from elsewhere (knownSpells.ts) — offered but not selectable, with the source named. This picker's own picks are excluded by key. */
	alreadyKnown?: readonly KnownSpell[]
	/** The Wizard's own book spells: a Savant writes a new one, so one already there would waste the pick. */
	inSpellbook?: readonly { name: string; source: string }[]
	/** D423: what a Savant wrote at an earlier level stays in the book, so a level up cannot trade it. */
	lockedPicks?: readonly CharacterSubclassSpellChoicePick[]
}): ReactNode {
	const [state, setState] = useState<LoadState>({ status: 'loading' })

	useEffect(() => {
		let cancelled = false
		setState({ status: 'loading' })
		loadSubclassSpellChoiceOffers(subclassName, subclassSource, className, classSource, classLevel)
			.then((offers) => {
				if (!cancelled) setState({ status: 'ready', offers })
			})
			.catch((error: unknown) => {
				if (!cancelled) setState({ status: 'error', message: error instanceof Error ? error.message : String(error) })
			})
		return () => {
			cancelled = true
		}
	}, [subclassName, subclassSource, className, classSource, classLevel])

	if (state.status === 'loading') return null
	if (state.status === 'error') {
		return <p className="error">Could not load spells: {state.message}</p>
	}
	if (state.offers.length === 0) return null

	const { offers } = state

	function pickFor(grantedAtLevel: number, slotIndex: number): CharacterSubclassSpellChoicePick | undefined {
		return value.find((p) => p.grantedAtLevel === grantedAtLevel && p.slotIndex === slotIndex)
	}

	function choose(grantedAtLevel: number, slotIndex: number, candidate: { name: string; source: string } | null): void {
		const withoutSlot = value.filter((p) => !(p.grantedAtLevel === grantedAtLevel && p.slotIndex === slotIndex))
		if (!candidate) {
			onChange(withoutSlot)
			return
		}
		onChange([...withoutSlot, { grantedAtLevel, slotIndex, name: candidate.name, source: candidate.source }])
	}

	const bookKeys = new Set(inSpellbook.map((spell) => spellIdentityKey(spell.name, spell.source)))
	/** Why another slot or the book already gives this spell; null while this slot may take it. */
	function takenNote(slot: SubclassSpellChoiceOffer['slot'], candidate: { name: string; source: string }): string | null {
		const key = spellIdentityKey(candidate.name, candidate.source)
		const other = value.find((pick) => !(pick.grantedAtLevel === slot.grantedAtLevel && pick.slotIndex === slot.slotIndex) && spellIdentityKey(pick.name, pick.source) === key)
		if (other) return `(already chosen at level ${other.grantedAtLevel})`
		return bookKeys.has(key) ? '(already in your spellbook)' : null
	}

	const feature = FEATURE_BY_SUBCLASS[`${subclassName}|${subclassSource}`]
	const slotsAtLevel = (level: number): number => offers.filter((o) => o.slot.grantedAtLevel === level).length

	return (
		<section className="wizard__card spell-picker__section spell-picker__section--subclass-choice">
			<h3>{feature?.name ?? subclassName}</h3>
			{feature && <p>{feature.note}</p>}
			<p className="spell-picker__remaining">
				{value.length} of {offers.length} {subclassName} spell{offers.length === 1 ? '' : 's'} chosen.
			</p>
			<ul className="spell-picker__list">
				{offers.map(({ slot, candidates }) => {
					const current = pickFor(slot.grantedAtLevel, slot.slotIndex)
					// D479: a Savant's cantrip saved before cantrips left the offer still shows, so the slot does not look empty.
					const offered = candidates.some((candidate) => candidate.name === current?.name && candidate.source === current.source)
					const options = current && !offered ? [current, ...candidates] : candidates
					const noteFor = (candidate: { name: string; source: string }): string | null => {
						const known = knownSpellReason(alreadyKnown, candidate, SUBCLASS_SPELL_CHOICE_PICKER_KEY)
						return known !== null ? knownSpellNote(known) : takenNote(slot, candidate)
					}
					// Next waits for every slot, so a school with nothing new left must not lock the step.
					const nothingLeft = candidates.every((candidate) => noteFor(candidate) !== null)
					// A saved pick that is a duplicate or no longer legal stays open, so it can still be put right.
					const locked = current !== undefined && offered && takenNote(slot, current) === null && lockedPicks.some((pick) => pick.grantedAtLevel === slot.grantedAtLevel && pick.slotIndex === slot.slotIndex && pick.name === current.name)
					return (
						<li key={pickKey(slot.grantedAtLevel, slot.slotIndex)} className="spell-picker__item">
							<label>
								Level {slot.grantedAtLevel}
								{slotsAtLevel(slot.grantedAtLevel) > 1 ? `, choice ${slot.slotIndex + 1}` : ''}:{' '}
								<select
									disabled={locked}
									value={current ? `${current.name}|${current.source}` : ''}
									onChange={(event) => {
										const raw = event.target.value
										if (!raw) {
											choose(slot.grantedAtLevel, slot.slotIndex, null)
											return
										}
										const [name, source] = raw.split('|')
										choose(slot.grantedAtLevel, slot.slotIndex, { name, source })
									}}
								>
									<option value="">— choose a spell —</option>
									{options.map((candidate) => {
										const note = noteFor(candidate)
										// This slot's OWN current pick stays selectable — the dropdown has to be able to show it.
										const isCurrent = current?.name === candidate.name && current.source === candidate.source
										return (
											<option
												key={`${candidate.name}|${candidate.source}`}
												value={`${candidate.name}|${candidate.source}`}
												disabled={!isCurrent && note !== null && !nothingLeft}
											>
												{candidate.name}
												{note !== null ? ` ${note}` : ''}
											</option>
										)
									})}
								</select>
							</label>
						</li>
					)
				})}
			</ul>
		</section>
	)
}
