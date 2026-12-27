import { parseOriginFeat } from '../backgrounds/backgroundData'
import { loadDataFile } from '../dataLoader/dataLoader'
import { itemFeatGrants } from '../inventory/customItemGrants'
import type { Character, CharacterBackground, CharacterGrantedFeat, FeatChoiceDetails, GrantedFeatOrigin } from '../storage/character'
import { grantedInvocations, type FeatHolder } from './featOptionChoices'

export interface FeatRef {
	name: string
	source: string
}

/** `item:<inventory row>:<n>` — the n-th entry of that row's custom.feats (R14c1). */
export type FeatInstanceKey = `asi:${number}` | 'background' | 'species' | `manual:${string}` | `invocation:${string}` | `item:${number}:${number}`

/** D319: a stored manual entry always has an id; the position is only for an unsaved in-memory character. */
export function manualFeatKey(entry: Pick<CharacterGrantedFeat, 'id'>, n: number): `manual:${string}` {
	return `manual:${entry.id ?? n}`
}

export const LESSONS_OF_THE_FIRST_ONES: FeatRef = { name: 'Lessons of the First Ones', source: 'XPHB' }

/** D379: the one collection of invocations the character holds now — Warlock picks plus custom-item and Eldritch Adept grants; B-1, B-2, attacks per action and the Lessons slots all read it. */
export function heldInvocations(character: Pick<Character, 'optionalFeatureChoices'> & FeatHolder): { name: string; source?: string | undefined }[] {
	return [
		...(character.optionalFeatureChoices ?? []).filter((entry) => entry.featureType === 'EI').flatMap((entry) => entry.choices),
		...grantedInvocations(character),
	]
}

/** D376: how many Lessons of the First Ones the character holds now — Warlock picks plus custom-item grants. */
export function invocationFeatSlots(character: Pick<Character, 'optionalFeatureChoices'> & FeatHolder): number {
	return heldInvocations(character).filter((invocation) => invocation.name === LESSONS_OF_THE_FIRST_ONES.name && (invocation.source ?? 'XPHB') === LESSONS_OF_THE_FIRST_ONES.source).length
}

/** D377: Lessons held now with no stored feat yet — each one a pending choice in Manage Feats. */
export function pendingInvocationFeats(character: Pick<Character, 'optionalFeatureChoices'> & FeatHolder): number {
	const stored = (character.grantedFeats ?? []).filter((entry) => entry.origin === 'invocation').length
	return Math.max(0, invocationFeatSlots(character) - stored)
}

export type FeatInstanceOrigin ='asi' | GrantedFeatOrigin | 'item'

/** One feat the character has, whatever granted it (D156). */
export interface FeatInstance extends FeatChoiceDetails {
	key: FeatInstanceKey
	origin: FeatInstanceOrigin
	name: string
	source: string
	/** The ASI level that paid for the feat; absent for a granted feat. */
	level?: number
	/** origin 'item': the granting item's name. */
	itemName?: string
}

/** Display only: feats.json stores "Magic Initiate; Cleric", the sheet shows "Magic Initiate (Cleric)". Never use it for matching. */
export function featDisplayName(name: string): string {
	return name.replace(/^([^;]+);\s*(.+)$/, '$1 ($2)')
}

/** Where the feat came from, as the sheet labels it: "Background", "Species", "Added manually", "From item (…)" or "level 4". */
export function featOriginLabel(instance: Pick<FeatInstance, 'origin' | 'level' | 'itemName'>): string {
	if (instance.origin === 'background') return 'Background'
	if (instance.origin === 'species') return 'Species'
	if (instance.origin === 'manual') return 'Added manually'
	if (instance.origin === 'invocation') return 'From Lessons of the First Ones'
	if (instance.origin === 'item') return `From item (${instance.itemName})`
	return `level ${instance.level}`
}

/** One background's origin feat, named the way feats.json names it. */
export interface BackgroundOriginFeatLink {
	background: FeatRef
	feat: FeatRef
}

function sameRef(a: FeatRef, b: FeatRef): boolean {
	return a.name === b.name && a.source === b.source
}

function choiceDetails(details: FeatChoiceDetails): FeatChoiceDetails {
	return {
		...(details.chosenAbility !== undefined ? { chosenAbility: details.chosenAbility } : {}),
		...(details.magicInitiate !== undefined ? { magicInitiate: details.magicInitiate } : {}),
		...(details.filterChoiceSpells !== undefined ? { filterChoiceSpells: details.filterChoiceSpells } : {}),
		...(details.blockName !== undefined ? { blockName: details.blockName } : {}),
		...(details.proficiencies !== undefined ? { proficiencies: details.proficiencies } : {}),
		...(details.masteryWeapon !== undefined ? { masteryWeapon: details.masteryWeapon } : {}),
		...(details.damageType !== undefined ? { damageType: details.damageType } : {}),
		...(details.options !== undefined ? { options: details.options } : {}),
	}
}

