/*
 * D111: the death saving throw rules as pure functions. Death saves run only
 * while a character sits at exactly 0 current hit points, so every function here
 * is arithmetic over the two counts — the caller owns the hit points and asks
 * this module what a roll or a click does to the boxes.
 *
 * The die itself is not here: D117 reversed D111's separate d20 and the panel now
 * rolls through the shared dice module, so a death save lands in the roll history
 * like every other roll.
 */

export interface DeathSaveProgress {
	readonly successes: number
	readonly failures: number
}

/** Three boxes each, per the 2024 rules. */
export const DEATH_SAVE_BOXES = 3

export const NO_DEATH_SAVES: DeathSaveProgress = { successes: 0, failures: 0 }

/**
 * What a rolled d20 means. A natural 20 is not a success — it puts the character
 * back on 1 hit point, which ends the death saves entirely; a natural 1 is two
 * failures at once.
 */
export type DeathSaveRollOutcome = 'regainsHitPoint' | 'success' | 'failure' | 'twoFailures'

/** `regainsFrom`: the lowest die that counts as a 20 (D491, Champion 18 lowers it to 18). */
export function classifyDeathSaveRoll(roll: number, bonus = 0, regainsFrom = 20): DeathSaveRollOutcome {
	if (roll >= regainsFrom) return 'regainsHitPoint'
	if (roll === 1) return 'twoFailures'
	return roll + bonus >= 10 ? 'success' : 'failure'
}

function capped(count: number): number {
	return Math.min(DEATH_SAVE_BOXES, Math.max(0, count))
}

/** Adds successes, never past the third box. */
export function recordSuccesses(progress: DeathSaveProgress, count = 1): DeathSaveProgress {
	return { ...progress, successes: capped(progress.successes + count) }
}

/** Adds failures, never past the third box — a natural 1 on the second failure lands on three, not four. */
export function recordFailures(progress: DeathSaveProgress, count = 1): DeathSaveProgress {
	return { ...progress, failures: capped(progress.failures + count) }
}

/** `rolling` while boxes are still open; the other two end the rolling for good. */
export type DeathSaveState = 'rolling' | 'stabilized' | 'dead'

export function deathSaveState(progress: DeathSaveProgress): DeathSaveState {
	if (progress.failures >= DEATH_SAVE_BOXES) return 'dead'
	if (progress.successes >= DEATH_SAVE_BOXES) return 'stabilized'
	return 'rolling'
}

/**
 * SPEC C: damage that reaches a character already at 0 hit points is one failure. A
 * stabilized character (three successes) is dying again, so the successes go with it.
 * Critical hits are not detected — the second failure is the manual button (D169).
 */
export function deathSavesAfterDamageAtZero(progress: DeathSaveProgress): DeathSaveProgress {
	if (deathSaveState(progress) === 'dead') return progress
	const base = deathSaveState(progress) === 'stabilized' ? NO_DEATH_SAVES : progress
	return recordFailures(base)
}

/** Dead without a roll (D469) is stored as three failures, the one way the app records death. */
export const INSTANT_DEATH: DeathSaveProgress = { successes: 0, failures: DEATH_SAVE_BOXES }

export interface DeathSaveRollResult {
	/** The number on the die; a natural 1 or 20 is read from it whatever the bonus. */
	readonly roll: number
	/** D491: both dice of a roll with Advantage or Disadvantage. */
	readonly dice?: readonly number[]
	/** D484: bonuses to every saving throw; the total decides 10 or higher. */
	readonly bonus: number
	readonly outcome: DeathSaveRollOutcome
	/** The boxes after the roll. Cleared on a natural 20 — the character is no longer dying. */
	readonly progress: DeathSaveProgress
	/** The natural 20: 1 current hit point back, and with it the end of the death saves. */
	readonly regainsHitPoint: boolean
}

export function applyDeathSaveRoll(progress: DeathSaveProgress, roll: number, bonus = 0, regainsFrom = 20): DeathSaveRollResult {
	const outcome = classifyDeathSaveRoll(roll, bonus, regainsFrom)
	if (outcome === 'regainsHitPoint') return { roll, bonus, outcome, progress: NO_DEATH_SAVES, regainsHitPoint: true }
	const next =
		outcome === 'success' ? recordSuccesses(progress) : recordFailures(progress, outcome === 'twoFailures' ? 2 : 1)
	return { roll, bonus, outcome, progress: next, regainsHitPoint: false }
}

/** The number the player must see, and what it did — the app rolled, so it has to say what it rolled. */
export function describeDeathSaveRoll(result: DeathSaveRollResult): string {
	const { bonus } = result
	const [first, second] = result.dice ?? []
	const roll = second === undefined ? String(result.roll) : `${first} and ${second}, kept ${result.roll}`
	const total = bonus === 0 ? roll : `${roll} ${bonus > 0 ? '+' : '-'} ${Math.abs(bonus)} = ${result.roll + bonus}`
	switch (result.outcome) {
		case 'regainsHitPoint':
			return `Rolled ${roll}${result.roll < 20 ? ', which counts as a 20' : ''} — back up on 1 hit point.`
		case 'twoFailures':
			return `Rolled ${roll} — two failures.`
		case 'success':
			return `Rolled ${total} — a success.`
		case 'failure':
			return `Rolled ${total} — a failure.`
	}
}

/**
 * The single rule that death-save progress exists ONLY while the character is at
 * exactly 0 current hit points (D111). Any write that leaves the current above 0
 * — a heal through the damage panel, direct entry, a level up — drops the
 * progress, and there is no leftover state to come back to. Used by the store,
 * so no caller can store an impossible pair, and by the header, so the value it
 * hands over already reads true. All-zero counts are "none", written as absence.
 */
export function deathSavesAfterHitPointChange(
	currentHp: number | undefined,
	deathSaves: DeathSaveProgress | undefined,
): DeathSaveProgress | undefined {
	if (currentHp !== 0 || deathSaves === undefined) return undefined
	if (deathSaves.successes <= 0 && deathSaves.failures <= 0) return undefined
	return { successes: capped(deathSaves.successes), failures: capped(deathSaves.failures) }
}
