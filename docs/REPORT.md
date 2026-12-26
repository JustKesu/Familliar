# Report: companions, summons and transformations (26. 12. 2026, D496)

Compared with the rule texts in data/: Wild Shape and Circle of the Moon, Polymorph and similar spells, Find Familiar with Pact of the Chain and
Investment of the Chain Master, companions of subclasses, summoning spells and their growth with the slot.

Fixed:
- A Wild Shape form opened from Extras showed the plain Beast. It now has the druid's Intelligence, Wisdom, Charisma, saves, skills, passive
  Perception and Initiative on the form's scores, the higher of the two numbers, and "HP your own" (`src/beasts/wildShapeStats.ts`)
- Moon Druid 6: Wisdom in the Constitution save of the form; notes on casting in a form, Lunar Radiance and Improved Lunar Radiance
- A familiar is written as a Celestial, Fey, or Fiend, and its stat block says when it may attack
- Eight spells say how many creatures, or of what CR, the slot of that row makes (`CREATURES_AT_SLOT` in `spellAtSlot.ts`)

Correct as it was: known forms, CR and Fly Speed limits, uses and rests, Temporary Hit Points of Transform, Circle Forms AC, familiar forms, familiar
Hit Points, Chain Master, Conjure spells' dice, counters of the companion subclasses.

Rozhodnutí v kódu:
- The form pickers (wizard, Manage Extras) still show the plain Beast
- An unlisted skill is not shown, all six saves are

Verified: typecheck, unit tests, validate-data, full e2e after merging main (D495); new e2e `wildShapeTransform` D496 a and b (390 px).

For the user to decide (the first one is on a card in the thread):
- No companion or summoned creature has a stat block in the app (Beast Master, Battle Smith, Reanimator, Find Steed, all "Summon …" spells).
  The source data has them; it is a new feature: extraction, a new kind of row in Extras and stored Hit Points
- Features whose use comes back for a spell slot have no counter by D458 (Reanimated Companion, Animating Performance and others)
- Still open from earlier tasks: count Dueling's +2 (D76, recommended); use boxes on phones 16 px, proposed 26 px (MN-1)

Manual browser check for the user: from MN-1, the bigger checkboxes in a fight on a real phone.
