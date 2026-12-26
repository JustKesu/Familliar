import type { Monster } from '../monsters/monsterData'
import { groupName, MAX_SUMMON_COUNT, type AiSummon, type AiTrait, type EncounterGroup } from './encounterStore'
import type { TrackedUse } from './trackedUses'

export const AI_SUMMON_KEY = 'ai-summon'

const SUMMONED_CR_SHARE = 0.5
const SUMMONED_XP_SHARE = 0.25

/** A CR 0 creature may be worth 0 XP, which would allow any number of them. */
const cost = (monster: Pick<Monster, 'xp'>): number => Math.max(10, monster.xp ?? 0)

/** D468: a summoned creature has at most half the summoner's CR and all of them together a quarter of its XP; 0 = not even one fits. */
export function summonableCount(summoner: Pick<Monster, 'crNumber' | 'xp'>, creature: Pick<Monster, 'crNumber' | 'xp'>): number {
	if (creature.crNumber > summoner.crNumber * SUMMONED_CR_SHARE) return 0
	return Math.min(MAX_SUMMON_COUNT, Math.floor(((summoner.xp ?? 0) * SUMMONED_XP_SHARE) / cost(creature)))
}

/** The rules part is fixed, worded like the summoning actions the 2024 books print; only the name and the first sentence come from the AI. */
export function summonAction(summon: AiSummon, cr?: string): AiTrait {
	const one = summon.count === 1
	const creature = `${summon.count} × ${summon.monster.name}${cr === undefined ? '' : ` (CR ${cr}${one ? '' : ' each'})`}`
	const rules = one
		? `Summons ${creature} in an unoccupied space within 60 feet. It is the summoner's ally and takes its turn right after the summoner. It stays for 10 minutes, until it or the summoner dies, or until the summoner dismisses it.`
		: `Summons ${creature} in unoccupied spaces within 60 feet. They are the summoner's allies and take their turns right after the summoner. They stay for 10 minutes, until they or the summoner die, or until the summoner dismisses them.`
	return { name: `${summon.name} (1/Day)`, text: `${summon.text} ${rules}` }
}

export function summonUse(summon: AiSummon): TrackedUse {
	return { key: AI_SUMMON_KEY, name: summon.name, note: '1/Day', total: 1, short: 'Summon' }
}

/** The creatures one use brings into the fight, numbered after any of the same name already there. */
export function summonedGroup(summon: AiSummon, summonerId: string, present: EncounterGroup[]): EncounterGroup {
	const name = summon.monster.name
	const members = present.filter((group) => groupName(group) === name).flatMap((group) => group.members)
	// Past the highest number too: after a Dismiss the count alone would repeat a name still in the fight.
	const before = Math.max(members.length, ...members.map((member) => Number(/ (\d+)$/.exec(member.name)?.[1] ?? 0)))
	const numbered = before + summon.count > 1
	return {
		id: crypto.randomUUID(),
		monster: summon.monster,
		oneInitiative: summon.count > 1,
		members: Array.from({ length: summon.count }, (_, i) => ({ id: crypto.randomUUID(), name: numbered ? `${name} ${before + i + 1}` : name })),
		summonedBy: summonerId,
	}
}

/** The groups plus everything they could summon, for the difficulty and the fight estimate. */
export function withPossibleSummons(groups: EncounterGroup[]): EncounterGroup[] {
	return [...groups, ...groups.flatMap((group) => (group.aiSummon ? group.members.map((member) => summonedGroup(group.aiSummon!, member.id, [])) : []))]
}
