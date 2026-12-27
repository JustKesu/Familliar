import { useEffect, useState, type ReactNode } from 'react'
import { CharacterList } from './characters/CharacterList'
import { CHARACTERS_KEY, characterUpdateInput, CharacterStore, type CharacterTextField, type HitPointFields, type RestFields, type UnreadableCharacter } from './storage/characterStore'
import { StorageError } from './storage/errors'
import { useStoredElsewhere } from './storage/useStoredElsewhere'
import { download } from './app/download'
import { lazyView } from './app/lazyView'
import type {
	AbilityIncreaseMap,
	Character,
	CharacterFamiliar,
	CharacterInventoryItem,
	CharacterLanguage,
	CharacterSpellChoice,
	CharacterSpellbook,
	CharacterToolChoice,
	CharacterWildShapeForms,
	ConcentrationRef,
	CharacterPortentDie,
	ArmorModel,
	CircleLand,
	FeatChoiceDetails,
	SpentSpellSlots,
} from './storage/character'
import type { FeatInstanceKey, FeatRef } from './featAsi/featInstances'
import { currentHpAfterMaxHpChange, currentHpFollowingMaxHp } from './calculation/maxHitPoints'
import { isMulticlass } from './calculation/characterLevel'
import { editCharacterBlockedReason } from './levelUp/editBlocked'
import type { CharacterRoute, DmRoute } from './navigation/route'
import { useNpcJob } from './npcGen/npcJobState'
import type { Navigate } from './navigation/useRoute'

const CharacterSheet = lazyView(() => import('./sheet/CharacterSheet').then((module) => module.CharacterSheet))
const CharacterWizard = lazyView(() => import('./creation/CharacterWizard').then((module) => module.CharacterWizard))
const LevelUpWizardGate = lazyView(() => import('./levelUp/LevelUpWizardGate').then((module) => module.LevelUpWizardGate))
const NpcList = lazyView(() => import('./dm/NpcList').then((module) => module.NpcList))
/** Only the sheet calls for it, and it has brought this module along by then. */
const loadHpDefault = () => import('./hitPoints/hpDefault')

/*
 * Routes a character to the list, the sheet or a wizard and owns the store
 * handlers; the list itself lives in characters/CharacterList.tsx (D308).
 *
 * Rework R1b (D145, D151): the list, the sheet and the wizard are separate
 * views selected by `route`, never rendered together. `route` and `navigate`
 * come from the one `useRoute` hook at App level.
 */

function describeError(error: unknown): string {
	if (error instanceof StorageError) return error.message
	return error instanceof Error ? error.message : String(error)
}

