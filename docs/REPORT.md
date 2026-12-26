# Report: playthrough with ready-made characters (26. 12. 2026)

12 characters (every class but the Artificer, levels 1 to 20) were loaded and compared with the 2024 rules at desktop width and 390 px, then
levelled up, given a new class, reduced again, edited, rested, and one DM fight was played. Six bugs fixed (D478):
- Bracers of Defense added +2 AC over armour or a Shield
- Meteor Swarm, Flame Strike, Destructive Wave and Jallarzi's Storm of Radiance rolled half their damage
- Spare the Dying always showed 15 feet
- Abyssal Tiefling Darkvision 120 instead of 60 (error in the source data, corrected in `extract-data.js`)
- Moon Druid forms showed the beast's AC, not Circle Forms' 13 + WIS when higher (`circleFormsArmourClass`)
- the Remove level warning said "EI option" instead of "Eldritch Invocations"

Verified: typecheck, unit tests, validate-data, full e2e. New: `e2e/playthroughFixes.spec.ts` (Circle Forms at 390 px too)
and unit tests beside each change. No page error and no sideways overflow on any character.
Not tried by hand: an NPC built by AI inside a fight (`dmNpcCombat.spec.ts` covers the fight).

Rozhodnutí v kódu:
- `diceTags` marks two rolls of one hit only by "X damage and X damage"; every other repeat stays one line (D207)
- the raised AC goes into the stat block opened from Extras too; Manage Extras shows none, it is a picker
- the option group's name comes from the data, "Class option" when the data has none

For the user to decide (nothing built):
- a reminder of the Constitution save and its DC when a concentrating character takes damage

Left for later, no decision needed: Disciple of Life (Life Domain) and Empowered Evocation (Evoker) are not noted at the
spells they raise; the fight estimate (D476 c) counts one half of Meteor Swarm; a high-level Wizard built by AI gets no
Spell Mastery or Signature Spells.

Manual browser check for the user: nothing.
