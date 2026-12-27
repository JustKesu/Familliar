// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FeatAsiPicker as RealFeatAsiPicker } from './FeatAsiPicker'
import { useFeatAsiStepData } from './featAsiLevels'
import type { Ability } from '../abilities/abilityScores'
import type { Character } from '../storage/character'
import { loadFeatAsiGrants } from './featAsiData'
import { collectKnownSpells, type KnownSpellInputs } from '../spells/knownSpells'
import type { FeatAsiChoice } from '../storage/character'
import { featProficiencyChoiceShape } from '../calculation/featEffects'
import { useMemo, useState, type ComponentProps } from 'react'

/*
 * Component test for the feat/ASI picker, following the jsdom/testing-
 * library pattern established for pickers (D8). Data loaders are stubbed —
 * data/ is never read into context or loaded in tests directly.
 */

vi.mock('../dataLoader/dataLoader', async (importOriginal) => ({ ...(await importOriginal<object>()), loadDataFile: vi.fn(async () => []) }))

vi.mock('./featAsiData', async () => {
	const actual = await vi.importActual<typeof import('./featAsiData')>('./featAsiData')
	return {
		...actual,
		loadFeatAsiGrants: vi.fn(async (className: string, _classSource: string, level: number) => {
			// Fighter's real class-features.json grants at 4/6/8/12/14/16 (confirmed, scripts/investigate-feat-asi-eligibility.js) — includes the bonus level 6 the flat task-brief list omitted.
			const table: Record<string, number[]> = { Fighter: [4, 6, 8, 12, 14, 16], Wizard: [4, 8, 12, 16], Rogue: [19] }
			return (table[className] ?? []).filter((l) => l <= level).map((l) => ({ level: l, kind: l === 19 ? ('epicBoon' as const) : ('asi' as const) }))
		}),
		loadFeats: vi.fn(async () => [
			{ name: 'Tough', source: 'XPHB', category: 'G' },
			{ name: 'Actor', source: 'XPHB', category: 'G', prerequisite: [{ level: 4, ability: [{ cha: 13 }] }] },
			{ name: 'Athlete', source: 'XPHB', category: 'G', ability: [{ choose: { from: ['str', 'dex'] } }] },
			{ name: 'Magic Initiate', source: 'XPHB', category: 'G' },
			{ name: 'Blessed Warrior', source: 'XPHB', category: 'G' },
			{ name: 'Fey-Touched', source: 'XPHB', category: 'G', ability: [{ choose: { from: ['int', 'wis', 'cha'] } }] },
			{ name: 'Ritual Caster', source: 'XPHB', category: 'G', ability: [{ choose: { from: ['int', 'wis', 'cha'] } }] },
			{ name: 'Skilled', source: 'XPHB', category: 'O', repeatable: true },
			{ name: 'Great Weapon Master', source: 'XPHB', category: 'G', prerequisite: [{ level: 4, ability: [{ str: 13 }] }] },
			{ name: 'Boon of Speed', source: 'XPHB', category: 'EB' },
			{ name: 'Gift of Night', source: 'TEST', category: 'DG', prerequisite: [{ exclusiveFeatCategory: ['DG'] }] },
			{ name: 'Gift of Day', source: 'TEST', category: 'DG', prerequisite: [{ exclusiveFeatCategory: ['DG'] }] },
			{ name: 'Origin Strong', source: 'TEST', category: 'O', ability: [{ str: 1 }] },
			{ name: 'Boon of Might', source: 'TEST', category: 'EB', ability: [{ choose: { from: ['str', 'dex'] }, max: 30 }] },
		]),
		loadClassPrereqInfo: vi.fn(async () => ({ armorProficiencies: [], weaponProficiencies: [], hasSpellcasting: false })),
		loadHasFightingStyleFeature: vi.fn(async () => false),
		loadSpeciesPrereqInfo: vi.fn(async () => null),
		loadFeatProficiencyChoice: vi.fn(async (name: string, source: string) =>
			name === 'Skilled'
				? { shape: featProficiencyChoiceShape({ name, source, skillToolLanguageProficiencies: [{ choose: [{ from: ['anySkill', 'anyTool'], count: 3 }] }] }), toolOptions: ['Lute'], languages: [] }
				: null,
		),
	}
})

/** Small, distinct per-class spell lists so a test can tell which list is being offered. */
vi.mock('../spells/classSpellListData', () => ({
	loadClassSpellList: vi.fn(async (className: string, _classSource: string) => {
		const lists: Record<string, { name: string; level: number }[]> = {
			Cleric: [
				{ name: 'Guidance', level: 0 },
				{ name: 'Sacred Flame', level: 0 },
				{ name: 'Bless', level: 1 },
			],
			Wizard: [
				{ name: 'Fire Bolt', level: 0 },
				{ name: 'Mage Hand', level: 0 },
				{ name: 'Prestidigitation', level: 0 },
				{ name: 'Ray of Sickness', level: 1 },
			],
			Druid: [
				{ name: 'Druidcraft', level: 0 },
				{ name: 'Produce Flame', level: 0 },
				{ name: 'Entangle', level: 1 },
			],
		}
		return (lists[className] ?? []).map((s) => ({ ...s, source: 'XPHB', ritual: false, concentration: false, viaVariant: false }))
	}),
}))

/** The generic filter-choice picker's own data layer (slice d5b-1) — shapes/candidates stubbed per feat name, same pattern as classSpellListData above. */
vi.mock('../spells/featSpellChoiceData', async () => {
	const actual = await vi.importActual<typeof import('../spells/featSpellChoiceData')>('../spells/featSpellChoiceData')
	return {
		...actual,
		loadFilterChoiceFeatShape: vi.fn(async (featName: string) => {
			const shapes: Record<string, { cantripSlot: unknown; spellSlot: unknown }> = {
				'Blessed Warrior': { cantripSlot: { level: 0, filter: { kind: 'class', className: 'Cleric', classSource: 'XPHB' }, count: 2 }, spellSlot: null },
				'Fey-Touched': { cantripSlot: null, spellSlot: { level: 1, filter: { kind: 'school', schools: ['E', 'D'] }, count: 1 } },
				'Ritual Caster': { cantripSlot: null, spellSlot: { level: 1, filter: { kind: 'ritual' }, count: null } },
			}
			return shapes[featName] ?? { cantripSlot: null, spellSlot: null }
		}),
		loadSlotCandidates: vi.fn(async (slot: { filter: { kind: string } }) => {
			if (slot.filter.kind === 'class') {
				return [
					{ name: 'Guidance', source: 'XPHB' },
					{ name: 'Sacred Flame', source: 'XPHB' },
					{ name: 'Toll the Dead', source: 'XPHB' },
				]
			}
			if (slot.filter.kind === 'school') {
				return [
					{ name: 'Identify', source: 'XPHB' },
					{ name: 'Charm Person', source: 'XPHB' },
				]
			}
			return [
				{ name: 'Comprehend Languages', source: 'XPHB' },
				{ name: 'Alarm', source: 'XPHB' },
				{ name: 'Detect Magic', source: 'XPHB' },
				{ name: 'Find Familiar', source: 'XPHB' },
			]
		}),
	}
})

