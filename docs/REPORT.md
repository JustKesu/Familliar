# Report: bug hunt in homebrew content and custom items (27. 12. 2026)

Reviewed: the 7 subclasses and 2 species of Griffon's Saddlebag (the app has no other homebrew, D365) against their text in the data, and custom
items: create, edit, copy, bonuses, attunement, attacks, save and load. How: read the code against D216 to D222, D365 to D389, D456, D457, D482,
and copied all 947 items through the form's own functions, comparing the result with the original. Decided or accepted gaps are not listed.

Changed (D509, schema 83 to 84, additive, the step only tags):
- A copied weapon lost Finesse, Light, Heavy, Reach, Thrown, Loading, Ammunition, its range and its ammunition, so a copied Rapier attacked with
  Strength and a copied bow had no arrow counter. `CustomItemDefinition` got `weaponProperties`, `weaponDistance`, `ammoType` and the form controls.
- A negative Armour Class or Strength requirement, and a copy of Sling Bullet (fractional price), made the item "cannot be read".
- A +1 weapon edited into a kind that cannot be equipped kept a +1 nothing could remove.
- Growing numbers shown as text only: Hellfire Claw (also in the attack notes), Field Surgeon, Transfusion, Hurricane, Absorb Magic (`FEATURE_VALUES`).
- Nimble Lancer (Steel Hawk 3): the Lance is Versatile, 1d8 / 1d12, and can be held with a shield. `inventory/nimbleLancer.ts`, sheet and NPC CR.
- Armored Focus (Spelldrinker 15): the Concentration reminder says a Paladin spell needs no save.

Found right, no change: Spirit Strike, Magic Coin, Launch, Guiding Wind, Steel Grace, Eagle Eye, Predatory Instinct, Windswept, Arcane Conduit,
Sight Beyond Sight, Medic, Spelldrinker Arcana; Misty Sight and Veil Shift match the once-per-rest pattern (read in code, not run).

Verified: typecheck, 4420 unit tests, validate-data, full e2e 1203 of 1203. New `e2e/homebrewFixes.spec.ts` (form, Hellfire Claw also at 390 px).
New guard in `itemTextEffects.test.ts`: every item copies into a readable definition and every weapon keeps its fields.

Rozhodnutí v kódu:
- A copy of an item priced below one copper piece has no price.
- Custom weapons copied before this change do not gain the properties by themselves; the stored copy does not say what it was made from. Edit adds them.
- The app does not track being mounted, so the Lance note names the mounted 1d10.
- Armored Focus is a line, not a hidden reminder: the class a spell was cast from is not stored.
- Transfusion at 13 is never shown below 1, although the text drops the minimum.

Not done: a copied firearm loses the firearm flag (only the Gunner feat reads it); the wizard's starting gear still treats the Lance as two-handed;
Armored Focus is not mentioned for an NPC in the DM combat.

For the user to decide: nothing new. Open from earlier tasks: game evening proposals (fight toolbar, potions, Cast in Actions on a phone), Wish as
a Mystic Arcanum option for the Genie, Human (Resourceful) and Heroic Inspiration on every Long Rest (D167).

Manual browser check for the user: the row of property checkboxes in Create a custom item (kind weapon), whether it reads well on a phone.
