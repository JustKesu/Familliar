# REPORT — F-BUGS: fixes from the DM bug hunt (D444)

Setup: `git fetch` + `git merge --ff-only origin/main` → already up to date, HEAD 93e6b50.

## Changed (REPORT-BUGS-dm.md points)

- A: combat strip "Not in initiative: …" (`missingFromOrder`/`addToOrder`, combat.ts). Per entry: field prefilled d20 + bonus, Add. A one-roll group that grew (1→2 or more) shows "joins its group (N)" and Add turns its member entry into a group entry in place. Insert after equal ties; turn index shifts so the acting creature and round stay. Both layouts, CSS `.not-in-init`.
- B: `dieThreshold` = max(0.75 × party HP, 2 × weakest) in fightEstimate.ts; `secondaryScore` Party could die uses r = D / threshold, center 1.2.
- C: `saveWarning` → "auto-fail (X)" for Paralyzed/Petrified/Stunned/Unconscious on STR/DEX, "disadvantage (Restrained)" on DEX; shown next to the save chip (`.combat__save-warning`), result untouched.
- D: generator `result` stores party, named sheets and default name at Generate; XP line, name field and Use this read them.
- E: removeNpc passes `partySheets`; `EncounterStore.save` keeps stored `partySheets` when the input omits them.
- F: EncounterList passes npcs, crs, exists and appends the uncounted-NPC note, like EncounterSetup.
- G: `commit` returns boolean; End encounter calls `onEnded` only on success.
- H: addNpc checks the CR against `loadEncounterRules()` loaded in the same `.then`.
- I: `sheetCombatant` null for max HP ≤ 0.
- J: `NpcSave.bonus` and `NpcStats.initiative` nullable; "—" in save bonuses; `rollSaves` skips a null bonus; initiative step leaves an unknown NPC blank, sub-label "initiative unknown, type it", Begin disabled until typed. Same for A (blank field, Add disabled).
- L: daily spell keys sorted by leading number descending (shared and "each" keys together, stable within a number).
- K: MonsterStatBlock (3 places) and BeastStatBlock skills use `skillLabel` ("Sleight of Hand").
- Docs: D444 (Czech), STATUS.md entry.

## Rozhodnutí v kódu

- J: an NPC with unknown save bonus gets no save result after Roll saves (not a d20+0); DM resolves it by hand.
- J: an NPC entered by typed initiative stores bonus 0 (only breaks ties).
- A: a grown one-roll group whose members already have several own entries (one roll switched on mid-fight) is offered member by member, not as a join, to avoid duplicates.
- A: a new member takes its group's max HP; deleted NPCs are not offered.
- F: list also shows "N NPC without CR not counted", as the setup does.
- C: auto-fail wins over Restrained when both apply.

## Verified

- typecheck clean; unit 3752 passed (204 files); validate-data 195/195; full e2e 891 passed in 3.2 min (slightly over 3 min).
- Unit: B parties of 1, 2 (all four labels) and 4 (unchanged labels, 52 dmg < 60 still "likely drop") + secondaryScore for 2 members (fightEstimate/generator.test.ts); C labels, A missing/insert (combat.test.ts); E (encounters.test.ts); I (fightEstimate.test.ts); J null bonuses from a sheet without ability scores + no roll (npcCombat.test.ts); L order (monsterData.test.ts).
- E2E: dmCombat "D444 A + C" (Stunned DEX warning; Dire Wolf 2 added in setup mid-fight, typed 18 → first in order, acting Wolf group and round 1 unchanged, 22/22 HP), "D444 A at 390px" (join into group entry, no overflow, turn unchanged); dmGenerator "D444 D" (Level 1, Environment Any, Horde after Generate → XP line and name unchanged, setup Level 2, same estimate); dmEncounters "D444 F" (list "250 XP · <setup label> · 1 NPC without CR not counted" = setup 250 XP). Numbers: Wolf 50 XP, CR 1 200 XP, Dire Wolf 22 HP / init +2 from existing specs that read data/.
- G, H, K have no new test (G needs a refused write, H a race with the rules load; K is display only).

## Needs the user's decision

- Untracked `docs/REPORT-*.md` (MULTICLASS, REVIEW-*, SPECIES) were already untracked at start; not committed, as the prompt said to stage only files this task touched. CLAUDE.md says such docs go in the commit — say which rule wins.
- PLAUSIBLE 1 stays unverified against data (no monster with several shared daily keys was checked); the sort is harmless either way.

## Manual browser check for the user

None — the planning chat checks the looks from screenshots. Changed screens: combat (Not in initiative strip, save warnings), generator proposal.
