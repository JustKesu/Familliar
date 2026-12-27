# Report: bug hunt in feats, epic boons, species and backgrounds (27. 12. 2026)

Read by hand against `data/`: 159 feat entries, all species and their spells, 37 backgrounds (printed by one-off scripts, not kept).

Fixed:
- D500, species spells: missing free casts (Aarakocra, Firbolg, Earth Genasi), Yuan-Ti Animal Friendship at will, ten MPMM records castable
  with a slot, a counter for Merge with Stone's Blade Ward.
- D501, feat rules: armor / weapon prerequisites also read lower feats and class or subclass features; Fighting Style prerequisite knows
  College of Swords; Keen Mind and Observant give Expertise in a held skill; Resilient and Potent Dragonmark restrict the ability.
- D502, missing choices (schema 83, tag-only step): Elemental Adept, Fighting Initiate, Metamagic Adept, Eldritch Adept, in the wizard, Manage
  Feats and generated NPCs; effects go through the same readers as class styles and item invocations.

No bug found: backgrounds, repeatable feats, score caps 20 and 30, Magic Initiate's different list, the fixed spells of feats.

Verified: typecheck, 4296 unit tests, validate-data, full e2e 1161 of 1161 (10.5 min with 2 workers in the cloud). New `e2e/featChoices.spec.ts` (Manage Feats at 1366 and 390 px,
Firbolg's free cast); the wizard's use of the four new selects and the Merge with Stone counter have only unit-level coverage.

Rozhodnutí v kódu: everything in D500 to D502. An invalid stored Resilient or Potent Dragonmark ability stays on the sheet; the wizard blocks
Next until it is changed, except on levels a level up cannot touch. A class picker still offers a Metamagic or invocation a feat already taught.
The swap those TCE feats allow on a later level is not enforced, Manage Feats lets the player change it any time.

For the user to decide: nothing new. Still waiting: Human (Resourceful) and Heroic Inspiration on every Long Rest (D167; recommended on).

Left alone: Eldritch Adept's Pact of the Tome has no spell picks (same gap as an item's), Elemental Adept's effect is text only.

Still open from other tasks (`git log -p docs/REPORT.md`): party sheets of different levels in the XP bar, stat blocks for companions and
summons, counters for uses that come back for a spell slot, Dueling's +2 (D76), use boxes on phones 16 or 26 px (MN-1).

Manual browser check for the user: none.
