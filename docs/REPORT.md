# Report: check of the morning fixes against each other (27. 12. 2026)

Reviewed: every commit c2775f7..b07ab52 (D503 to D510), whether the fixes broke each other and whether characters and fights saved by c2775f7 load
without loss. Method as in TESTING.md: both builds side by side, the same saved data in each.

Changed (no new decision, no schema change):
- D503 gave subclasses free casts and the app treated them as always prepared. By reading the code, Edit or level up dropped the player's own pick of
  that spell and Manage Spells refused to prepare it, so it could not be cast with a slot. Circle of Dreams 14 (Dream, Scrying, Teleportation Circle),
  Diviner 10 (See Invisibility), Cartographer; the Alchemist's Lesser Restoration had it before D503. The Manage Spells
  half is reproduced on the unfixed code (the new e2e test fails there), the Edit half was only read.
- `preparedSubclassGrants` (`alsoCastableWithSlot.ts`) decides it for the wizard, Manage Spells, `heldPreparedSpells`, the Spells tab count and NPCs.
- Such a spell is labelled "from subclass (Diviner)" instead of "always prepared (Diviner)".

Compared, old build against new:
- 232 generated characters (every subclass, two levels) and 806 characters left behind by the old e2e run (97 multiclass): stored data the same apart
  from the schema number, no page error. Text differences read in part; those read match D503 to D509 and the label above.
- 89 saved fights, 269 pages: no stored difference, no error. The rest is NPC names in the list (D506) and XP lines that looked like load timing.
- Edit Character walked through unchanged on the 232 generated characters: all the same.
- "Change it" with an empty canned answer on 389 characters: 227 the same. The differing ones I looked at had incomplete e2e seeds that get filled in;
  not every one was read. Generated level 20 Wizards only got their book reordered.
- About 3,800 random clicks at 1366, 390 and 360 px over 67 of 72 sheets: no page error, NaN, sideways overflow or damaged character.

Verified: typecheck, 4428 unit tests, validate-data, full e2e 1205 of 1206; the one failure was a wrong locator in the new test,
fixed, and its file passes (11 of 11). The full e2e was not run again.
New tests: `heldPreparedSpells.test.ts`, `classSpellLimits.test.ts`, last scenario in `e2e/classKits.spec.ts`.
STATUS.md: names in it checked against the code, the DM e2e list replaced by `dm*`. DATA.md: which free casts are not prepared.

Rozhodnutí v kódu:
- Raise Dead of the Reanimator stays always prepared, its text says so.
- The label "from subclass (X)" for a spell that is only cast for free.

For the user to decide: nothing new. Open from earlier tasks: game evening proposals (fight toolbar, potions, Cast in Actions), Wish as a Mystic
Arcanum option for the Genie (D407), Human (Resourceful) and Heroic Inspiration on every Long Rest (D167).

Manual browser check for the user: none.
