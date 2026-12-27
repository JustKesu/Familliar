# Report: classes and subclasses against their rules text (27. 12. 2026)

Compared by script every class and subclass feature, levels 1 to 20: choices, always-prepared spells, free casts, growing dice, attacks, multiclass.

Fixed (D503 to D505, no schema change):
- Free casts: nine features of seven subclasses had no counter or no spell at all; Diviner's See Invisibility no longer asks for a slot.
- Pools and boxes: Warrior of the Gods, Healing Light, Balm of the Summer Court, Tides of Chaos, Arcane Ward and five TCE features.
- Attacks made by a subclass now have rows: Psychic Blade, Form of the Beast, Radiant Sun Bolt, Astral Arms, Spirit Strike, Magic Coin, Archer,
  Tentacle of the Deeps.
- 42 growing dice and numbers show on their rows (rollable where dice), 12 of them also as a note beside the attacks they can ride on.
  All read the level in their own class.

Found right: skill, tool and language choices, fighting styles, always-prepared lists.

Not fixed:
- A Genie Warlock's Mystic Arcanum at 17 does not offer Wish, though the text adds it to the Warlock list. Left alone: D407 (Daniel) says Wish is
  not added. That was before the arcanum could be picked (D463). `classFeatureChoicesFrom` would need the subclass. No other patron is affected.
- Choices made each rest stay text as in D477: Hunter's Prey, Defensive Tactics, Aspect of the Wilds, Bestial Soul, Whispers of the Dead.
- Artificer's Replicate Magic Item plans are not picked anywhere.
- Swapping choices on level up was not surveyed again (F-20 did); companions and Dueling's +2 were left out on purpose.

Verified: typecheck, 4384 unit tests, validate-data, full e2e 1170 of 1170 (9.1 min in the cloud).

Rozhodnutí v kódu: Reanimated Companion keeps its single box; the Psychic Blade has no Strength / Dexterity selector (no inventory row to store it on);
the last KNOWN-ACCEPTED note about hidden die sizes was removed because it is fixed. `investigate-class-kits`, `-class-spells` and `-feature-values` stay in scripts/.

For the user to decide: Wish as a Mystic Arcanum option for the Genie (recommended on). Still waiting: Human (Resourceful) and Heroic Inspiration on every Long Rest (D167; recommended on).

Still open from other tasks: party sheets of different levels in the XP bar, stat blocks for companions and summons, Dueling's +2 (D76), use boxes
on phones 16 or 26 px (MN-1).

Manual browser check for the user: whether the longer notes beside attacks are comfortable to read at the table.
