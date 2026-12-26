# Report: Boon of Energy Resistance stores its two types (26. 12. 2026)

The feat's two damage types are picked in the Defenses drawer, next to the D473 selects, and reach the Defenses card. Before, the
drawer only said the choice was not recorded. Stored as `play.energyResistances`, schema 80; the 79 to 80 step only tags.
Recorded as D474, chosen without Daniel.

- Works for the feat from any origin (level 19, added by hand, custom item)
- NPC and one-sentence characters pick two types in `buildNpc`, not the one their subclass already resists
- List and count are guarded by a test against `feats.json`

Verified: typecheck, unit tests, validate-data, full e2e. `damageTypeChoice` e2e extended (1280 and 390 px).

Rozhodnutí v kódu:
- the picks stay stored when the feat is lost (an unattuned item would otherwise wipe them); they show only with the feat
- Energy Redirection (the feat's reaction) stays text only

Known limit from D473: the "Already prepared by" notice in Manage Spells does not know the Dread Allegiance cantrip.

Manual browser check for the user: nothing.
