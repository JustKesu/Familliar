# REPORT — F-SC: fixes from the sheet-calc and storage bug hunts (D449)

Setup: fetch + `merge --ff-only origin/main` (already up to date), HEAD 0b0ca84. No `npm ci` needed.

## What changed
- A `resources.ts`: a pool with exactly one granting class takes its max from that class only (Paladin 2 / Cleric 3 → 2).
- B `featEffects.ts`: `featAbilityScoreContributions(..., before?)` caps each feat bonus at the feat cap (20, Epic Boon
  `max` 30) with a note; `abilityScores.ts` passes base + background. `ManageFeatsPanel.tsx`: an Ability option already at
  the cap is disabled and labelled "(already N)" (the instance's current choice stays selectable).
- C `abilityScores.ts`: hand table `CAPSTONES`; XPHB Barbarian 20 (STR, CON) and Monk 20 (DEX, WIS) +4 up to 25, after
  feats, before items, row "Primal Champion (Barbarian 20)" / "Body and Mind (Monk 20)".
- D `initiative.ts`: row "Dread Ambusher" = WIS mod for XPHB Ranger with subclass Gloom Stalker at level 3+
  (`hasSubclass` exported from featureGrants.ts).
- E `featureDamageResponses.ts`: Stormborn `condition: 'while your Wrath of the Sea is active'`.
- F `maxHitPoints.ts`: row "minimum 1 hit point per level" = Σ max(0, 1 − (die amount + CON mod)), fixed, average and
  rolled alike; the per-level rows stay unchanged.
- G `armourClass.ts` / `armourClassData.ts`: `incompleteArmour[]` gains `kind`; an unfinished worn suit rules out the
  formulas and keeps Defense +1, an unfinished shield rules out the no-shield formulas; armourNotSet unchanged.
- H `characterStore.ts`: a probe write failing with a quota error returns localStorage; saves then throw StorageFullError.
- Docs: D449 in DECISIONS.md, STATUS.md, DATA.md (capstone, Dread Ambusher and Stormborn wording are prose only).

## Verified
- typecheck OK; `npm test` 208 files / 3797 tests passed; validate-data 195/195; e2e 922 passed (3.4 min, over the
  ~3 min mark).
- Unit tests: classPools (A), abilityScores (B cap, Epic Boon 30, C capstones incl. cap 25 and Monk 19), initiative (D),
  damageResponses (E), maxHitPoints (F: CON 3 Sorcerer 3 = 4, CON 8 rolled 1), sheetReviewFixes (G), characterStore (H).
- E2E `e2e/fixesFSC.spec.ts`: a Paladin 2 / Cleric 3 → 2 CD boxes; b STR 20 → Athlete's Strength option disabled;
  c Barbarian 20 STR 19 / CON 17 / DEX 14 + breakdown "Primal Champion" (desktop and 390×844); d Gloom Stalker 3 initiative
  +5 + row "Dread Ambusher"; e CON 3 Wizard 3 max HP 4 + row.
- Wording checked with `scripts/fsc-capstones.js` (untracked, not committed).

## Rozhodnutí v kódu
- Capstones apply only with classSource XPHB (the data has only the XPHB features).
- F as a correction row rather than rewriting per-level rows (same total, existing breakdown tests untouched).
- B cap applies to every feat when `before` is given; wizard-capped picks are unaffected. Callers in featAsi (per-level
  checks) still call without `before`, as before.
- Stormborn is level 10 in the data, not 14 as the bug-hunt report said; no code depends on the level.

## Needs the user's decision
- None.

## Manual browser check for the user
None - the planning chat checks the looks from screenshots. Changed screens: Manage Feats (Ability select of a half-feat),
ability-score breakdown (capstone row, feat "capped" note), Initiative breakdown, Hit Points breakdown, Armour Class
breakdown, Damage responses (Stormborn now conditional), character list on a full storage.
