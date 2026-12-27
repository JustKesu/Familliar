# Report: an opened Wild Shape form leaves items out of its numbers (27. 12. 2026)

Task: check whether the form's saves and skills wrongly count items that merged into it (Cloak of Protection). They did.

Found: `wildShapeStats` got the druid's finished numbers, so item bonuses to saves, checks, Initiative and passive Perception, set or raised
Intelligence / Wisdom / Charisma and item proficiencies were in the form, while its AC and attacks left items out. Circle Forms' AC used the raised Wisdom.

Changed (D529):
- `CharacterSheet.tsx` computes the druid's numbers for an opened form without items; Circle Forms' AC uses the item-free Wisdom.
- `wildShapeItemNotes` in `wildShapeStats.ts`: one "Not included" line above the stat block names every item in effect and what it would add.
- Rule text checked in the data (Wild Shape, XPHB): merged equipment has no effect, worn equipment works, the DM decides what can be worn.

Saved data did not change, schemas stay at 85 and 9.

Verified: typecheck, validate-data, unit tests (4551 passed) and the full e2e in two halves (1280 passed), all before main with D526 was merged in.
After the merge: typecheck, validate-data, unit tests and the e2e files both changes touch.
New unit tests in `wildShapeStats.test.ts`, new scenario in `e2e/wildShapeTransform.spec.ts` at 1280 and 390 px, screenshots of both looked at.

Rozhodnutí v kódu:
- All of D529 was chosen by Claude, the user can revert it.
- Default is "item not counted", like the form's AC and the ring in D528; the player adds what the DM lets the form wear.

Left as it is:
- Hit Points stay "your own": an item that raises Constitution or the HP maximum (Amulet of Health) is not taken off while merged.
- Items that give speed, senses, resistances or save Advantage in words are not listed at the form.

Manual browser check for the user: none needed.
