import type { Route } from '../navigation/route'
import { itemKey } from './merge'

/**
 * Screens that keep their own copy of what they edit and save it whole. An
 * incoming change waits until they close; written underneath them, it would be
 * silently overwritten by the next save. The sheet is not one of them: it
 * re-reads after every change.
 */
export function isHeldBy(route: Route, key: string): boolean {
	switch (route.view) {
		case 'new':
		case 'edit':
		case 'level-up':
			return true
		case 'dm': {
			if (route.newNpc) return true
			const open = typeof route.generate === 'object' ? route.generate.id : typeof route.encounter === 'object' ? route.encounter.id : null
			return open !== null && key === itemKey('encounter', open)
		}
		default:
			return false
	}
}
