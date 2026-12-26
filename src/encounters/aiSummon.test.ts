import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { extractMonsters } from '../monsters/monsterData'
import { aiNotesPrompt, allowedSummon, validateAiNotes } from './aiNotes'
import { AI_SUMMON_KEY, summonableCount, summonAction, summonedGroup, withPossibleSummons } from './aiSummon'
import { dismissSummoned, fightGroups, nextTurn, startCombat, summonIntoFight, type Combat } from './combat'
import { encounterXp, monsterIndex, monsterRefKey } from './encounterDifficulty'
import { newGroup, setGroupCount } from './encounterEdit'
import { EncounterStorageError, EncounterStore, withAiSummon, type AiSummon, type EncounterGroup } from './encounterStore'

const bestiary = extractMonsters(JSON.parse(readFileSync(join(process.cwd(), 'data', 'monsters.json'), 'utf8')))
const index = monsterIndex(bestiary)
const monsterOf = (group: EncounterGroup) => index.get(monsterRefKey(group.monster))
const named = (name: string) => bestiary.find((monster) => monster.name === name)!

const group = (name: string): EncounterGroup => newGroup(named(name))
const raw = (extra: Record<string, unknown> = {}) => ({ name: 'Raise the Dead', text: 'Bones claw out of the graves.', creature: 'Skeleton', count: 3, ...extra })
const allowed = (extra: Record<string, unknown>, summoner = 'Death Cultist') => allowedSummon(raw(extra), group(summoner), named(summoner), bestiary)
const SUMMON: AiSummon = { name: 'Raise the Dead', text: 'Bones claw out of the graves.', monster: { name: 'Skeleton', source: 'XMM' }, count: 3 }

/* In the data: Death Cultist XMM CR 8, 3900 XP; Cultist Fanatic CR 2, 450 XP; Cultist CR 1/8, 25 XP; Skeleton CR 1/4, 50 XP, HP 13. */
describe('the strength limit (D468)', () => {
	it('allows half the CR and a quarter of the XP, at most six', () => {
		expect(summonableCount(named('Death Cultist'), named('Skeleton'))).toBe(6)
		expect(summonableCount(named('Cultist Fanatic'), named('Skeleton'))).toBe(2)
		expect(summonableCount(named('Cultist'), named('Skeleton'))).toBe(0)
		// Enough XP, but CR 6 is over half of CR 8.
		expect(summonableCount({ crNumber: 8, xp: 100000 }, named('Mage'))).toBe(0)
		expect(summonableCount({ crNumber: 1, xp: 200 }, { crNumber: 0, xp: 0 })).toBe(5)
	})
})

describe('allowedSummon (D468)', () => {
	it('finds the creature in the bestiary and lowers a count that is too high', () => {
		expect(allowed({})).toEqual(SUMMON)
		expect(allowed({ creature: 'skeletons' })).toEqual(SUMMON)
		expect(allowed({ count: 40 })?.count).toBe(6)
		expect(allowed({}, 'Cultist Fanatic')?.count).toBe(2)
		expect(allowed({ count: 'three' })?.count).toBe(1)
	})

	it('refuses unknown or too strong creatures, numbers in the wording and a summoner that is not alone', () => {
		expect(allowed({ creature: 'Bone Butler' })).toBeNull()
		expect(allowed({ creature: 'Archmage' })).toBeNull()
		expect(allowed({}, 'Cultist')).toBeNull()
		expect(allowed({ text: 'They deal 2d6 damage.' })).toBeNull()
		expect(allowed({ creature: null })).toBeNull()
		expect(allowedSummon(raw(), setGroupCount(group('Death Cultist'), 2), named('Death Cultist'), bestiary)).toBeNull()
	})

	it('keeps one summoning action per encounter and reports when none could be used', () => {
		const answer = (...summons: unknown[]) => ({ notes: 'x', groups: summons.map((summon, i) => ({ group: i + 1, traits: [], summon })) })
		expect(validateAiNotes(answer(raw(), raw()), ['a', 'b'], () => SUMMON)).toMatchObject({ summons: { a: SUMMON }, summonDropped: false })
		expect(validateAiNotes(answer(raw(), null), ['a', 'b'], () => null)).toMatchObject({ summons: {}, summonDropped: true })
		expect(validateAiNotes(answer(null, null), ['a', 'b'], () => SUMMON)).toMatchObject({ summons: {}, summonDropped: false })
	})
})

describe('the prompt', () => {
	const prompt = (groups: EncounterGroup[]) => aiNotesPrompt({ name: 'Crypt', party: null, notes: '', groups }, { description: '', environment: '' }, [], monsterOf, bestiary)

	it('offers only creatures weak enough, and only to a creature alone in its group', () => {
		const text = prompt([group('Death Cultist'), setGroupCount(group('Mage'), 2)])
		expect(text).toContain('\nSkeleton | 1/4\n')
		expect(text).not.toContain('\nArchmage | 12\n')
		expect(text.split('\n').filter((line) => line.includes('Can summon up to CR'))).toEqual([expect.stringMatching(/^1\. Death Cultist x1 .*\| Can summon up to CR 3$/)])
		expect(prompt([group('Cultist')])).not.toContain('Creatures to summon')
	})
})

