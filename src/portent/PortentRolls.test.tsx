// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { portentDieCount } from './portent'
import { PortentRolls } from './PortentRolls'

const wizard = (level: number, subclass: string | null = 'Diviner') => [{ className: 'Wizard', classSource: 'XPHB', subclass, level }]

afterEach(() => {
	cleanup()
	vi.restoreAllMocks()
})

describe('portentDieCount (D459)', () => {
	it.each([
		[2, 0],
		[3, 2],
		[13, 2],
		[14, 3],
	])('Diviner %i has %i', (level, count) => expect(portentDieCount(wizard(level))).toBe(count))

	it('is 0 for another subclass and none', () => {
		expect(portentDieCount(wizard(14, 'Evoker'))).toBe(0)
		expect(portentDieCount(wizard(14, null))).toBe(0)
	})
})

describe('PortentRolls (D459)', () => {
	it('stores a typed 1–20 and ignores anything else', () => {
		const onChange = vi.fn()
		render(<PortentRolls count={2} dice={undefined} onChange={onChange} onRoll={vi.fn()} />)
		const field = screen.getByLabelText('Portent roll 2')
		fireEvent.change(field, { target: { value: '21' } })
		fireEvent.change(field, { target: { value: '0' } })
		expect(onChange).not.toHaveBeenCalled()
		fireEvent.change(field, { target: { value: '15' } })
		expect(onChange).toHaveBeenCalledExactlyOnceWith([null, { value: 15 }])
	})

	it('rolls only the empty places and reports the roll', () => {
		vi.spyOn(Math, 'random').mockReturnValue(0.5)
		const onChange = vi.fn()
		const onRoll = vi.fn()
		render(<PortentRolls count={3} dice={[{ value: 4, used: true }]} onChange={onChange} onRoll={onRoll} />)
		fireEvent.click(screen.getByRole('button', { name: 'Roll Portent' }))
		expect(onChange).toHaveBeenCalledWith([{ value: 4, used: true }, { value: 11 }, { value: 11 }])
		expect(onRoll).toHaveBeenCalledWith({ label: 'Portent', text: '11, 11' })
	})

	it('marks one roll used and back; an empty place has nothing to use', () => {
		const onChange = vi.fn()
		render(<PortentRolls count={2} dice={[{ value: 4, used: true }]} onChange={onChange} onRoll={vi.fn()} />)
		expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Use Portent roll 2' }).disabled).toBe(true)
		fireEvent.click(screen.getByRole('button', { name: 'Undo use of Portent roll 1' }))
		expect(onChange).toHaveBeenCalledWith([{ value: 4 }, null])
	})
})
