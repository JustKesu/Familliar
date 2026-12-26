# Report: Weapon Master feat, weapon pick (26. 12. 2026)

Follows the gear hunt of the same day (D494, commit "Plain weapons, armour and shields follow the rules on the sheet").

Changed (D495, schema 82):
- `FeatChoiceDetails.masteryWeapon`, tag-only migration, validation, carried by `featInstances` and `choiceDetailsOf` in Manage Feats.
- `WeaponMasterSelect` in `FeatSubChoicePicker.tsx`, so the wizard and Manage Feats both have it. `held.mastery` brings the character
  whose proficiencies decide the pool and the weapons mastered elsewhere.
- `masteries/weaponMaster.ts` (pure) and `weaponMasterPool.ts` (data). `proficientMasteryWeapons` was split out of `masteryWeaponsFor`;
  its rules did not change.
- The attack line shows the mastery only while the character is proficient with the weapon. The feat row lists the pick or says it is missing.
- Generated characters and NPCs get a weapon the class did not master; the AI is offered the choice.

Verified: typecheck, 4259 unit tests, validate-data (198 checks), full e2e (1143) with the new `weaponMaster` spec, also at 390 px.
After merging main (one CSS rule from MN-1, a level up check of all 13 classes on a phone): typecheck, `mobile*` and `weaponMaster`.

Rozhodnutí v kódu: the wizard does not wait for the pick (D179); a weapon already mastered is disabled, not hidden; the change after a
Long Rest is not policed.

Open, waits on the user:
- Dueling: +2 is named but not counted (D76). The app knows what is in both hands, so it could count it. Recommended: count it.
- From MN-1 (phone layout, same day): use boxes on phones are 16 px, proposed 26 px. Card and picture are in that thread.

Manual browser check for the user: from MN-1, the bigger checkboxes in a fight on a real phone.
