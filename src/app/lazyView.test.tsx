// @vitest-environment jsdom
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { lazyView, preloadViews } from './lazyView'

afterEach(cleanup)

function Counter({ label }: { label: string }) {
	const [count, setCount] = useState(0)
	return <button onClick={() => setCount(count + 1)}>{`${label} ${count}`}</button>
}

describe('lazyView', () => {
	it('shows the screen once its code arrives and keeps its state when the parent renders again', async () => {
		const View = lazyView(async () => Counter)
		const { rerender } = render(<View label="a" />)
		await userEvent.click(await screen.findByRole('button', { name: 'a 0' }))
		rerender(<View label="b" />)
		expect(screen.getByRole('button', { name: 'b 1' })).not.toBeNull()
	})

	it('renders at once when the code was downloaded ahead, and downloads it once', async () => {
		const load = vi.fn(async () => Counter)
		const View = lazyView(load)
		await preloadViews()
		render(<View label="a" />)
		expect(screen.getByRole('button', { name: 'a 0' })).not.toBeNull()
		expect(load).toHaveBeenCalledTimes(1)
	})

	it('says so when the download fails, and the next visit tries again', async () => {
		const load = vi.fn(async () => Counter).mockRejectedValueOnce(new Error('offline'))
		const View = lazyView(load)
		const { unmount } = render(<View label="a" />)
		expect((await screen.findByRole('alert')).textContent).toContain('could not be downloaded')
		expect(screen.getByRole('button', { name: 'Reload' })).not.toBeNull()
		unmount()
		render(<View label="a" />)
		expect(await screen.findByRole('button', { name: 'a 0' })).not.toBeNull()
	})
})
