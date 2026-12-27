# Report: uses bought back with a spell slot (27. 12. 2026)

The queue named 7 features without a counter. D503 had given five of them a box the same night; missing were Manifest Mind, Reanimated Companion
(its report said it had a box, but RHW leaves that Long Rest untagged) and the buying back itself, for every feature that has it.

Changed (D507, no schema change):
- `src/calculation/slotRefresh.ts`: hand table `SLOT_REFRESHES`, 25 rows with the sentence each held text must contain, and `slotOffers`, which
  picks the lowest slot left. `SlotRegain` in CharacterSheet.tsx draws the buttons on the row that holds the uses, in Actions and Features & Traits.
- Manifest Mind is a two-limit feature (D405): conjuring once, casting from its space Proficiency Bonus times, both back on a Long Rest.
- Reanimated Companion has a box.
- `slotRefresh.test.ts` fails when the data gains a feature with such a sentence, a sentence changes, or a row has no counter.

Verified: typecheck, 4393 unit tests, validate-data, full e2e 1183 of 1183 (8 min in the cloud). New `e2e/slotRegain.spec.ts` (9 scenarios at
1366, 390 and 360 px). Screenshots at 1366 and 390 px looked at.

Rozhodnutí v kódu: the button appears only once a use is spent; it takes the lowest slot the text accepts, a higher one is ticked by hand;
"level 5 spell slot" is read as exactly level 5; the unit test for counters reads only the rows' own features to stay fast.

Not done, same idea with another pool: features bought back with Sorcery Points, Bardic Inspiration (Beguiling Magic) or other uses still need
two clicks. They were not surveyed. Font of Magic's slot to Sorcery Points stays manual too.

For the user to decide: nothing new. Still waiting: proposals from the game evening (fight toolbar, potions, Cast in Actions on a phone); Wish as
a Mystic Arcanum option for the Genie; Human (Resourceful) and Heroic Inspiration on every Long Rest (D167).

Still open from other tasks: party sheets of different levels in the XP bar, stat blocks for companions and summons, Dueling's +2 (D76), use boxes
on phones 16 or 26 px (MN-1).

Manual browser check for the user: none needed.
