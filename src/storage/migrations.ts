import { CURRENT_SCHEMA_VERSION } from './character'

/*
 * Schema migrations (D69). From version 16 on, every bump ships a step that
 * reads the IMMEDIATELY previous version and returns the next one; a save is
 * carried to CURRENT_SCHEMA_VERSION by walking those steps in order, so no
 * step ever has to know about more than one version change.
 *
 * A step takes and returns a plain record rather than a Character: an older
 * save is by definition not the current type. Validation runs after the walk,
 * against the migrated record, so a step is free to produce fields the older
 * shape did not have.
 *
 * Adding the next one: append `{ from: CURRENT, to: CURRENT + 1, migrate }`
 * here in the same commit that raises CURRENT_SCHEMA_VERSION. Nothing else
 * needs changing — isSupportedVersion and the store read this table.
 */

export interface SchemaMigration {
	from: number
	to: number
	migrate: (record: Record<string, unknown>) => Record<string, unknown>
}

export const MIGRATIONS: readonly SchemaMigration[] = [
	{
		from: 16,
		to: 17,
		/*
		 * 17 adds Character.familiar. A version-16 character has no familiar
		 * summoned, and an absent field already means exactly that — so this
		 * step only moves the version tag. It exists anyway because D69's chain
		 * must have no holes: the next step needs a 16->17 to build on.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 17 }),
	},
	{
		from: 17,
		to: 18,
		/*
		 * 18 adds Character.inventory and Character.currencyCopper. A version-17
		 * character carries neither, and an absent inventory / currency already
		 * means "owns nothing" / "no money" — so this step only moves the
		 * version tag, same as 16->17.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 18 }),
	},
	{
		from: 18,
		to: 19,
		/*
		 * 19 adds CharacterInventoryItem.equipped. A version-18 character has
		 * nothing equipped, and an absent field already means exactly that — so
		 * this step only moves the version tag, same as the two before it.
		 * Deliberately does NOT auto-equip armour the character happens to own:
		 * changing a number the player never asked to change is worse than a
		 * low AC with a stated reason (this slice's brief).
		 */
		migrate: (record) => ({ ...record, schemaVersion: 19 }),
	},
	{
		from: 19,
		to: 20,
		/*
		 * 20 adds CharacterInventoryItem.attackAbility. A version-19 character
		 * has never overridden a Finesse weapon's ability, and an absent field
		 * already means exactly that — the default, whichever of Strength and
		 * Dexterity is higher. Version tag only, same as the three before it.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 20 }),
	},
	{
		from: 20,
		to: 21,
		/*
		 * 21 adds CharacterInventoryItem.attuned. A version-20 character is
		 * attuned to nothing, and an absent flag already means exactly that —
		 * version tag only, same as the four before it. Deliberately does NOT
		 * attune anything the character owns: attuning is the player's action,
		 * and the limit is theirs to spend (this slice's brief).
		 */
		migrate: (record) => ({ ...record, schemaVersion: 21 }),
	},
	{
		from: 21,
		to: 22,
		/*
		 * 22 adds CharacterInventoryItem.magicBonus. A version-21 character has
		 * set no bonus on anything, and an absent field already means exactly that
		 * — the item's OWN bonus is read from items.json and was never stored, so
		 * nothing has to be backfilled. Version tag only, same as the five before it.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 22 }),
	},
	{
		from: 22,
		to: 23,
		/*
		 * 23 adds CharacterInventoryItem.custom. A version-22 character owns no
		 * custom items — every row it carries is a reference into items.json, and
		 * an absent definition already means exactly that. Version tag only, same
		 * as the six before it: nothing an existing character holds gains a field.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 23 }),
	},
	{
		from: 23,
		to: 24,
		/*
		 * 24 grows CustomItemDefinition with the computed fields (armour class,
		 * damage dice, resistances, speed, darkvision, the flat bonuses). Every
		 * one is optional and an absent one means "this item declares nothing
		 * there" — which is exactly what a version-23 custom item is. Version tag
		 * only, same as the seven before it.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 24 }),
	},
	{
		from: 24,
		to: 25,
		/*
		 * 25 adds CustomItemDefinition.stealthDisadvantage and .strengthRequirement.
		 * A version-24 custom suit declares neither, and an absent field already
		 * means "no disadvantage" / "no requirement" — which is the behaviour such
		 * a suit has today. Version tag only, same as the eight before it:
		 * backfilling either would change a number the player never set.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 25 }),
	},
	{
		from: 25,
		to: 26,
		/*
		 * 26 adds CharacterInventoryItem.grip. A version-25 character has
		 * two-handed nothing, and an absent grip already means one-handed — the
		 * default the rules give and the damage die (`dmg1`) the sheet was already
		 * printing first. Version tag only, same as the nine before it.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 26 }),
	},
	{
		from: 26,
		to: 27,
		/*
		 * 27 adds CustomItemDefinition.twoHanded, .versatile and .damageDice2. A
		 * version-26 custom weapon declares none of the three, and absent already
		 * means "takes one hand" — the behaviour such a weapon has today, since
		 * handsRequiredOf falls through to 1 when propertyFull carries neither
		 * property. Version tag only, same as the ten before it.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 27 }),
	},
	{
		from: 27,
		to: 28,
		/*
		 * 28 adds Character.currentHp and .maxHp — manual fields, no derivation.
		 * A version-27 character has neither, and an absent field already means
		 * "not set" (the header shows "—"). Version tag only, same as the eleven
		 * before it: no HP is invented for an existing character.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 28 }),
	},
	{
		from: 28,
		to: 29,
		/*
		 * 29 adds Character.speciesSpellcastingAbility (D89 follow-up). A
		 * version-28 character has never recorded one, and an absent field
		 * already means "not chosen yet" — the placeholder computeSpeciesSpellcasting
		 * already showed for every choose-ability species before this field
		 * existed. Version tag only, same as the twelve before it.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 29 }),
	},
	{
		from: 29,
		to: 30,
		/*
		 * 30 replaces the manual `maxHp` with a computed maximum (hitPointLevels
		 * plus Constitution plus the bonus table) and an optional override. The
		 * first step in this chain that MOVES data rather than only tagging: a
		 * number the player typed is exactly what the override means, so it goes
		 * there and the character's displayed maximum does not change. No
		 * hitPointLevels are invented — an absent list already means "no per-level
		 * choices recorded", which computeMaxHitPoints reports as defaults.
		 * `currentHp` is untouched.
		 */
		migrate: (record) => {
			const { maxHp, ...rest } = record
			return { ...rest, ...(typeof maxHp === 'number' ? { maxHpOverride: maxHp } : {}), schemaVersion: 30 }
		},
	},
	{
		from: 30,
		to: 31,
		/*
		 * 31 turns Character.masteries from bare weapon names into objects
		 * carrying that name and, once slice 8d writes them, the level the pick
		 * was made at (D97's application of D22). The first step in this chain
		 * that leaves a value UNKNOWN rather than moving or preserving one: a
		 * version-30 character has no record of when any mastery was chosen, and
		 * a guessed level would later let "remove this level" strip a pick that
		 * never belonged to it — so each name becomes `{ name }` and no level is
		 * invented (D43). A character without the field gains nothing.
		 */
		migrate: (record) => {
			const masteries = record['masteries']
			return {
				...record,
				...(Array.isArray(masteries) ? { masteries: masteries.map((name) => ({ name })) } : {}),
				schemaVersion: 31,
			}
		},
	},
	{
		from: 31,
		to: 32,
		/*
		 * 32 does to Character.expertiseSkills exactly what 31 did to masteries
		 * (D98 following D97): each bare skill name becomes `{ name }`, with no
		 * level invented, for the same reason 31 invented none (D43). A character
		 * without the field gains nothing.
		 */
		migrate: (record) => {
			const expertiseSkills = record['expertiseSkills']
			return {
				...record,
				...(Array.isArray(expertiseSkills) ? { expertiseSkills: expertiseSkills.map((name) => ({ name })) } : {}),
				schemaVersion: 32,
			}
		},
	},
	{
		from: 32,
		to: 33,
		/*
		 * 33 does to the `choices` INSIDE each optionalFeatureChoices entry what
		 * 31 and 32 did to masteries and expertiseSkills (D99 following D97/D98):
		 * each bare option name becomes `{ name }`, no level is invented (D43).
		 * Everything else on the entry — featureType and the nested spellChoices,
		 * which D99 leaves out of D22 — is carried through untouched, and an entry
		 * or a record without the key gains nothing.
		 */
		migrate: (record) => {
			const optionalFeatureChoices = record['optionalFeatureChoices']
			return {
				...record,
				...(Array.isArray(optionalFeatureChoices)
					? {
							optionalFeatureChoices: optionalFeatureChoices.map((entry) => {
								if (entry === null || typeof entry !== 'object') return entry
								const choices = (entry as Record<string, unknown>)['choices']
								if (!Array.isArray(choices)) return entry
								return { ...entry, choices: choices.map((name) => ({ name })) }
							}),
						}
					: {}),
				schemaVersion: 33,
			}
		},
	},
	{
		from: 33,
		to: 34,
		/*
		 * 34 adds Character.createdAtLevel (slice 8e). An older character's
		 * creation level is not known — its current level may already include
		 * levels gained afterwards — so nothing is added (D43, as D97).
		 */
		migrate: (record) => ({ ...record, schemaVersion: 34 }),
	},
	{
		from: 34,
		to: 35,
		/*
		 * 35 adds Character.temporaryHitPoints (slice 9a1, D110). Absent is the
		 * right value for every existing character — temporary hit points are
		 * gained in play and nothing before this version could grant any — so the
		 * step only tags.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 35 }),
	},
	{
		from: 35,
		to: 36,
		/*
		 * 36 adds Character.deathSaves (slice 9a2, D111). Absent is the right
		 * value for every existing character — a death save is in progress only
		 * while play has a character at 0 hit points, and nothing before this
		 * version could record one — so the step only tags.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 36 }),
	},
	{
		from: 36,
		to: 37,
		/*
		 * 37 groups play state under Character.play (slice 9b1). A MOVING step,
		 * like 30: the two fields 35 and 36 added keep their meaning and shape and
		 * only change address, so a character carrying either shows the same thing
		 * afterwards. `resourceUses` starts absent — nothing has been spent, which
		 * is what absence already means — and `play` itself is left off a character
		 * that had neither field, so an untouched save gains no empty object.
		 */
		migrate: (record) => {
			const { temporaryHitPoints, deathSaves, ...rest } = record
			const play = {
				...(temporaryHitPoints !== undefined ? { temporaryHitPoints } : {}),
				...(deathSaves !== undefined ? { deathSaves } : {}),
			}
			return { ...rest, ...(Object.keys(play).length > 0 ? { play } : {}), schemaVersion: 37 }
		},
	},
	{
		from: 37,
		to: 38,
		/*
		 * 38 adds Character.play.spentSpellSlots (slice 9b3). Absent is the right
		 * value for every existing character — no slot could be spent before this
		 * version — so the step only tags, and a character with no `play` gains no
		 * empty object.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 38 }),
	},
	{
		from: 38,
		to: 39,
		/*
		 * 39 adds Character.play.spentHitDice (slice 9b4). Purely additive, like 38:
		 * no hit die could be spent before this version, and absence is already what
		 * "nothing spent" means, so the step only tags.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 39 }),
	},
	{
		from: 39,
		to: 40,
		/*
		 * 40 adds Character.play.concentratingOn (slice 9d1). Purely additive, like
		 * 38 and 39: no concentration could be recorded before this version, and
		 * absence already means "none", so the step only tags.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 40 }),
	},
	{
		from: 40,
		to: 41,
		/*
		 * 41 adds Character.appearance, .backstory and .notes (slice 9d2). Purely
		 * additive: nothing could be written before this version, and absence
		 * already means "empty", so the step only tags.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 41 }),
	},
	{
		from: 41,
		to: 42,
		/*
		 * 42 adds Character.grantedFeats (D156). Purely additive: the background's
		 * origin feat is derived, not stored, so an older save starts applying it
		 * with nothing written — the step only tags.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 42 }),
	},
	{
		from: 42,
		to: 43,
		/*
		 * 43 adds FeatChoiceDetails.proficiencies (build order task A2). A
		 * version-42 character has stored no skill/tool/language/expertise pick
		 * for any feat, and absence already means exactly that — the step only
		 * tags, same as 42's own step.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 43 }),
	},
	{
		from: 43,
		to: 44,
		/*
		 * 44 adds Character.play.heroicInspiration (R4b, D167). Purely additive:
		 * absence already means "off", so the step only tags.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 44 }),
	},
	{
		from: 44,
		to: 45,
		/*
		 * 45 adds the 'thievesCant' and 'deftExplorer' language grantedBy values
		 * (B3b, D172). A version-44 character stored none, and an unchosen pick
		 * already reads as pending — the step only tags.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 45 }),
	},
	{
		from: 45,
		to: 46,
		/*
		 * 46 adds Character.toolChoices (D174) and Character.speciesSize (D175).
		 * Both purely additive: absence already reads as "not chosen", so the
		 * step only tags.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 46 }),
	},
	{
		from: 46,
		to: 47,
		/*
		 * 47 adds the 'mastermind' language grantedBy and the 'mastermind',
		 * 'kensei' and 'artificerSubclass' tool grantedBy values (B6b, D176). A
		 * version-46 character stored none and an unchosen pick already reads as
		 * pending — the step only tags.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 47 }),
	},
	{
		from: 47,
		to: 48,
		/*
		 * 48 adds Character.subclassSkills, the 'cavalier'/'samurai' language and
		 * the 'warforged'/'satyr'/'khoravar' tool grantedBy values (B6c, D177). A
		 * version-47 character stored none — the step only tags.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 48 }),
	},
	{
		from: 48,
		to: 49,
		/*
		 * 49 adds the RHW/FRHoF subclass grantedBy values (D203): skill picks
		 * 'bladesinger', 'knowledgeDomain', 'banneret', 'nobleGenies',
		 * 'collegeOfTheMoon'; language 'banneret'; tool 'knowledgeDomain'. A
		 * version-48 character stored none — the step only tags.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 49 }),
	},
	{
		from: 49,
		to: 50,
		/*
		 * 50 adds CharacterBackground.originFeatOverride (D205). A version-49
		 * character stored none and keeps its background's origin feat — the
		 * step only tags.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 50 }),
	},
	{
		from: 50,
		to: 51,
		/*
		 * 51 adds CharacterFamiliar.currentHp and .temporaryHitPoints (D213). A
		 * version-50 familiar stored neither, which reads as full hit points — the
		 * step only tags.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 51 }),
	},
	{
		from: 51,
		to: 52,
		/*
		 * 52 adds Character.play.conditions and .exhaustion (R12, D214). A
		 * version-51 character stored neither, which reads as no conditions — the
		 * step only tags.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 52 }),
	},
	{
		from: 52,
		to: 53,
		/*
		 * 53 adds the 'manual' grantedFeats origin (R13a, D215). A version-52
		 * character stored none — the step only tags.
		 */
		migrate: (record) => ({ ...record, schemaVersion: 53 }),
	},
	{
		from: 53,
		to: 54,
		/*
		 * 54 replaces a custom item's five `bonus*` fields with one `bonuses`
		 * list (R14a1, D216). A zero or absent field becomes no entry; anything
		 * that is not a record is left for validation/D43 to report.
		 */
		migrate: (record) => {
			const inventory = record['inventory']
			if (!Array.isArray(inventory)) return { ...record, schemaVersion: 54 }
			return { ...record, inventory: inventory.map(migrateCustomBonuses), schemaVersion: 54 }
		},
	},
	{
		from: 54,
		to: 55,
		/* 55 adds Character.portrait (W-8). A version-54 character has none — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 55 }),
	},
	{
		from: 55,
		to: 56,
		/* 56 adds Character.speciesCantrip (S2). A version-55 character has none — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 56 }),
	},
	{
		from: 56,
		to: 57,
		/*
		 * 57 adds Character.levelOrder (M1a, D317). With one class (or none) the
		 * order is certain; with several it is unknown and left absent, never guessed.
		 * A malformed `classes`, or a level above 20, is left for validation to report.
		 */
		migrate: (record) => {
			const classes = record['classes']
			if (!Array.isArray(classes) || classes.length > 1) return { ...record, schemaVersion: 57 }
			const only = classes[0] as Record<string, unknown> | undefined
			if (only !== undefined && (typeof only !== 'object' || only === null || !Number.isInteger(only['level']) || (only['level'] as number) < 0 || (only['level'] as number) > 20)) return { ...record, schemaVersion: 57 }
			const levelOrder = only === undefined ? [] : Array.from({ length: only['level'] as number }, () => ({ className: only['className'], classSource: only['classSource'] }))
			return { ...record, levelOrder, schemaVersion: 57 }
		},
	},
	{
		from: 57,
		to: 58,
		/*
		 * 58 replaces Character.fightingStyle with fightingStyles (M1b, D318) and lets an
		 * optional-feature pick carry a source; old picks keep none. With one class the
		 * owner is certain; with several (or none) it is unknown and left off, never guessed.
		 * A malformed old value moves across as it is, so validation rejects it as before.
		 */
		migrate: (record) => {
			const { fightingStyle, ...rest } = record
			if (fightingStyle === undefined || fightingStyle === null) return { ...rest, schemaVersion: 58 }
			if (typeof fightingStyle !== 'string' || fightingStyle.trim().length === 0) return { ...rest, fightingStyles: fightingStyle, schemaVersion: 58 }
			const classes = record['classes']
			const only = Array.isArray(classes) && classes.length === 1 ? (classes[0] as Record<string, unknown> | null) : null
			const owner =
				typeof only === 'object' && only !== null && typeof only['className'] === 'string' && typeof only['classSource'] === 'string'
					? { className: only['className'], classSource: only['classSource'] }
					: {}
			return { ...rest, fightingStyles: [{ ...owner, name: fightingStyle }], schemaVersion: 58 }
		},
	},
	{
		from: 58,
		to: 59,
		/*
		 * 59 (M1c, D319): a concentration name becomes `{ name }` with no source, and each
		 * manual feat gets id "0", "1", … in its old position, so `manual:<n>` keys and the
		 * resourceUses keys built on them stay byte-identical. Malformed values move as they are.
		 */
		migrate: (record) => {
			const play = record['play']
			const concentratingOn = typeof play === 'object' && play !== null ? (play as Record<string, unknown>)['concentratingOn'] : undefined
			const grantedFeats = record['grantedFeats']
			let n = 0
			return {
				...record,
				...(typeof concentratingOn === 'string' ? { play: { ...(play as Record<string, unknown>), concentratingOn: { name: concentratingOn } } } : {}),
				...(Array.isArray(grantedFeats)
					? {
							grantedFeats: grantedFeats.map((entry) =>
								typeof entry === 'object' && entry !== null && (entry as Record<string, unknown>)['origin'] === 'manual' ? { ...entry, id: String(n++) } : entry,
							),
						}
					: {}),
				schemaVersion: 59,
			}
		},
	},
	{
		from: 59,
		to: 60,
		/* 60 adds Character.multiclassPicks (M7b, D330). A version-59 character has none — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 60 }),
	},
	{
		from: 60,
		to: 61,
		/* 61 adds Character.kenseiWeapons and Character.elegantCourtierSave (F-19, D344). A version-60 character has neither — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 61 }),
	},
	{
		from: 61,
		to: 62,
		/* 62 adds the 'invocation' grantedFeats origin (B-4b, D376). A version-61 character has none — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 62 }),
	},
	{
		from: 62,
		to: 63,
		/* 63 adds CharacterFamiliar.chainMasterForm and .chainMasterDamage (C-1, D380). A version-62 familiar has neither — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 63 }),
	},
	{
		from: 63,
		to: 64,
		/* 64 adds CharacterBackground.abilityChoices for a custom background (CB-1, D383). A version-63 character has none — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 64 }),
	},
	{
		from: 64,
		to: 65,
		/* 65 adds the 'primalKnowledge' subclassSkills and 'hellborn' languages grantedBy values (RB-1, D392). A version-64 character has neither — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 65 }),
	},
	{
		from: 65,
		to: 66,
		/* 66 adds the 'collegeOfLore' and 'feyWanderer' subclassSkills grantedBy values (RB-2, D393). A version-65 character has neither — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 66 }),
	},
	{
		from: 66,
		to: 67,
		/* 67 adds CharacterInventoryItem.pactWeapon (PW-1, D401). A version-66 character has marked no pact weapon — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 67 }),
	},
	{
		from: 67,
		to: 68,
		/* 68 adds Character.genieKind (GN-1, D407). A version-67 Genie character has not chosen a kind — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 68 }),
	},
	{
		from: 68,
		to: 69,
		/* 69 adds the 'charisma' attackAbility value (PC-1, D417). A version-68 row holds only strength or dexterity — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 69 }),
	},
	{
		from: 69,
		to: 70,
		/* 70 adds CharacterFightingStyle.filterChoiceSpells (FS-1, D419). A version-69 style holds no cantrips — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 70 }),
	},
	{
		from: 70,
		to: 71,
		/* 71 adds Character.spellbooks (SB-1, D422). Spell levels are not known synchronously, so the sheet fills the book — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 71 }),
	},
	{
		from: 71,
		to: 72,
		/* 72 adds CharacterSpellbook.mastery and .signature (WM-1b, D425). A version-71 book holds no picks — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 72 }),
	},
	{
		from: 72,
		to: 73,
		/* 73 adds Character.npc (NPC-1, D437). A version-72 character is a player character — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 73 }),
	},
	{
		from: 73,
		to: 74,
		/* 74 adds Character.play.circleLand (LAND-1, D455). A version-73 Land Druid has no land chosen — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 74 }),
	},
	{
		from: 74,
		to: 75,
		/* 75 adds Character.play.portentDice (D459). A version-74 Diviner has no rolls entered — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 75 }),
	},
	{
		from: 75,
		to: 76,
		/* 76 adds Character.divineSoulAffinity (D460). A version-75 Divine Soul has no affinity chosen — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 76 }),
	},
	{
		from: 76,
		to: 77,
		/* 77 adds classFeatureChoices[].optionSource (Mystic Arcanum, D463). A version-76 Warlock has no arcanum chosen — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 77 }),
	},
	{
		from: 77,
		to: 78,
		/* 78 adds Character.divineSoulSpell (D465). A version-77 Divine Soul has swapped nothing — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 78 }),
	},
	{
		from: 78,
		to: 79,
		/* 79 adds Character.play.damageTypeChoices (D473). A version-78 character has no type picked — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 79 }),
	},
	{
		from: 79,
		to: 80,
		/* 80 adds Character.play.energyResistances (D474). A version-79 character has nothing picked — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 80 }),
	},
	{
		from: 80,
		to: 81,
		/* 81 adds Character.play.armorModel (D486). A version-80 Armorer has no model chosen — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 81 }),
	},
	{
		from: 81,
		to: 82,
		/* 82 adds FeatChoiceDetails.masteryWeapon (D495). A version-81 Weapon Master has no weapon chosen — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 82 }),
	},
	{
		from: 82,
		to: 83,
		/* 83 adds FeatChoiceDetails.damageType and .options (D502). A version-82 feat has them not chosen yet — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 83 }),
	},
	{
		from: 83,
		to: 84,
		/* 84 adds CustomItemDefinition.weaponProperties, .weaponDistance and .ammoType (D509). What a version-83 copy was made from is not stored, so the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 84 }),
	},
	{
		from: 84,
		to: 85,
		/* 85 adds Character.play.soulTrinkets (D516). A version-84 Phantom holds the two the feature starts with — the step only tags. */
		migrate: (record) => ({ ...record, schemaVersion: 85 }),
	},
]

