# Report: search, filters and sorting checked against the data (27. 12. 2026)

Every search box and filter was read in the code and the filter functions were run over the real data by a temporary script: class spell lists
(9 classes, all equal to `availableTo`), item type pills, rarity and Magical, CR, type, environment, book, feat categories, subclasses, species.
CR (fractions included), type, book, spell lists and sorting had no mistake.

Fixed:
- A phone types ’ instead of ', so "Hunter’s Mark" found nothing in any search. One shared `src/text/searchText.ts` now ignores apostrophes,
  hyphens, diacritics, case, repeated spaces, and reads × as x. Used by Manage Spells / Feats / Extras / Inventory, the Inventory and Spells
  tabs, the Bestiary, the portrait library and every `SearchableOptionList` (wizard, level up). Diacritics worked only in the last one before.
- Bestiary environment left out the 79 monsters whose environment is "any" (Bandit, Archmage). Forest gives 227 instead of 148. The encounter
  generator already did this; both now use `livesIn`. The separate "Any" option next to "All" is gone.
- Prosthetic Limb is in two books and Add Items showed two identical rows; a name shared by two books now carries the book.
- Spells tab: a search without a result says "No spells match."; a level pill whose level left the sheet falls back to All.

Verified: typecheck, validate-data, unit tests (4444 passed; one pinned the old Spells tab message, was corrected and only its group run again),
full e2e 1215 of 1215 in two halves. Manage Inventory and Bestiary looked at in screenshots at 1366 and 360 px.
Not covered by a test of its own: the level pill falling back to All.
New tests: `searchText.test.ts`, `bestiaryFilter.test.ts` (real data), `e2e/searchFilters.spec.ts` (1366 and 390 px).

Rozhodnutí v kódu:
- Bestiary environment follows the rule the generator had; DECISIONS.md (D432) does not say how "any" behaves.
- The AI name matching in `aiFill.ts` keeps its own rules.

For the user to decide: should a search take words in any order? "healing potion" finds nothing today, the item is "Potion of Healing"
(D432 says "contains"; only the portrait library matches words). Recommended: yes. Open from earlier tasks: game evening proposals (fight
toolbar, potions, Cast in Actions), Wish as a Mystic Arcanum option for the Genie (D407), Human (Resourceful) and Heroic Inspiration on
every Long Rest (D167).

Manual browser check for the user: none.
