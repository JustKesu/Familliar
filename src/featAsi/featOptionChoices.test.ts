import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { hasFightingStyle } from '../calculation/fightingStyles'
import type { FeatEffectEntry } from '../calculation/featEffects'
import { loadGrantedSenses } from '../sheet/grantedSenses'
import { loadOptionalFeatureGrantedSpells } from '../spells/optionalFeatureSpells'
import type { Character, FeatChoiceDetails } from '../storage/character'
import { heldInvocations } from './featInstances'
import { featOptionChoice, featOptionGrants } from './featOptionChoices'
import { loadFeatOptionPool } from './featOptionPool'

beforeAll(() => {
	vi.stubGlobal('fetch', async (url: string) => new Response(readFileSync(join(process.cwd(), url.replace(/^\//, '')), 'utf8')))
})

const character = (className: string, level: number, name: string, details: FeatChoiceDetails, extra: Partial<Character> = {}): Character => ({
	id: '1',
	name: 'Aria',
	classes: [{ className, classSource: 'XPHB', subclass: null, level }],
	featAsiChoices: [{ level: 4, kind: 'feat', name, source: 'TCE', ...details }],
	...extra,
})
const open = async (name: string, who?: Character, known: { name: string; source: string }[] = []) =>
	(await loadFeatOptionPool(featOptionChoice({ name, source: 'TCE' })!, who, known)).flatMap(({ option, reason }) => (reason === null ? [option.name] : []))

describe('D502: the options a TCE feat teaches — against the generated data', () => {
	it('offers every shared Fighting Style and all Metamagic options', async () => {
		const styles = await open('Fighting Initiate')
		expect(styles).toEqual(expect.arrayContaining(['Archery', 'Defense', 'Blind Fighting']))
		expect(styles).not.toContain('Blessed Warrior')
		expect(await open('Metamagic Adept')).toHaveLength(10)
	})

	it('Eldritch Adept opens invocations with a prerequisite only to a Warlock who meets it', async () => {
		const free = ['Armor of Shadows', 'Eldritch Mind', 'Pact of the Blade', 'Pact of the Chain', 'Pact of the Tome']
		expect((await open('Eldritch Adept', character('Wizard', 8, 'Eldritch Adept', {}))).sort()).toEqual(free)
		const warlock = character('Warlock', 5, 'Eldritch Adept', {})
		const low = await open('Eldritch Adept', warlock)
		expect(low).toContain('Mask of Many Faces')
		expect(low).not.toContain('Agonizing Blast')
		expect(low).not.toContain('Thirsting Blade')
		expect(await open('Eldritch Adept', warlock, [{ name: 'Eldritch Blast', source: 'XPHB' }])).toContain('Agonizing Blast')
	})

	it('the taught style, invocation, spell and sense take effect', async () => {
		const feats = JSON.parse(readFileSync('data/feats.json', 'utf8')) as FeatEffectEntry[]
		const archer = character('Rogue', 4, 'Fighting Initiate', { options: [{ name: 'Archery', source: 'XPHB' }] })
		expect(hasFightingStyle(archer, feats, 'Archery')).toBe(true)
		expect(hasFightingStyle(archer, feats, 'Defense')).toBe(false)
		const blind = character('Rogue', 4, 'Fighting Initiate', { options: [{ name: 'Blind Fighting', source: 'XPHB' }] })
		expect((await loadGrantedSenses(blind)).map((sense) => sense.senseType)).toContain('blindsight')

		const adept = character('Wizard', 4, 'Eldritch Adept', { chosenAbility: 'intelligence', options: [{ name: 'Armor of Shadows', source: 'XPHB' }] })
		expect(heldInvocations(adept).map((pick) => pick.name)).toEqual(['Armor of Shadows'])
		expect(await loadOptionalFeatureGrantedSpells(adept)).toMatchObject([{ name: 'Mage Armor', itemName: 'Eldritch Adept' }])
	})

	it('reads no more options than the feat teaches', () => {
		const options = ['Careful Spell', 'Distant Spell', 'Subtle Spell'].map((name) => ({ name, source: 'XPHB' }))
		expect(featOptionGrants(character('Wizard', 4, 'Metamagic Adept', { options })).map((grant) => grant.name)).toEqual(['Careful Spell', 'Distant Spell'])
	})
})
