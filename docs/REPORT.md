# Report: how fast the app answers during play (27. 12. 2026)

Measured in Chromium at 390 px with the processor slowed 4x, production build, 12 stored characters, from the tap to the next picture (ms).
Wizard 20 (45 book spells, 20 items) / Cleric 20, before and after:

| Action | Before | After |
|---|---|---|
| HP damage | 776 / 840 | 96 / 120 |
| Pick a spell in Manage Spells | 1120 / 920 | 288 / 232 |
| Add an item | 1272 / 1432 | 312 / 264 |
| Change an item's quantity | 1168 / 1496 | 288 / 264 |
| Open Manage Spells | 400 / 272 | 208 / 192 |
| Open Manage Inventory | 232 / 280 | 216 / 304 (unchanged, noise) |

Tabs of the sheet took 100-190 ms and take 70-150. Already quick, left alone: typing in any search (30-90), wizard steps (30-90, into Spells up to
330 on the first visit), fight with 28 creatures (Next turn 32, Damage 48, Begin 160), Bestiary search and scrolling (one frame over 50 ms).

Cause: each write gave the sheet a new `character`, 13 effects reloaded from cached data, and each result redrew the whole sheet on its own.

Changed (D514):
- `src/sheet/useSheetLoads.ts`: `useSheetLoads` writes the results of loads started together in one go; `useCharacterBuild` keeps the same object
  while only play fields change, so HP, slots, conditions and notes start no load at all. `CharacterSheet.tsx` effects use both.
- `loadItemRefs`, `buildInventoryResolver` and `findSpellDetail` keep their index per data array instead of rebuilding it on every call.
- `ManageSpellsPanel`: the first 25 offered spells are drawn first, the rest right after; the list follows the search field with low priority.
- `ManageInventoryPanel`: the item filter runs only when the search or filters change.

Verified: typecheck, validate-data, unit tests (4467 passed), full e2e in two halves (621 + 620 passed).
New test `useSheetLoads.test.tsx` (5): one redraw per batch, a slow load holds nobody back, a replaced character's results are dropped, and no
load reads a field that `useCharacterBuild` leaves out (fails when such a field is added to the list).

Rozhodnutí v kódu: a load that failed for the network is tried again after a change of the character or a reopened sheet, no longer after every
HP change. No new e2e scenario, nothing the user does or sees changed; the existing ones cover the panels.

Not verified: a real phone; a character stored with many large portraits.

Manual browser check for the user: none needed.
