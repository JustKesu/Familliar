# Report: spells checked against their own text (26. 12. 2026, D486)

Bug hunt over spells on the sheet. A throwaway script compared all 489 spells (dice, increments, attack / save, damage types,
durations, cantrip growth) with their entries; slots, counts and multiclass caster levels were read against the rules.

Fixed:
- A higher slot now changes duration and Concentration (`src/spells/spellAtSlot.ts`): Bestow Curse 5+ and Major Image 4+ used
  to replace a running concentration when cast
- Shadow Blade and Elemental Weapon kept their lowest dice in every slot; Vortex Warp kept its range
- Booming Blade / Green-Flame Blade offered a spell attack roll; now a note says the weapon's attack is used
- Conjure Fey had no attack roll, Banishing Smite no save, Earthquake and Symbol one save too many (extraction)
- Range from Spell Sniper, Telekinetic, Improved Illusions, Improved Elemental Fury, Channeler, Eldritch Spear
- Notes: number of darts / rays / blasts, Radiant Soul, Enhanced Bond; Foe Slayer's d10; Second Skin without Concentration

No error found: ritual flags, slots and prepared counts, multiclass caster level (half casters round up), Pact Magic.

Rozhodnutí v kódu:
- Range is a changed number with a note naming the source; damage riders stay notes only (D479)
- Eldritch Spear counts for Eldritch Blast only, because the chosen cantrip is not stored (D372)
- Custom items' spells take none of the range features
- The fight estimate still counts one ray of Scorching Ray and no Magic Missile (D476 c)

Verified: typecheck, unit tests, validate-data, full e2e before merging the condition rounds (D485); after it typecheck, unit tests and the touched e2e files. New: `spellAtSlot.test.ts`, cases in
`spellRiders.test.ts`, e2e `spellAtSlot` (1280 and 390 px).

For the user to decide: nothing.

Manual browser check for the user: none needed.
