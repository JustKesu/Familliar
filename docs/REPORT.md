# Report: picked damage types for resistances (26. 12. 2026)

Five features let the player pick the damage type they resist and nothing stored it. The pick is now in the Defenses drawer:
Elemental Affinity, Fiendish Resilience, Aura of Elemental Shielding, Dread Allegiance, and Elemental Epitome (not in the task,
same rule). Stored as `play.damageTypeChoices`, schema 79; the 78 to 79 step only tags. Recorded as D473, chosen without Daniel.

- Table and helpers `src/damageResponses/damageTypeChoices.ts`, guarded by a test against the data
- Changing subclass or removing the level drops the pick (store and `levelRemoval`)
- Elemental Affinity: "+N to one Fire damage roll" note on matching spells, Actions and Spells
- Dread Allegiance: the god's cantrip is granted; the sheet never offered it before
- NPC and one-sentence characters pick it in `buildNpc`; a generated Circle of the Land druid now also gets a land (it had
  none, so no Circle Spells)

Verified: typecheck, unit tests, validate-data, full e2e; after merging D472 all but the full e2e again, plus the touched specs. New e2e `damageTypeChoice` (1280 and 390 px).

Rozhodnutí v kódu:
- the bonus is a note, not added to the dice: the rule covers one roll, not every ray
- the card says "Choose a type: ..." until picked; no rest check, only a line saying when the rules allow a change
- Aura of Malevolence (Scion 13) follows the god's type but stays text only

Left out: Boon of Energy Resistance (two picks, changed on a Long Rest) still shows "the choice is not recorded".
Multiclass: the "Already prepared by" notice in Manage Spells does not know about the Dread Allegiance cantrip.

Manual browser check for the user: nothing.
