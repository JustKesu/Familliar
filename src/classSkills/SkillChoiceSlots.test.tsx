// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SpeciesSkillOrToolSlot, SubclassSkillSlots } from './SkillChoiceSlots'
import type { CharacterSubclassSkill } from '../storage/character'
import { isSubclassSkillChoiceMade, subclassSkillGrantsFor } from './subclassSkillGrants'

vi.mock('../languages/languageData', () => ({
	loadLanguages: vi.fn(async () => [
		{ name: 'Dwarvish', source: 'XPHB' },
		{ name: 'Elvish', source: 'XPHB' },
	]),
}))

vi.mock('../toolProficiencies/toolProficiencyData', () => ({
	loadToolCategoryOptions: vi.fn(async (category: string) => (category === 'anyGamingSet' ? ['Dice Set'] : category === 'anyOtherTool' ? ["Thieves' Tools"] : [])),
}))

afterEach(cleanup)

const cavalier = subclassSkillGrantsFor([{ className: 'Fighter', classSource: 'XPHB', subclass: 'Cavalier', level: 3 }])
const options = (slot: HTMLElement) => within(slot).getAllByRole('option').map((option) => option.textContent)

describe('SubclassSkillSlots (D177)', () => {
	it('Cavalier: one select offering its skills minus those held, and languages minus those known', async () => {
		render(<SubclassSkillSlots grants={cavalier} skills={[]} languages={[]} heldSkills={['history']} knownLanguages={['Dwarvish']} onChange={vi.fn()} />)
		expect(options(await screen.findByRole('combobox', { name: /Cavalier skill or language/ }))).toEqual(['— not chosen —', 'Animal Handling', 'Insight', 'Performance', 'Persuasion', 'Elvish'])
	})

	it('Cavalier: storing a language removes the stored skill, and storing a skill removes the language', async () => {
		const user = userEvent.setup()
		const onChange = vi.fn()
		const other = { name: 'Giant', source: 'XPHB', grantedBy: 'mastermind' as const }
		const { rerender } = render(
			<SubclassSkillSlots grants={cavalier} skills={[{ grantedBy: 'cavalier', name: 'history' }]} languages={[other]} heldSkills={[]} knownLanguages={[]} onChange={onChange} />,
		)
		await user.selectOptions(await screen.findByRole('combobox', { name: /Cavalier/ }), 'Elvish')
		expect(onChange).toHaveBeenLastCalledWith([], [other, { name: 'Elvish', source: 'XPHB', grantedBy: 'cavalier' }])

		rerender(
			<SubclassSkillSlots
				grants={cavalier}
				skills={[]}
				languages={[other, { name: 'Elvish', source: 'XPHB', grantedBy: 'cavalier' }]}
				heldSkills={[]}
				knownLanguages={[]}
				onChange={onChange}
			/>,
		)
		await user.selectOptions(screen.getByRole('combobox', { name: /Cavalier/ }), 'Insight')
		expect(onChange).toHaveBeenLastCalledWith([{ grantedBy: 'cavalier', name: 'insight' }], [other])
	})
})

describe('SubclassSkillSlots with a list the character already knows', () => {
	const order = subclassSkillGrantsFor([{ className: 'Cleric', classSource: 'XPHB', subclass: 'Order Domain', level: 3 }])
	const slots = (skills: CharacterSubclassSkill[], heldSkills: string[]) => (
		<SubclassSkillSlots grants={order} skills={skills} languages={[]} heldSkills={heldSkills} knownLanguages={[]} onChange={vi.fn()} />
	)

	it('says there is nothing to choose, and keeps a pick made before', () => {
		const { rerender } = render(slots([], ['intimidation', 'persuasion']))
		expect(screen.getByText(/Order Domain skill: you already have every skill it offers/)).toBeTruthy()
		expect(screen.queryByRole('combobox')).toBeNull()
		rerender(slots([{ grantedBy: 'orderDomain', name: 'persuasion' }], ['intimidation', 'persuasion']))
		expect((screen.getByRole('combobox', { name: /Order Domain/ }) as HTMLSelectElement).value).toBe('skill:persuasion')
	})

	it('owes a pick only while the list has a skill left', () => {
		expect(isSubclassSkillChoiceMade(order[0]!, [], [], ['intimidation', 'persuasion'])).toBe(true)
		expect(isSubclassSkillChoiceMade(order[0]!, [], [], ['intimidation'])).toBe(false)
		const knowledge = subclassSkillGrantsFor([{ className: 'Cleric', classSource: 'XPHB', subclass: 'Knowledge Domain', level: 3 }])
		expect(isSubclassSkillChoiceMade(knowledge[0]!, [], [], ['arcana', 'history', 'nature', 'religion'])).toBe(false)
	})
})

describe('SpeciesSkillOrToolSlot (D177)', () => {
	it('Khoravar: picking a tool clears the skill', async () => {
		const user = userEvent.setup()
		const onChange = vi.fn()
		render(<SpeciesSkillOrToolSlot owner="Khoravar" skill="arcana" tool={null} heldSkills={['history']} heldTools={["Thieves' Tools"]} onChange={onChange} />)
		const slot = await screen.findByRole('combobox', { name: /Khoravar skill or tool/ })
		expect(options(slot)).not.toContain('History')
		expect(options(slot)).toContain('Dice Set')
		expect(options(slot)).not.toContain("Thieves' Tools")
		await user.selectOptions(slot, 'Dice Set')
		expect(onChange).toHaveBeenLastCalledWith({ skill: null, tool: 'Dice Set' })
	})
})
