# Report: bug hunt in NPCs (27. 12. 2026)

116 generated NPCs, one per subclass at levels 3-20, compared between the fight and their sheet in the built app: AC, max HP, six saves and
initiative were identical for all. Clicked at 1366 px and 390 px: rename, duplicate, export, import, delete, encounter setup, initiative,
damage, conditions, the sheet opened from a fight, deleting an NPC that is in a running fight. At 1366 px also Level up from a fight up to
the opened wizard and cancelling New NPC. No page or console error.

Fixed (D512):
- Evasion (Monk 7, Rogue 7) was ignored for NPCs, monsters had it. `NpcStats.evasion`, `npcEvades` in `EncounterRun.tsx`.
- NPCs with Advantage on Initiative rolled one d20. `NpcStats.initiativeAdvantage`, also for an NPC that joins mid-fight.
- Temporary HP were not shown in the NPC row, so absorbed damage looked like a dead button.
- End encounter claimed that all HP and conditions are cleared; NPCs keep theirs (D438), the dialog now says so.
- A deleted NPC was reported as "without CR", and its Remove button was dimmed like a disabled one.
- Character cards are at least 240 px wide (was 210): with six in a row a 12-letter name broke inside the word. Applies to the home list too.

Verified: typecheck, validate-data, unit tests (4461 passed), full e2e in three parts (1232 passed).
New tests: `npcCombat.test.ts` (D512), `dmNpcCombat.spec.ts` (D512 at 1366 and 390 px, deleted note).

Not verified: a manual portrait upload (the test image was rejected by the seed), saving a level up started from a fight.

Seen and left alone: two copies made with the default name are both "X copy" (D437 prescribes the name); after Edit or Level up from a fight
the DM returns with the browser's Back or Resume; Exhaustion has no level in a fight (D438); save advantages stay on the manual ADV (D470).

For the user to decide (card posted): on a phone no row in a fight shows AC, neither monsters nor NPCs. Recommended: show it under the HP.

Manual browser check for the user: nothing.
