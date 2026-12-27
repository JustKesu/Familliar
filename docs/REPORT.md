# Report: bug hunt in rests (27. 12. 2026)

`scripts/investigate-rests.mjs` (new; `features`, `subclasses`, `others`) prints every rest sentence next to the counter and Short Rest
recovery the app gives it. Read by hand for all classes, subclasses at 20, feats and options; species traits by a one-off script.

Fixed (D499): Tireless and Exhaustion on a Short Rest; Flash of Genius at Artificer 14 and 20; Aberrant Fortitude with Greater Aberrant
Mark; Phantom's Speak with Dead and Ancestral Guardian's Augury / Clairvoyance as free casts back on a Short Rest; counters for Walker in
Dreams, Consult the Spirits, Boon of Fate. Two stale lines removed from KNOWN-ACCEPTED (Flash of Genius "fix later", Speak with Dead
"unverified").

No bug found: Pact Magic against ordinary slots, class pools in a multiclass, Hit Dice, HP, temporary HP, Exhaustion on a Long Rest,
Concentration, death saves, Portent, custom item spells, species traits. An NPC between fights uses the same sheet and the same rest
buttons (D438), so the fixes apply there. The app tracks no item charges, so nothing is due at dawn.

Verified: typecheck, 4283 unit tests, validate-data, full e2e 1157 of 1157 (7.8 min with 3 workers in the cloud).

Rozhodnutí v kódu: everything in D499. Recovery on Initiative (Superior Inspiration, Persistent Rage, Perfect Focus, Archdruid, Boon of
Fate...) stays a click by the player, the app does nothing when Initiative is rolled.

For the user to decide: Human (Resourceful) gains Heroic Inspiration on every Long Rest. D167 left all automatic granting off. Recommended:
switch it on for Humans on a Long Rest.

Left alone: Celestial Resilience gives temporary HP on finishing a rest, the player types them (the app grants none by itself outside Wild
Shape).

Still open from other tasks (`git log -p docs/REPORT.md`): party sheets of different levels in the XP bar, stat blocks for companions and
summons, counters for uses that come back for a spell slot, Dueling's +2 (D76), use boxes on phones 16 or 26 px (MN-1).

Manual browser check for the user: none.
