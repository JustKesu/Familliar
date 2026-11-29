# HUNT-BUGS — multi-agent bug hunt over one area

A single agent reading a big area fills its context, summarises, loses details
and stops early. This procedure splits the area into pieces, gives each piece a
fresh agent, and lets a second fresh agent try to disprove every finding.
It is the one case where CLAUDE.md allows a multi-agent workflow.

## Input (from the prompt)

- `area`: a short name (e.g. `dm`) and the folders / files it covers.
- `HEAD`: the commit the run must start from.
- Optionally a D-number range from docs/DECISIONS.md that covers the area.

If the prompt gives no area, STOP and say so in docs/REPORT.md. Never run over
the whole repository.

## Hard rules for every agent in the run

- Review only. The ONLY file anyone may create or modify is
  `docs/REPORT-BUGS-<area>.md`. No code changes, no scripts, no npm, no tests.
- Shell: git only (`git log`, `git show`). Read with Read / Grep / Glob.
- Never open anything in `data/`, `data-source/`, `homebrew/`, `public/data/`,
  `node_modules/`, `dist/`, `package-lock.json` (CLAUDE.md rule 1).
- Big files (see the list in the prompt or anything over ~60 KB): Grep for
  anchors and Read with offset/limit, never whole.
- A behaviour recorded as a decision (D-number in docs/DECISIONS.md) or in
  docs/SPEC.md is intended. A finding that contradicts one is not a bug; list it
  under "Conflicts with a decision" with the D-number.
- Tests are not code under review, but a finding that an existing test already
  covers (Grep the test files) is very likely wrong.

## The workflow

Create a workflow with these phases. Keep the budget below.

1. **Split (lead).** Glob the area. Group its source files (not tests) into at
   most 8 pieces of related files, each small enough for one agent to read.
   Write the piece list into the report header.
2. **Hunt (one fresh agent per piece).** Each reads only its piece (plus the
   few imports it must follow) and the D-numbers for the area, and looks for
   real defects: wrong D&D 2024 rule or number, wrong calculation, state not
   saved or lost on reload, crash or blank screen on a reachable input,
   migration or validation that drops or corrupts saved data, two code paths
   that disagree, a reachable edge case (0, empty, deleted item, max level,
   multiclass) handled wrong. Not style, naming, performance or missing
   features. At most 8 findings per piece. Each finding: file:line, a concrete
   scenario (what the user does or what is stored, what they get, what they
   should get), and why the code produces it.
3. **Disprove (one fresh agent per finding).** Its only job is to prove the
   finding wrong: trace the code path, look for a guard elsewhere, check the
   D-numbers and the tests. Verdict CONFIRMED (traced end to end),
   PLAUSIBLE (likely but a link could not be confirmed) or REJECTED, with one
   or two lines of reason.
4. **Report (lead).** Merge duplicates, rank CONFIRMED by severity
   (high = wrong numbers on the sheet or lost data; medium = wrong in a
   reachable but rarer case; low = cosmetic logic), write the report, commit.

Budget: at most 8 hunters and at most 40 disprovers. If more findings survive
step 2, keep the 40 with the most severe claims and list the rest as
"not verified".

## Report docs/REPORT-BUGS-<area>.md

In Czech, dense and technical (it is read by the planning chat):

- Header: HEAD, area, pieces, number of agents per phase, total token use if
  Claude Code shows it.
- CONFIRMED findings: severity, file:line, scenario, suggested fix in one line.
- PLAUSIBLE findings, same shape.
- Conflicts with a decision: finding, D-number, why it may still matter.
- Counts: rejected and not verified, one line.
- "Otázky pro uživatele": questions a non-programmer can answer (what it means
  at the table, options, recommendation).

## Commit

Stage only docs/REPORT-BUGS-<area>.md by path, then exactly:
`git commit -m "BUGS-<area>: multi-agent bug hunt report"` and
`git push origin HEAD:main`. Do not push to any other branch. No trailer lines.
If commit or push is refused, say so at the top of the report.
