# REPORT — F-GEN: closest fit in the generator, mobile scroll, look fixes (D443)

Setup: `git fetch` + `git merge --ff-only origin/main` → already up to date, HEAD ad3e253.

## Changed
- A. `generator.ts`: new exported `secondaryScore(estimate, length, danger)` = |rounds − center|/2 + |r − center|
  (centers per the task; r = enemyDamage / weakestHp, or / partyHp for Party could die). `generateEncounter` now
  collects all unique unshown candidates (Map by key), keeps those with the lowest `scoreEstimate`, sorts them by
  `secondaryScore`, picks at random among the first 5. `fightEstimate.ts`: `FightEstimate` gained `partyHp`, `weakestHp`
  (already computed there; no output text changed).
- B. `EncounterGenerator.tsx`: effect on `result` → when `matchMedia(MOBILE_QUERY)` (the existing D428 760 px query from
  `useMobileLayout.ts`) matches, `scrollIntoView({block:'start'})` on the Proposal section; `behavior` smooth unless
  `prefers-reduced-motion: reduce`.
- C. `index.css`: `.encounter-generator__vibe textarea:disabled` → dashed border, `color: var(--text-mute)`,
  `background: var(--surface-2)`, `cursor: not-allowed` — same variables as the existing `button:disabled` rule.
- D. `PartySheetsField` prop `allPickedText` (default "Every character is in this encounter."); the generator passes
  "Every character is picked.".
- Docs: D443 (Czech) in DECISIONS.md; STATUS.md F-GEN entry.

## Rozhodnutí v kódu
- "5 lowest (primary, secondary)" read as: only candidates with the best primary score, then the 5 with the lowest
  secondary. A literal lexicographic top 5 would let a non-matching candidate beat an exact match when fewer than 5
  exact ones exist; the task says the secondary is used only among equal primaries.
- Scroll uses `MOBILE_QUERY` (≤ 760 px, inclusive), the same breakpoint as the one-column CSS, not a strict `< 760`.
- Scroll also fires when the result is an error message (the message is in the Proposal region too).

## Verified
- typecheck clean; `npm test` 204 files / 3745 passed; validate-data 195/195; full e2e 887 passed in 2.8 min.
- Unit `generator.test.ts`: `secondaryScore` at each center (0.25 for a 0.5-round offset), ordering near fit < 9 < 17
  rounds; Long + Party could die for 4 × level-2 estimated members, pool of 7–17-round CR 3 solos → exact and ≤ 8
  rounds for seeds 1–20; 5 identical fits → more than one pick over 20 seeds. Existing generator tests unchanged in
  expectation (scoreEstimate literal got the two new fields).
- E2E `dmGenerator.spec.ts`: "Every character is picked." after adding Ana (the only sheet); Vibe disabled (existing
  assertion); at 390x844 the "Proposal 1" heading is in the viewport after Generate and "Proposal 2" after Try another.

## Notes
- Untracked `docs/REPORT-*.md`, scripts and other root files existed before the task; left unstaged.

## Manual browser check for the user
None — the planning chat checks the looks from screenshots. Changed screen: Generate screen (#/dm/generate).
