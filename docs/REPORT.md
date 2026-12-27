# Report: NPCs from a sentence and the CR estimate catch up with the sheet (27. 12. 2026)

Task: check whether `buildNpc` and the CR estimate miss anything the sheet can do since D486 to D517, fix the clear cases.

How: every subclass built at levels 3, 9 and 17 and its attack lines read for warnings; every feat built on two classes and its picks counted;
`loadNpcTurns` compared with the calls in `CharacterSheet`.

Changed (D519):
- `npcGear.ts`: a Monk holds only a Monk weapon (all 9 subclasses, built with a Soldier background, held a Shortbow, Martial Arts was off);
  an Armorer ignores the Strength requirement of heavy armour.
- `npcFeats.ts`, `buildNpc.ts`: Observant / Keen Mind with no new skill left upgrade a held one, which then leaves the Expertise pool.
- `npcCr.ts`: subclass spell attacks (`uses` in `subclassWeapons.ts`), the extra claw attack, Booming Blade and Green-Flame Blade with
  the weapon in hand, every ray of Scorching Ray and Spellfire Flare (`hitCountAtSlot`).

No saved data changed, schemas stay at 85 and 9. NPCs already saved keep their gear; their CR estimate is worked out again, a CR stored in
an encounter stays.

Verified: typecheck, validate-data, unit tests (4495 passed), full e2e on 4 workers (1261 passed in 8.3 minutes). After merging the parallel
D518 (magic items and saves): typecheck, unit tests and validate-data again, plus the e2e files both changes touch.

Rozhodnutí v kódu:
- All of D519 was chosen by Claude. Sneak Attack, Rage and the like stay out of the estimate (D439, D475).
- Bonus Action attacks are not counted, like bonus action spells (D476 c).

Left as it is:
- True Strike is not in the estimate: the sheet gives it no attack line either.
- Magic Coin's extra 1 bludgeoning is not in the average, like the extra dice of Lifedrinker.

Manual browser check for the user: none needed.
