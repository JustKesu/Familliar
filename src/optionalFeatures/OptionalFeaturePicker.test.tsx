// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { OptionalFeaturePicker } from './OptionalFeaturePicker'
import { chooseButton, chooseButtons, isChosen, queryChooseButton } from '../pickers/choiceTestHelpers'

/*
 * Component test for the general optionalfeatureProgression picker,
 * following the jsdom/testing-library pattern established for pickers (D8).
 * The data loader is stubbed — data/ is never read into context or loaded in
 * tests directly.
 */

function maneuverOptions(count: number) {
	return Array.from({ length: count }, (_, i) => ({
		name: `Maneuver ${i + 1}`,
		source: 'XPHB',
		entries: [`Description of maneuver ${i + 1}.`],
	}))
}

const BATTLE_MASTER_OPTIONS = maneuverOptions(23)
const FIGHTING_STYLE_OPTIONS = Array.from({ length: 10 }, (_, i) => ({
	name: `Fighting Style ${i + 1}`,
	source: 'XPHB',
	entries: [`Description of fighting style ${i + 1}.`],
}))

vi.mock('./optionalFeatureData', async () => {
	const actual = await vi.importActual<typeof import('./optionalFeatureData')>('./optionalFeatureData')
	return {
		...actual,
		loadOptionalFeatureChoicesFor: vi.fn(
			async (className: string, _classSource: string, subclassName: string, _subclassSource: string, level: number) => {
				if (className === 'Fighter' && subclassName === 'Battle Master') {
					if (level < 3) return null
					const count = level >= 15 ? 9 : level >= 10 ? 7 : level >= 7 ? 5 : 3
					return { featureType: 'MV:B', count, options: BATTLE_MASTER_OPTIONS }
				}
				if (className === 'Bard' && subclassName === 'College of Swords') {
					if (level < 3) return null
					return { featureType: 'FS:B', count: 1, options: FIGHTING_STYLE_OPTIONS }
				}
				if (className === 'Fighter' && subclassName === 'Rune Knight') {
					const hill = { name: 'Hill Rune', source: 'TCE', entries: [], prerequisite: [{ level: { level: 7, class: { name: 'Fighter' }, subclass: { name: 'Rune Knight' } } }] }
					return { featureType: 'RN', count: 2, options: [{ name: 'Cloud Rune', source: 'TCE', entries: [] }, hill] }
				}
				if (className === 'Fighter' && subclassName === 'Champion') {
					return null
				}
				return null
			},
		),
	}
})

afterEach(cleanup)