/** The fixed-companion-spell lookup (Fey-Touched's Misty Step) — stubbed the same way; the real extraction logic is covered by featSpells.test.ts. */
vi.mock('../spells/featSpells', async () => {
	const actual = await vi.importActual<typeof import('../spells/featSpells')>('../spells/featSpells')
	return {
		...actual,
		loadFixedFeatSpells: vi.fn(async (featName: string) => {
			if (featName === 'Fey-Touched') {
				return [{ name: 'Misty Step', source: 'XPHB', level: 2, ritual: false, concentration: false, origin: 'feat' as const, featName: 'Fey-Touched' }]
			}
			return []
		}),
	}
})

afterEach(cleanup)

const fullScores = { strength: 15, dexterity: 14, constitution: 13, intelligence: 12, wisdom: 10, charisma: 8 }

/**
 * The wizard owns the load (useFeatAsiStepData) and the draft; this stands in for it so a test states only the
 * class, the base scores and the species, as before. An explicit `abilityDraft` wins over `finalAbilityScores`.
 */
function FeatAsiPicker({
	className,
	classSource,
	speciesName,
	speciesSource,
	chosenSpeciesSize = null,
	finalAbilityScores,
	abilityDraft,
	...rest
}: Omit<ComponentProps<typeof RealFeatAsiPicker>, 'load' | 'abilityDraft'> & {
	className: string
	classSource: string
	speciesName: string | null
	speciesSource: string | null
	chosenSpeciesSize?: string | null
	finalAbilityScores: Partial<Record<Ability, number>>
	abilityDraft?: Character
}) {
	const load = useFeatAsiStepData(className, classSource, rest.level, speciesName, speciesSource, chosenSpeciesSize)
	const draft = useMemo<Character>(
		() => abilityDraft ?? { id: '', name: '', classes: [], abilityScores: { method: 'standardArray', scores: { strength: 0, dexterity: 0, constitution: 0, intelligence: 0, wisdom: 0, charisma: 0, ...finalAbilityScores } } },
		[abilityDraft, finalAbilityScores],
	)
	return <RealFeatAsiPicker {...rest} load={load} abilityDraft={draft} />
}

/** W16: the one ASI-or-feat dropdown of a single-level picker. */
const featOrAsi = async (level = 4): Promise<HTMLSelectElement> => (await screen.findByRole('combobox', { name: `Level ${level} feat or ASI` })) as HTMLSelectElement

const option = (select: HTMLSelectElement, featName: string): HTMLOptionElement => Array.from(select.options).find((o) => o.value === `${featName}|XPHB`)!

function tableRow(name: string): string[] {
	return within(screen.getByRole('rowheader', { name }).closest('tr')!).getAllByRole('cell').map((cell) => cell.textContent ?? '')
}

/** Built through the real collector so these tests exercise the same labels/keys the wizard produces. */
function known(overrides: Partial<KnownSpellInputs>) {
	return collectKnownSpells({
		classSpellPicks: [],
		subclassName: null,
		subclassAlwaysPrepared: [],
		subclassSpellChoicePicks: [],
		featGrantedSpells: [],
		optionalFeatureGrantedSpells: [],
		...overrides,
	})
}

