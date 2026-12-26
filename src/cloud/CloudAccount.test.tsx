// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { CharacterStore } from '../storage/characterStore'
import { CloudAccount } from './CloudAccount'
import { isHeldBy } from './heldItems'
import { itemKey } from './merge'
import { MemoryBackend } from './syncTestKit'

let account: MemoryBackend
let load: () => Promise<MemoryBackend>

beforeEach(() => {
	localStorage.clear()
	account = new MemoryBackend()
	load = () => Promise.resolve(account)
})
afterEach(cleanup)

it('shows nothing without a Firebase project', () => {
	const { container } = render(<CloudAccount route={{ view: 'list' }} loadBackend={null} />)
	expect(container.innerHTML).toBe('')
})

it('signs in, saves the characters online and signs out without removing them', async () => {
	const user = userEvent.setup()
	new CharacterStore().create({ name: 'Aria' })
	render(<CloudAccount route={{ view: 'list' }} loadBackend={load} />)
	await user.click(await screen.findByRole('button', { name: 'Sign in' }))
	await user.click(await screen.findByRole('button', { name: 'Saved online' }))
	expect(account.items.size).toBe(1)
	expect(screen.getByText('Signed in as dm@example.com.')).toBeTruthy()
	await user.click(screen.getByRole('button', { name: 'Sign out' }))
	await screen.findByRole('button', { name: 'Sign in' })
	expect(new CharacterStore().list()).toHaveLength(1)
})

it('uploads an edit made while the app is open', async () => {
	account.user = { uid: 'u1', email: null }
	render(<CloudAccount route={{ view: 'list' }} loadBackend={load} />)
	await screen.findByRole('button', { name: 'Saved online' })
	new CharacterStore().create({ name: 'Aria' })
	await waitFor(() => expect(account.items.size).toBe(1), { timeout: 4000 })
})

it('asks before adding one account’s characters to another', async () => {
	const user = userEvent.setup()
	new CharacterStore().create({ name: 'Aria' })
	localStorage.setItem('familliar:sync', JSON.stringify({ uid: 'someone-else', items: {} }))
	account.user = { uid: 'u1', email: 'dm@example.com' }
	render(<CloudAccount route={{ view: 'list' }} loadBackend={load} />)
	await screen.findByRole('alertdialog', { name: "Add this browser's characters to your account?" })
	expect(account.items.size).toBe(0)
	await user.click(screen.getByRole('button', { name: 'Add them' }))
	await waitFor(() => expect(account.items.size).toBe(1))
})

it('holds changes only for screens that save their own copy', () => {
	const encounter = itemKey('encounter', 'e1')
	const character = itemKey('character', 'c1')
	expect(isHeldBy({ view: 'dm', tab: 'encounters', encounter: { id: 'e1', run: true } }, encounter)).toBe(true)
	expect(isHeldBy({ view: 'dm', tab: 'encounters', encounter: { id: 'e1', run: true } }, character)).toBe(false)
	expect(isHeldBy({ view: 'edit', id: 'c1' }, character)).toBe(true)
	expect(isHeldBy({ view: 'sheet', id: 'c1' }, character)).toBe(false)
})
