import { useEffect, useRef } from 'react'
import { CLOUD_APPLIED_EVENT } from '../storage/syncItems'

/** Runs `reread` after sync wrote changes from another device into this browser. */
export function useCloudApplied(reread: () => void): void {
	const latest = useRef(reread)
	useEffect(() => {
		latest.current = reread
	})
	useEffect(() => {
		const handle = () => latest.current()
		globalThis.addEventListener(CLOUD_APPLIED_EVENT, handle)
		return () => globalThis.removeEventListener(CLOUD_APPLIED_EVENT, handle)
	}, [])
}
