# Report: item Advantage on attack rolls (27. 12. 2026)

Task: find the magic items that give Advantage on attack rolls and when it holds, and add what the sheet lacks, as D518 and D521 did.

Data (`scripts/investigate-item-advantages.mjs attack`, all 947 items): ten items name it. Only the four Rings of Elemental Command give it
all the time, against Elementals. Written to DATA.md.

Changed (D523):
- `ItemRef.attackAdvantage`, set for the four rings in `itemTextEffects.ts`; `itemAttackAdvantageNotes` in `itemProficiencyData.ts`
  (attuned only, two rings give one note).
- `CharacterSheet.tsx`: the note goes on every attack row (weapons, Unarmed Strike, subclass attacks) and, through
  `SpellRiders.attackNotes` and `itemSpellActionRows`, on spells that roll an attack, custom items' spells included.
- `itemTextEffects.test.ts`: a guard for Advantage on attack rolls with named exceptions.

No number, roll, CR estimate or saved data changed.

Verified: typecheck, validate-data, unit tests, full e2e. New scenario c4 in `e2e/itemTextEffects.spec.ts` at 1280 and 390 px;
screenshots looked at.

Rozhodnutí v kódu:
- All of D523 was chosen by Claude. The note leaves out the ring's element to stay short.

For the user to decide: nothing new.

Found, not done: items that give attackers Disadvantage against their bearer (the same rings, Cloak of Displacement and others in
`DISADVANTAGE_ELSEWHERE`) are not named at Armour Class. Attacks of a Wild Shape form do not carry the ring's note.

Manual browser check for the user: none needed.