const LEGACY_CUSTOM_BONUS_FIELDS = [
	['bonusArmourClass', 'armourClass'],
	['bonusSavingThrow', 'allSavingThrows'],
	['bonusAbilityCheck', 'allAbilityChecks'],
	['bonusSpellAttack', 'spellAttack'],
	['bonusSpellSaveDc', 'spellSaveDc'],
] as const

function migrateCustomBonuses(row: unknown): unknown {
	if (typeof row !== 'object' || row === null || Array.isArray(row)) return row
	const custom = (row as Record<string, unknown>)['custom']
	if (typeof custom !== 'object' || custom === null || Array.isArray(custom)) return row
	const next: Record<string, unknown> = { ...custom }
	const bonuses: { target: string; amount: unknown }[] = []
	for (const [field, target] of LEGACY_CUSTOM_BONUS_FIELDS) {
		const amount = next[field]
		delete next[field]
		if (amount !== undefined && amount !== 0) bonuses.push({ target, amount })
	}
	if (bonuses.length > 0) next['bonuses'] = bonuses
	return { ...row, custom: next }
}

/**
 * The steps that carry `version` to the current one, or null when no chain
 * reaches it — an unknown older version, or a version from a future release.
 */
function stepsToCurrent(version: number): SchemaMigration[] | null {
	if (version === CURRENT_SCHEMA_VERSION) return []
	if (!Number.isInteger(version) || version > CURRENT_SCHEMA_VERSION) return null

	const steps: SchemaMigration[] = []
	let at = version
	while (at !== CURRENT_SCHEMA_VERSION) {
		const step = MIGRATIONS.find((migration) => migration.from === at)
		if (!step) return null
		steps.push(step)
		at = step.to
	}
	return steps
}

/** True when a save at this version can be read — either it is current, or a chain of steps reaches current. */
export function canMigrateToCurrent(version: number): boolean {
	return stepsToCurrent(version) !== null
}

/**
 * Applies every step between the record's own version and the current one.
 * A value that is not a record, or carries no numeric version, is returned
 * untouched — describeStoredCharacterError is what reports that, with a
 * message about the actual problem.
 */
export function migrateToCurrent(value: unknown): unknown {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return value
	const record = value as Record<string, unknown>
	const version = record['schemaVersion']
	if (typeof version !== 'number') return value

	const steps = stepsToCurrent(version)
	if (!steps) return value

	let migrated = record
	for (const step of steps) migrated = step.migrate(migrated)
	return migrated
}
