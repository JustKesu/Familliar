# REPORT — SCL-3: generator scales monsters and uses my monsters (D447)

Setup: fetch + ff-merge (already up to date, HEAD 850fa8e), `npm ci`, `e2e:install` — all OK.

## What changed
- `src/encounters/generator.ts`: `PoolEntry` gains `base` (bestiary entry the group refers to) and optional `library`;
  `monsterPool(..., { entries, source })` adds library entries whose base passes type/environment, at the recipe CR
  (`libraryMonster`). `CandidatePart.scaledFrom`. `generateEncounter({ scaling })`: D447 second pass only when best primary
  > 0 — 20 best (primary, secondary), s ∈ ±1..4, steps clamped to sorted `crStats`, all parts via `groupMonster` +
  `monsterCombatant` (no copied scaling/estimate logic), Boss + minions skips s with minion CR ≥ boss CR, shown keys
  skipped, choice by primary → secondary → |s|, used only if primary < unscaled best. `candidateKey`: `mine:<id>` for
  library, `@<cr>` for scaled parts. `proposalEncounter`: library part = `addLibraryMonster([], entry)` (name, libraryId,
  cr); scaled part sets `group.cr`.
- `src/dm/EncounterGenerator.tsx`: loads `loadScalingTables`, `useMonsterLibrary`, `monsterIndex`; ready waits for
  tables. Rows: `<name> [Mine badge] × n · CR 3 (scaled from 6)`.
- `src/index.css` (phone block): `.bestiary__row--mine` 3 columns `minmax(0,1fr) 40px minmax(0,80px)`, row actions
  `grid-column: 1 / -1; justify-content: flex-end`; `.bestiary__select` there gets `white-space: normal;
  overflow-wrap: anywhere` — without it the button's nowrap pushed the badge onto the CR cell even with the wider column
  (e2e d caught it). Desktop untouched.
- Docs: D447 added, STATUS SCL-3 entry, DATA.md SCL-3 survey line.

## Verified
- Survey (`scripts/investigate-scl3.mjs`, untracked, counts only): 264 single-monster-pool settings where no unscaled
  fit exists and a scaled one is exact; same 264 where a library entry at that CR is the exact unscaled pick. Used:
  Elemental + Hill (only Galeb Duhr, CR 6), 4 × level 3, Solo boss, Medium / Someone might drop → CR 3, HP 85.
- Generator randomness was not an issue: a one-monster pool with Solo boss makes the proposal deterministic, so c is
  an e2e, not a unit test.
- e2e `e2e/dmGeneratorScale.spec.ts`: a+b desktop and 390×844 (proposal "Galeb Duhr × 1 · CR 3 (scaled from 6)", exact;
  Use this → CR select 3, meta "CR 3 (scaled from 6)", stat block HP 85, stored `cr: '3'`); c (library "Hill Boulder"
  proposed with Mine badge; stored name, libraryId, cr); d phone (badge box intersects no direct cell, all row elements
  within 390, no page h-scroll, long name wraps).
- Unit `generator.test.ts` +4 (scales when no exact fit, keeps exact unscaled, Boss + minions order, library pool/filters/
  group/key).
- typecheck OK; test 206 files / 3770 passed; validate-data 195/195; e2e 909 passed in 9.8 min (over the 3-minute mark).

## Rozhodnutí v kódu
- Proposal row keeps the count: "Wolf × 2 · CR 3 (scaled from 1/4)" (prompt example omitted "× n"; existing format kept).
- `scaledFrom` = CR of the part before the D447 shift (for a library entry: its recipe CR, not the base CR).
- Scaled pick is deterministic (best of the scored list), no random choice among ties.
- A part whose clamped step equals its own step stays unscaled within a shifted candidate.
- Library-only part without a shift stores `cr` = recipe CR via `addLibraryMonster`, same as adding from the library.
- Library entries whose base is missing from the bestiary are left out of the pool silently.

## Needs the user's decision
- None.

## Manual browser check for the user
None - the planning chat checks the looks from screenshots. Changed screens: Generate encounter proposal (scaled rows,
Mine badge in rows); Bestiary → My monsters on phone (Rename/Delete on their own line, name wraps).
