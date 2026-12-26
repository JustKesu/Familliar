# Report: monsters checked against their own text (26. 12. 2026, D489)

Bug hunt over all 648 monsters. Throwaway scripts compared HP, saves, skills, attacks, DCs, printed averages, uses, recharge,
Legendary Actions, Multiattack, spell blocks, defences and CR scaling (5 target CRs) with the entries and the raw 5etools files.

Fixed:
- Recharge spells (12, e.g. Vampire Charm, Ice Devil Ice Wall) and "Recharge after a Short or Long Rest" (2) had no tracked use
- Evasion (4 monsters) and Avoidance (Displacer Beast) took half on a success and full on a failure
- A condition the monster is immune to went on without a word; the chip now says "immune"
- First-Year Student's initiative ignored its advantage
- Scaling: flat damage stayed 1 above CR 0 (Pixie, Sprite, Flying Snake, Cultist); Undead Fortitude's DC 5, Incorporeal Movement and
  Water Susceptibility wrongly moved with CR
- Relentless Nightmare's Haunter's Spear had no attack roll (extraction, guarded by validate-data)
- Stat block: Gear line (105 monsters), "Typically", swarm plurals and tags ("Tiny Undeads")

No error found: HP, saves, skills, initiative, legendary uses, lair uses, daily spells, Multiattack counts, defences.

Rozhodnutí v kódu:
- Evasion is applied, not only announced, because the app knows the save, "half" and the conditions; NPC sheets are not covered
- Conditional immunities ("with Mind Blank") are never flagged

Verified: typecheck, unit tests, validate-data, full e2e.

Left alone: 3 printed averages that contradict their dice in the source (DATA.md). The damage field has no damage type, so
resistances stay with the DM. Undead Fortitude and Regeneration are only text; a reminder would be a new feature.

Manual browser check for the user: none needed.
