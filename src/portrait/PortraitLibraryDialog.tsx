import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useModal } from '../app/ConfirmDialog'

export interface LibraryPortrait {
	id: string
	name: string
	group: string
	artist: string
	license: string
	width: number
	height: number
}

export const portraitUrl = (id: string): string => `/portraits/${id}.webp`

export function filterPortraits(portraits: LibraryPortrait[], group: string, query: string): LibraryPortrait[] {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean)
	return portraits.filter((portrait) => {
		const text = `${portrait.name} ${portrait.group}`.toLowerCase()
		return (!group || portrait.group === group) && words.every((word) => text.includes(word))
	})
}

export function PortraitLibraryDialog({ onPick, onClose }: { onPick: (portrait: LibraryPortrait) => void; onClose: () => void }): ReactNode {
	const id = useId()
	const backdropRef = useRef<HTMLDivElement>(null)
	const dialogRef = useRef<HTMLDivElement>(null)
	const [portraits, setPortraits] = useState<LibraryPortrait[] | null>(null)
	const [failed, setFailed] = useState(false)
	const [group, setGroup] = useState('')
	const [query, setQuery] = useState('')
	// Focus goes to the dialog, not the search field, so a phone does not open its keyboard over the pictures.
	useModal(backdropRef, dialogRef, dialogRef, onClose)

	useEffect(() => {
		let live = true
		import('./portraitLibrary.json').then(
			(module) => live && setPortraits(module.default),
			() => live && setFailed(true),
		)
		return () => {
			live = false
		}
	}, [])

	const shown = portraits && filterPortraits(portraits, group, query)

	return createPortal(
		<div ref={backdropRef} className="confirm-dialog__backdrop" onClick={(event) => event.target === event.currentTarget && onClose()}>
			<div ref={dialogRef} className="confirm-dialog portrait-library" role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} tabIndex={-1}>
				<h2 id={`${id}-title`} className="confirm-dialog__title portrait-crop__title">
					Portrait library
				</h2>
				<div className="portrait-library__filters">
					<input type="search" aria-label="Search portraits" placeholder="Search" value={query} onChange={(event) => setQuery(event.target.value)} />
					<select aria-label="Portrait group" value={group} onChange={(event) => setGroup(event.target.value)}>
						<option value="">All</option>
						{[...new Set(portraits?.map((portrait) => portrait.group))].map((name) => (
							<option key={name}>{name}</option>
						))}
					</select>
				</div>
				{failed && (
					<p className="error" role="alert">
						The library could not be loaded. Check your connection and try again.
					</p>
				)}
				<ul className="portrait-library__grid" aria-label="Portraits">
					{shown?.map((portrait) => (
						<li key={portrait.id}>
							<button type="button" className="portrait-library__item" title={`Art: ${portrait.artist}, ${portrait.license}`} onClick={() => onPick(portrait)}>
								<img src={portraitUrl(portrait.id)} width={portrait.width} height={portrait.height} alt="" loading="lazy" />
								{portrait.name}
							</button>
						</li>
					))}
					{shown?.length === 0 && <li>No portraits match.</li>}
				</ul>
				<p className="portrait-library__credits">
					Art from The Battle for Wesnoth, GPL v2+ or CC BY-SA 4.0.{' '}
					<a href="/portraits/CREDITS.txt" target="_blank" rel="noreferrer">
						Artists and licenses
					</a>
				</p>
				<div className="confirm-dialog__actions">
					<button type="button" className="btn--accent-outline" onClick={onClose}>
						Cancel
					</button>
				</div>
			</div>
		</div>,
		document.body,
	)
}
