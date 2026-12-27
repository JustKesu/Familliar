// @vitest-environment jsdom
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SpeciesSkillProficiencies } from './speciesSkillData'
import { SpeciesSkillPicker } from './SpeciesSkillPicker'

const SKILLS: Record<string, SpeciesSkillProficiencies> = {
	Harengon: { kind: 'fixed', skills: ['perception'] },
	Bugbear: { kind: 'fixed', skills: ['stealth'] },
	Human: { kind: 'choice', count: 1, options: ['insight', 'perception'] },
}
vi.mock('./speciesSkillData', () => ({ loadSpeciesSkillProficiencies: vi.fn(async (name: string) => SKILLS[name] ?? null) }))

afterEach(cleanup)

/** As the wizard does it: choosing a species empties the skills. */
function Wizard() {
	const [data, setData] = useState({ species: 'Harengon', skills: [] as string[] })
	return (
		<>
			{['Halfling', 'Bugbear', 'Human'].map((species) => (
				<button key={species} onClick={() => setData({ species, skills: [] })}>
					{species}
				</button>
			))}
			<SpeciesSkillPicker speciesName={data.species} speciesSource="XPHB" value={data.skills} onChange={(skills) => setData((now) => ({ ...now, skills }))} />
			<output>{data.skills.join(', ') || 'none'}</output>
		</>
	)
}

it.each([
	['Halfling', 'none'],
	['Human', 'none'],
	['Bugbear', 'stealth'],
])('changing a species with a fixed skill to %s leaves none of its skills behind', async (species, expected) => {
	const user = userEvent.setup()
	render(<Wizard />)
	await waitFor(() => expect(screen.getByRole('status').textContent).toBe('perception'))
	await user.click(screen.getByRole('button', { name: species }))
	if (species === 'Human') await screen.findByText(/Choose 1 more skill/)
	await waitFor(() => expect(screen.getByRole('status').textContent).toBe(expected))
	await new Promise((resolve) => setTimeout(resolve, 20))
	expect(screen.getByRole('status').textContent).toBe(expected)
})

it('opens held skills only when no other is left to pick', async () => {
	const picker = (skills: string[]) => (
		<SpeciesSkillPicker speciesName="Human" speciesSource="XPHB" value={[]} onChange={() => {}} disabledSkills={skills.map((skill) => ({ skill, source: 'Cavalier' }))} />
	)
	const { rerender } = render(picker(['insight']))
	const insight = (await screen.findByRole('checkbox', { name: /Insight/ })) as HTMLInputElement
	expect(insight.disabled).toBe(true)
	rerender(picker(['insight', 'perception']))
	expect(insight.disabled).toBe(false)
})