describe('summonAction', () => {
	it('writes the count, the CR and the rules', () => {
		expect(summonAction(SUMMON, '1/4')).toEqual({ name: 'Raise the Dead (1/Day)', text: expect.stringMatching(/^Bones claw out of the graves\. Summons 3 × Skeleton \(CR 1\/4 each\) in unoccupied spaces .* They stay for 10 minutes/) })
		expect(summonAction({ ...SUMMON, count: 1 }).text).toContain('Summons 1 × Skeleton in an unoccupied space within 60 feet. It is the summoner\'s ally')
	})
})

describe('in the fight', () => {
	const cultist: EncounterGroup = { ...group('Death Cultist'), id: 'gc', members: [{ id: 'c1', name: 'Morrow' }], aiSummon: SUMMON }
	const wolf: EncounterGroup = { ...group('Wolf'), id: 'gw', members: [{ id: 'w1', name: 'Wolf' }] }
	const setup = [cultist, wolf]
	const start = (turn: number): Combat => ({
		...startCombat(
			[
				{ kind: 'member', groupId: 'gc', memberId: 'c1', initiative: 15, bonus: 2 },
				{ kind: 'player', name: 'Ana', initiative: 12 },
				{ kind: 'member', groupId: 'gw', memberId: 'w1', initiative: 5, bonus: 2 },
			],
			setup,
			() => 10,
		),
		turn,
	})
	const summon = (combat: Combat) => {
		const present = fightGroups(setup, combat)
		const summoned = summonedGroup(SUMMON, 'c1', present)
		return { summoned, combat: summonIntoFight(combat, summoned, present, 13) }
	}

	it('never repeats a number that is still in the fight after a Dismiss', () => {
		const first = summonedGroup(SUMMON, 'c1', [])
		const second = summonedGroup(SUMMON, 'c1', [first])
		expect(summonedGroup(SUMMON, 'c1', [second]).members.map((member) => member.name)).toEqual(['Skeleton 7', 'Skeleton 8', 'Skeleton 9'])
	})

	it('puts them right after the summoner with full HP and leaves the acting creature acting', () => {
		const { combat, summoned } = summon(start(0))
		expect(combat.order[1]).toEqual({ kind: 'group', groupId: summoned.id, initiative: 15, bonus: 2 })
		expect(combat.turn).toBe(0)
		expect(summoned.members.map((member) => [member.name, combat.hp[member.id]])).toEqual([['Skeleton 1', 13], ['Skeleton 2', 13], ['Skeleton 3', 13]])
		expect(nextTurn(combat, fightGroups(setup, combat)).turn).toBe(1)
		expect(summon(start(1)).combat.turn).toBe(2)
	})

	it('numbers a second wave on', () => {
		expect(summon(summon(start(0)).combat).summoned.members[0]!.name).toBe('Skeleton 4')
	})

	it('dismisses them; when they were acting the turn moves on', () => {
		const { combat, summoned } = summon(start(0))
		const groups = fightGroups(setup, combat)
		expect(dismissSummoned(combat, summoned.id, groups)).toMatchObject({ order: start(0).order, turn: 0, summoned: [] })
		expect(dismissSummoned({ ...combat, turn: 1 }, summoned.id, groups)).toMatchObject({ turn: 1, round: 1 })
	})

	it('counts what can be summoned in the XP', () => {
		expect(encounterXp(withPossibleSummons(setup), index)).toBe(3900 + 50 + 3 * 50)
	})

	it('is stored with the encounter, ends with the fight and is validated', () => {
		const items = new Map<string, string>()
		const store = new EncounterStore({ getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) } as never)
		const input = { name: 'Crypt', party: null, players: [], groups: setup, npcs: [] }
		const saved = store.save(null, input)
		const { combat, summoned } = summon(start(0))
		store.setCombat(saved.id, { ...combat, uses: { c1: { [AI_SUMMON_KEY]: 1 } } })
		expect(store.get(saved.id)?.combat?.summoned).toEqual([summoned])
		expect(store.setCombat(saved.id, null).groups).toEqual(setup)
		expect(() => store.setCombat(saved.id, { ...combat, summoned: [{ id: 'x' } as never] })).toThrow(EncounterStorageError)
		expect(() => store.save(saved.id, { ...input, groups: [withAiSummon(cultist, { ...SUMMON, count: 7 })] })).toThrow(EncounterStorageError)
		// New AI notes decide anew who can summon.
		expect(store.setAiNotes(saved.id, 'x', {}).groups[0]!.aiSummon).toBeUndefined()
	})
})
