# Report: items that give attackers Disadvantage, at Armour Class (27. 12. 2026)

Task: find the magic items that give attackers Disadvantage against their bearer and when it holds, name them at Armour Class, and keep the
DM's fight in step with the sheet (D517).

Data (`scripts/investigate-item-advantages.mjs disadvantage`, all 947 items): nine items name it, seven give it steadily: Cloak of
Displacement, four Rings of Elemental Command, Book of Exalted Deeds, Spellguard Shield. Written to DATA.md.

Changed (D526):
- `ItemRef.attackersDisadvantage` (`rolls`, `limit`), set in `itemTextEffects.ts`; `itemAttackersDisadvantageLines` in
  `itemProficiencyData.ts` (attuned only, a shield only while held, two rings give one line).
- Sheet: the lines stand in the Armour Class drawer (`ArmourClassNotes`). Fight: the same lines on the NPC row
  (`NpcStats.attackersDisadvantage`).
- `itemTextEffects.test.ts`: the Disadvantage guard now splits items in the table from the named exceptions.

No number, roll, CR estimate or saved data changed.

Verified: typecheck, validate-data, unit tests, full e2e. New scenarios: c5 in `e2e/itemTextEffects.spec.ts` (1280 and 390 px) and one
in `e2e/dmNpcSheetEffects.spec.ts` (1366, 390 and 360 px); screenshots looked at.
After merging the parallel D525 and D527: typecheck, validate-data, unit tests and the e2e files both changes touch.

Rozhodnutí v kódu:
- All of D526 was chosen by Claude. The AC card itself has no flag, only the drawer: most of the items hold against some attackers only.
- In a fight the line keeps its condition as text; it does not switch off by itself after damage or at Speed 0.

For the user to decide: nothing new. Still the Passive Perception +5 with steady Advantage from D521.

Found, not done: features and conditions that hamper attackers (Dodge, Blur and the like) are not named at Armour Class. Attacks of a Wild
Shape form carry neither the ring's note (D523) nor the spell reminder (D524, D525).

Manual browser check for the user: none needed.
