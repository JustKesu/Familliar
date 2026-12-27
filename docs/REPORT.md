# Report: an NPC in the DM's fight has the save advantages, immunities and death saves of its sheet (27. 12. 2026)

Task: find where the fight and the sheet disagree for characters and NPCs with a class, fix the clear cases.

Changed (D517):
- New `src/sheet/saveAdvantages.ts` + `saveAdvantageTypes.ts`: the lines under Saving Throws, the Concentration reminder and the condition
  immunities are put together once; `CharacterSheet` and `loadNpcStats` both call it. The class and species tables say which abilities a line
  covers and whether it always applies.
- Fight, "Roll saves": a certain advantage rolls two d20 (`npcSaveMode`, `rollSaves` got `advantageOf`), a conditional one offers the second
  d20 after a failure (`NpcSaveOptions`), Restrained cancels Danger Sense.
- Fight: Life Essence and Armored Focus in the Concentration reminder, "immune" on condition chips, death saves / Stable / Dead in the row.
- Sheet: the Concentration reminder no longer lists Durable's Advantage on Death Saving Throws.

Compared by reading the code and already the same: AC, save bonuses, initiative, max HP, slots, Evasion (same calculation calls).
No saved data changed, schemas stay at 85 and 9.

Verified: typecheck, validate-data, unit tests (4488 passed), full e2e on 4 workers (1260 passed in 8.7 minutes, none flaky; TESTING.md now
recommends it). New `e2e/dmNpcSheetEffects.spec.ts` at 1366, 390 and 360 px, looked at on screenshots at 1366 and 360 px.

Rozhodnutí v kódu:
- All of D517 was chosen by Claude. It follows D470, D489 and D512; D482 (c) "an advantage is only written" now holds for the sheet only.
- Conditional lines are offered on every ability the text does not limit, so a failed Dexterity save of an elf also offers Fey Ancestry.

Left as it is:
- Resistances of an NPC are only on its sheet (≡ in the row). Damage in a fight has no type, for monsters either.
- `docs/QUESTIONS.md` still asks about the 9 to 10 minute e2e. 4 workers save about a minute, the question stays with the user.
- Players in a fight are a name and an initiative number (D434), so there is nothing to compare.

Manual browser check for the user: none needed.