describe('OptionalFeaturePicker', () => {
	it('D461: a rune above the level is shown with its reason; one already held can only be taken off', async () => {
		const user = userEvent.setup()
		const onChange = vi.fn()
		const picker = (level: number, value: string[]) => (
			<OptionalFeaturePicker className="Fighter" classSource="XPHB" subclassName="Rune Knight" subclassSource="TCE" level={level} value={value} onChange={onChange} />
		)
		const { rerender } = render(picker(3, []))
		await screen.findByText('Hill Rune')
		expect((chooseButton('Hill Rune') as HTMLButtonElement).disabled).toBe(true)
		expect(screen.getByText(/Requires .*7/)).toBeTruthy()

		rerender(picker(3, ['Hill Rune']))
		await user.click(chooseButton('Hill Rune'))
		expect(onChange).toHaveBeenCalledWith([])

		rerender(picker(7, []))
		await waitFor(() => expect((chooseButton('Hill Rune') as HTMLButtonElement).disabled).toBe(false))
	})

	it('a level 3 Battle Master gets 3 picks from 23 maneuvers', async () => {
		render(
			<OptionalFeaturePicker
				className="Fighter"
				classSource="XPHB"
				subclassName="Battle Master"
				subclassSource="XPHB"
				level={3}
				value={[]}
				onChange={() => {}}
			/>,
		)

		expect(await screen.findByText('Maneuver 1')).toBeTruthy()
		expect(screen.getByText('Maneuver 23')).toBeTruthy()
		expect(chooseButtons()).toHaveLength(23)
		expect(screen.getByText(/0 \/ 3/)).toBeTruthy()
		expect(screen.getByText('Choose 3 more options.')).toBeTruthy()
	})

	it('the count rises at a higher level', async () => {
		render(
			<OptionalFeaturePicker
				className="Fighter"
				classSource="XPHB"
				subclassName="Battle Master"
				subclassSource="XPHB"
				level={7}
				value={['Maneuver 1', 'Maneuver 2', 'Maneuver 3']}
				onChange={() => {}}
			/>,
		)

		expect(await screen.findByText('Choose 2 more options.')).toBeTruthy()
	})

	it('a subclass with no progression renders nothing', async () => {
		const { container } = render(
			<OptionalFeaturePicker
				className="Fighter"
				classSource="XPHB"
				subclassName="Champion"
				subclassSource="XPHB"
				level={10}
				value={[]}
				onChange={() => {}}
			/>,
		)

		await waitFor(() => {
			expect(container.textContent).not.toMatch(/Loading/)
		})
		expect(container.firstChild).toBeNull()
	})

	it('College of Swords is offered 10 fighting styles', async () => {
		render(
			<OptionalFeaturePicker
				className="Bard"
				classSource="XPHB"
				subclassName="College of Swords"
				subclassSource="XGE"
				level={3}
				value={[]}
				onChange={() => {}}
			/>,
		)

		await screen.findByText('Fighting Style 1')
		expect(chooseButtons()).toHaveLength(10)
	})

	it('cannot exceed the count', async () => {
		const user = userEvent.setup()
		const onChange = vi.fn()
		render(
			<OptionalFeaturePicker
				className="Fighter"
				classSource="XPHB"
				subclassName="Battle Master"
				subclassSource="XPHB"
				level={3}
				value={['Maneuver 1', 'Maneuver 2', 'Maneuver 3']}
				onChange={onChange}
			/>,
		)

		// The list collapses once the required count is met; open it to reach the options.
		await user.click(await screen.findByRole('button', { name: /options/i }))
		const fourth = chooseButton('Maneuver 4')
		expect(fourth.disabled).toBe(true)
		expect(screen.getByText(/3 \/ 3 · FULL/)).toBeTruthy()
		await user.click(fourth)
		expect(onChange).not.toHaveBeenCalled()
	})

	it('renders whatever value it is given', async () => {
		render(
			<OptionalFeaturePicker
				className="Fighter"
				classSource="XPHB"
				subclassName="Battle Master"
				subclassSource="XPHB"
				level={3}
				value={['Maneuver 5', 'Maneuver 9']}
				onChange={() => {}}
			/>,
		)

		await waitFor(() => {
			expect(isChosen(chooseButton('Maneuver 5'))).toBe(true)
		})
		expect(isChosen(chooseButton('Maneuver 9'))).toBe(true)
		expect(isChosen(chooseButton('Maneuver 1'))).toBe(false)
	})

	it('search filters the maneuver list, but never hides a maneuver already picked', async () => {
		const user = userEvent.setup()
		render(
			<OptionalFeaturePicker
				className="Fighter"
				classSource="XPHB"
				subclassName="Battle Master"
				subclassSource="XPHB"
				level={3}
				value={['Maneuver 1']}
				onChange={() => {}}
			/>,
		)

		await user.type(await screen.findByLabelText('Search Maneuvers (Battle Master)'), 'Maneuver 20')

		expect(chooseButton('Maneuver 20')).toBeTruthy()
		expect(queryChooseButton('Maneuver 2')).toBeNull()
		// Maneuver 1 is picked and does not match "Maneuver 20" — still shown, pinned.
		expect(isChosen(chooseButton('Maneuver 1'))).toBe(true)
	})
})
