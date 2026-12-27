# Report: random edits of finished characters (27. 12. 2026)

A temporary robot with fixed seeds (not kept in the repo) clicked the built app over 129 generated characters covering all subclasses, with a save
and a reload in between, and compared the stored character and the sheet before and after each step:
- Play at 1366 px and 390 px: damage, healing, temp HP, death saves, rests, slots, Use buttons, transforms, inventory, money, attunement,
  preparing spells, Manage Feats, conditions.
- Edit Character: species, background, abilities, feat, subclass, class. Level up, new class, Remove level.

No crash, page or console error, NaN, HP or pool below zero or above its maximum, and nothing left behind from an old class or subclass.

Fixed:
- Edit offered skills in the class and species steps that a subclass (Samurai, Cavalier) or a feat (Skilled) already gives, so the pick was
  wasted. They now show "already granted by ..." and are disabled (`otherSkillsAsDisabled` in `CharacterWizard.tsx`). Keen Mind and Observant
  stay out, because on a held skill they give Expertise (D501).
- If too few free skills would remain, the skill pickers leave the held ones open, so Next cannot get stuck.
- A complete list that a class or subclass change emptied (Subclass, Weapon masteries, Wild Shape forms) stayed collapsed while Next waited for
  it. `SearchableOptionList` now opens when its count drops below the requirement.

Seen and left alone: an equipped item at quantity 0 still counts (KNOWN-ACCEPTED), the concentration reminder does not survive a reload
(D487), a typed Max HP override of 0 or less is stored as 0, use counters of an old species or class stay in the saved data unseen, over-prepared spells after Remove level wait for the player.

Verified: typecheck, validate-data, unit tests (4460 passed), full e2e in three parts (1230 passed).
New tests: `e2e/editHeldSkills.spec.ts` (1366 and 390 px), `SearchableOptionList`, `ClassSkillPicker`, `SpeciesSkillPicker`.

Rozhodnutí v kódu:
- A held skill is disabled with its source named, the same way as for other sources, not hidden.
- A list opens only when a change takes it from complete to incomplete; one the player closed while incomplete stays closed.

For the user to decide (card posted): ending attunement or lowering Constitution can take a character to 0 HP and into death saves, because
D381 lowers current HP with the maximum (Champion at 9 of 160 HP, Amulet of Health off). Recommended: stop at 1 HP. Nothing was changed.

Manual browser check for the user: nothing.
