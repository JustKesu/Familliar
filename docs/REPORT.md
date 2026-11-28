# REPORT — GEN-2: rule-based encounter generator (D442)

Setup: `git fetch` + `git merge --ff-only origin/main` → already up to date, HEAD 14fb4e1.

## Changed
- `src/encounters/generator.ts` (new, pure, injected `Random`): `monsterPool` (type via `monsterTypes`, environment
  incl. "any", needs a cr-statistics row + `monsterCombatant`), `sampleCandidate` per shape, `candidateKey`,
  `scoreEstimate` (|Δlength| + 2·|Δdanger|), `generateEncounter` (400 samples, best score, ties by reservoir, skips
  `shown` keys, error texts for no party / empty pool / nothing new), `proposalEncounter` (EncounterInput, groups via
  `newGroup` + `setGroupCount` → numbered members, oneInitiative for 2+).
- `fightEstimate.ts`: `partySide(rows, party, sheets)` extracted from `fightEstimate` (same behaviour), reused by the screen.
- `src/dm/EncounterGenerator.tsx` (new): Back + "Generate encounter"; Players/Level; Party sheets; "N sheets + M estimated";
  Length/Danger/Shape pills (aria-pressed); Type/Environment selects built from loaded monsters.json; disabled Vibe
  textarea; Generate. Proposal panel: "Proposal N", "Closest match found", GEN-1 line + details, "X XP · <label>",
  rows "Name × n · CR c", Encounter name (default "<Environment >Shape"), Use this / Try another.
- `EncounterSetup.tsx`: Party sheets block extracted into exported `PartySheetsField`; `storedCharacters`,
  `loadSheetCombatant`, `FightEstimateLine`, `partyFrom` exported. No behaviour change.
- Route `#/dm/generate` = `{view:'dm', tab:'encounters', generate:true}`; DmPage renders it; "Generate" button in
  EncounterList toolbar (toolbar now flex, gap 8). CSS `.encounter-generator__*`; columns flex-basis 360px, 100% < 760px.
- Docs: D442 (Czech) in DECISIONS.md; DATA.md GEN-2 survey (types, environments, "any" on 79); STATUS.md entry.

## Survey (scripts/gen2-type-env.js, untracked)
648 monsters, 95 without `environment`. Type shapes: string 446, `{type}` 200, `{type:{choose}}` 2. 14 lowercase types
(humanoid 111, beast 95 …). Environments lowercase: forest 148 … underwater 30, "any" 79, 18 "planar, …" values.

## Rozhodnutí v kódu
- Environment "any" matches every chosen environment; "any" is not offered in the select.
- Select labels capitalised ("Beast", "Planar, shadowfell"); stored filter values stay lowercase.
- Generate ignores the shown list (fresh search); only Try another skips shown combinations. Both record what they show.
- Generate/Try another are disabled until monsters, cr-statistics and every picked sheet's numbers are loaded, so the
  proposal's estimate equals the setup's after Use this.
- Mixed group: a random 3-step CR window holding the first monster; other kinds drawn from it (pairwise ≤ 2 steps).
- Boss + minions with no lower-CR monster in the pool = sample discarded; all discarded → "No combination of this shape
  can be built from these monsters."
- XP label = DMG difficulty from Players/Level only (sheets alone give "X XP" without a label), as in the encounter list.
- Encounter name: default tracks the form until the user edits it; empty → "Untitled encounter".
- Players in the saved encounter = sheet names only (typed player names are not on this screen).

## Verified
- typecheck clean; `npm test` 204 files / 3741 passed; validate-data 195/195; full e2e 887 passed in 3.1 min (slightly
  over 3 min).
- Unit `src/encounters/generator.test.ts` (seeded mulberry32): pool filter, shape limits, scoring, exact over other,
  closest when none exact, Try another skip, error messages, Use this encounter. Route test for `#/dm/generate`.
- E2E `e2e/dmGenerator.spec.ts`: Generate from Encounters (tab stays selected), Beast + Forest proposal with chosen labels
  or "Closest match found", Try another changes rows, Use this opens setup with group counts, party 4/2, Ana sheet and
  player, same estimate line, stored schema 4 + oneInitiative; 390x844 no horizontal scroll, buttons inside viewport.

## Notes
- Untracked `docs/REPORT-*.md` files existed before the task; left unstaged per the task's "stage by path" rule.

## Manual browser check for the user
None — the planning chat checks the looks from screenshots. Changed screens: Encounters list (Generate button), the new
Generate screen (#/dm/generate).
