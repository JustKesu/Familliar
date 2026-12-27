# Report: places earlier checks left untried (27. 12. 2026)

Tried in a browser: a new character of each of the 13 classes from the first step to the save (levels 1, 5, 9, 20; widths 1366, 1024, 768); manual
portrait upload at 1366 and 390 px; level up of an NPC started from a fight; CR changes of two groups in a running fight (17 to 20 to 5 to 17,
1/4 to 3 to 1 to 1/4) at 1366 and 390 px; tables in the texts of 13 spells and of 12 class and subclass builds at 1366, 768 and 390 px.

Fixed:
- D513: level up and Edit opened from a fight end back in the fight (`?fight=<id>` in the route, `leaveWizard` in `CharacterManager.tsx`). They ended
  on the NPC's own sheet; on a phone that has no DM button.
- Sheet at 761-1100 px: the text of an open spell was as wide as the scrolled table and had to be read by scrolling sideways. It now keeps the
  panel's width (`.sheet__spell-row-text`, container query).
- Wizard: the name field showed about twenty letters; "Ability" and "Spellcasting ability" touched their selects; on a tablet the heading
  could stay under a step bar of three or four lines.

No fault found:
- Portrait: rotated 12 and 48 MP photos, WebP, SVG, a 4000 x 40 strip, a 2 x 2 image, HEIC, PDF, an empty file, 21 MB. Refused files keep the
  previous portrait. Full storage on Create character: message, nothing lost, the second try saves.
- CR change: damage taken, conditions, rounds, used abilities and the turn stay (D464). Lowering the CR can drop a wounded creature to 0 HP
  and raising it again leaves it there, as D464 says.
- Tables: no raw tags, empty cells or words broken inside. The Genie spell table (6 columns) scrolls in its own frame on a phone and a tablet.

Verified: typecheck, validate-data, unit tests (4462 passed), full e2e (1241 passed).
New tests: `dmNpcCombat` D513 (2), `tabletSheet` (2), `route.test.ts` (1). The four e2e tests fail on the old build.

Rozhodnutí v kódu: after the level up the fight itself opens, not the NPC's sheet over it.

Not verified: a real phone or tablet, HEIC in Safari (which can read it), a level up of a multiclass NPC from a fight.

For the user to decide: nothing new.

Manual browser check for the user: nothing.
