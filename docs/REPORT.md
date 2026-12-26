# Report: bug hunt in plain weapons, armour and gear (26. 12. 2026)

Scope: non-magic weapons, armour, shields, ammunition, money, proficiency. Magic items had their own hunt. Fixes are D494.

Fixed:
- Martial Arts (die, Dexterity) applied in armour, with a Shield and next to a non-Monk weapon. `martialArtsBlockedBy`.
- A Shield without Armor Training gave its AC; armour without training was not mentioned at all. `EquippedGear.training`, also for NPCs.
- Heavy weapons below Strength / Dexterity 13 did not mention the Disadvantage. The rule text is not in `data/`, checked on the web.
- Great Weapon Fighting and Great Weapon Master were not mentioned anywhere on the attack.
- Aarakocra and Fairy flew in medium and heavy armour. Steel Hawk 7 kept the Stealth Disadvantage.
- Blowgun printed "1 + 3 piercing" and counted 0 for its die in the CR estimate.
- An unfinished custom suit did not stop Unarmored Movement, although it stops Unarmored Defense (D449).

Checked, no bug found: dice, properties, ranges and masteries of all 49 plain weapons, AC / Strength / Stealth of all 13 plain suits;
Finesse, Versatile, hands, Two-Weapon Fighting row, weapon proficiency of every class and feat, mastery counts and pools, Dexterity
caps, heavy armour speed penalty, ammunition and packs, coins, starting equipment. Carrying capacity is not computed (D10).

Verified: typecheck, 4255 unit tests, validate-data (198 checks) and the full e2e (1133) passed before the merge with main.

Rozhodnutí v kódu: a Shield without training loses its magic bonus too; the wording of the notes; before the proficiency data load
the Shield counts for a moment; a held item missing from the item data does not stop Martial Arts.

Open (the first waits on the user):
- Dueling: +2 is named but not counted (D76). The app knows what is in both hands, so it could count it. Recommended: count it.
- Weapon Master feat: its mastery pick cannot be made anywhere. Claude decided to build it next as its own task.

Manual browser check for the user: nothing.
