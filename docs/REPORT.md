# Report: DM leftovers (26. 12. 2026, D470)

Checked SCL-PLAN, AI-GEN-PLAN, QUESTIONS and DECISIONS against the code. Built what needed no decision:

- `src/encounters/combat.ts`: `resistLegendary`, `rollSecondDie`; `SaveResult.secondDie` (optional, only on a failed save of a
  creature with Magic Resistance rolled without ADV; no schema change)
- `trackedUses.ts`: `legendaryResistance`, `hasMagicResistance`; `npcStats.ts`: `NpcStats.slots`, `slotLine`
- `EncounterRun.tsx`: `FailedSaveOptions` in the row, slot line in the NPC row
- Mobile: the short save bonuses wrap instead of running under the save result

Verified: typecheck, validate-data, unit tests, full e2e; after merging the sheet bug fixes (D469) typecheck,
unit tests and the DM e2e files again. New `saveHelp.test.ts` and e2e `dmSaveHelp` (1366 and 390 px).
Both widths looked at in screenshots.

Rozhodnutí v kódu:
- Both buttons only appear on a failed save; the app never spends Legendary Resistance on its own
- Magic Resistance is offered, not applied, because the app cannot tell a spell from another save
- NPC slots are read-only in the row. Other NPC pools are left out: their maxima are assembled only in CharacterSheet,
  and copying that logic is what NPC-2 ruled out

For the user to decide (cards are in the project):
- Conditions with a round count: remove at zero, remind, or leave as is
- SCL-4: recommend an NPC level, or rescale its numbers in the fight
- "Boss for two sessions" in the AI generator: two linked fights, or one boss with two phases

Manual browser check for the user: nothing.
