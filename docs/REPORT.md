# Report: small delays at the table removed (27. 12. 2026)

Source: the "Slow at the table" list of the game evening (commit 6542978). Its first three items wait on the user and were left alone.

Changed (D508, no schema change):
- At 0 HP the sheet offers Relentless Endurance, Undying Sentinel, Boon of Recovery or Gift of the Protectors under the header
  (`src/hitPoints/survivalTraits.ts`, `SurvivalReminder.tsx`). One click sets HP, spends the use and restores the Concentration that hit ended.
- Magical Cunning's row has "Regain N Pact slots", which gives the slots and ticks the use (`magicalCunningSlots`).
- Great Weapon Master is named in the notes of Heavy weapons, beside Rage and Frenzy. The number is unchanged (D76).
- The roll bubble on a phone is two lines high instead of three, and a tap anywhere on it closes it. The 6 s stay (D165).

Verified: typecheck, 4400 unit tests, validate-data, full e2e 1190 of 1190 (7.5 min in the cloud, 4 workers). New `e2e/tableDelays.spec.ts` (7 scenarios at 1366, 390 and 360 px). Screenshots at 1366, 390 and 360 px looked at.

Rozhodnutí v kódu: the offer disappears after the first death save and never shows with an outright death; it takes the place of the
Concentration reminder; a tap on the bubble closes it and does not reach the list, so nobody spends something unseen.

Not done: Relentless Rage and Strength of the Grave (need a save), the same offer for an NPC inside a DM fight, Arcane Recovery and Natural
Recovery (the player picks which slots return, still by hand).

For the user to decide: nothing new. Still waiting: proposals from the game evening (fight toolbar, potions, Cast in Actions on a phone); Wish as
a Mystic Arcanum option for the Genie; Human (Resourceful) and Heroic Inspiration on every Long Rest (D167).

Still open from other tasks: party sheets of different levels in the XP bar, stat blocks for companions and summons, Dueling's +2 (D76), use boxes
on phones 16 or 26 px (MN-1).

Manual browser check for the user: none needed.
