// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { chooseClassSkills, stepBar, stepNav } from './wizardTestNav'
import userEvent from '@testing-library/user-event'
import { CharacterWizard } from './CharacterWizard'
import type { CharacterStore } from '../storage/characterStore'
import type { ClassSpellSlotsData } from '../calculation/spellSlots'
import type { ClassSpellCountData } from '../calculation/spellCounts'
import type { ClassSpellListSpell } from '../spells/classSpellListData'
import { loadSubclassAlwaysPreparedSpells } from '../spells/subclassPreparedSpells'

/*
 * Component tests for the class spell picker wired into the wizard (build
 * order step 6, slice d2). A separate file from CharacterWizard.test.tsx
 * so the spell-specific mocks don't bloat the existing suite — the mock set
 * below mirrors it for every OTHER step, trimmed to what these tests need.
 */

vi.mock('../classes/classData', () => ({
	loadBaseClasses: vi.fn(async () => [
		{ name: 'Fighter', source: 'XPHB', hd: { number: 1, faces: 10 } },
		{ name: 'Wizard', source: 'XPHB', hd: { number: 1, faces: 6 } },
		{ name: 'Cleric', source: 'XPHB', hd: { number: 1, faces: 8 } },
		{ name: 'Rogue', source: 'XPHB', hd: { number: 1, faces: 8 } },
		{ name: 'Sorcerer', source: 'XPHB', hd: { number: 1, faces: 6 } },
		{ name: 'Warlock', source: 'XPHB', hd: { number: 1, faces: 8 } },
	]),
}))

/** Slice 8b (hit points step): its own data loads, same faces as the class mock above. */
vi.mock('../sheet/sheetData', () => ({
	loadHitDiceClassData: vi.fn(async () => [
		{ className: 'Fighter', classSource: 'XPHB', faces: 10 },
		{ className: 'Wizard', classSource: 'XPHB', faces: 6 },
		{ className: 'Cleric', classSource: 'XPHB', faces: 8 },
		{ className: 'Rogue', classSource: 'XPHB', faces: 8 },
		{ className: 'Sorcerer', classSource: 'XPHB', faces: 6 },
		{ className: 'Warlock', classSource: 'XPHB', faces: 8 },
	]),
	loadFeatEffectEntries: vi.fn(async () => []),
}))
vi.mock('../sheet/grantedClassFeatures', () => ({
	loadGrantedClassFeatures: vi.fn(async () => []),
}))
vi.mock('../sheet/speciesTraitNames', () => ({
	loadSpeciesTraitNames: vi.fn(async () => []),
}))

vi.mock('../species/speciesData', async (importOriginal) => ({
	...(await importOriginal<typeof import('../species/speciesData')>()),
	loadSpeciesOptions: vi.fn(async () => [{ name: 'Elf', source: 'XPHB', displayName: 'Elf', choiceLabel: null, variants: [] }]),
}))

vi.mock('../speciesSkills/speciesSkillData', () => ({
	loadSpeciesSkillProficiencies: vi.fn(async () => null),
}))

vi.mock('../species/speciesSizeData', () => ({ loadSpeciesSizeOptions: vi.fn(async () => ['M']) }))

vi.mock('../spells/speciesSpellcastingAbilityData', () => ({
	loadSpeciesSpellcastingAbilityChoice: vi.fn(async () => null),
}))
vi.mock('../spells/speciesCantripData', () => ({
	loadSpeciesCantripChoice: vi.fn(async () => null),
}))

vi.mock('../backgrounds/backgroundData', () => ({
	loadBackgrounds: vi.fn(async () => [
		{
			name: 'Soldier',
			source: 'XPHB',
			abilityChoices: ['strength', 'dexterity', 'constitution'],
			skillProficiencies: ['athletics', 'intimidation'],
			toolProficiency: { kind: 'named', name: 'Gaming Set' },
			originFeat: { name: 'Savage Attacker', source: 'XPHB' },
			startingEquipment: {
				options: [
					{ key: 'A', label: 'Option A', elements: [{ kind: 'items', label: 'Chain Mail', items: [{ name: 'Chain Mail', source: 'XPHB', quantity: 1 }] }] },
					{ key: 'B', label: 'Option B', elements: [{ kind: 'coins', copper: 15000, label: '150 gp' }] },
				],
			},

		},
	]),
}))

vi.mock('../toolProficiencies/toolProficiencyData', () => ({
	loadToolCategoryOptions: vi.fn(async () => []),
}))

vi.mock('../classSkills/classSkillData', async (importOriginal) => ({
	...(await importOriginal<typeof import('../classSkills/classSkillData')>()),
	loadClassSkillChoice: vi.fn(async () => ({ count: 2, options: ['athletics', 'intimidation', 'perception'] })),
}))

vi.mock('../masteries/masteryData', () => ({
	MASTERY_DESCRIPTIONS: {},
	loadMasteryCountFor: vi.fn(async () => 0),
	loadMasteryWeaponsFor: vi.fn(async () => []),
}))

vi.mock('../fightingStyle/fightingStyleData', () => ({
	loadFightingStyleGrantLevel: vi.fn(async () => null),
	fightingStyleOptions: vi.fn(async () => []),
}))

/**
 * Eldritch Knight offered alongside Champion (Fighter), Arcane Trickster
 * alongside Thief (Rogue) — each base class reaches level 3 and can pick
 * either subclass.
 */
