# Report: magic items with Advantage on saving throws (27. 12. 2026)

Task: go through the items that give Advantage on saves, tell the ones that cover every roll from the ones that cover only something, and
feed them to `src/sheet/saveAdvantages.ts`.

Found:
- 28 items name it, plus Candle of Invocation ("D20 Test"). 20 are steady, 9 have to be used up, drunk, drawn, or are the target's save.
- None of the steady ones covers every roll: spells (4), spells and other magic (3), Poisoned (3), breath weapons of Dragons (10). So no item
  rolls two d20 by itself in a fight, they all go through "It applies: roll 2nd d20".
- Ten were already in the table since D482. The missing ten are the Dragon Scale Mails; their text is in `item-entries.json`.

Changed (D518):
- `itemTextEffects.ts`: a row for each Dragon Scale Mail.
- `itemProficiencyData.ts`: a save advantage of armour counts only while worn, of a shield only while held. Before, an attuned Spellguard
  Shield in the pack still showed its line.
- `itemTextEffects.test.ts`: a permanent guard. An item naming Advantage on a save must be in the table or in the list of exceptions.
- DATA.md, STATUS.md, DECISIONS.md D518. No saved data changed, schemas stay at 85 and 9.

Verified: typecheck, validate-data, unit tests (4500 passed), full e2e on 4 workers (1261 passed in 8.2 minutes). The sheet at 390 px and the
fight at 1366, 390 and 360 px are covered by the e2e scenarios `itemTextEffects` and `dmNpcSheetEffects`.

Rozhodnutí v kódu:
- All of D518 was chosen by Claude.
- Resistance of a Dragon Scale Mail still follows attunement only (D216), unlike its new save line.

Left as it is:
- Staffs and weapons "while holding" (Staff of the Magi, Ebonbane) follow attunement only, as their other bonuses do.
- Cuddly Strixhaven Mascot: once per Long Rest and declared before the roll, so the second d20 after a failure would break its rule.
- Items with automatic success on a save (Bedroll, Desert Clothing, Warm Fungal Clothing, Luba's Tarokka for divination spells) stay as text.
- A copy of an item made into a custom one does not carry "against spells"; that would need a new saved field.

Manual browser check for the user: none needed.
