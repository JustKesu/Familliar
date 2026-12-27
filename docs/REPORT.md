# Report: multiclass review, two display bugs fixed (27. 12. 2026)

Reviewed: spell slots (combined table, Pact Magic, third casters), spells per class, multiclass proficiencies and prerequisites, Extra Attack,
Unarmored Defense, Channel Divinity, Hit Dice, pools and rests, slot refresh buttons (D507), level up into a second class.
How: read the code against D322 to D342, and ran a throwaway comparison of subclass pairs (all 116 offered subclasses) against the two single
classes: granted features, pool sizes, feature values, combined spells and Actions rows. Pools and values covered a third of the pairs at
10+10 plus 17+3 and 3+17; combined spells a fifth of the pairs at 10+10; Actions rows every pair sharing a row name.

Changed (no schema change):
- Actions: a Bard (College of Whispers) / Rogue (Soulknife) lost one of the two different "Psychic Blades" features, because rows are one per
  name. Same-named features of two classes now keep a row each when they stand in different action groups (`featureActionRows`).
- The Spell Slots drawer named a multiclass Paladin, Ranger or Artificer "artificer caster" and an Eldritch Knight "1/3 caster". It now says
  full caster / half caster, rounded up / third caster, rounded down (`CASTER_LABEL` in `spellSlots.ts`). The numbers were right.

Found right, no change: every pool, use count, feature value and spell in that comparison. Manifest Mind differs only because it follows the
Proficiency Bonus of the whole character. `proficienciesGained` and `primaryAbility` of all 13 classes match the code.

Verified: typecheck, 4401 unit tests, validate-data, full e2e 1193 of 1193 (10.8 min in the cloud). New scenarios in `classKits.spec.ts` (f, 1366 and 390 px) and
`multiclassSlots.spec.ts` (drawer wording).

Rozhodnutí v kódu: "Spellcasting" and "Weapon Mastery" of two classes stay one row in Actions, because the row has nothing to spend or roll;
Features & Traits lists both classes' text.

Not done: a tool a class entered later gives as fixed is not counted when a subclass offers a tool replacement (`heldToolNames` in
`levelGains.ts`); read in the code, no reachable case confirmed.

For the user to decide: nothing new. Still waiting: proposals from the game evening (fight toolbar, potions, Cast in Actions on a phone); Wish as
a Mystic Arcanum option for the Genie; Human (Resourceful) and Heroic Inspiration on every Long Rest (D167).

Still open from other tasks: party sheets of different levels in the XP bar, stat blocks for companions and summons, Dueling's +2 (D76), use boxes
on phones 16 or 26 px (MN-1), Arcane Recovery and Natural Recovery slots by hand.

Manual browser check for the user: none needed.
