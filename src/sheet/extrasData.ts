import { formKey, type Beast, type FamiliarFormOption } from '../beasts/beastData'
import { wildShapeLimits } from '../beasts/wildShapeData'
import { markupText } from '../markup'
import type { CharacterClass, CharacterFamiliar, CharacterWildShapeForms } from '../storage/character'
import { applyChainMaster, type ChainMasterEffect } from './chainMaster'
import { applyFamiliarBonuses, NO_FAMILIAR_BONUSES, type FamiliarItemBonuses } from './familiarItemBonuses'

/*
 * The Extras tab's rows (R11a, D212): the one familiar, then every stored Wild
 * Shape form. Storage carries name + source only, so each row's stat block is
 * looked up in beasts.json here and never stored.
 */

export type ExtraKind = 'familiar' | 'wildShape'

export interface FamiliarHitPoints {
	current: number
	max: number
	temporary: number
}

/** D213: max is the stat block's average HP; null (D43) when there is no stat block or it gives a formula only — never read as 0. A stored current above a lowered max (R14d: the item left) shows clamped, like the character's own. */
export function familiarHitPoints(familiar: CharacterFamiliar, beast: Beast | null): FamiliarHitPoints | null {
	const max = beast?.hp.average
	if (max === undefined) return null
	return { current: Math.min(familiar.currentHp ?? max, max), max, temporary: familiar.temporaryHitPoints ?? 0 }
}

export interface ExtraRow {
	key: string
	kind: ExtraKind
	name: string
	source: string
	beast: Beast | null
	/** Only the familiar (Wild Shape forms use the character's HP), and only when the stat block resolves. */
	hitPoints: FamiliarHitPoints | null
	/** The class whose Wild Shape entry holds the form — what a DELETE has to edit. Null for the familiar. */
	owner: { className: string; classSource: string } | null
	/** Only the familiar: the form comes from Pact of the Chain, not from the spell (a Notes entry). */
	pactOfTheChain: boolean
	/** D478: `beast.ac` is the druid's Circle Forms AC, not the stat block's own. */
	circleFormsAc: boolean
	/** D43: why there is no stat block, or null while the file is pending (loading, or its own error already says so). */
	problem: string | null
}

/** `pending` is true while beasts.json is loading or has failed to — a row must not read "not a legal form" or blame its own name for the missing pool. */
export function extraRows({
	familiar,
	familiarForms,
	wildShapeForms,
	beasts,
	pending,
	familiarBonuses = NO_FAMILIAR_BONUSES,
	chainMaster = null,
	circleFormsAc = null,
}: {
	familiar: CharacterFamiliar | null
	familiarForms: FamiliarFormOption[]
	wildShapeForms: CharacterWildShapeForms[]
	beasts: Beast[]
	pending: boolean
	/** R14d (D220): item bonuses for the familiar's row only — Wild Shape rows and the Manage Extras panel pass none. */
	familiarBonuses?: FamiliarItemBonuses
	/** D380: Investment of the Chain Master, only while the invocation is held. */
	chainMaster?: ChainMasterEffect | null
	/** D478: the AC Circle Forms gives a Wild Shape form that has a lower one. */
	circleFormsAc?: number | null
}): ExtraRow[] {
	const rows: ExtraRow[] = []
	if (familiar) {
		const option = familiarForms.find((candidate) => formKey(candidate.beast) === formKey(familiar))
		// D380: the invocation rewrites the data's words first; the item bonuses then move its numbers.
		const beast = option ? applyFamiliarBonuses(chainMaster ? applyChainMaster(option.beast, chainMaster) : option.beast, familiarBonuses) : null
		rows.push({
			key: `familiar|${formKey(familiar)}`,
			kind: 'familiar',
			name: familiar.name,
			source: familiar.source,
			beast,
			hitPoints: familiarHitPoints(familiar, beast),
			owner: null,
			pactOfTheChain: option?.origin === 'pact-of-the-chain',
			circleFormsAc: false,
			problem: option || pending ? null : `"${familiar.name}" (${familiar.source}) is not a form this familiar can take.`,
		})
	}
	for (const entry of wildShapeForms) {
		for (const form of entry.forms) {
			const statBlock = beasts.find((candidate) => formKey(candidate) === formKey(form)) ?? null
			const raised = statBlock !== null && circleFormsAc !== null && circleFormsAc > Math.max(...statBlock.ac)
			const beast = raised ? { ...statBlock, ac: [circleFormsAc] } : statBlock
			rows.push({
				key: `wildShape|${entry.className}|${formKey(form)}`,
				kind: 'wildShape',
				name: form.name,
				source: form.source,
				beast,
				hitPoints: null,
				owner: { className: entry.className, classSource: entry.classSource },
				pactOfTheChain: false,
				circleFormsAc: raised,
				problem: beast || pending ? null : `No stat block found for "${form.name}" (${form.source}).`,
			})
		}
	}
	return rows
}

/** "CR 1/4, Darkvision 60 ft." — the senses the data already writes without passive Perception. */
export function extraNotes(row: ExtraRow): string {
	const parts = row.beast ? [`CR ${row.beast.cr}`, ...(row.beast.senses ?? []).map(markupText)] : []
	if (row.pactOfTheChain) parts.push('Pact of the Chain')
	if (row.circleFormsAc) parts.push('AC from Circle Forms')
	return parts.join(', ')
}

export interface WildShapeNotice {
	key: string
	status: 'unknown' | 'over'
	text: string
}

/*
 * Slice 8e2 (D106): storage keeps every Wild Shape pick regardless of level
 * (D104), so this is the count-only half of that gap — one entry per class with
 * ANY stored forms, read off that one class's own level (wildShapeLimits).
 * Only a class the character no longer has makes it undeterminable.
 */
export function wildShapeNotices(classes: CharacterClass[], stored: CharacterWildShapeForms[]): WildShapeNotice[] {
	return stored.flatMap((entry): WildShapeNotice[] => {
		const key = `${entry.className}|${entry.classSource}`
		const classEntry = classes.find((candidate) => candidate.className === entry.className && candidate.classSource === entry.classSource)
		if (!classEntry) {
			return [{ key, status: 'unknown', text: `Cannot tell the Wild Shape limit for "${entry.className}": that class is no longer on this character.` }]
		}
		const allowed = wildShapeLimits(entry.className, classEntry.level, classEntry.subclass)?.knownForms ?? 0
		return entry.forms.length > allowed ? [{ key, status: 'over', text: `${entry.className} Wild Shape forms: ${entry.forms.length} known, ${allowed} allowed.` }] : []
	})
}
