# Report: the Armorer's armor model, two rolls of one hit in the estimate, the Concentration reminder (26. 12. 2026)

D486 and D487. The first two were left over from D479.
- New play state `Character.play.armorModel` (schema 81, tag-only step), a select "Armor model" on the Actions tab, pattern of
  Circle of the Land (D455). D83 already named the model as play state, so nothing Daniel decided is reversed.
- The model's weapon is an attack line: Intelligence when higher, Improved Arsenal +1 from 9, Perfected Armor dice from 15,
  proficiency, Extra Attack and the fight estimate like any other weapon. Needs worn armour, else the sheet says so.
- With a model chosen the worn suit counts as Arcane Armor: no Strength requirement penalty. Infiltrator adds 5 ft. and cancels
  the armour's Stealth disadvantage.
- An AI-built Armorer gets a model; Remove level and a change of subclass drop it.
- The fight estimate adds both rolls of Ice Storm, Flame Strike, Destructive Wave, Jallarzi's Storm of Radiance and Meteor Swarm.
- Concentration reminder (D487, Daniel said yes): Damage on a concentrating character shows the DC, a roll button and one that ends
  the spell, under the header on every tab. A second hit replaces the first reminder.

Verified: typecheck, unit tests, validate-data, full e2e (then main moved twice: unit and the touched e2e again). New: `armorModel.test.ts`, `e2e/armorModel.spec.ts` (1366 and 390 px),
`e2e/concentrationReminder.spec.ts` (same widths), `ConcentrationReminder.test.ts`,
cases in `npcCr.test.ts`, `buildNpc.test.ts`, `migrations.test.ts`. Looked at the Actions tab and the reminder at both widths.

Rozhodnutí v kódu:
- once a model is chosen the worn armour is taken for the Arcane Armor; there is no separate switch
- the Strength requirement is lifted only with a model chosen
- the extra 1d6 of the Lightning Launcher is a note, the damage button does not roll it

Not done:
- the counter of Giant Stature shows for every Armorer, whatever the model; the counters of Perfected Armor (Guardian's pull,
  Infiltrator's flight) are still missing
- Infiltrator's Advantage on Stealth without a disadvantage to cancel is only in the feature text

For the user to decide: nothing.

Manual browser check for the user: from D483 (another task), with the real AI key: "fire mage" (asks for a level), "fire mage, level 5".
