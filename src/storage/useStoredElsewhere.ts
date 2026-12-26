import { useEffect, useRef } from 'react'
import { useCloudApplied } from '../cloud/useCloudApplied'

/**
 * D493: runs `reread` whenever something other than this tab wrote `key`: another tab, or cloud sync. A screen that
 * keeps showing the old value would base its next write on it and undo the other tab's change.
 */
export function useStoredElsewhere(key: string, reread: () => void): void {
	useCloudApplied(reread)
	const latest = useRef(reread)
	useEffect(() => {
		latest.current = reread
	})
	useEffect(() => {
		const onStorage = (event: StorageEvent) => {
			// null = the other tab cleared the whole storage.
			if (event.key === key || event.key === null) latest.current()
		}
		// A page restored by the browser's Back button got no events while it was away.
		const onShow = (event: PageTransitionEvent) => {
			if (event.persisted) latest.current()
		}
		window.addEventListener('storage', onStorage)
		window.addEventListener('pageshow', onShow)
		return () => {
			window.removeEventListener('storage', onStorage)
			window.removeEventListener('pageshow', onShow)
		}
	}, [key])
}
