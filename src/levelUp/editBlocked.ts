import { isConsistentLevelOrder, type Character } from '../storage/character'

export const NO_LEVEL_HISTORY_REASON = 'Cannot tell which class each level came from (no level history).'

/** D333: why Edit Character cannot open, or null. A multiclass Edit needs a consistent levelOrder, like Level up. */
export function editCharacterBlockedReason(character: Character): string | null {
	if (character.classes.length > 1 && !(character.levelOrder && isConsistentLevelOrder(character.levelOrder, character.classes))) return NO_LEVEL_HISTORY_REASON
	return null
}
