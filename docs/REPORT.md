# Report: phone layout hunt (26. 12. 2026, MN-1)

Six generated level 20 characters (Wizard, Warlock, Fighter, Druid, Paladin, Sorcerer), all sheet tabs, the buttons and drawers on them, Edit, four level ups
(up to the first step that needs a choice no script made), home, Create with AI, NPCs, bestiary, generator, setup and a running fight, with long names.
Measured at 360x640 and 390 px: page width, clipped or overlapping content, covered buttons, windows that do not close.

Fixed, all in the phone media queries of `src/index.css` unless noted:
- Background step (up to 452 px wide at 360) and the wizard's Savant spell lists (429 px) made the page scroll sideways: labels wrap and selects are capped
  in the wizard and in drawers
- TEMP was cut off beside three-digit hit points
- Extras: "Uses your HP" ran into Transform
- Inventory: narrow Name column broke words in half
- Manage Spells: the slot summary overflowed; two buttons beside a copied spell squeezed its name to one letter per line
- Ability scores: the select arrow covered the second digit
- Bestiary header row was wider than the list (`box-sizing`, also desktop)
- Small tap targets: card menu, roll result close, fight checkboxes (now 24 px)

No window was found that cannot be closed or scrolled, and no button that something permanently covers.

Rozhodnutí v kódu:
- The selects in the phone ability table have no arrow; there is no room for it
- 360 px is the narrowest width checked, 320 is not
- No D entry: nothing here changes an earlier decision

Verified: typecheck, unit tests, validate-data, full e2e after merging main (D493); new `mobileNarrow` at 360 px.

For the user to decide: use boxes on phones are 16 px, proposed 26 px. The question is on a card in the thread, with a picture in the project files.

Manual browser check for the user: the bigger checkboxes in a fight on a real phone.
