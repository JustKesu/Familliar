# Report: True Strike has its own attack line (27. 12. 2026)

Task: True Strike had no weapon attack line on the sheet and was missing from the CR estimate; check for other spells like it.

Data (`scripts/investigate-weapon-spells.mjs`, all 512 spells): only Booming Blade, Green-Flame Blade and True Strike attack with the
weapon used in the casting. True Strike has neither `spellAttack` nor `savingThrow`, which is why it was skipped. Written to DATA.md.

Changed (D520):
- `src/sheet/trueStrike.ts` (new): one more `HeldWeapon` per held weapon the character is proficient with (or the pact weapon), with
  `spell` = ability and extra dice. `computeWeaponAttacks` uses that ability for both rolls. Ammunition, magic bonus, fighting
  styles and critical range work as on the plain line.
- `CharacterSheet.tsx`: the lines stand after the weapons on the Actions tab; the plain spell row shows only when there is no such line.
- `spellActionRowData.ts`: True Strike is a weapon cantrip with its own note, on the Spells tab too; `SpellCaster` carries `ability`.
- `npcCr.ts`: True Strike counts as one hit with its extra dice, never multiplied by Extra Attack.

No saved data changed, schemas stay at 85 and 9.

Verified: typecheck, validate-data, unit tests, full e2e on 4 workers. New scenarios in `e2e/spellAtSlot.spec.ts` at 1280 and 390 px;
screenshots looked at in both widths.

Rozhodnutí v kódu:
- All of D520 was chosen by Claude. Feature-made weapons (Psychic Blade, claws, Armorer's weapon) and Unarmed Strikes get no line.
- The Radiant dice stand beside the roll like Lifedrinker's; the choice of Radiant for the weapon's own dice is a note.
- A custom item's True Strike with a fixed attack bonus has no known ability, so it makes no line.

Left as it is:
- Shillelagh changes later attacks for a minute, so it is not a spell that attacks. The sheet and the estimate do not count it yet;
  the same `spell` field would carry it, with the die by level.
- A cantrip in place of one attack (Eldritch Knight, Bladesinger, Valor) is not in the estimate, for Booming Blade neither.

Manual browser check for the user: none needed.