vi.mock('../subclass/subclassData', () => ({
	loadSubclassLevelFor: vi.fn(async () => 3),
	loadSubclassesFor: vi.fn(async (className: string) => {
		if (className === 'Rogue') {
			return [
				{ name: 'Thief', source: 'XPHB', entries: ['Fast hands.'], featureType: null },
				{ name: 'Arcane Trickster', source: 'XPHB', entries: ['A spellcasting rogue.'], featureType: null },
			]
		}
		if (className === 'Sorcerer') {
			return [
				{ name: 'Draconic Bloodline', source: 'XPHB', entries: ['Draconic power.'], featureType: null },
				{ name: 'Divine Soul', source: 'XGE', entries: ['A sliver of divinity.'], featureType: null },
			]
		}
		if (className === 'Warlock') {
			return [
				{ name: 'The Hexblade', source: 'XGE', entries: ['A weapon-bound patron; grants spells keyed by Pact Magic slot rank.'], featureType: null },
				{ name: 'Fiend', source: 'XPHB', entries: ['A fiendish patron with ordinary level-keyed grants.'], featureType: null },
				{ name: 'The Undying', source: 'XGE', entries: ['A patron whose always-prepared load fails, for the D43 test.'], featureType: null },
			]
		}
		return [
			{ name: 'Champion', source: 'XPHB', entries: ['Simple, brutal effectiveness.'], featureType: null },
			{ name: 'Eldritch Knight', source: 'XPHB', entries: ['A spellcasting warrior.'], featureType: null },
		]
	}),
}))

vi.mock('../expertise/expertiseData', () => ({
	loadExpertiseEligibility: vi.fn(async () => null),
}))

vi.mock('../optionalFeatures/optionalFeatureData', async (importOriginal) => {
	const actual = await importOriginal<typeof import('../optionalFeatures/optionalFeatureData')>()
	return {
		...actual,
		loadOptionalFeatureChoicesFor: vi.fn(async () => null),
		loadClassOptionalFeatureGroups: vi.fn(async () => []),
	}
})

vi.mock('../featAsi/featAsiData', async (importOriginal) => ({
	// W-9: the Review step's Proficiencies card calls computeProficiencies, which reads classPrereqInfoFor from this module.
	...(await importOriginal<typeof import('../featAsi/featAsiData')>()),
	loadFeatAsiGrants: vi.fn(async () => []),
	loadFeats: vi.fn(async () => []),
	featsRequiringAbilityChoice: vi.fn(() => new Set<string>()),
}))

/** Starting equipment (step 7 slice a2) — a two-option offer on each side, enough for these tests to pass through the step on their way to review. */
vi.mock('../inventory/startingEquipmentData', async (importOriginal) => {
	const actual = await importOriginal<typeof import('../inventory/startingEquipmentData')>()
	const offer = {
		options: [
			{
				key: 'A',
				label: 'Option A',
				elements: [{ kind: 'items', label: 'Dagger', items: [{ name: 'Dagger', source: 'XPHB', quantity: 1 }] }],
			},
			{ key: 'B', label: 'Option B', elements: [{ kind: 'coins', copper: 5000, label: '50 gp' }] },
		],
	}
	return {
		...actual,
		loadClassStartingEquipment: vi.fn(async () => offer),
		loadBackgroundStartingEquipment: vi.fn(async () => offer),
		loadEquipmentCategoryItems: vi.fn(async () => ({
			toolArtisan: [],
			setGaming: [],
			instrumentMusical: [],
			focusHoly: [],
			focusDruidic: [],
		})),
	}
})

vi.mock('../languages/languageData', () => ({
	CHOSEN_LANGUAGE_COUNT: 2,
	AUTOMATIC_LANGUAGE: { name: 'Common', source: 'XPHB' },
	loadLanguages: vi.fn(async () => [
		{ name: 'Draconic', source: 'XPHB' },
		{ name: 'Dwarvish', source: 'XPHB' },
		{ name: 'Elvish', source: 'XPHB' },
	]),
}))

const spellSlotsData: ClassSpellSlotsData[] = [
	{
		className: 'Wizard',
		classSource: 'XPHB',
		casterProgression: 'full',
		spellSlotsByLevel: [
			[2, 0, 0, 0, 0, 0, 0, 0, 0],
			[3, 0, 0, 0, 0, 0, 0, 0, 0],
			[4, 2, 0, 0, 0, 0, 0, 0, 0],
		],
		pactSlotsByLevel: null,
	},
	{
		className: 'Cleric',
		classSource: 'XPHB',
		casterProgression: 'full',
		spellSlotsByLevel: [
			[2, 0, 0, 0, 0, 0, 0, 0, 0],
			[3, 0, 0, 0, 0, 0, 0, 0, 0],
			[4, 2, 0, 0, 0, 0, 0, 0, 0],
		],
		pactSlotsByLevel: null,
	},
	{
		className: 'Fighter',
		classSource: 'XPHB',
		casterProgression: null,
		spellSlotsByLevel: null,
		pactSlotsByLevel: null,
		subclasses: [
			{
				subclassName: 'Eldritch Knight',
				casterProgression: '1/3',
				spellSlotsByLevel: [
					[0, 0, 0, 0],
					[0, 0, 0, 0],
					[2, 0, 0, 0],
				],
			},
		],
	},
	{
		className: 'Rogue',
		classSource: 'XPHB',
		casterProgression: null,
		spellSlotsByLevel: null,
		pactSlotsByLevel: null,
		subclasses: [
			{
				subclassName: 'Arcane Trickster',
				casterProgression: '1/3',
				spellSlotsByLevel: [
					[0, 0, 0, 0],
					[0, 0, 0, 0],
					[2, 0, 0, 0],
				],
			},
		],
	},
	{
		className: 'Sorcerer',
		classSource: 'XPHB',
		casterProgression: 'full',
		spellSlotsByLevel: [
			[2, 0, 0, 0, 0, 0, 0, 0, 0],
			[3, 0, 0, 0, 0, 0, 0, 0, 0],
			[4, 2, 0, 0, 0, 0, 0, 0, 0],
		],
		pactSlotsByLevel: null,
	},
	{
		className: 'Warlock',
		classSource: 'XPHB',
		casterProgression: 'pact',
		spellSlotsByLevel: null,
		// slotLevel by character level 1..5: 1,1,2,2,3 — pact-slot rank 2 first reached at level 3, rank 3 at level 5.
		pactSlotsByLevel: [
			{ count: 1, slotLevel: 1 },
			{ count: 2, slotLevel: 1 },
			{ count: 2, slotLevel: 2 },
			{ count: 2, slotLevel: 2 },
			{ count: 2, slotLevel: 3 },
		],
	},
]

