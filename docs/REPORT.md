# REPORT — SCL-2: personal monster library and scaled traits and spellcasting (D446)

Setup: fetch + ff-merge (already up to date, HEAD e0c7007), `npm ci`, `e2e:install` — all OK.

## What changed
- `src/monsters/monsterLibrary.ts` (new): `MonsterLibraryStore`, key `familliar:monsters`, schema 1, wrapper
  `{schemaVersion, monsters}`; entries `{id, name, base:{name,source}, cr, createdAt}` validated on read and write, invalid
  ones kept untouched, unreadable/newer key refuses writes. add/rename/delete/exportJson/importJson; `useMonsterLibrary`
  re-reads on a window event so the prep picker sees a save at once.
- `scaleMonster.ts`: `groupMonster` also titles a group with `group.name` (cache key CR + name); `libraryMonster(entry,
  index, tables)` = `groupMonster` on the recipe, so no scaling logic is copied. D446 fix: `trait` blocks and
  `spellcasting[].headerEntries` go through the same `scaleText` ({@hit}, {@dc}, {@damage}); spell lists untouched.
- Encounter schema 6: optional `group.name`, `group.libraryId`; `migrateV5` identity; `groupName(group)` used in setup
  (card title, CR select label, member numbering via `setGroupCount`), EncounterList summary, EncounterRun group label,
  row subtitle, group aria-label. `addLibraryMonster` (one group per library id; `addMonster` no longer merges into a
  library group).
- EncounterSetup: "Save to my monsters" per group (ConfirmDialog with Name, default = group name; CR = group.cr or own),
  status line "Saved X to my monsters."; picker gets `tables` + `onPickLibrary`.
- Bestiary/BestiaryBrowser: "My monsters" checkbox (`BestiaryFilter.mine`, library only); rows name + "Mine" badge, CR, type,
  sorted by given name (`filterLibrary`, shares `matchesFilter`); card title = given name, `.monster-card__origin`
  "Wolf, scaled to CR 3" (base name only at own CR); Rename / Delete (ConfirmDialog; delete body "Used in: <names>. The
  encounters keep their copy."); Export (`my-monsters.json`) / Import with "Imported N monsters, skipped M.". Picker rows
  "+ Add". Bestiary loads the CR tables separately (`loadScalingTables`) so a tables failure never hides the bestiary.
- `src/app/download.ts` extracted from CharacterManager (same code). CSS for badge, row actions, origin, library bar.
- Docs: D446 + note on D445, STATUS.md, DATA.md (SCL-2 survey). ~22 files touched, under the 25 limit.

## Verified
- typecheck OK; test 206 files / 3766 OK (new `monsterLibrary.test.ts`; `scaleMonster.test.ts`: Mage Apprentice 2→5 header
  `{@dc 15}, {@hit 8}` and lists equal, Dust Mephit 1/2→5 Death Burst `{@dc 12}`, library title/caching; `encounters.test.ts`
  v5→v6, library group copy, grouping/numbering). validate-data 195/195.
- e2e `e2e/dmMonsterLibrary.spec.ts` 9/9: a (save CR 3 Wolf as Shadow Wolf, badge, card title/origin, HP 27), b desktop
  + 390×844 (add from library, meta "CR 3 (scaled from 1/4) · 700 XP each", HP 27 (5d8 + 5), reload, stored schema 6), c
  desktop + 390×844 (delete used entry, dialog names Den, encounter still shows Shadow Wolf), d rename, e export → empty →
  import, f Mage Apprentice CR 5 "spell save DC 15, +8", g schema 5 loads unchanged (Wolf x2, 1400 XP).
- Full e2e: 900/905 passed in 10.5 min (background run); the 5 failures were the old non-exact `Save` button selectors in
  dmEncounters (2), dmFightEstimate, dmNpcCombat, dmNpcCr. After `exact: true` those 4 files rerun: 15/15 passed. Suite is
  far over 3 minutes here.

## Rozhodnutí v kódu
- "My monsters" checked shows only the library; unchecked shows the bestiary as before (counts unchanged).
- Group from the library always stores `cr` (even the own CR); the setup CR select stays editable for it.
- Adding the same library entry again raises that group's count; a bestiary monster never merges into a library group.
- Import duplicates: skip invalid entries, an id already present, or an identical recipe (name + base + CR); imported ids
  are kept so encounters still point at them. Export holds only valid entries.
- Rename/Delete/Export/Import only in the Bestiary tab; the prep picker offers only "+ Add".
- A library entry whose base monster left the bestiary shows "—" type, disabled "+ Add", card says it is not in the bestiary.
- Rename does not touch encounters (they keep the name they were added with); the rename dialog says so.
- Old e2e `getByRole('button', { name: 'Save' })` (dmEncounters, dmFightEstimate, dmNpcCombat, dmNpcCr) made `exact: true`:
  the new "Save to my monsters" button matched the substring.

## Needs the user's decision
- None.

## Subagents
- None used.

## Manual browser check for the user
Manual browser check for the user: none - the planning chat checks the looks from screenshots.
Changed screens: Bestiary (My monsters checkbox, library rows with Mine badge + Rename/Delete, Export/Import bar, card
origin line, rename/delete dialogs; desktop and phone), encounter prep (group card "Save to my monsters" button + dialog,
status line, picker library rows), encounter list summary and combat subtitles (given names), monster cards with
scaled traits and spellcasting headers.