describe('FeatAsiPicker', () => {
	it("task A3: a feat's proficiency picks sit under it with the 'later' line, and changing the feat clears them", async () => {
		const user = userEvent.setup()
		let latest: FeatAsiChoice[] = []
		function Harness() {
			const [value, setValue] = useState<FeatAsiChoice[]>([{ level: 4, kind: 'feat', name: '', source: '' }])
			return (
				<FeatAsiPicker
					className="Fighter"
					classSource="XPHB"
					level={4}
					finalAbilityScores={fullScores}
					speciesName={null}
					speciesSource={null}
					value={value}
					onChange={(next) => {
						latest = next
						setValue(next)
					}}
					laterNote
				/>
			)
		}
		render(<Harness />)

		await user.selectOptions(await featOrAsi(), 'Skilled|XPHB')
		expect(await screen.findByText('You can make this choice later in Manage Feats.')).toBeTruthy()
		await user.selectOptions(screen.getByLabelText('Skilled skill or tool 1'), 'skill:arcana')
		expect(latest[0]).toMatchObject({ name: 'Skilled', proficiencies: { skills: ['arcana'] } })

		await user.selectOptions(await featOrAsi(), 'Tough|XPHB')
		expect(latest[0]).toEqual({ level: 4, kind: 'feat', name: 'Tough', source: 'XPHB' })
		await user.selectOptions(await featOrAsi(), 'Skilled|XPHB')
		expect(((await screen.findByLabelText('Skilled skill or tool 1')) as HTMLSelectElement).value).toBe('')
	})

	it('W16: the step shows the ability table on top, and its ASI / Feats row follows the choices live', async () => {
		const user = userEvent.setup()
		function Harness() {
			const [value, setValue] = useState<FeatAsiChoice[]>([])
			return (
				<FeatAsiPicker
					className="Fighter"
					classSource="XPHB"
					level={4}
					finalAbilityScores={fullScores}
					speciesName={null}
					speciesSource={null}
					value={value}
					onChange={setValue}
					abilityDraft={{ id: '', name: '', classes: [], abilityScores: { method: 'standardArray', scores: fullScores }, abilityBonus: { strength: 2 } }}
				/>
			)
		}
		render(<Harness />)

		await user.selectOptions(await featOrAsi(), 'asi')
		await user.selectOptions(screen.getByRole('combobox', { name: 'Level 4 +2 ability' }), 'dexterity')
		expect(tableRow('ASI / Feats')).toEqual(['—', '+2', '—', '—', '—', '—'])
		expect(tableRow('Total')).toEqual(['17', '16', '13', '12', '10', '8'])

		await user.selectOptions(await featOrAsi(), 'Athlete|XPHB')
		expect(tableRow('ASI / Feats')).toEqual(['—', '—', '—', '—', '—', '—'])
		await user.selectOptions(screen.getByLabelText('Level 4 ability'), 'strength')
		expect(tableRow('ASI / Feats')).toEqual(['+1', '—', '—', '—', '—', '—'])
		expect(tableRow('Modifier')[0]).toBe('+4')

		await user.selectOptions(await featOrAsi(), 'Tough|XPHB')
		expect(tableRow('ASI / Feats')).toEqual(['—', '—', '—', '—', '—', '—'])
	})

	it('W16/W17: an incomplete card is open with a "Choose …" line; a complete one is collapsed with its summary, and the player can open it', async () => {
		const user = userEvent.setup()
		render(
			<FeatAsiPicker
				className="Fighter"
				classSource="XPHB"
				level={6}
				finalAbilityScores={fullScores}
				speciesName={null}
				speciesSource={null}
				value={[
					{ level: 4, kind: 'asi', increases: { dexterity: 2 } },
					{ level: 6, kind: 'feat', name: 'Athlete', source: 'XPHB' },
				]}
				onChange={() => {}}
			/>,
		)

		const level4 = await screen.findByRole('button', { name: 'Level 4 — Ability Score Improvement (+2 DEX)' })
		expect(level4.getAttribute('aria-expanded')).toBe('false')
		expect(within(screen.getByRole('group', { name: 'Level 4' })).queryByRole('combobox')).toBeNull()

		const level6 = screen.getByRole('button', { name: 'Level 6 — Athlete' })
		expect(level6.getAttribute('aria-expanded')).toBe('true')
		const missing = within(screen.getByRole('group', { name: 'Level 6' })).getByText('Choose an ability.')
		expect(screen.getByRole('combobox', { name: 'Level 6 feat or ASI' }).getAttribute('aria-describedby')).toBe(missing.id)

		await user.click(level4)
		expect(level4.getAttribute('aria-expanded')).toBe('true')
		expect(((await screen.findByRole('combobox', { name: 'Level 4 +2 ability' })) as HTMLSelectElement).value).toBe('dexterity')
	})

	it('W18: a feat taken at another level is disabled as already taken; a repeatable one held elsewhere stays open', async () => {
		render(
			<FeatAsiPicker
				className="Fighter"
				classSource="XPHB"
				level={8}
				finalAbilityScores={fullScores}
				speciesName={null}
				speciesSource={null}
				value={[
					{ level: 4, kind: 'feat', name: 'Tough', source: 'XPHB' },
					{ level: 6, kind: 'feat', name: 'Skilled', source: 'XPHB', proficiencies: { skills: ['arcana', 'history', 'nature'] } },
					{ level: 8, kind: 'feat', name: '', source: '' },
				]}
				onChange={() => {}}
			/>,
		)

		const select = await featOrAsi(8)
		expect(option(select, 'Tough').disabled).toBe(true)
		expect(option(select, 'Tough').textContent).toBe('Tough · XPHB (already taken)')
		expect(option(select, 'Skilled').disabled).toBe(false)
		expect(option(select, 'Skilled').textContent).toBe('Skilled · XPHB')
		expect(Array.from(select.querySelectorAll('optgroup')).map((group) => group.label)).toEqual(['Origin', 'General', 'Epic Boon', 'Dark Gift'])
	})

	it('W18: an Epic Boon level lists the Epic Boon group first and names itself in the header', async () => {
		render(
			<FeatAsiPicker className="Rogue" classSource="XPHB" level={19} finalAbilityScores={fullScores} speciesName={null} speciesSource={null} value={[]} onChange={() => {}} />,
		)
		expect(await screen.findByRole('button', { name: 'Level 19 (Epic Boon) — Choose a feat or ASI' })).toBeTruthy()
		const select = await featOrAsi(19)
		expect(Array.from(select.querySelectorAll('optgroup')).map((group) => group.label)).toEqual(['Epic Boon', 'Origin', 'General', 'Dark Gift'])
	})

	it('a saved feat missing from the data keeps a disabled "(not in data)" option, so the select shows it', async () => {
		render(
			<FeatAsiPicker
				className="Fighter"
				classSource="XPHB"
				level={4}
				finalAbilityScores={fullScores}
				speciesName={null}
				speciesSource={null}
				value={[{ level: 4, kind: 'feat', name: 'Old Feat', source: 'UA' }]}
				onChange={() => {}}
			/>,
		)
		await userEvent.setup().click(await screen.findByRole('button', { name: 'Level 4 — Old Feat' }))
		const select = await featOrAsi()
		expect(select.value).toBe('Old Feat|UA')
		expect(select.selectedOptions[0].textContent).toBe('Old Feat · UA (not in data)')
		expect(select.selectedOptions[0].disabled).toBe(true)
	})

	describe('D254: an invalid chosen feat', () => {
		it('opens its card with the reason when the background starts granting it', async () => {
			const value: FeatAsiChoice[] = [{ level: 4, kind: 'feat', name: 'Tough', source: 'XPHB' }]
			const props = { className: 'Fighter', classSource: 'XPHB', level: 4, finalAbilityScores: fullScores, speciesName: null, speciesSource: null, value, onChange: () => {} }
			const { rerender } = render(<FeatAsiPicker {...props} />)
			expect((await screen.findByRole('button', { name: 'Level 4 — Tough' })).getAttribute('aria-expanded')).toBe('false')

			rerender(<FeatAsiPicker {...props} backgroundOriginFeat={{ name: 'Tough', source: 'XPHB' }} />)
			expect(await screen.findByText('Tough is already taken (Background) — choose another feat.')).toBeTruthy()
			expect(screen.getByRole('button', { name: 'Level 4 — Tough' }).getAttribute('aria-expanded')).toBe('true')
		})

		it('flags only the higher of two levels with the same feat, and a Dark Gift after another', async () => {
			render(
				<FeatAsiPicker
					className="Fighter"
					classSource="XPHB"
					level={8}
					finalAbilityScores={fullScores}
					speciesName={null}
					speciesSource={null}
					value={[
						{ level: 4, kind: 'feat', name: 'Tough', source: 'XPHB' },
						{ level: 6, kind: 'feat', name: 'Gift of Night', source: 'TEST' },
						{ level: 8, kind: 'feat', name: 'Tough', source: 'XPHB' },
					]}
					onChange={() => {}}
					backgroundOriginFeat={{ name: 'Gift of Day', source: 'TEST' }}
				/>,
			)
			expect(await within(await screen.findByRole('group', { name: 'Level 8' })).findByText('Tough is already taken (level 4) — choose another feat.')).toBeTruthy()
			// A different Dark Gift on the background: the exclusive category, not "already taken", is the reason.
			expect(within(screen.getByRole('group', { name: 'Level 6' })).getByText('Gift of Night no longer meets its prerequisite (already has a Dark Gift) — choose another feat.')).toBeTruthy()
			expect(screen.getByRole('button', { name: 'Level 4 — Tough' }).getAttribute('aria-expanded')).toBe('false')
		})

		it('a clash with an item feat warns on the opened card and leaves the choice selectable', async () => {
			render(
				<FeatAsiPicker
					className="Fighter"
					classSource="XPHB"
					level={4}
					finalAbilityScores={fullScores}
					speciesName={null}
					speciesSource={null}
					value={[{ level: 4, kind: 'feat', name: 'Tough', source: 'XPHB' }]}
					onChange={() => {}}
					itemFeats={[{ name: 'Tough', source: 'XPHB', itemName: 'Ring of Vigor' }]}
				/>,
			)
			expect(await screen.findByText('Tough is also granted by Ring of Vigor — you may keep it or choose another feat.')).toBeTruthy()
			expect(screen.getByRole('button', { name: 'Level 4 — Tough' }).getAttribute('aria-expanded')).toBe('true')
		})

		it('the ability table counts the background origin feat’s bonus like the cards do', async () => {
			render(
				<FeatAsiPicker
					className="Fighter"
					classSource="XPHB"
					level={4}
					finalAbilityScores={fullScores}
					speciesName={null}
					speciesSource={null}
					value={[]}
					onChange={() => {}}
					backgroundOriginFeat={{ name: 'Origin Strong', source: 'TEST' }}
					abilityDraft={{
						id: '',
						name: '',
						classes: [],
						abilityScores: { method: 'standardArray', scores: fullScores },
						background: { name: 'Hand', source: 'TEST', skillProficiencies: ['nature', 'survival'], toolProficiency: "Carpenter's Tools" },
					}}
				/>,
			)
			await screen.findByRole('combobox', { name: 'Level 4 feat or ASI' })
			expect(tableRow('ASI / Feats')[0]).toBe('+1')
			expect(tableRow('Total')[0]).toBe('16')
		})

		it('F-3: choosing a later card first fills the earlier ones with the empty placeholder, never a hole', async () => {
			const onChange = vi.fn()
			render(<FeatAsiPicker className="Fighter" classSource="XPHB" level={6} finalAbilityScores={fullScores} speciesName={null} speciesSource={null} value={[]} onChange={onChange} />)
			await userEvent.setup().selectOptions(await featOrAsi(6), 'asi')
			expect(onChange).toHaveBeenCalledWith([
				{ level: 4, kind: 'feat', name: '', source: '' },
				{ level: 6, kind: 'asi', increases: {} },
			])
		})

		describe('F-3: the ability cap', () => {
			const strong = { ...fullScores, strength: 20 }

			it('opens a card whose ASI would pass 20 with the reason, and Choose line', async () => {
				render(
					<FeatAsiPicker
						className="Fighter"
						classSource="XPHB"
						level={6}
						finalAbilityScores={{ ...fullScores, strength: 18 }}
						speciesName={null}
						speciesSource={null}
						value={[
							{ level: 4, kind: 'asi', increases: { strength: 2 } },
							{ level: 6, kind: 'asi', increases: { strength: 2 } },
						]}
						onChange={() => {}}
					/>,
				)
				const level6 = within(await screen.findByRole('group', { name: 'Level 6' }))
				expect(await level6.findByText('+2 STR would take Strength above 20 — choose another ability.')).toBeTruthy()
				expect(screen.getByRole('button', { name: 'Level 6 — Ability Score Improvement (+2 STR)' }).getAttribute('aria-expanded')).toBe('true')
				expect(screen.getByRole('button', { name: 'Level 4 — Ability Score Improvement (+2 STR)' }).getAttribute('aria-expanded')).toBe('false')
			})

			it('disables a half-feat ability that would pass 20, and flags the chosen one', async () => {
				render(
					<FeatAsiPicker
						className="Fighter"
						classSource="XPHB"
						level={4}
						finalAbilityScores={strong}
						speciesName={null}
						speciesSource={null}
						value={[{ level: 4, kind: 'feat', name: 'Athlete', source: 'XPHB', chosenAbility: 'strength' }]}
						onChange={() => {}}
					/>,
				)
				expect(await screen.findByText('+1 STR would take Strength above 20 — choose another ability.')).toBeTruthy()
				const select = screen.getByLabelText('Level 4 ability') as HTMLSelectElement
				const strength = Array.from(select.options).find((o) => o.value === 'strength')!
				expect(strength.disabled).toBe(true)
				expect(strength.textContent).toBe('Strength (would exceed 20)')
				expect(Array.from(select.options).find((o) => o.value === 'dexterity')!.disabled).toBe(false)
			})

			it('lets an Epic Boon go past 20 up to the feat’s own max', async () => {
				render(
					<FeatAsiPicker
						className="Rogue"
						classSource="XPHB"
						level={19}
						finalAbilityScores={strong}
						speciesName={null}
						speciesSource={null}
						value={[{ level: 19, kind: 'feat', name: 'Boon of Might', source: 'TEST', chosenAbility: 'strength' }]}
						onChange={() => {}}
					/>,
				)
				// Nothing is wrong, so the complete card stays collapsed; open it to read the select.
				await userEvent.setup().click(await screen.findByRole('button', { name: 'Level 19 (Epic Boon) — Boon of Might (+1 STR)' }))
				const select = screen.getByLabelText('Level 19 ability') as HTMLSelectElement
				expect(Array.from(select.options).find((o) => o.value === 'strength')!.disabled).toBe(false)
				expect(screen.queryByText(/would take Strength above/)).toBeNull()
			})
		})

		it('a prerequisite met through a lower level breaks when that level changes', async () => {
			const athlete = (ability: 'strength' | 'dexterity'): FeatAsiChoice => ({ level: 4, kind: 'feat', name: 'Athlete', source: 'XPHB', chosenAbility: ability })
			const rest: FeatAsiChoice[] = [
				{ level: 6, kind: 'asi', increases: { constitution: 2 } },
				{ level: 8, kind: 'feat', name: 'Great Weapon Master', source: 'XPHB' },
			]
			const props = { className: 'Fighter', classSource: 'XPHB', level: 8, finalAbilityScores: { ...fullScores, strength: 12 }, speciesName: null, speciesSource: null, onChange: () => {} }
			const { rerender } = render(<FeatAsiPicker {...props} value={[athlete('strength'), ...rest]} />)
			expect((await screen.findByRole('button', { name: 'Level 8 — Great Weapon Master' })).getAttribute('aria-expanded')).toBe('false')

			rerender(<FeatAsiPicker {...props} value={[athlete('dexterity'), ...rest]} />)
			expect(await screen.findByText('Great Weapon Master no longer meets its prerequisite (needs STR 13) — choose another feat.')).toBeTruthy()
		})

		it('at a locked level up level says to fix it in Edit Character', async () => {
			render(
				<FeatAsiPicker
					className="Fighter"
					classSource="XPHB"
					level={6}
					finalAbilityScores={fullScores}
					speciesName={null}
					speciesSource={null}
					value={[
						{ level: 4, kind: 'feat', name: 'Tough', source: 'XPHB' },
						{ level: 6, kind: 'feat', name: '', source: '' },
					]}
					onChange={() => {}}
					lockedLevels={[4]}
					backgroundOriginFeat={{ name: 'Tough', source: 'XPHB' }}
				/>,
			)
			const level4 = within(await screen.findByRole('group', { name: 'Level 4' }))
			expect(level4.getByText('Tough is already taken (Background) — choose another feat. Fix it in Edit Character.')).toBeTruthy()
			expect(screen.getByRole('button', { name: 'Level 4 — Tough (chosen at an earlier level)' }).getAttribute('aria-expanded')).toBe('true')
			expect((level4.getByRole('group', { name: 'Feat or ASI choice' }) as HTMLFieldSetElement).disabled).toBe(true)
		})
	})

	it('renders nothing when the class has no grant by that level', async () => {
		const { container } = render(
			<FeatAsiPicker
				className="Wizard"
				classSource="XPHB"
				level={2}
				finalAbilityScores={fullScores}
				speciesName={null}
				speciesSource={null}
				value={[]}
				onChange={() => {}}
			/>,
		)

		await waitFor(() => expect(loadFeatAsiGrants).toHaveBeenCalled())
		expect(container.querySelector('.feat-asi-card')).toBeNull()
	})

	it('shows one panel per level the class has granted by then — Fighter 12 sees four, not the generic three, because Fighter also gets one at level 6', async () => {
		render(
			<FeatAsiPicker
				className="Fighter"
				classSource="XPHB"
				level={12}
				finalAbilityScores={fullScores}
				speciesName={null}
				speciesSource={null}
				value={[]}
				onChange={() => {}}
			/>,
		)

		const cards = await screen.findAllByRole('group', { name: /^Level \d+$/ })
		expect(cards.map((card) => card.getAttribute('aria-label'))).toEqual(['Level 4', 'Level 6', 'Level 8', 'Level 12'])
		expect(screen.getByRole('button', { name: 'Level 4 — Choose a feat or ASI' }).getAttribute('aria-expanded')).toBe('true')
		expect(screen.getAllByText('Choose a feat or Ability Score Improvement.')).toHaveLength(4)
	})

	it('a feat with an unmet prerequisite is shown but disabled, with the reason visible', async () => {
		const value: FeatAsiChoice[] = [{ level: 4, kind: 'feat', name: '', source: '' }]
		render(
			<FeatAsiPicker
				className="Fighter"
				classSource="XPHB"
				level={4}
				finalAbilityScores={fullScores}
				speciesName={null}
				speciesSource={null}
				value={value}
				onChange={() => {}}
			/>,
		)

		const select = await featOrAsi()
		expect(option(select, 'Actor').disabled).toBe(true)
		expect(option(select, 'Actor').textContent).toBe('Actor · XPHB (needs CHA 13)')
		expect(option(select, 'Tough').disabled).toBe(false)
		expect(option(select, 'Tough').textContent).toBe('Tough · XPHB')
	})

	it("does not offer the background's non-repeatable origin feat again, but keeps a repeatable one (D156)", async () => {
		const value: FeatAsiChoice[] = [{ level: 4, kind: 'feat', name: '', source: '' }]
		const { rerender } = render(
			<FeatAsiPicker
				className="Fighter"
				classSource="XPHB"
				level={4}
				finalAbilityScores={fullScores}
				speciesName={null}
				speciesSource={null}
				value={value}
				onChange={() => {}}
				backgroundOriginFeat={{ name: 'Tough', source: 'XPHB' }}
			/>,
		)
		expect(option(await featOrAsi(), 'Tough').disabled).toBe(true)
		expect(option(await featOrAsi(), 'Tough').textContent).toBe('Tough · XPHB (already taken)')

		rerender(
			<FeatAsiPicker
				className="Fighter"
				classSource="XPHB"
				level={4}
				finalAbilityScores={fullScores}
				speciesName={null}
				speciesSource={null}
				value={value}
				onChange={() => {}}
				backgroundOriginFeat={{ name: 'Skilled', source: 'XPHB' }}
			/>,
		)
		expect(option(await featOrAsi(), 'Skilled').disabled).toBe(false)
		expect(option(await featOrAsi(), 'Tough').disabled).toBe(false)
	})

	it("does not offer a manually added non-repeatable feat again, but keeps a repeatable one (R13b, D215)", async () => {
		const value: FeatAsiChoice[] = [{ level: 4, kind: 'feat', name: '', source: '' }]
		render(
			<FeatAsiPicker
				className="Fighter"
				classSource="XPHB"
				level={4}
				finalAbilityScores={fullScores}
				speciesName={null}
				speciesSource={null}
				value={value}
				onChange={() => {}}
				manualFeats={[
					{ name: 'Tough', source: 'XPHB' },
					{ name: 'Skilled', source: 'XPHB' },
				]}
			/>,
		)
		const select = await featOrAsi()
		expect(option(select, 'Tough').disabled).toBe(true)
		expect(option(select, 'Tough').textContent).toBe('Tough · XPHB (already taken)')
		expect(option(select, 'Skilled').disabled).toBe(false)
	})

	it('choosing an eligible feat reports it upward', async () => {
		const user = userEvent.setup()
		const onChange = vi.fn()
		const value: FeatAsiChoice[] = [{ level: 4, kind: 'feat', name: '', source: '' }]
		render(
			<FeatAsiPicker
				className="Fighter"
				classSource="XPHB"
				level={4}
				finalAbilityScores={fullScores}
				speciesName={null}
				speciesSource={null}
				value={value}
				onChange={onChange}
			/>,
		)

		await user.selectOptions(await featOrAsi(), 'Tough|XPHB')
		expect(onChange).toHaveBeenCalledWith([{ level: 4, kind: 'feat', name: 'Tough', source: 'XPHB' }])
	})

	it('a half-feat shows an ability select once chosen; a fixed-bonus feat shows none', async () => {
		const user = userEvent.setup()
		const value: FeatAsiChoice[] = [{ level: 4, kind: 'feat', name: '', source: '' }]
		const { rerender } = render(
			<FeatAsiPicker
				className="Fighter"
				classSource="XPHB"
				level={4}
				finalAbilityScores={fullScores}
				speciesName={null}
				speciesSource={null}
				value={value}
				onChange={() => {}}
			/>,
		)

		expect(screen.queryByLabelText('Level 4 ability')).toBeNull()

		await user.selectOptions(await featOrAsi(), 'Tough|XPHB')
		rerender(
			<FeatAsiPicker
				className="Fighter"
				classSource="XPHB"
				level={4}
				finalAbilityScores={fullScores}
				speciesName={null}
				speciesSource={null}
				value={[{ level: 4, kind: 'feat', name: 'Tough', source: 'XPHB' }]}
				onChange={() => {}}
			/>,
		)
		expect(screen.queryByLabelText('Level 4 ability')).toBeNull()

		await user.selectOptions(await featOrAsi(), 'Athlete|XPHB')
		rerender(
			<FeatAsiPicker
				className="Fighter"
				classSource="XPHB"
				level={4}
				finalAbilityScores={fullScores}
				speciesName={null}
				speciesSource={null}
				value={[{ level: 4, kind: 'feat', name: 'Athlete', source: 'XPHB' }]}
				onChange={() => {}}
			/>,
		)
		expect(await screen.findByLabelText('Level 4 ability')).toBeTruthy()
	})

	it('choosing the ability for a half-feat reports chosenAbility upward, and the choice holds across a re-render (navigation)', async () => {
		const user = userEvent.setup()
		const onChange = vi.fn()
		const { rerender } = render(
			<FeatAsiPicker
				className="Fighter"
				classSource="XPHB"
				level={4}
				finalAbilityScores={fullScores}
				speciesName={null}
				speciesSource={null}
				value={[{ level: 4, kind: 'feat', name: 'Athlete', source: 'XPHB' }]}
				onChange={onChange}
			/>,
		)

		const abilitySelect = (await screen.findByLabelText('Level 4 ability')) as HTMLSelectElement
		await user.selectOptions(abilitySelect, 'strength')
		expect(onChange).toHaveBeenCalledWith([{ level: 4, kind: 'feat', name: 'Athlete', source: 'XPHB', chosenAbility: 'strength' }])

		// Re-render with the reported value, as the wizard would after navigating back and forward.
		rerender(
			<FeatAsiPicker
				className="Fighter"
				classSource="XPHB"
				level={4}
				finalAbilityScores={fullScores}
				speciesName={null}
				speciesSource={null}
				value={[{ level: 4, kind: 'feat', name: 'Athlete', source: 'XPHB', chosenAbility: 'strength' }]}
				onChange={() => {}}
			/>,
		)
		const select = (await screen.findByLabelText('Level 4 ability')) as HTMLSelectElement
		expect(select.value).toBe('strength')
	})

	it('choosing a different feat clears a previously chosen ability', async () => {
		const user = userEvent.setup()
		const onChange = vi.fn()
		render(
			<FeatAsiPicker
				className="Fighter"
				classSource="XPHB"
				level={4}
				finalAbilityScores={fullScores}
				speciesName={null}
				speciesSource={null}
				value={[{ level: 4, kind: 'feat', name: 'Athlete', source: 'XPHB', chosenAbility: 'strength' }]}
				onChange={onChange}
			/>,
		)

		// W17: the complete card starts collapsed.
		await user.click(await screen.findByRole('button', { name: 'Level 4 — Athlete (+1 STR)' }))
		await user.selectOptions(await featOrAsi(), 'Tough|XPHB')
		expect(onChange).toHaveBeenCalledWith([{ level: 4, kind: 'feat', name: 'Tough', source: 'XPHB' }])
	})

	it('the level-20 cap disables an ability that would exceed it under +2', async () => {
		const value: FeatAsiChoice[] = [{ level: 4, kind: 'asi', increases: {} }]
		render(
			<FeatAsiPicker
				className="Fighter"
				classSource="XPHB"
				level={4}
				finalAbilityScores={{ ...fullScores, strength: 19 }}
				speciesName={null}
				speciesSource={null}
				value={value}
				onChange={() => {}}
			/>,
		)

		const select = await screen.findByRole('combobox', { name: 'Level 4 +2 ability' })
		const strengthOption = Array.from(select.querySelectorAll('option')).find((o) => o.textContent?.startsWith('Strength')) as HTMLOptionElement
		expect(strengthOption.disabled).toBe(true)
		const dexOption = Array.from(select.querySelectorAll('option')).find((o) => o.textContent?.startsWith('Dexterity')) as HTMLOptionElement
		expect(dexOption.disabled).toBe(false)
	})

	it('choosing +2 to an ability reports the increase upward', async () => {
		const user = userEvent.setup()
		const onChange = vi.fn()
		const value: FeatAsiChoice[] = [{ level: 4, kind: 'asi', increases: {} }]
		render(
			<FeatAsiPicker
				className="Fighter"
				classSource="XPHB"
				level={4}
				finalAbilityScores={fullScores}
				speciesName={null}
				speciesSource={null}
				value={value}
				onChange={onChange}
			/>,
		)

		const select = await screen.findByRole('combobox', { name: 'Level 4 +2 ability' })
		await user.selectOptions(select, 'strength')
		expect(onChange).toHaveBeenCalledWith([{ level: 4, kind: 'asi', increases: { strength: 2 } }])
	})

	it('switching to "+1 to two abilities" reaches the two-select UI and reports both increases (R13b: the mode used to snap back to plusTwo, since both radios cleared increases to {})', async () => {
		const user = userEvent.setup()
		let latest: FeatAsiChoice[] = []
		function Harness() {
			const [value, setValue] = useState<FeatAsiChoice[]>([{ level: 4, kind: 'asi', increases: {} }])
			return (
				<FeatAsiPicker
					className="Fighter"
					classSource="XPHB"
					level={4}
					finalAbilityScores={fullScores}
					speciesName={null}
					speciesSource={null}
					value={value}
					onChange={(next) => {
						latest = next
						setValue(next)
					}}
				/>
			)
		}
		render(<Harness />)

		await user.click(await screen.findByLabelText('+1 to two abilities'))
		expect(await screen.findAllByRole('combobox', { name: /^Level 4 \+1 ability/ })).toHaveLength(2)

		await user.selectOptions(screen.getByRole('combobox', { name: 'Level 4 +1 ability 1' }), 'strength')
		await user.selectOptions(screen.getByRole('combobox', { name: 'Level 4 +1 ability 2' }), 'dexterity')
		expect(latest[0]).toEqual({ level: 4, kind: 'asi', increases: { strength: 1, dexterity: 1 } })
	})

	describe('Magic Initiate (slice d5b-2)', () => {
		it('choosing Wizard offers only Wizard cantrips/level-1 spells, and picks persist once counts are met', async () => {
			const user = userEvent.setup()
			const onChange = vi.fn()
			const value: FeatAsiChoice[] = [{ level: 4, kind: 'feat', name: 'Magic Initiate', source: 'XPHB' }]
			const { rerender } = render(
				<FeatAsiPicker
					className="Fighter"
					classSource="XPHB"
					level={4}
					finalAbilityScores={fullScores}
					speciesName={null}
					speciesSource={null}
					value={value}
					onChange={onChange}
				/>,
			)

			// Controlled component (mirrors AsiSubPicker/FeatSubPicker): the picker only shows the class's spells
			// once the wizard feeds the selection back as `value`, same as every other pick in this component.
			await user.click(await screen.findByRole('radio', { name: 'Wizard' }))
			const afterClassPick = onChange.mock.calls.at(-1)![0] as FeatAsiChoice[]
			expect(afterClassPick[0]).toMatchObject({ magicInitiate: { className: 'Wizard', classSource: 'XPHB', cantrips: [], spell: null } })
			rerender(
				<FeatAsiPicker
					className="Fighter"
					classSource="XPHB"
					level={4}
					finalAbilityScores={fullScores}
					speciesName={null}
					speciesSource={null}
					value={afterClassPick}
					onChange={onChange}
				/>,
			)

			expect(await screen.findByLabelText('Fire Bolt')).toBeTruthy()
			expect(screen.getByLabelText('Mage Hand')).toBeTruthy()
			expect(screen.getByLabelText('Ray of Sickness')).toBeTruthy()
			expect(screen.queryByLabelText('Guidance')).toBeNull()
			expect(screen.queryByLabelText('Druidcraft')).toBeNull()

			await user.click(screen.getByLabelText('Fire Bolt'))
			let latest = onChange.mock.calls.at(-1)![0] as FeatAsiChoice[]
			rerender(
				<FeatAsiPicker
					className="Fighter"
					classSource="XPHB"
					level={4}
					finalAbilityScores={fullScores}
					speciesName={null}
					speciesSource={null}
					value={latest}
					onChange={onChange}
				/>,
			)
			await user.click(screen.getByLabelText('Mage Hand'))
			latest = onChange.mock.calls.at(-1)![0] as FeatAsiChoice[]
			rerender(
				<FeatAsiPicker
					className="Fighter"
					classSource="XPHB"
					level={4}
					finalAbilityScores={fullScores}
					speciesName={null}
					speciesSource={null}
					value={latest}
					onChange={onChange}
				/>,
			)
			await user.click(screen.getByLabelText('Ray of Sickness'))
			latest = onChange.mock.calls.at(-1)![0] as FeatAsiChoice[]

			expect(latest[0]).toMatchObject({
				name: 'Magic Initiate',
				magicInitiate: {
					className: 'Wizard',
					classSource: 'XPHB',
					cantrips: [
						{ name: 'Fire Bolt', source: 'XPHB' },
						{ name: 'Mage Hand', source: 'XPHB' },
					],
					spell: { name: 'Ray of Sickness', source: 'XPHB' },
				},
			})

			rerender(
				<FeatAsiPicker
					className="Fighter"
					classSource="XPHB"
					level={4}
					finalAbilityScores={fullScores}
					speciesName={null}
					speciesSource={null}
					value={latest}
					onChange={onChange}
				/>,
			)
			// A third cantrip is disabled — exactly 2, no over-picking.
			const thirdCantrip = (await screen.findByLabelText('Prestidigitation')) as HTMLInputElement
			expect(thirdCantrip.disabled).toBe(true)
		})

		it('choosing a different class list clears the previous list\'s picks', async () => {
			const user = userEvent.setup()
			const onChange = vi.fn()
			const value: FeatAsiChoice[] = [
				{
					level: 4,
					kind: 'feat',
					name: 'Magic Initiate',
					source: 'XPHB',
					magicInitiate: {
						className: 'Cleric',
						classSource: 'XPHB',
						cantrips: [
							{ name: 'Guidance', source: 'XPHB' },
							{ name: 'Sacred Flame', source: 'XPHB' },
						],
						spell: { name: 'Bless', source: 'XPHB' },
					},
				},
			]
			render(
				<FeatAsiPicker
					className="Fighter"
					classSource="XPHB"
					level={4}
					finalAbilityScores={fullScores}
					speciesName={null}
					speciesSource={null}
					value={value}
					onChange={onChange}
				/>,
			)

			await user.click(await screen.findByRole('radio', { name: 'Druid' }))
			expect(onChange).toHaveBeenCalledWith([
				{
					level: 4,
					kind: 'feat',
					name: 'Magic Initiate',
					source: 'XPHB',
					magicInitiate: { className: 'Druid', classSource: 'XPHB', cantrips: [], spell: null },
				},
			])
		})

		it('stores the chosen spellcasting ability', async () => {
			const user = userEvent.setup()
			const onChange = vi.fn()
			const value: FeatAsiChoice[] = [
				{
					level: 4,
					kind: 'feat',
					name: 'Magic Initiate',
					source: 'XPHB',
					magicInitiate: { className: 'Wizard', classSource: 'XPHB', cantrips: [], spell: null },
				},
			]
			render(
				<FeatAsiPicker
					className="Fighter"
					classSource="XPHB"
					level={4}
					finalAbilityScores={fullScores}
					speciesName={null}
					speciesSource={null}
					value={value}
					onChange={onChange}
				/>,
			)

			const abilitySelect = (await screen.findByLabelText('Ability')) as HTMLSelectElement
			await user.selectOptions(abilitySelect, 'intelligence')
			const lastCall = onChange.mock.calls.at(-1)![0] as FeatAsiChoice[]
			expect(lastCall[0]).toMatchObject({ chosenAbility: 'intelligence' })
		})
	})

	describe('generic filter-choice spell picker (slice d5b-1)', () => {
		it('Blessed Warrior (class-list): only the offered Cleric cantrips show, count enforced (2), picks persist', async () => {
			const user = userEvent.setup()
			const onChange = vi.fn()
			const value: FeatAsiChoice[] = [{ level: 4, kind: 'feat', name: 'Blessed Warrior', source: 'XPHB' }]
			const { rerender } = render(
				<FeatAsiPicker className="Fighter" classSource="XPHB" level={4} finalAbilityScores={fullScores} speciesName={null} speciesSource={null} value={value} onChange={onChange} />,
			)

			expect(await screen.findByLabelText('Guidance')).toBeTruthy()
			expect(screen.getByLabelText('Sacred Flame')).toBeTruthy()
			expect(screen.getByLabelText('Toll the Dead')).toBeTruthy()

			await user.click(screen.getByLabelText('Guidance'))
			let latest = onChange.mock.calls.at(-1)![0] as FeatAsiChoice[]
			expect(latest[0]).toMatchObject({ filterChoiceSpells: { cantrips: [{ name: 'Guidance', source: 'XPHB' }], spells: [] } })

			rerender(<FeatAsiPicker className="Fighter" classSource="XPHB" level={4} finalAbilityScores={fullScores} speciesName={null} speciesSource={null} value={latest} onChange={onChange} />)
			await user.click(screen.getByLabelText('Sacred Flame'))
			latest = onChange.mock.calls.at(-1)![0] as FeatAsiChoice[]
			expect(latest[0]).toMatchObject({
				filterChoiceSpells: {
					cantrips: [
						{ name: 'Guidance', source: 'XPHB' },
						{ name: 'Sacred Flame', source: 'XPHB' },
					],
					spells: [],
				},
			})

			rerender(<FeatAsiPicker className="Fighter" classSource="XPHB" level={4} finalAbilityScores={fullScores} speciesName={null} speciesSource={null} value={latest} onChange={onChange} />)
			const thirdCantrip = (await screen.findByLabelText('Toll the Dead')) as HTMLInputElement
			expect(thirdCantrip.disabled).toBe(true)
		})

		it('Fey-Touched (school): only Divination/Enchantment spells are offered for the choice, and the fixed Misty Step shows as already granted', async () => {
			const value: FeatAsiChoice[] = [{ level: 4, kind: 'feat', name: 'Fey-Touched', source: 'XPHB', chosenAbility: 'wisdom' }]
			render(
				<FeatAsiPicker className="Fighter" classSource="XPHB" level={4} finalAbilityScores={fullScores} speciesName={null} speciesSource={null} value={value} onChange={() => {}} />,
			)

			expect(await screen.findByText('Misty Step')).toBeTruthy()
			expect(await screen.findByLabelText('Identify')).toBeTruthy()
			expect(screen.getByLabelText('Charm Person')).toBeTruthy()
			expect(screen.queryByLabelText('Guidance')).toBeNull()
		})

		it('Ritual Caster: offered ritual spells, count = proficiency bonus for the character\'s level (9 -> 4), and picks persist', async () => {
			const user = userEvent.setup()
			const onChange = vi.fn()
			const value: FeatAsiChoice[] = [{ level: 9, kind: 'feat', name: 'Ritual Caster', source: 'XPHB', chosenAbility: 'intelligence' }]
			const { rerender } = render(
				<FeatAsiPicker className="Wizard" classSource="XPHB" level={9} finalAbilityScores={fullScores} speciesName={null} speciesSource={null} value={value} onChange={onChange} />,
			)

			expect(await screen.findByText('0 of 4 spells chosen.')).toBeTruthy()
			expect(screen.getByLabelText('Comprehend Languages')).toBeTruthy()
			expect(screen.getByLabelText('Alarm')).toBeTruthy()

			await user.click(screen.getByLabelText('Comprehend Languages'))
			const latest = onChange.mock.calls.at(-1)![0] as FeatAsiChoice[]
			expect(latest[0]).toMatchObject({ filterChoiceSpells: { cantrips: [], spells: [{ name: 'Comprehend Languages', source: 'XPHB' }] } })

			rerender(<FeatAsiPicker className="Wizard" classSource="XPHB" level={9} finalAbilityScores={fullScores} speciesName={null} speciesSource={null} value={latest} onChange={onChange} />)
			expect(await screen.findByText('1 of 4 spells chosen.')).toBeTruthy()
		})

		it('choosing the ability AFTER the spell(s) does not wipe the already-chosen filterChoiceSpells', async () => {
			const user = userEvent.setup()
			const onChange = vi.fn()
			const value: FeatAsiChoice[] = [{ level: 4, kind: 'feat', name: 'Fey-Touched', source: 'XPHB' }]
			const { rerender } = render(
				<FeatAsiPicker className="Fighter" classSource="XPHB" level={4} finalAbilityScores={fullScores} speciesName={null} speciesSource={null} value={value} onChange={onChange} />,
			)

			await user.click(await screen.findByLabelText('Identify'))
			let latest = onChange.mock.calls.at(-1)![0] as FeatAsiChoice[]
			expect(latest[0]).toMatchObject({ filterChoiceSpells: { cantrips: [], spells: [{ name: 'Identify', source: 'XPHB' }] } })

			rerender(<FeatAsiPicker className="Fighter" classSource="XPHB" level={4} finalAbilityScores={fullScores} speciesName={null} speciesSource={null} value={latest} onChange={onChange} />)
			const abilitySelect = (await screen.findByLabelText('Level 4 ability')) as HTMLSelectElement
			await user.selectOptions(abilitySelect, 'wisdom')
			latest = onChange.mock.calls.at(-1)![0] as FeatAsiChoice[]
			expect(latest[0]).toMatchObject({
				chosenAbility: 'wisdom',
				filterChoiceSpells: { cantrips: [], spells: [{ name: 'Identify', source: 'XPHB' }] },
			})
		})

		it('switching to a different feat clears the previous filter-choice picks', async () => {
			const user = userEvent.setup()
			const onChange = vi.fn()
			const value: FeatAsiChoice[] = [
				{ level: 4, kind: 'feat', name: 'Blessed Warrior', source: 'XPHB', filterChoiceSpells: { cantrips: [{ name: 'Guidance', source: 'XPHB' }], spells: [] } },
			]
			render(
				<FeatAsiPicker className="Fighter" classSource="XPHB" level={4} finalAbilityScores={fullScores} speciesName={null} speciesSource={null} value={value} onChange={onChange} />,
			)

			await user.selectOptions(await featOrAsi(), 'Tough|XPHB')
			const latest = onChange.mock.calls.at(-1)![0] as FeatAsiChoice[]
			expect(latest[0]).toEqual({ level: 4, kind: 'feat', name: 'Tough', source: 'XPHB' })
		})

		it('a character with no filter-choice feat selected shows no filter-choice picker', async () => {
			const user = userEvent.setup()
			const value: FeatAsiChoice[] = [{ level: 4, kind: 'feat', name: 'Tough', source: 'XPHB' }]
			const { container } = render(
				<FeatAsiPicker className="Fighter" classSource="XPHB" level={4} finalAbilityScores={fullScores} speciesName={null} speciesSource={null} value={value} onChange={() => {}} />,
			)
			await user.click(await screen.findByRole('button', { name: 'Level 4 — Tough' }))
			expect((await featOrAsi()).value).toBe('Tough|XPHB')
			expect(container.querySelector('.feat-asi-picker__filter-choice')).toBeNull()
		})
	})

	/* Spell-overlap slice: both feat spell sub-pickers consume the same shared set (knownSpells.ts). */
	describe('spells the character already has', () => {
		it("Magic Initiate does not offer a spell already picked on the class spell step, and names it", async () => {
			const user = userEvent.setup()
			const onChange = vi.fn()
			const value: FeatAsiChoice[] = [
				{ level: 4, kind: 'feat', name: 'Magic Initiate', source: 'XPHB', magicInitiate: { className: 'Wizard', classSource: 'XPHB', cantrips: [], spell: null } },
			]
			render(
				<FeatAsiPicker
					className="Fighter"
					classSource="XPHB"
					level={4}
					finalAbilityScores={fullScores}
					speciesName={null}
					speciesSource={null}
					value={value}
					onChange={onChange}
					alreadyKnown={known({ classSpellPicks: [{ name: 'Fire Bolt', source: 'XPHB' }] })}
				/>,
			)

			const fireBolt = (await screen.findByLabelText(/Fire Bolt/)) as HTMLInputElement
			expect(fireBolt.disabled).toBe(true)
			expect(fireBolt.labels?.[0]?.textContent).toContain('the Spells step')
			expect((screen.getByLabelText('Mage Hand') as HTMLInputElement).disabled).toBe(false)

			await user.click(fireBolt)
			expect(onChange).not.toHaveBeenCalled()
		})

		it("Magic Initiate does not disable its OWN picks, so they can still be unselected", async () => {
			const value: FeatAsiChoice[] = [
				{
					level: 4,
					kind: 'feat',
					name: 'Magic Initiate',
					source: 'XPHB',
					magicInitiate: { className: 'Wizard', classSource: 'XPHB', cantrips: [{ name: 'Fire Bolt', source: 'XPHB' }], spell: null },
				},
			]
			render(
				<FeatAsiPicker
					className="Fighter"
					classSource="XPHB"
					level={4}
					finalAbilityScores={fullScores}
					speciesName={null}
					speciesSource={null}
					value={value}
					onChange={() => {}}
					// The wizard's set carries the feat's own pick back to it; the sub-picker must ignore its own key.
					alreadyKnown={known({ featGrantedSpells: [{ name: 'Fire Bolt', source: 'XPHB', featName: 'Magic Initiate' }] })}
				/>,
			)

			const fireBolt = (await screen.findByLabelText('Fire Bolt')) as HTMLInputElement
			expect(fireBolt.checked).toBe(true)
			expect(fireBolt.disabled).toBe(false)
		})

		it("a filter-choice feat's slot does not offer a spell the subclass already grants, and names the subclass", async () => {
			const value: FeatAsiChoice[] = [{ level: 4, kind: 'feat', name: 'Blessed Warrior', source: 'XPHB' }]
			render(
				<FeatAsiPicker
					className="Fighter"
					classSource="XPHB"
					level={4}
					finalAbilityScores={fullScores}
					speciesName={null}
					speciesSource={null}
					value={value}
					onChange={() => {}}
					alreadyKnown={known({ subclassName: 'Life Domain', subclassAlwaysPrepared: [{ name: 'Guidance', source: 'XPHB' }] })}
				/>,
			)

			const guidance = (await screen.findByLabelText(/Guidance/)) as HTMLInputElement
			expect(guidance.disabled).toBe(true)
			expect(guidance.labels?.[0]?.textContent).toContain('Life Domain')
			expect((screen.getByLabelText('Sacred Flame') as HTMLInputElement).disabled).toBe(false)
		})

		it('a character with no overlaps sees every option enabled, exactly as before', async () => {
			const value: FeatAsiChoice[] = [{ level: 4, kind: 'feat', name: 'Blessed Warrior', source: 'XPHB' }]
			render(
				<FeatAsiPicker
					className="Fighter"
					classSource="XPHB"
					level={4}
					finalAbilityScores={fullScores}
					speciesName={null}
					speciesSource={null}
					value={value}
					onChange={() => {}}
					alreadyKnown={known({ classSpellPicks: [{ name: 'Ray of Sickness', source: 'XPHB' }] })}
				/>,
			)

			for (const name of ['Guidance', 'Sacred Flame', 'Toll the Dead']) {
				expect((await screen.findByLabelText(name)).hasAttribute('disabled')).toBe(false)
			}
		})
	})
})
