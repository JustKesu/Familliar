# Report: BUGS-dm2, second DM bug hunt and fixes (26. 12. 2026)

Findings, conflicts and questions: `docs/REPORT-BUGS-dm2.md`. Done by one agent instead of the multi-agent workflow to save
the account's budget, so no independent disprovers ran.

Fixed:
- `aiNotes.ts`: the newest notes call per encounter wins; `cancelAiNotes` when monsters are replaced without a key
- `scaleMonster.ts`: attack names match without a form note in parentheses, so a changed attack count splits the damage
- `EncounterGenerator.tsx`: a failed data file shows an error instead of loading forever; party sheets that give no
  numbers are named next to the proposal (text shared through `leftOutSheetsNote` in `fightEstimate.ts`)

Tests: one unit test in `scaleMonster.test.ts`; e2e scenarios "BUGS-dm2" in `dmBackToGenerator.spec.ts` and
`dmGenerator.spec.ts` (the party sheet note at 390 px).

Verified: typecheck, validate-data, unit 3900, full e2e 990, all passed.
Merged after that with the tablet sheet fix (its report is `git show 60bf104:docs/REPORT.md`); then typecheck, the DM and tablet e2e files again.

Rozhodnutí v kódu:
- The note about a left out sheet has the same wording as in the encounter setup

For the user to decide (not changed, they touch D445, D434, D452):
- Damage of CR 0 monsters scaled up (Commoner at CR 1 averages 57; half of CR 0 monsters stay at 1)
- HP of a monster whose CR changes during a fight
- Player names left after Replace in the generator

Manual browser check for the user: none.