const spellCountData: ClassSpellCountData[] = [
	{ className: 'Wizard', classSource: 'XPHB', cantripProgression: [3, 3, 3], leveledSpellProgression: [2, 3, 3], label: 'prepared' },
	{ className: 'Cleric', classSource: 'XPHB', cantripProgression: [3, 3, 3], leveledSpellProgression: [2, 3, 3], label: 'prepared' },
	{
		className: 'Fighter',
		classSource: 'XPHB',
		cantripProgression: null,
		leveledSpellProgression: null,
		label: null,
		subclasses: [{ subclassName: 'Eldritch Knight', cantripProgression: [0, 0, 2], leveledSpellProgression: [0, 0, 3], label: 'known' }],
	},
	{
		className: 'Rogue',
		classSource: 'XPHB',
		cantripProgression: null,
		leveledSpellProgression: null,
		label: null,
		subclasses: [{ subclassName: 'Arcane Trickster', cantripProgression: [0, 0, 2], leveledSpellProgression: [0, 0, 3], label: 'known' }],
	},
	{ className: 'Sorcerer', classSource: 'XPHB', cantripProgression: [3, 3, 3], leveledSpellProgression: [2, 3, 3], label: 'known' },
	{ className: 'Warlock', classSource: 'XPHB', cantripProgression: [2, 2, 2, 2, 2], leveledSpellProgression: [1, 2, 2, 2, 3], label: 'known' },
]

vi.mock('../spells/spellSlotsClassData', () => ({
	loadSpellSlotsClassData: vi.fn(async () => spellSlotsData),
}))

vi.mock('../spells/spellCountClassData', () => ({
	loadSpellCountClassData: vi.fn(async () => spellCountData),
}))

function spell(name: string, level: number, extra: Partial<ClassSpellListSpell> = {}): ClassSpellListSpell {
	return { name, source: 'XPHB', level, ritual: false, concentration: false, viaVariant: false, ...extra }
}

const wizardSpellList: ClassSpellListSpell[] = [
	spell('Prestidigitation', 0),
	spell('Fire Bolt', 0),
	spell('Ray of Frost', 0),
	spell('Magic Missile', 1),
	spell('Find Familiar', 1, { ritual: true }),
	spell('Chromatic Orb', 1, { viaVariant: true }),
	spell('Misty Step', 2),
	spell('Fireball', 3),
	// D423: enough for a Wizard 3's ten-spell book (max spell level 2).
	spell('Shield', 1),
	spell('Sleep', 1),
	spell('Identify', 1),
	spell('Detect Magic', 1),
	spell('Burning Hands', 1),
	spell('Web', 2),
]

const WIZARD_3_BOOK = ['Magic Missile', 'Find Familiar', 'Chromatic Orb', 'Shield', 'Sleep', 'Identify', 'Detect Magic', 'Burning Hands', 'Misty Step', 'Web']

const fighterSpellList: ClassSpellListSpell[] = [spell('Fire Bolt', 0), spell('Blade Ward', 0), spell('Shield', 1), spell('Magic Missile', 1)]

/** Distinct from wizardSpellList — used both as Cleric's own list and as Divine Soul's `expanded` addition. Shield overlaps sorcererSpellList (slice's de-dup case); Cure Wounds is Cleric-only (the "healing spell now offered" case). */
const clericSpellList: ClassSpellListSpell[] = [spell('Guidance', 0), spell('Cure Wounds', 1), spell('Shield', 1)]

const sorcererSpellList: ClassSpellListSpell[] = [spell('Fire Bolt', 0), spell('Prestidigitation', 0), spell('Magic Missile', 1), spell('Shield', 1)]

/** Blur and Command are also on this list so a patron grant of either shows as a DISABLED offer in the picker (D71), not just in the always-prepared list. */
const warlockSpellList: ClassSpellListSpell[] = [
	spell('Eldritch Blast', 0),
	spell('Chill Touch', 0),
	spell('Hex', 1),
	spell('Command', 1),
	spell('Blur', 2),
	spell('Fear', 3),
]

vi.mock('../spells/classSpellListData', async (importOriginal) => {
	const actual = await importOriginal<typeof import('../spells/classSpellListData')>()
	return {
		...actual,
		loadClassExpandedQueries: vi.fn(async () => []),
		loadClassSpellList: vi.fn(async (className: string) => {
			if (className === 'Wizard') return wizardSpellList
			if (className === 'Cleric') return clericSpellList
			if (className === 'Fighter') return fighterSpellList
			if (className === 'Sorcerer') return sorcererSpellList
			if (className === 'Warlock') return warlockSpellList
			return []
		}),
	}
})

