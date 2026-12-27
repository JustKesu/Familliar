# Report: an opened Wild Shape form names what strengthens its attacks (27. 12. 2026)

Task: the form's attacks did not mention Ring of Elemental Command (D523) or the prepared spells that change them (D524, D525).

Changed (D528):
- `AttackTraits.form` and `FORM_ATTACK` in `featureValues.ts`; the rider tables there and in `weaponSpellRiders.ts` know that a form's attack
  is neither a weapon nor an Unarmed Strike. Weapon, Unarmed Strike and spell rows on the Actions tab read as before.
- `wildShapeAttackNotes` in `wildShapeStats.ts`, shown above the stat block of a form opened in Extras: spells under "If already cast
  (not included)", Primal Strike, Gathered Swarm, and the ring "only while the form wears the item".
- Rule text checked in the data: Wild Shape (XPHB), the 20 spells of D524, the features of D505. DATA.md has what was learned.

Saved data did not change, schemas stay at 85 and 9.

Verified: typecheck, validate-data, unit tests (4549 passed) and the full e2e in two halves (1278 passed).
New unit tests in `wildShapeStats.test.ts`, new scenario in `e2e/wildShapeTransform.spec.ts` at 1280 and 390 px, screenshots of both looked at.

Rozhodnutí v kódu:
- All of D528 was chosen by Claude, the user can revert it.
- The notes stand above the stat block, not inside each attack, because the attacks are prose.
- Spells that ask for "a weapon or an Unarmed Strike" (Crusader's Mantle, Enlarge/Reduce) are left out by the letter of the text.

Left as it is:
- The Wild Shape pickers (wizard, Manage Extras) still show the plain Beast (D496).
- When a score of the druid is unknown the opened form shows neither the D496 notes nor these.

Manual browser check for the user: none needed.
