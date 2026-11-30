# REPORT — SCL-1: scale a monster group to a chosen CR (D445)

Setup: fetch + ff-merge to b9667ab, `npm ci`, `e2e:install` — all OK.

## What changed
- `src/encounters/scaleMonster.ts` (new): pure `scaleMonster(monster, targetCr, crStats, xpByCr)` implementing D445
  steps 1–5; `readMultiattack`, `scaleDamage`, `targetAttackCount`; `groupMonster(group, index, tables)` resolves a group's
  monster (scaled when `group.cr` is set, cached per tables/monster/CR so identity is stable); `loadScalingTables`,
  `loadScaledMonsterData`.
- Schema 5 (`encounterStore.ts`): optional `EncounterGroup.cr: string`, validated as string; `migrateV4` is identity
  (absent = own CR); v1–v3 chains end in it.
- Consumers: EncounterRun `useMonsterLookup` → `groupMonster` (stat card, MON-6 rolls, saves, initiative, max HP,
  tracked uses, XP line); EncounterList and EncounterSetup XP + fight estimate; `encounterXp` takes a Map or a lookup
  function. 5 files touched for consumers, well under the 25-place limit; no consumer needed its own logic.
- EncounterSetup group card: "CR" select (all 34 rows, label "CR x · XP", "(own)" on the monster's CR; picking the own CR
  removes `cr`), meta "CR 3 (scaled from 1/4) · 700 XP each", collapsed `<details>` "Stat block" with the resolved monster.
  `Monster.scaledFrom` + `crLabel`: stat block CR line and combat subtitles show "(scaled from …)". CSS
  `.encounter-group__cr`, `.encounter-group__stats`.
- Docs: D445 in DECISIONS.md, STATUS.md, DATA.md (SCL-1 survey).

## Data finding (requested count)
Multiattack in 420 monsters; 272 match the one-attack-type pattern ("makes <number word> <attack> attack(s)", no second
counted attack in the sentence), 268 of them name an action of exactly that name. Script `scripts/investigate-scl1.mjs`
(counts only, untracked, not committed).

## Verified
- typecheck OK; test 205 files / 3759 tests OK (new `scaleMonster.test.ts`: Wolf 1/4→3 = HP 27 (5d8 + 5), AC 12, +5,
  "The Wolf makes two Bite attacks.", 16 (4d6 + 2), 700 XP; Haunting Revenant 10→1 = HP 72 (5d20 + 20), AC 16, saves +6,
  "makes one Object Slam attack and uses Invitation", +5, 9 (1d8 + 5); own CR returns the same object; `scaleDamage`
  Z lowering; Multiattack wording); `encounters.test.ts` v4→v5 test. validate-data 195/195.
- e2e `e2e/dmScaleCr.spec.ts`: a (prep Wolf → CR 3: HP, AC, +5, Multiattack, XP 150 → 2100, reload keeps 3, stored
  schema 5), b desktop + 390×844 (roll from scaled card is +5), c+d (Haunting Revenant 10→1→10), e (schema 4 loads).
  Full suite: 860/896 ran before the 10-min background limit killed it; only failures were 3 old asserts
  `schemaVersion toBe(4)` (dmFightEstimate, dmGenerator, dmNpcCombat), updated to 5. Those 3 files plus the unfinished
  wizardW4–W9 then rerun: 47/47 passed. Suite length is now well over 3 minutes (> 10 min here).

## Rozhodnutí v kódu
- XP comes from `encounter-rules.json` `xpByCr`, so `scaleMonster` takes a 4th parameter `xpByCr` (cr-statistics has no XP).
- `xpLair` is dropped on a scaled monster; passive Perception is not changed (not in D445's list).
- Steps 2 and 4 ({@hit}, {@dc}, {@damage}) apply to action, bonus, reaction and legendary blocks only; traits and
  spellcasting stay as printed (step 5).
- Lowering to 1 attack rewrites "makes one <attack> attack"; the Multiattack action is kept so its other clauses survive.
- New Multiattack text uses number words ("two") and the attack's plain name, so it fits the pattern on a later rescale.
- A monster with no `{@hit}` action that would need a raise keeps count 1 and only scales damage.
- Skill/save strings shift every signed number in them ("+N (+N while in snake form)" both).
- Prep shows the scaled stat block in a collapsed "Stat block" disclosure (prep had no stat block before).
- A running combat whose group is rescaled keeps stored current HP; max HP follows the new CR.

## Needs the user's decision
- None blocking. Scaling during a running fight is allowed (prep stays editable, D444 A); say if it should be locked.

## Manual browser check for the user
none - the planning chat checks the looks from screenshots.
Changed screens: encounter prep group card (new CR select + Stat block disclosure, desktop and phone), encounter run
stat card CR line and row/group subtitles ("(scaled from …)"), encounter list XP line (value only).