/*
 * The Hexblade's grant is keyed by Pact Magic slot RANK ("s1".."s5"), so it
 * only resolves when the wizard hands the loader the Warlock's pact-slot
 * table — the wiring under test. Fiend's grant is ordinary class-level-keyed
 * and is the control (unaffected by the table). Everything else returns [],
 * matching what the real loader does in jsdom (its fetch fails, the effect
 * swallows it) for the EK/AT/Divine Soul cases in this file.
 */
vi.mock('../spells/subclassPreparedSpells', async (importOriginal) => {
	const actual = await importOriginal<typeof import('../spells/subclassPreparedSpells')>()
	return {
		...actual,
		loadSubclassAlwaysPreparedSpells: vi.fn(
			async (
				subclassName: string,
				_subclassSource: string,
				_className: string,
				_classSource: string,
				classLevel: number,
				pactSlotsByLevel?: { count: number; slotLevel: number }[],
			) => {
				if (subclassName === 'The Hexblade') {
					if (!pactSlotsByLevel) return []
					const rank2Level = pactSlotsByLevel.findIndex((row) => row.slotLevel >= 2) + 1
					if (rank2Level === 0 || classLevel < rank2Level) return []
					return [{ name: 'Blur', source: 'XPHB', level: 2, grantedAtLevel: rank2Level, ritual: false, concentration: false, origin: 'subclass' as const }]
				}
				if (subclassName === 'Fiend') {
					return classLevel >= 1
						? [{ name: 'Command', source: 'XPHB', level: 1, grantedAtLevel: 1, ritual: false, concentration: false, origin: 'subclass' as const }]
						: []
				}
				// The Undying's load always fails — the D43 case: the wizard must show the failure, not an empty list.
				if (subclassName === 'The Undying') {
					throw new Error('data/classes.json — HTTP 500')
				}
				return []
			},
		),
	}
})

afterEach(cleanup)

function fakeStore(): CharacterStore {
	return { create: vi.fn(() => ({ id: 'x', name: 'Aria', classes: [] })) } as unknown as CharacterStore
}

function renderWizard() {
	const store = fakeStore()
	const onSaved = vi.fn()
	render(<CharacterWizard store={store} onSaved={onSaved} onCancel={() => {}} />)
	return { store, onSaved }
}

async function fillClassStep(user: ReturnType<typeof userEvent.setup>, className: string, level: string) {
	await user.type(screen.getByLabelText('Character name'), 'Aria')
	await user.selectOptions(await screen.findByLabelText('Class'), className)
	await user.selectOptions(screen.getByLabelText('Level'), level)
	await chooseClassSkills(user)
}

async function goNext(user: ReturnType<typeof userEvent.setup>) {
	await user.click(stepNav().getByRole('button', { name: 'Next' }))
}

async function goBack(user: ReturnType<typeof userEvent.setup>) {
	await user.click(stepNav().getByRole('button', { name: 'Back' }))
}

/** The hit points step (build order step 8, slice 8b) sits between featAsi and equipment for any level above 1; the apply-average-to-all control clears its gate in one click. */
async function passHitPointsStep(user: ReturnType<typeof userEvent.setup>) {
	await user.click(await screen.findByRole('button', { name: /Use the average/ }))
	await goNext(user)
}

/** The equipment step (step 7 slice a2) sits between the last picker step and review; these tests only need to pass through it. */
async function passEquipmentStep(user: ReturnType<typeof userEvent.setup>) {
	const fromClass = await screen.findByRole('group', { name: /From your class/ })
	await user.click(within(fromClass).getByRole('button', { name: 'Choose class option A' }))
	const fromBackground = screen.getByRole('group', { name: /From your background/ })
	await user.click(within(fromBackground).getByRole('button', { name: 'Choose background option B' }))
	await goNext(user)
}

/** STANDARD_ARRAY = [15, 14, 13, 12, 10, 8] — each score used exactly once, assigned in the order the picker offers them so every pick is still in that ability's own dropdown. */
async function fillThroughAbilities(
	user: ReturnType<typeof userEvent.setup>,
	className: string,
	level: string,
	scores: { str: string; dex: string; con: string; int: string; wis: string; cha: string } = {
		str: '15',
		dex: '14',
		con: '13',
		int: '12',
		wis: '10',
		cha: '8',
	},
) {
	await fillClassStep(user, className, level)
	// W-3: the class step's Next needs the subclass a level 3+ character has to take (the mock offers Champion to these classes).
	if (Number(level) >= 3) await user.click(await screen.findByRole('button', { name: 'Choose Champion' }))
	await goNext(user)
	await user.selectOptions(await screen.findByLabelText('Species'), 'Elf (XPHB)')
	await goNext(user)
	await user.click(await screen.findByRole('radio', { name: 'Soldier (XPHB)' }))
	await user.selectOptions(screen.getByLabelText('+2'), 'strength')
	await user.selectOptions(screen.getByLabelText('+1'), 'dexterity')
	await goNext(user)
	await user.click(await screen.findByLabelText('Draconic (XPHB)'))
	await user.click(screen.getByLabelText('Dwarvish (XPHB)'))
	await goNext(user)
	await user.selectOptions(screen.getByLabelText('Strength'), scores.str)
	await user.selectOptions(screen.getByLabelText('Dexterity'), scores.dex)
	await user.selectOptions(screen.getByLabelText('Constitution'), scores.con)
	await user.selectOptions(screen.getByLabelText('Intelligence'), scores.int)
	await user.selectOptions(screen.getByLabelText('Wisdom'), scores.wis)
	await user.selectOptions(screen.getByLabelText('Charisma'), scores.cha)
	await goNext(user)
}

