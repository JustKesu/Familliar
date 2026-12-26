# Report: bug hunt in the evening features (26. 12. 2026)

Read: everything pushed to main on 26. 12. from about 17:30 UTC (D477 to D485): portrait library and monster pictures, condition
rounds, 22 standing effects, Roving, magic item texts, death saves, the level of an AI character. Fixes are D489.

Fixed:
- Death save of a Monk 14+ left out the Proficiency Bonus (`deathSaveProficiency` in `savingThrows.ts`).
- Champion 18+: 18 or 19 on a death save counted as a plain success (`deathSaveRegainsFrom`, `regainsFrom` in `deathSaves.ts`).
- Durable's Advantage on death saves was missing under Saving Throws.
- `tickConditions` paused for a creature at 0 HP, because Next turn skips it; its rounds now pass too.
- `dropStaleRounds`: a count left behind by a condition removed on the NPC's sheet came back when the condition was added there again.
  Dropped on Next turn. Removed and added on the sheet between two Next turn clicks, it still inherits the old count.

Checked by reading the code, no bug found: species to picture group for every species name, pictures of renamed and rescaled monsters,
level rules in create / Change it / Undo, item texts against armour, shield and unarmed options, NPC stats using the same calculation.

Verified: typecheck, unit tests, validate-data, full e2e. Extended e2e: `itemTextEffects` (e), `dmConditionRounds` (0 HP).

Rozhodnutí v kódu: removed the Nature's Ward line from QUESTIONS.md, it was built in D471.

For the user to decide: should the death save button roll with Advantage by itself when the character always has it (D117 says no)?
Gap left as is: Copy item drops what a custom item has no field for (base AC, unarmed bonus, movement equal to Speed).
Phantom 9 (Tokens of the Departed) also gives Advantage on death saves while holding a trinket; it is not listed under Saving Throws.

Manual browser check for the user: nothing.
