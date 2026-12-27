# Report: one game evening played in the browser (27. 12. 2026)

Played in the built app with throwaway Playwright scripts outside the repo. DM at 1366 px: Ghast Gravecaller with a seeded AI summon, 3 Ghouls,
2 Zombies, Troll and an NPC Evoker 7, five rounds (group saves, conditions with rounds, Undead Fortitude, Regeneration, summoner dying, NPC to 0 HP
and back, reload mid-fight, End encounter). Player at 390 px: Life Cleric 5, Berserker 7, Fiend Warlock 9, Open Hand Monk 11, all built by
`buildNpc`: attacks, casting, damage, Concentration, 0 HP, death saves, instant death, rests, new items, money, level up.

Fixed (D506, no schema change):
- Incapacitated, Paralyzed, Petrified, Stunned and Unconscious left Concentration running, on the sheet and on an NPC in a fight. `setConditions` ends it.
- An NPC's Concentration was invisible in the fight and damage there skipped the D487 reminder. The row names the spell and offers the save.
- The encounter list left out NPCs; a fight of NPCs only read "No monsters" beside its XP.
- The Spells tab of a character without spells was a blank page; it says so now.

Found right by hand calculation: AC, HP, saves, spell DC and attack, upcast dice, Martial Arts and Deflect Attacks, rest recovery, HP on level up,
fight XP and countdowns.

Slow at the table, not changed (the first three went to the user as proposals):
- Desktop fight: the Damage / condition toolbar and Next turn scroll away, so hitting a creature low in the order means scrolling up and back.
- A potion has no roll and no "use one": roll elsewhere, heal by hand, then Manage Inventory, past Add Items, to lower the quantity.
- Phone: a spell in Actions has no Cast, so its slot is spent on the Spells tab after scrolling to its level.
- Phone: the roll bubble covers the bottom of the list for 6 s and swallows taps there.
- Great Weapon Master's extra damage is only in the damage breakdown, while Rage and Frenzy stand beside the attack (D505).
- Relentless Endurance is not offered at 0 HP; Magical Cunning's box does not give the slots back.

Verified: typecheck, 4387 unit tests, validate-data, full e2e 1174 of 1174 (9.5 min in the cloud).

Rozhodnutí v kódu: the save in the fight rolls two d20 with War Caster or Eldritch Mind, because it is always a Concentration save; the sheet
still only writes the line (D373). A deleted NPC stands in the encounter list as "(NPC deleted)", as in the setup.

For the user to decide: the three proposals above. Still waiting: Wish as a Mystic Arcanum option for the Genie (recommended on); Human
(Resourceful) and Heroic Inspiration on every Long Rest (D167; recommended on).

Still open from other tasks: party sheets of different levels in the XP bar, stat blocks for companions and summons, Dueling's +2 (D76), use boxes
on phones 16 or 26 px (MN-1).

Manual browser check for the user: none needed.
