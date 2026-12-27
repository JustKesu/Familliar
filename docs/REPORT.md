# Report: item Advantage on skills and Initiative, item Disadvantage (27. 12. 2026)

Task: go through the items that give Advantage on skill checks or Initiative and those that give Disadvantage on rolls, add what
`src/inventory/itemTextEffects.ts` lacks, and add a guard test like the one for saves (D518).

Data (`scripts/investigate-item-advantages.mjs`, all 947 items): nothing was missing for Initiative. Nine steady items were missing for
skills. No item puts a steady Disadvantage on its bearer's own rolls. Written to DATA.md.

Changed (D521):
- `itemTextEffects.ts`: notes for Belt of Dwarvenkind, Book of Exalted Deeds, Book of Vile Darkness, Demonomicon of Iggwilv, Eyes of
  Minute Seeing, Garb of Light and Shadow, Genie Robe, Talisman of the Sphere, Winter Camouflage. Each names its condition.
- `skills.ts` `withArmourStealthNote`, used in `CharacterSheet.tsx`: worn armour's Disadvantage also stands in the Stealth breakdown.
  Before, only the Armour Class card said it. Steel Hawk 7 and the Infiltrator model still cancel it.
- `itemTextEffects.test.ts`: two guards, one for Advantage on checks and Initiative, one for any Disadvantage, with named exceptions.

No number and no saved data changed.

Verified: typecheck, validate-data, unit tests, full e2e. New scenario c3 in `e2e/itemTextEffects.spec.ts` at 1280 and 390 px;
screenshot looked at.

Rozhodnutí v kódu:
- All of D521 was chosen by Claude. A check with no named skill is noted on every skill the rules table for it lists.

For the user to decide:
- Passive Perception with steady Advantage (Sentinel Shield, Rod of Alertness, Ioun Stone of Awareness). The rules add 5; the app only
  writes the Advantage (D482 c). Recommended: add the 5 for these three, not for items limited to sight or another condition.

Found, not done: Rings of Elemental Command give Advantage on attack rolls against Elementals; the attack lines do not say it. No
survey of item Advantage on attack rolls has been made.

Manual browser check for the user: none needed.
