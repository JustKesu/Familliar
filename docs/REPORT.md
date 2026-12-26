# Report: whole level up on a phone (26. 12. 2026, MN-1 continued)

A script made characters of all 13 classes and levelled them at 360x640 through every step to Save: levels 3 to 5, 6, 8, 10 to 12 and 17 to 20,
with subclass picks, feats and epic boons, spells, spellbook, Metamagic, invocations, masteries and Expertise, and a new class for five of them
(Fighter + Wizard, Rogue + Cleric, Ranger + Druid, Bard + Warlock, Cleric + Sorcerer). Every step was measured before and after the picks for page width,
clipped or overlapping content, covered buttons and tap targets.

Fixed: the "1d8" column of a rule table inside a feat card broke to one letter per line (`.mk-table` in `src/index.css`, every width).
Nothing else: no step scrolls sideways, every step could be finished and saved, the class window scrolls and closes.

Rozhodnutí v kódu:
- The generated picks were one path for each class, not every subclass and feat

Verified: typecheck, unit tests, validate-data, full e2e after merging main (D494); `mobileNarrow` g levels a Fighter to 4 with a feat at 360 px.

For the user to decide: still the size of use boxes on phones (16 px, proposed 26 px), on a card in the thread.

Manual browser check for the user: the bigger checkboxes in a fight on a real phone.
