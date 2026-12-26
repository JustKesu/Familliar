import { useEffect, useState, type ComponentType, type ReactNode } from 'react'

const preloads: (() => Promise<unknown>)[] = []

/**
 * A screen whose code is downloaded when it is first shown, so opening the app on a phone does not wait for the other screens (D497).
 * Once downloaded it renders at once, without an empty frame.
 */
export function lazyView<Props extends object>(load: () => Promise<ComponentType<Props>>): ComponentType<Props> {
	let loaded: ComponentType<Props> | null = null
	const fetchView = async () => (loaded ??= await load())
	preloads.push(fetchView)

	return function LazyView(props: Props): ReactNode {
		// Kept per mount: swapping the component type later would drop the screen's state.
		const [View, setView] = useState(() => loaded)
		const [failed, setFailed] = useState(false)
		useEffect(() => {
			if (View) return
			let live = true
			fetchView().then(
				(view) => live && setView(() => view),
				() => live && setFailed(true),
			)
			return () => {
				live = false
			}
		}, [View])

		if (View) return <View {...props} />
		if (!failed) return null
		return (
			<div className="lazy-view__failed">
				<p className="error" role="alert">
					This screen could not be downloaded. Check your connection and reload the page.
				</p>
				<button type="button" onClick={() => window.location.reload()}>
					Reload
				</button>
			</div>
		)
	}
}

/** Downloads every screen one after another; a failure is left for the screen itself to report. */
export async function preloadViews(): Promise<void> {
	for (const preload of preloads) await preload().catch(() => {})
}

/** On the sheet or in a fight the game data is still coming down after the page has loaded, and it goes first. */
const WAIT_BEHIND_DATA_MS = 10_000

/** The rest of the app follows on its own, so it works without a connection (D149) and after a newer version replaced the files. */
export function preloadViewsLater(onList: boolean): void {
	const start = () => setTimeout(() => void preloadViews(), onList ? 0 : WAIT_BEHIND_DATA_MS)
	if (document.readyState === 'complete') start()
	else window.addEventListener('load', start, { once: true })
}
