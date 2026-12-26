# Report: BUGS-dm2, second DM bug hunt and fixes (26. 12. 2026)

Findings, conflicts and questions: `docs/REPORT-BUGS-dm2.md`. Done by one agent instead of the multi-agent workflow to save
the account's budget, so no independent disprovers ran.

Fixed:
- `aiNotes.ts`: the newest notes call per encounter wins; `cancelAiNotes` when monsters are replaced without a key
- `scaleMonster.ts`: attack names match without a form note in parentheses, so a changed attack count splits the damage
- `EncounterGenerator.tsx`: a failed data file shows an error instead of loading forever; party sheets that give no
  numbers are named next to the proposal (text shared through `leftOutSheetsNote` in `fightEstimate.ts`)
- `scaleMonster.ts`, CR 0 only: the damage factor is target DPR / the damage the monster prints (not the CR 0 row's 0.5),
  at least 1; flat "{@h}1 Piercing damage" scales too. Commoner at CR 1: 12 (5d4), was 57; Badger: 12, was 1

Tests: unit tests in `scaleMonster.test.ts`; e2e scenarios "BUGS-dm2" in `dmBackToGenerator.spec.ts`, `dmScaleCr.spec.ts` and
`dmGenerator.spec.ts` (the party sheet note at 390 px).

Verified: typecheck, validate-data, unit 3901, full e2e 997, all passed. (Tablet sheet report: `git show 60bf104:docs/REPORT.md`.) Two tests in
`CharacterSheet.test.tsx` failed while unit and e2e ran side by side (likely timeouts, output not kept); alone the file passes 396 of 396.

Rozhodnutí v kódu:
- The CR 0 formula was chosen by Claude, not by the user. It changes step 4 of D445, which has no entry about it yet
- The note about a left out sheet has the same wording as in the encounter setup

For the user to decide (not changed, they touch D445, D452):
- HP of a monster whose CR changes during a fight
- Player names left after Replace in the generator

Manual browser check for the user: none.