/** D210: the class section's buttons — a cantrip is Added/Deleted, a leveled spell Prepared/Unprepared. Anchored so "Prepare X" never matches "Unprepare X". */
/** D423: scoped to Add Spells, since a Wizard's book spell is offered in the Spellbook section too. */
function offerButton(name: string): HTMLElement {
	return within(screen.getByRole('region', { name: 'Add Spells' })).getByRole('button', { name: new RegExp(`^(Add|Prepare) ${name}$`) })
}

async function findOfferButton(name: string): Promise<HTMLElement> {
	return within(await screen.findByRole('region', { name: 'Add Spells' })).findByRole('button', { name: new RegExp(`^(Add|Prepare) ${name}$`) })
}

function queryOfferButton(name: string): HTMLElement | null {
	const region = screen.queryByRole('region', { name: 'Add Spells' })
	return region && within(region).queryByRole('button', { name: new RegExp(`^(Add|Prepare) ${name}$`) })
}

/** D423: a new Wizard writes its book before it can prepare from it. */
async function fillWizardBook(user: ReturnType<typeof userEvent.setup>): Promise<void> {
	for (const name of WIZARD_3_BOOK) await user.click(await screen.findByRole('button', { name: `Add ${name} to spellbook` }))
}

/** A picked spell shows in Prepared Spells and again in Add Spells, so more than one button carries the name. */
function isPicked(name: string): boolean {
	return screen.queryAllByRole('button', { name: new RegExp(`^(Delete|Unprepare) ${name}$`) }).length > 0
}

