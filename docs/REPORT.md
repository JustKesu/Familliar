# Report: do all data texts render whole and readable (27. 12. 2026)

Every `entries` tree in data/ (homebrew included, it is extracted there) was rendered by a temporary script and checked for raw tags,
undefined, empty output, ignored keys, lost words, ragged tables and glued sentences. Whole spell details (512), monster cards (648) and beast stat
blocks were rendered the same way. Extracted records were compared with data-source: no text field lost, no `_copy` left without text.

Fixed:
- All 54 tables in item descriptions fell apart into one column: `resolveItemEntryRefs` flattened every nested array, so each cell became a row.
- Raw tags on screen: casting time of the 8 Smites, action names of Swarm of Ravens, Ape and Giant Spider, senses of the Imp (stat block and
  Extras), attunement note of Dwarven Thrower, `{{spellcasting_mod}}` in the scaling of Green-Flame Blade.
- "Hit or Miss:The spear" had no space (14 monsters).
- Several paragraphs of one list item ran together without a space (Blackrazor, Belt of Dwarvenkind, Eye and Hand of Vecna, Hexblood).
- Rune Carver now says "(7th Level or Higher)" at Hill Rune and Storm Rune.
- "At Will:." in one stat block (Saidra d'Honaire).

Verified: typecheck, unit tests (4429 of 4430 passed, the one that pinned the missing space was corrected and only its files run again), validate-data, full e2e 1208 of 1208.
In the browser: all 54 item tables open at 1366, 390 and 360 px, no word broken and no sideways page overflow; one table (Teeth of
Dahlver-Nar, 360 px) scrolls 9 px inside its own box. Tables in spells and features were checked by script only.
New tests: `e2e/itemTables.spec.ts`, a table guard in `dataCoverage.test.tsx`, cases in the tests of Markup, spellFormatting, BeastStatBlock, itemEntryResolver.
DATA.md: which strings outside `entries` carry tags.

Rozhodnutí v kódu:
- The bold name of a list item gets a full stop when the data leaves it out ("Foul Water. Water sources"), as monster actions already have.
- Typos of the source ("staff ,", "An an action") stay.

For the user to decide: nothing new. Open from earlier tasks: game evening proposals (fight toolbar, potions, Cast in Actions), Wish as a Mystic
Arcanum option for the Genie (D407), Human (Resourceful) and Heroic Inspiration on every Long Rest (D167).

Manual browser check for the user: none.