/**
 * Every feat the character has (D156). The background's origin feat is derived
 * from the background, never read from storage — unless the player took a Dark
 * Gift instead (background.originFeatOverride, D205); a stored 'background' entry
 * only contributes its sub-choices, and only while it names that same feat.
 * The stored 'species' entry (Human Versatile, D271) follows it whole — the
 * wizard drops it when the species changes, so it is never re-derived here.
 * 'manual' entries (D215) follow, keyed by their stored id (D319),
 * then the feats of granting custom items (R14c1, D216 gate), read off the inventory.
 */
export function featInstances(character: Character, derivedBackgroundFeat: FeatRef | null): FeatInstance[] {
	const instances: FeatInstance[] = []
	const backgroundOriginFeat = character.background?.originFeatOverride ?? derivedBackgroundFeat

	if (backgroundOriginFeat) {
		const stored = (character.grantedFeats ?? []).find((entry) => entry.origin === 'background' && sameRef(entry, backgroundOriginFeat))
		instances.push({
			key: 'background',
			origin: 'background',
			name: backgroundOriginFeat.name,
			source: backgroundOriginFeat.source,
			...(stored ? choiceDetails(stored) : {}),
		})
	}

	const species = (character.grantedFeats ?? []).find((entry) => entry.origin === 'species')
	if (species) instances.push({ key: 'species', origin: 'species', name: species.name, source: species.source, ...choiceDetails(species) })

	for (const choice of character.featAsiChoices ?? []) {
		if (choice.kind !== 'feat') continue
		instances.push({ key: `asi:${choice.level}`, origin: 'asi', level: choice.level, name: choice.name, source: choice.source, ...choiceDetails(choice) })
	}

	const manual = (character.grantedFeats ?? []).filter((entry) => entry.origin === 'manual')
	manual.forEach((entry, n) => instances.push({ key: manualFeatKey(entry, n), origin: 'manual', name: entry.name, source: entry.source, ...choiceDetails(entry) }))

	// D376: entries beyond the Lessons held now sleep, like a stale background entry (D156).
	const invocation = (character.grantedFeats ?? []).filter((entry) => entry.origin === 'invocation').slice(0, invocationFeatSlots(character))
	invocation.forEach((entry, n) => instances.push({ key: `invocation:${entry.id ?? n}`, origin: 'invocation', name: entry.name, source: entry.source, ...choiceDetails(entry) }))

	for (const { row, n, itemName, feat } of itemFeatGrants(character.inventory)) {
		instances.push({ key: `item:${row}:${n}`, origin: 'item', itemName, name: feat.name, source: feat.source, ...choiceDetails(feat) })
	}

	return instances
}

/**
 * Each background's origin feat, resolved against feats.json case-insensitively:
 * title-casing the background's lowercase key gives "Mark Of Making" where
 * feats.json says "Mark of Making" (DATA.md). A feat missing from feats.json
 * keeps the background's own spelling, so readers can still name it.
 */
export function backgroundOriginFeatLinks(parsedBackgrounds: unknown, parsedFeats: unknown): BackgroundOriginFeatLink[] {
	if (!Array.isArray(parsedBackgrounds)) throw new Error('backgrounds.json: expected a top-level array.')
	if (!Array.isArray(parsedFeats)) throw new Error('feats.json: expected a top-level array.')

	const featsByKey = new Map<string, FeatRef>()
	for (const feat of parsedFeats) {
		if (typeof feat?.name !== 'string' || typeof feat?.source !== 'string') continue
		featsByKey.set(`${feat.name}|${feat.source}`.toLowerCase(), { name: feat.name, source: feat.source })
	}

	const links: BackgroundOriginFeatLink[] = []
	for (const background of parsedBackgrounds) {
		if (typeof background?.name !== 'string' || typeof background?.source !== 'string') continue
		const parsed = parseOriginFeat(background.feats)
		if (!parsed) continue
		links.push({
			background: { name: background.name, source: background.source },
			feat: featsByKey.get(`${parsed.name}|${parsed.source}`.toLowerCase()) ?? parsed,
		})
	}
	return links
}

export function backgroundOriginFeatFrom(links: readonly BackgroundOriginFeatLink[], background: Pick<CharacterBackground, 'name' | 'source'> | undefined | null): FeatRef | null {
	if (!background) return null
	return links.find((link) => sameRef(link.background, background))?.feat ?? null
}

export async function loadBackgroundOriginFeatLinks(): Promise<BackgroundOriginFeatLink[]> {
	const [parsedBackgrounds, parsedFeats] = await Promise.all([loadDataFile('data/backgrounds.json'), loadDataFile('data/feats.json')])
	return backgroundOriginFeatLinks(parsedBackgrounds, parsedFeats)
}

export async function loadBackgroundOriginFeat(background: Pick<CharacterBackground, 'name' | 'source'> | undefined | null): Promise<FeatRef | null> {
	if (!background) return null
	return backgroundOriginFeatFrom(await loadBackgroundOriginFeatLinks(), background)
}

export async function loadFeatInstances(character: Character): Promise<FeatInstance[]> {
	return featInstances(character, await loadBackgroundOriginFeat(character.background))
}
