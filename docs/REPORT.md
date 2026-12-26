# Report: conditions with a number of rounds (26. 12. 2026)

Daniel's two card answers, recorded as D482 and removed from QUESTIONS.md. "Boss for two sessions" stays as it is, no code.

- `Combat.conditionRounds` (optional, member or NPC id, then condition; no schema change), checked in `isCombat`.
- `setConditionRounds`, `tickConditions` in `combat.ts`. The countdown runs only from the Next turn button, not from
  `nextTurn`, which removing a creature also calls.
- `EncounterRun.tsx`: optional "Rounds" field next to "+ Condition" (toolbar and mobile bottom bar), shared `ConditionChip`
  for monsters and NPCs, "time's up" highlight at 0. The DM removes the condition.
- An NPC's condition lives on its sheet, its count in the fight; a condition removed on the sheet and added again starts clean.

Verified: typecheck, unit tests, validate-data, full e2e. New e2e `dmConditionRounds` (monster, NPC, reload, 390 px).
Look checked on screenshots at 1280 and 390 px in the dark theme.

Fixed on the way: a race between two hash changes in `dmFightEstimate.spec.ts` (D476), the one failure of the full run.

Rozhodnutí v kódu:
- the Rounds field empties after a condition is added, so the next one does not inherit the number;
- a new number on a condition the creature already has restarts the countdown; no number leaves the old one;
- the mobile bottom bar has slightly smaller text in the condition menu so that the new field fits.

QUESTIONS.md still lists Nature's Ward, which was built in D471; the line can go.

For the user to decide: nothing.

Manual browser check for the user: nothing.