/** D437: the DM's NPCs tab and its creation wizard are the same characters, so they share this store and its handlers. */
function CharacterManager({ route, navigate }: { route: CharacterRoute | DmRoute; navigate: Navigate }) {
	const [store] = useState(() => {
		try {
			return { store: new CharacterStore(), error: null as string | null }
		} catch (error) {
			return { store: null, error: describeError(error) }
		}
	})

	const [characters, setCharacters] = useState<Character[]>([])
	const [unreadable, setUnreadable] = useState<UnreadableCharacter[]>([])
	/** Set once `refresh` has run at least once — guards the route-validation effect below against the initial render, where `characters` is still `[]` and a valid id would otherwise look unknown (see R1b report). */
	const [charactersLoaded, setCharactersLoaded] = useState(false)
	const [loadError, setLoadError] = useState<string | null>(null)
	const [actionError, setActionError] = useState<string | null>(null)
	/** D355: why the list replaced a sheet/wizard route whose character became unreadable; cleared on leaving the list. */
	const [redirectNotice, setRedirectNotice] = useState<string | null>(null)

	function refresh(): void {
		if (!store.store) return
		try {
			setCharacters(store.store.list())
			setUnreadable(store.store.listUnreadable())
			setLoadError(null)
		} catch (error) {
			setLoadError(describeError(error))
		} finally {
			setCharactersLoaded(true)
		}
	}

	/** D466: the AI saves the NPC on its own, whichever screen is open by then. */
	const { result: npcResult } = useNpcJob()
	useEffect(refresh, [store, npcResult])
	useStoredElsewhere(CHARACTERS_KEY, refresh)

	/* Unknown/invalid id, or one that stopped existing (the character whose sheet/wizard was open got deleted) — back to the list, replacing rather than pushing (build order brief, R1b table). */
	useEffect(() => {
		if (!charactersLoaded) return
		if (route.view !== 'sheet' && route.view !== 'edit' && route.view !== 'level-up') return
		if (characters.some((character) => character.id === route.id)) return
		const turnedUnreadable = unreadable.find((entry) => entry.id === route.id)
		if (turnedUnreadable) setRedirectNotice(`${turnedUnreadable.name ?? 'This character'} could not be opened - see its card below.`)
		navigate({ view: 'list' }, { replace: true })
	}, [charactersLoaded, route, characters, unreadable, navigate])

	function withErrorHandling(action: () => void): void {
		try {
			action()
			setActionError(null)
			refresh()
		} catch (error) {
			setActionError(describeError(error))
		}
	}

	/** D381: a write that can move the computed maximum; current HP then moves by the same amount, applied to whatever current is stored once the maximum resolves. */
	function withMaxHpFollow(id: string, action: () => void): void {
		const find = () => store.store?.list().find((character) => character.id === id)
		const before = find()
		withErrorHandling(action)
		const after = find()
		if (!before || !after || before.currentHp === undefined) return
		loadHpDefault()
			.then(({ maxHpShift }) => maxHpShift(before, after))
			.then((delta) => {
				const latest = find()
				const currentHp = currentHpFollowingMaxHp(latest?.currentHp, delta)
				if (!latest || currentHp === undefined || currentHp === latest.currentHp) return
				withErrorHandling(() =>
					store.store?.setHitPoints(id, { currentHp, maxHpOverride: latest.maxHpOverride, temporaryHitPoints: latest.play?.temporaryHitPoints, deathSaves: latest.play?.deathSaves }),
				)
			})
			.catch(() => {})
	}

	function handleWizardSaved(character: Character): void {
		refresh()
		leaveWizard(character.id)
	}

	/** D513: a wizard opened from a fight ends in that fight, any other on the character's sheet. */
	function leaveWizard(id: string): void {
		const fight = route.view === 'edit' || route.view === 'level-up' ? route.fight : undefined
		navigate(fight === undefined ? { view: 'sheet', id } : { view: 'dm', tab: 'encounters', encounter: { id: fight, run: true } }, { replace: true })
	}

	function handleRename(id: string, name: string): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.rename(id, name))
	}

	function handleChooseFamiliar(id: string, familiar: CharacterFamiliar | null): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.setFamiliar(id, familiar))
	}

	function handleEditFamiliarHitPoints(id: string, hitPoints: { currentHp?: number; temporaryHitPoints?: number }): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.setFamiliarHitPoints(id, hitPoints))
	}

	function handleEditWildShapeForms(id: string, wildShapeForms: CharacterWildShapeForms[]): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.setWildShapeForms(id, wildShapeForms))
	}

	function handleEditInventory(id: string, inventory: CharacterInventoryItem[]): void {
		if (!store.store) return
		withMaxHpFollow(id, () => store.store?.setInventory(id, inventory))
	}

	function handleEditCurrency(id: string, copper: number): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.setCurrency(id, copper))
	}

	function handleEditHitPoints(id: string, hitPoints: HitPointFields): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.setHitPoints(id, hitPoints))
	}

	function handleEditResourceUses(id: string, resourceUses: Record<string, number> | undefined): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.setResourceUses(id, resourceUses))
	}

	function handleEditSpentSpellSlots(id: string, spentSpellSlots: SpentSpellSlots | undefined): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.setSpentSpellSlots(id, spentSpellSlots))
	}

	function handleEditSpentHitDice(id: string, spentHitDice: Record<string, number> | undefined): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.setSpentHitDice(id, spentHitDice))
	}

	function handleEditConcentration(id: string, spell: ConcentrationRef | null): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.setConcentration(id, spell))
	}

	function handleEditHeroicInspiration(id: string, on: boolean): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.setHeroicInspiration(id, on))
	}

	function handleEditCircleLand(id: string, land: CircleLand | null): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.setCircleLand(id, land))
	}

	function handleEditArmorModel(id: string, model: ArmorModel | null): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.setArmorModel(id, model))
	}

	function handleEditDamageTypeChoice(id: string, feature: string, option: string | null): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.setDamageTypeChoice(id, feature, option))
	}

	function handleEditPortentDice(id: string, dice: (CharacterPortentDie | null)[]): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.setPortentDice(id, dice))
	}

	function handleEditConditions(id: string, conditions: string[]): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.setConditions(id, conditions))
	}

	function handleEditExhaustion(id: string, level: number): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.setExhaustion(id, level))
	}

	function handleAddManualFeat(id: string, feat: { name: string; source: string }): void {
		if (!store.store) return
		withMaxHpFollow(id, () => store.store?.addManualFeat(id, feat))
	}

	function handleRemoveManualFeat(id: string, key: string): void {
		if (!store.store) return
		withMaxHpFollow(id, () => store.store?.removeManualFeat(id, key))
	}

	function handleEditFeatChoice(id: string, key: FeatInstanceKey, feat: FeatRef, details: FeatChoiceDetails): void {
		if (!store.store) return
		withMaxHpFollow(id, () => store.store?.setFeatChoiceDetails(id, key, feat, details))
	}

	function handleSetInvocationFeat(id: string, n: number, feat: FeatRef | null): void {
		if (!store.store) return
		withMaxHpFollow(id, () => store.store?.setInvocationFeat(id, n, feat))
	}

	function handleEditAsiIncreases(id: string, level: number, increases: AbilityIncreaseMap): void {
		if (!store.store) return
		withMaxHpFollow(id, () => store.store?.setAsiIncreases(id, level, increases))
	}

	function handleEditLanguages(id: string, languages: CharacterLanguage[]): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.setLanguages(id, languages))
	}

	function handleEditToolChoices(id: string, toolChoices: CharacterToolChoice[]): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.setToolChoices(id, toolChoices))
	}

	function handleEditSpellChoices(id: string, spellChoices: CharacterSpellChoice[]): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.setSpellChoices(id, spellChoices))
	}

	function handleEditSpellbooks(id: string, spellbooks: CharacterSpellbook[], spellChoices?: CharacterSpellChoice[]): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.setSpellbooks(id, spellbooks, spellChoices))
	}

	function handleEditDivineSoulSpell(id: string, spell: { name: string; source: string } | null): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.setDivineSoulSpell(id, spell))
	}

	function handleEditText(id: string, field: CharacterTextField, text: string): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.setText(id, field, text))
	}

	function handleEditPortrait(id: string, portrait: string | null): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.setPortrait(id, portrait))
	}

	function handleRest(id: string, rest: RestFields): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.applyRest(id, rest))
	}

	function handleDelete(id: string): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.delete(id))
	}

	function exportFile(name: string | undefined, getJson: () => string): void {
		try {
			const json = getJson()
			const filename = `${name ?? 'character'}.json`.replace(/[\\/:*?"<>|]/g, '_')
			download(filename, json)
			setActionError(null)
		} catch (error) {
			setActionError(describeError(error))
		}
	}

	function handleExport(id: string): void {
		if (!store.store) return
		exportFile(
			characters.find((c) => c.id === id)?.name,
			() => store.store?.exportCharacter(id) ?? '',
		)
	}

	function handleExportUnreadable(key: string): void {
		if (!store.store) return
		exportFile(
			unreadable.find((entry) => entry.key === key)?.name ?? undefined,
			() => store.store?.exportUnreadable(key) ?? '',
		)
	}

	function handleDeleteUnreadable(key: string): void {
		if (!store.store) return
		withErrorHandling(() => store.store?.deleteUnreadable(key))
	}

	function handleImportFile(file: File): void {
		if (!store.store) return
		file
			.text()
			.then((text) => {
				withErrorHandling(() => {
					const imported = store.store?.import(text) ?? []
					// D437: an NPC file lands under DM, so the home list would show nothing new.
					const npcs = imported.filter((character) => character.npc)
					setRedirectNotice(npcs.length > 0 ? `${npcs.map((character) => character.name).join(', ')} was saved as an NPC - see DM > NPCs.` : null)
				})
			})
			.catch((error: unknown) => {
				setActionError(describeError(error))
			})
	}

	if (!store.store) {
		return (
			<main>
				<p className="error">Storage unavailable: {store.error}</p>
			</main>
		)
	}
	const characterStore = store.store

	if (route.view === 'dm' && route.newNpc) {
		return (
			<main>
				{actionError && <p className="error">{actionError}</p>}
				<div className="char-create">
					<CharacterWizard
						key="new-npc"
						store={characterStore}
						onSaved={(character) => {
							withErrorHandling(() => characterStore.markNpc(character.id))
							handleWizardSaved(character)
						}}
						onCancel={() => navigate({ view: 'dm', tab: 'npcs' }, { replace: true })}
					/>
				</div>
			</main>
		)
	}

	if (route.view === 'dm') {
		return (
			<NpcList
				npcs={characters.filter((character) => character.npc)}
				error={loadError ?? actionError}
				onNew={() => navigate({ view: 'dm', tab: 'npcs', newNpc: true })}
				onOpen={(id) => navigate({ view: 'sheet', id })}
				onRename={handleRename}
				onExport={handleExport}
				onDuplicate={(id, name) => withErrorHandling(() => characterStore.duplicateAsNpc(id, name))}
				onDelete={handleDelete}
			/>
		)
	}

	if (route.view === 'list') {
		return (
			<CharacterList
				characters={characters.filter((character) => !character.npc)}
				unreadable={unreadable}
				loadError={loadError}
				actionError={actionError ?? redirectNotice}
				onNew={() => {
					setRedirectNotice(null)
					navigate({ view: 'new' })
				}}
				onOpen={(id) => {
					setRedirectNotice(null)
					navigate({ view: 'sheet', id })
				}}
				onRename={handleRename}
				onExport={handleExport}
				onDelete={handleDelete}
				onExportUnreadable={handleExportUnreadable}
				onDeleteUnreadable={handleDeleteUnreadable}
				onImportFile={handleImportFile}
			/>
		)
	}

	if (route.view === 'new') {
		return (
			<main>
				{actionError && <p className="error">{actionError}</p>}
				<div className="char-create">
					<CharacterWizard key="new" store={characterStore} onSaved={handleWizardSaved} onCancel={() => navigate({ view: 'list' }, { replace: true })} />
				</div>
			</main>
		)
	}

	/* sheet / edit / level-up all need the character; while it is missing (route just arrived or is about to be redirected by the effect above), render nothing rather than a view for a character that is not there. */
	const character = characters.find((c) => c.id === route.id)
	if (!character) return null

	if (route.view === 'sheet') {
		return (
			<main className="sheet-view">
				{actionError && <p className="error">{actionError}</p>}
				<CharacterSheet
					character={character}
					onChooseFamiliar={(familiar) => handleChooseFamiliar(character.id, familiar)}
					onEditFamiliarHitPoints={(hitPoints) => handleEditFamiliarHitPoints(character.id, hitPoints)}
					onEditFamiliarChainMaster={(choices) => store.store && withErrorHandling(() => store.store?.setFamiliarChainMaster(character.id, choices))}
					onEditWildShapeForms={(forms) => handleEditWildShapeForms(character.id, forms)}
					onEditInventory={(inventory) => handleEditInventory(character.id, inventory)}
					onEditCurrency={(copper) => handleEditCurrency(character.id, copper)}
					onEditHitPoints={(hitPoints) => handleEditHitPoints(character.id, hitPoints)}
					onEditResourceUses={(resourceUses) => handleEditResourceUses(character.id, resourceUses)}
					onEditSpentSpellSlots={(spentSpellSlots) => handleEditSpentSpellSlots(character.id, spentSpellSlots)}
					onEditSpentHitDice={(spentHitDice) => handleEditSpentHitDice(character.id, spentHitDice)}
					onEditConcentration={(spell) => handleEditConcentration(character.id, spell)}
					onEditHeroicInspiration={(on) => handleEditHeroicInspiration(character.id, on)}
					onEditCircleLand={(land) => handleEditCircleLand(character.id, land)}
					onEditArmorModel={(model) => handleEditArmorModel(character.id, model)}
					onEditDamageTypeChoice={(feature, option) => handleEditDamageTypeChoice(character.id, feature, option)}
					onEditEnergyResistances={(types) => store.store && withErrorHandling(() => store.store?.setEnergyResistances(character.id, types))}
					onEditPortentDice={(dice) => handleEditPortentDice(character.id, dice)}
					onEditSoulTrinkets={(held) => store.store && withErrorHandling(() => store.store?.setSoulTrinkets(character.id, held))}
						onEditConditions={(conditions) => handleEditConditions(character.id, conditions)}
						onEditExhaustion={(level) => handleEditExhaustion(character.id, level)}
					onAddManualFeat={(feat) => handleAddManualFeat(character.id, feat)}
					onRemoveManualFeat={(key) => handleRemoveManualFeat(character.id, key)}
					onEditFeatChoice={(key, feat, details) => handleEditFeatChoice(character.id, key, feat, details)}
					onSetInvocationFeat={(n, feat) => handleSetInvocationFeat(character.id, n, feat)}
					onEditAsiIncreases={(level, increases) => handleEditAsiIncreases(character.id, level, increases)}
					onEditLanguages={(languages) => handleEditLanguages(character.id, languages)}
					onEditToolChoices={(toolChoices) => handleEditToolChoices(character.id, toolChoices)}
					onEditSpellChoices={(spellChoices) => handleEditSpellChoices(character.id, spellChoices)}
					onEditDivineSoulSpell={(spell) => handleEditDivineSoulSpell(character.id, spell)}
					onEditSpellbooks={(spellbooks, spellChoices) => handleEditSpellbooks(character.id, spellbooks, spellChoices)}
						onEditText={(field, text) => handleEditText(character.id, field, text)}
					onRest={(rest) => handleRest(character.id, rest)}
					onEditPortrait={(portrait) => handleEditPortrait(character.id, portrait)}
					onEditCharacter={() => navigate({ view: 'edit', id: character.id })}
					onLevelUp={(gains) =>
						navigate(
							// D330: a class entered (class level 1) is named in the route too.
							isMulticlass(character.classes) || gains.classLevel === 1
								? { view: 'level-up', id: character.id, levelClass: { className: gains.className, classSource: gains.classSource } }
								: { view: 'level-up', id: character.id },
						)
					}
					onRemoveLevel={(result) => {
						/* D107: currentHp drops by the same amount maxHp drops, only when it was already set. */
						if (character.currentHp === undefined) {
							withErrorHandling(() => store.store?.update(result.id, characterUpdateInput(result)))
							return
						}
						loadHpDefault()
							.then(({ loadCharacterMaxHp }) => Promise.all([loadCharacterMaxHp(character), loadCharacterMaxHp(result)]))
							.then(([before, after]) => {
								const currentHp = currentHpAfterMaxHpChange(character.currentHp, before, after)
								const adjusted = currentHp !== undefined ? { ...result, currentHp } : result
								withErrorHandling(() => store.store?.update(adjusted.id, characterUpdateInput(adjusted)))
							})
							.catch(() => withErrorHandling(() => store.store?.update(result.id, characterUpdateInput(result))))
					}}
				/>
			</main>
		)
	}

	if (route.view === 'edit') {
		if (editCharacterBlockedReason(character) !== null) {
			return <BounceToSheet onBounce={() => leaveWizard(character.id)} />
		}
		return (
			<main>
				{actionError && <p className="error">{actionError}</p>}
				<div className="char-create">
					{/* The wizard seeds itself once: without a key a hash-only move to another character would save this one's draft over it. */}
					<AsOpened key={`edit|${character.id}`} character={character}>
						{(opened) => (
							<CharacterWizard
								store={characterStore}
								character={opened}
								onSaved={handleWizardSaved}
								/* Nothing has been written at this point — the stored character is untouched. */
								onCancel={() => leaveWizard(character.id)}
							/>
						)}
					</AsOpened>
				</div>
			</main>
		)
	}

	return (
		<main>
			{actionError && <p className="error">{actionError}</p>}
			<div className="char-create">
				<AsOpened key={`${character.id}|${route.levelClass?.className ?? ''}|${route.levelClass?.classSource ?? ''}`} character={character}>
					{(opened) => (
						<LevelUpWizardGate
							store={characterStore}
							character={opened}
							levelClass={route.levelClass}
							onSaved={handleWizardSaved}
							onCancel={() => leaveWizard(character.id)}
							onUnavailable={() => leaveWizard(character.id)}
						/>
					)}
				</AsOpened>
			</div>
		</main>
	)
}

/** D493: a wizard keeps the character it opened; one changed meanwhile would mix with the draft. The wizard compares the two when it saves. */
function AsOpened({ character, children }: { character: Character; children: (opened: Character) => ReactNode }): ReactNode {
	const [opened] = useState(character)
	return children(opened)
}

/** D333: a typed #/edit/<id> for a multiclass character without a level history never shows the wizard. */
function BounceToSheet({ onBounce }: { onBounce: () => void }): null {
	useEffect(onBounce, [onBounce])
	return null
}

export default CharacterManager