describe('CharacterWizard — spells step', () => {
	it('a full caster (Wizard 3) is offered spells up to its max slot level, enforces cantrip/leveled counts separately, and picks persist through the wizard', async () => {
		const user = userEvent.setup()
		renderWizard()

		await fillThroughAbilities(user, 'Wizard', '3')

		// Level filter: max slot level 2 (row [4,2,0,...]) — Fireball (level 3) must not appear.
		expect(await findOfferButton('Prestidigitation')).toBeTruthy()
		expect(screen.queryByRole('button', { name: 'Add Fireball to spellbook' })).toBeNull()
		await fillWizardBook(user)
		expect(screen.getByText('Spellbook: 10/10')).toBeTruthy()
		expect(offerButton('Misty Step')).toBeTruthy()
		expect(queryOfferButton('Fireball')).toBeNull()
		expect(screen.getByText('Cantrips: 0/3')).toBeTruthy()
		expect(screen.getByText('Prepared: 0/3')).toBeTruthy()

		// Variant-sourced spell (Chromatic Orb) is offered and selectable, not hidden.
		expect((await findOfferButton('Chromatic Orb') as HTMLButtonElement).disabled).toBe(false)

		await user.click(offerButton('Prestidigitation'))
		await user.click(offerButton('Fire Bolt'))
		await user.click(offerButton('Ray of Frost'))
		expect(screen.getByText('Cantrips: 3/3')).toBeTruthy()
		expect(isPicked('Prestidigitation')).toBe(true)

		await user.click(offerButton('Magic Missile'))
		await user.click(offerButton('Find Familiar'))
		await user.click(offerButton('Chromatic Orb'))
		expect(screen.getByText('Prepared: 3/3')).toBeTruthy()
		// Both counters full — nothing else can be added, but Unprepare stays available.
		expect((offerButton('Misty Step') as HTMLButtonElement).disabled).toBe(true)

		await goNext(user)
		await passHitPointsStep(user)
		await passEquipmentStep(user)
		await screen.findByRole('region', { name: 'Review' })
		await goBack(user)
		await goBack(user)
		await goBack(user)

		await screen.findByText('Cantrips: 3/3')
		expect(isPicked('Prestidigitation')).toBe(true)
		expect(isPicked('Magic Missile')).toBe(true)
	}, 15000)

	it('Next stays blocked until both counts are exactly met, and level pills and search narrow the offered list', async () => {
		const user = userEvent.setup()
		renderWizard()

		await fillThroughAbilities(user, 'Wizard', '3')
		await findOfferButton('Fire Bolt')
		const next = stepNav().getByRole('button', { name: 'Next' }) as HTMLButtonElement
		expect(next.disabled).toBe(true)
		await fillWizardBook(user)

		await user.click(offerButton('Prestidigitation'))
		await user.click(offerButton('Fire Bolt'))
		await user.click(offerButton('Ray of Frost'))
		await user.click(offerButton('Magic Missile'))
		await user.click(offerButton('Find Familiar'))
		expect(next.disabled).toBe(true)
		await user.click(offerButton('Chromatic Orb'))
		expect(next.disabled).toBe(false)

		await user.click(screen.getAllByRole('button', { name: 'Unprepare Magic Missile' })[0])
		expect(next.disabled).toBe(true)

		const filter = screen.getByRole('group', { name: 'Filter by level' })
		await user.click(within(filter).getByRole('button', { name: '2nd' }))
		expect(queryOfferButton('Misty Step')).toBeTruthy()
		expect(queryOfferButton('Magic Missile')).toBeNull()
		await user.click(within(filter).getByRole('button', { name: '2nd' }))
		expect(queryOfferButton('Magic Missile')).toBeTruthy()
		await user.type(screen.getByRole('searchbox', { name: 'Search Wizard spells' }), 'misty')
		expect(queryOfferButton('Misty Step')).toBeTruthy()
		expect(queryOfferButton('Magic Missile')).toBeNull()
	}, 15000)

	it('a class whose count could look ability-modifier-dependent (Cleric) reads the same count regardless of the chosen Wisdom score', async () => {
		const user = userEvent.setup()
		renderWizard()

		// Minimum possible Wisdom (8) — if the count wrongly depended on the ability modifier, this would show fewer than a high-Wisdom character.
		await fillThroughAbilities(user, 'Cleric', '3', { str: '14', dex: '13', con: '12', int: '15', wis: '8', cha: '10' })

		expect(await screen.findByText('Cantrips: 0/3')).toBeTruthy()
		expect(screen.getByText('Prepared: 0/3')).toBeTruthy()
	})

	it('a non-caster (Fighter, Champion subclass) never sees the spells step, and numbering stays contiguous', async () => {
		const user = userEvent.setup()
		renderWizard()

		await fillClassStep(user, 'Fighter', '3')
		await user.click(await screen.findByRole('button', { name: /^Choose Champion/ }))
		await goNext(user)
		await user.selectOptions(await screen.findByLabelText('Species'), 'Elf (XPHB)')
		await goNext(user)
		await user.click(await screen.findByRole('radio', { name: 'Soldier (XPHB)' }))
		await user.selectOptions(screen.getByLabelText('+2'), 'strength')
		await user.selectOptions(screen.getByLabelText('+1'), 'dexterity')
		await goNext(user)
		await user.click(await screen.findByLabelText('Draconic (XPHB)'))
		await user.click(screen.getByLabelText('Dwarvish (XPHB)'))
		await goNext(user)
		await user.selectOptions(screen.getByLabelText('Strength'), '15')
		await user.selectOptions(screen.getByLabelText('Dexterity'), '14')
		await user.selectOptions(screen.getByLabelText('Constitution'), '13')
		await user.selectOptions(screen.getByLabelText('Intelligence'), '12')
		await user.selectOptions(screen.getByLabelText('Wisdom'), '10')
		await user.selectOptions(screen.getByLabelText('Charisma'), '8')
		await goNext(user)
		await passHitPointsStep(user)
		await passEquipmentStep(user)

		// Straight to hit points then equipment then review — no spells panel in between, and no gap in the step numbering.
		expect(await screen.findByRole('region', { name: 'Review' })).toBeTruthy()
		expect(stepBar().queryByText(/\. Spells$/)).toBeNull()
	})

	it('an Eldritch Knight (Fighter 3) is offered spells from the WIZARD list (not Fighter\'s own, empty, list), capped by its third-caster slot level, and the step can be completed with picks persisting', async () => {
		const user = userEvent.setup()
		renderWizard()

		await fillClassStep(user, 'Fighter', '3')
		await user.click(await screen.findByRole('button', { name: /^Choose Eldritch Knight/ }))
		await goNext(user)
		await user.selectOptions(await screen.findByLabelText('Species'), 'Elf (XPHB)')
		await goNext(user)
		await user.click(await screen.findByRole('radio', { name: 'Soldier (XPHB)' }))
		await user.selectOptions(screen.getByLabelText('+2'), 'strength')
		await user.selectOptions(screen.getByLabelText('+1'), 'dexterity')
		await goNext(user)
		await user.click(await screen.findByLabelText('Draconic (XPHB)'))
		await user.click(screen.getByLabelText('Dwarvish (XPHB)'))
		await goNext(user)
		await user.selectOptions(screen.getByLabelText('Strength'), '15')
		await user.selectOptions(screen.getByLabelText('Dexterity'), '14')
		await user.selectOptions(screen.getByLabelText('Constitution'), '13')
		await user.selectOptions(screen.getByLabelText('Intelligence'), '12')
		await user.selectOptions(screen.getByLabelText('Wisdom'), '10')
		await user.selectOptions(screen.getByLabelText('Charisma'), '8')
		await goNext(user)

		// EK's own progression: 2 cantrips, 3 leveled spells known (Fighter subclass counts, not Wizard's).
		expect(await screen.findByText('Cantrips: 0/2')).toBeTruthy()
		expect(screen.getByText('Prepared: 0/3')).toBeTruthy()
		// Offered from Wizard's list, capped at EK's max slot level (1 at level 3) — Misty Step (2) and Fireball (3) must not appear.
		expect(offerButton('Fire Bolt')).toBeTruthy()
		expect(offerButton('Magic Missile')).toBeTruthy()
		expect(queryOfferButton('Misty Step')).toBeNull()
		expect(queryOfferButton('Fireball')).toBeNull()

		await user.click(offerButton('Fire Bolt'))
		await user.click(offerButton('Prestidigitation'))
		await user.click(offerButton('Magic Missile'))
		await user.click(offerButton('Find Familiar'))
		await user.click(offerButton('Chromatic Orb'))
		expect(screen.getByText('Cantrips: 2/2')).toBeTruthy()
		expect(screen.getByText('Prepared: 3/3')).toBeTruthy()

		await goNext(user)
		await passHitPointsStep(user)
		await passEquipmentStep(user)
		await screen.findByRole('region', { name: 'Review' })
		await goBack(user)
		await goBack(user)
		await goBack(user)

		await screen.findByText('Cantrips: 2/2')
		expect(isPicked('Fire Bolt')).toBe(true)
		expect(isPicked('Magic Missile')).toBe(true)
	})

	it('an Arcane Trickster (Rogue 3) is offered spells from the WIZARD list (not Rogue\'s own, empty, list), capped by its third-caster slot level', async () => {
		const user = userEvent.setup()
		renderWizard()

		await fillClassStep(user, 'Rogue', '3')
		await user.click(await screen.findByRole('button', { name: /^Choose Arcane Trickster/ }))
		await goNext(user)
		await user.selectOptions(await screen.findByLabelText('Species'), 'Elf (XPHB)')
		await goNext(user)
		await user.click(await screen.findByRole('radio', { name: 'Soldier (XPHB)' }))
		await user.selectOptions(screen.getByLabelText('+2'), 'strength')
		await user.selectOptions(screen.getByLabelText('+1'), 'dexterity')
		await goNext(user)
		await user.click(await screen.findByLabelText('Draconic (XPHB)'))
		await user.click(screen.getByLabelText('Dwarvish (XPHB)'))
		// D172: a Rogue also picks Thieves' Cant's extra language.
		await user.selectOptions(await screen.findByRole('combobox', { name: /Thieves' Cant language/ }), 'Elvish')
		await goNext(user)
		await user.selectOptions(screen.getByLabelText('Strength'), '15')
		await user.selectOptions(screen.getByLabelText('Dexterity'), '14')
		await user.selectOptions(screen.getByLabelText('Constitution'), '13')
		await user.selectOptions(screen.getByLabelText('Intelligence'), '12')
		await user.selectOptions(screen.getByLabelText('Wisdom'), '10')
		await user.selectOptions(screen.getByLabelText('Charisma'), '8')
		await goNext(user)

		expect(await screen.findByText('Cantrips: 0/2')).toBeTruthy()
		expect(screen.getByText('Prepared: 0/3')).toBeTruthy()
		expect(offerButton('Fire Bolt')).toBeTruthy()
		expect(offerButton('Magic Missile')).toBeTruthy()
		expect(queryOfferButton('Misty Step')).toBeNull()
		expect(queryOfferButton('Fireball')).toBeNull()
	})

	it("a Divine Soul Sorcerer's picker offers the Sorcerer list UNIONED with the Cleric list (D46 expanded pool-widening), counts stay Sorcerer's own, a spell on both lists appears once, and a chosen Cleric spell persists and renders on the sheet", async () => {
		const user = userEvent.setup()
		renderWizard()

		await fillClassStep(user, 'Sorcerer', '3')
		await user.click(await screen.findByRole('button', { name: /^Choose Divine Soul/ }))
		await goNext(user)
		await user.selectOptions(await screen.findByLabelText('Species'), 'Elf (XPHB)')
		await goNext(user)
		await user.click(await screen.findByRole('radio', { name: 'Soldier (XPHB)' }))
		await user.selectOptions(screen.getByLabelText('+2'), 'strength')
		await user.selectOptions(screen.getByLabelText('+1'), 'dexterity')
		await goNext(user)
		await user.click(await screen.findByLabelText('Draconic (XPHB)'))
		await user.click(screen.getByLabelText('Dwarvish (XPHB)'))
		// D460: the affinity blocks the step; Evil, so Cure Wounds stays pickable below.
		await user.click(screen.getByRole('radio', { name: 'Evil (Inflict Wounds)' }))
		await goNext(user)
		await user.selectOptions(screen.getByLabelText('Strength'), '15')
		await user.selectOptions(screen.getByLabelText('Dexterity'), '14')
		await user.selectOptions(screen.getByLabelText('Constitution'), '13')
		await user.selectOptions(screen.getByLabelText('Intelligence'), '12')
		await user.selectOptions(screen.getByLabelText('Wisdom'), '10')
		await user.selectOptions(screen.getByLabelText('Charisma'), '8')
		await goNext(user)

		// Counts are Sorcerer's own (spellCountData above), unaffected by the widened pool.
		expect(await screen.findByText('Cantrips: 0/3')).toBeTruthy()
		expect(screen.getByText('Prepared: 0/3')).toBeTruthy()

		// Sorcerer's own list is offered...
		expect(offerButton('Fire Bolt')).toBeTruthy()
		expect(offerButton('Prestidigitation')).toBeTruthy()
		expect(offerButton('Magic Missile')).toBeTruthy()
		// ...and the Cleric addition from `expanded` is offered too, including a Cleric-only healing spell.
		expect(offerButton('Guidance')).toBeTruthy()
		expect(offerButton('Cure Wounds')).toBeTruthy()
		// Shield is on BOTH lists — it must appear exactly once, not twice.
		expect(screen.getAllByRole('button', { name: 'Prepare Shield' })).toHaveLength(1)

		await user.click(offerButton('Fire Bolt'))
		await user.click(offerButton('Prestidigitation'))
		await user.click(offerButton('Guidance'))
		expect(screen.getByText('Cantrips: 3/3')).toBeTruthy()

		await user.click(offerButton('Magic Missile'))
		await user.click(offerButton('Shield'))
		await user.click(offerButton('Cure Wounds'))
		expect(screen.getByText('Prepared: 3/3')).toBeTruthy()

		await goNext(user)
		await passHitPointsStep(user)
		await passEquipmentStep(user)
		await screen.findByRole('region', { name: 'Review' })
		await goBack(user)
		await goBack(user)
		await goBack(user)

		await screen.findByText('Prepared: 3/3')
		expect(isPicked('Cure Wounds')).toBe(true)
	})

	it('a non-Divine-Soul Sorcerer (Draconic Bloodline) is offered only the Sorcerer list — no Cleric addition', async () => {
		const user = userEvent.setup()
		renderWizard()

		await fillClassStep(user, 'Sorcerer', '3')
		await user.click(await screen.findByRole('button', { name: /^Choose Draconic Bloodline/ }))
		await goNext(user)
		await user.selectOptions(await screen.findByLabelText('Species'), 'Elf (XPHB)')
		await goNext(user)
		await user.click(await screen.findByRole('radio', { name: 'Soldier (XPHB)' }))
		await user.selectOptions(screen.getByLabelText('+2'), 'strength')
		await user.selectOptions(screen.getByLabelText('+1'), 'dexterity')
		await goNext(user)
		await user.click(await screen.findByLabelText('Draconic (XPHB)'))
		await user.click(screen.getByLabelText('Dwarvish (XPHB)'))
		await goNext(user)
		await user.selectOptions(screen.getByLabelText('Strength'), '15')
		await user.selectOptions(screen.getByLabelText('Dexterity'), '14')
		await user.selectOptions(screen.getByLabelText('Constitution'), '13')
		await user.selectOptions(screen.getByLabelText('Intelligence'), '12')
		await user.selectOptions(screen.getByLabelText('Wisdom'), '10')
		await user.selectOptions(screen.getByLabelText('Charisma'), '8')
		await goNext(user)

		expect(await screen.findByText('Cantrips: 0/3')).toBeTruthy()
		expect(offerButton('Fire Bolt')).toBeTruthy()
		expect(offerButton('Shield')).toBeTruthy()
		// No Cleric addition — Guidance and Cure Wounds are not offered.
		expect(queryOfferButton('Guidance')).toBeNull()
		expect(queryOfferButton('Cure Wounds')).toBeNull()
	})

	/** Warlock reaches its subclass on the class step (level >= 3), then the standard walk to the spells step. */
	async function fillWarlockThroughSpells(user: ReturnType<typeof userEvent.setup>, subclassPattern: RegExp, level: string) {
		await fillClassStep(user, 'Warlock', level)
		await user.click(await screen.findByRole('button', { name: new RegExp(`^Choose ${subclassPattern.source}`) }))
		await goNext(user)
		await user.selectOptions(await screen.findByLabelText('Species'), 'Elf (XPHB)')
		await goNext(user)
		await user.click(await screen.findByRole('radio', { name: 'Soldier (XPHB)' }))
		await user.selectOptions(screen.getByLabelText('+2'), 'strength')
		await user.selectOptions(screen.getByLabelText('+1'), 'dexterity')
		await goNext(user)
		await user.click(await screen.findByLabelText('Draconic (XPHB)'))
		await user.click(screen.getByLabelText('Dwarvish (XPHB)'))
		await goNext(user)
		await user.selectOptions(screen.getByLabelText('Strength'), '15')
		await user.selectOptions(screen.getByLabelText('Dexterity'), '14')
		await user.selectOptions(screen.getByLabelText('Constitution'), '13')
		await user.selectOptions(screen.getByLabelText('Intelligence'), '12')
		await user.selectOptions(screen.getByLabelText('Wisdom'), '10')
		await user.selectOptions(screen.getByLabelText('Charisma'), '8')
		await goNext(user)
	}

	it('a Hexblade Warlock past the pact-slot rank sees the rank-keyed grant in the wizard\'s always-prepared list', async () => {
		const user = userEvent.setup()
		renderWizard()

		await fillWarlockThroughSpells(user, /The Hexblade/, '5')

		const prepared = await screen.findByRole('region', { name: 'Prepared Spells' })
		expect(await within(prepared).findByText('Blur')).toBeTruthy()
		expect(within(prepared).getByText('Always prepared')).toBeTruthy()
		expect(screen.queryByText(/Always prepared from/)).toBeNull()

		// The rank grant only resolves because the wizard now passes the Warlock's own pact-slot table (never a second slot computation).
		expect(vi.mocked(loadSubclassAlwaysPreparedSpells)).toHaveBeenCalledWith(
			'The Hexblade',
			'XGE',
			'Warlock',
			'XPHB',
			5,
			spellSlotsData.find((entry) => entry.className === 'Warlock')!.pactSlotsByLevel,
			null,
			null,
		)
	})

	it('the Hexblade rank grant is offered disabled in the class spell picker, naming the subclass (D71)', async () => {
		const user = userEvent.setup()
		renderWizard()

		await fillWarlockThroughSpells(user, /The Hexblade/, '5')

		const blur = (await findOfferButton('Blur')) as HTMLButtonElement
		expect(blur.disabled).toBe(true)
		expect(screen.getByText(/already have it from The Hexblade, always prepared/)).toBeTruthy()
	})

	it('a Warlock patron with ordinary level-keyed grants (Fiend) is unaffected — grant still shown and blocked', async () => {
		const user = userEvent.setup()
		renderWizard()

		await fillWarlockThroughSpells(user, /Fiend/, '5')

		const prepared = await screen.findByRole('region', { name: 'Prepared Spells' })
		expect(await within(prepared).findByText('Command')).toBeTruthy()

		const command = (await findOfferButton('Command')) as HTMLButtonElement
		expect(command.disabled).toBe(true)
		expect(screen.getByText(/already have it from Fiend, always prepared/)).toBeTruthy()
	})

	it('a failed always-prepared load is shown as a warning that the "already have it" set is incomplete (D43)', async () => {
		const user = userEvent.setup()
		renderWizard()

		await fillWarlockThroughSpells(user, /The Undying/, '5')

		expect(await screen.findByText(/Couldn.t load everything you already have from your other choices/)).toBeTruthy()
	})
})
