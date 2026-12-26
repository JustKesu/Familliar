# Report: second round after the playthrough, and the Artificer (26. 12. 2026)

Follows the playthrough of 12 ready-made characters (D478). Now done (D479):
- Notes at the spells they touch: Disciple of Life (at the slot level of the row), Supreme Healing, Empowered Evocation,
  Alchemical Savant, Arcane Firearm, Guided Precision (`spellRiders.ts`; Elemental Affinity goes through it too).
- A Wizard built by AI gets Spell Mastery from level 18 and Signature Spells from 20; a change by AI keeps the picks.
- The fight estimate counts both rolls of Meteor Swarm (140 instead of 70).
- Bug found on the way: a change by AI of an AI-built Evoker (any level) or Abjurer (13+) always failed. The Savant slot took
  a cantrip. The Savant slots no longer offer cantrips, in the wizard and on the sheet either, and a rebuild keeps all spells.
- Artificer: 8 characters (all six subclasses, levels 1 to 20) at desktop width and 390 px, 7 level ups on desktop and one on
  a phone, Remove level on desktop. One bug: a Battle Smith did not use Intelligence with a magic weapon (Battle Ready), fixed.

Verified: typecheck, unit tests, validate-data, full e2e. New: `spellRiders.test.ts` (real spells), cases in `buildNpc.test.ts`,
`npcCr.test.ts`, `weaponAttacks.test.ts` and `e2e/playthroughFixes.spec.ts` g to i (Disciple of Life at 390 px too),
`multiclassEndToEnd` M11b (no cantrips for a Savant), a rebuilt Evoker at levels 3, 13 and 20.

Rozhodnutí v kódu:
- which spells heal the moment they are cast is a hand list, the data tag is too wide (DATA.md)
- Intelligence is taken for a magic weapon only when higher, with no selector, so the saved data did not change
- Spell Mastery and Signature Spells take no prepared slots in an AI-built Wizard; without a wish it takes Magic Missile
  or Thunderwave, Mirror Image, Fireball and Counterspell

For the user to decide (card in the main chat): a reminder of the Constitution save when a concentrating character is hurt.

Left for later:
- the Armorer's model weapons (Force Demolisher, Thunder Pulse, Lightning Launcher) have no attack line; the app does not
  store the armour model, so it needs a new choice on the character and a question to the user first
- the fight estimate still counts one line of a spell with two different rolls (Ice Storm 2d10 and 4d6)

Manual browser check for the user: nothing.
