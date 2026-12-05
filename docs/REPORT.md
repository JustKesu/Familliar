# REPORT — F-SA: opravy z bug huntu sheet-actions (D453)

Setup: fetch, `merge --ff-only origin/main` (už aktuální), HEAD 5c9bf35. Žádný subagent. Nález 3 (Short Rest na 0 HP) beze změny podle zadání.

## Co se změnilo
- A `weaponAttacks.ts abilityFor`: střelná zbraň (typeCode R) bez Finesse ve větvi monk dává jen DEX (bez důvodu „Martial Arts“, bez selektoru, uložená volba STR se ignoruje); pact větev nabízí [DEX, CHA].
- B `spellActionRowData.ts casterFor`: po bloku třídních/podtřídních grantů, před feat/species a „more than one casting class“: `optionalFeatureOrigins` nebo `itemInvocationOrigins` + existující Warlock → Warlockova čísla. Volba jiné třídy (chosenBy) a třídní grant mají dál přednost.
- C `DamageRollButton` má prop `minimum` (Hit Die v CharacterSheet: `minimum={1}`). Pod minimem: text `1 − 4 = -3 → 1`, `note: '(minimum 1)'`, `detail.total = 1`, `detail.clampedFrom = -3`; `onRoll` dostane roll s total 1. Toast: `1 − 4 = -3 → [1]` + poznámka „(minimum 1)“; historie: `1 − 4 = -3 → 1 (minimum 1)`.
- D `weaponAttackData.ts`: nový `heldWeaponKey(item, index)` = `inventoryRowKey#indexVInventáři`; `chooseAttackAbility` hledá řádek podle něj. Staré postavy: volba se ukládá jen jako `attackAbility` na řádek inventáře, klíč útoku se nikam neukládá, takže uložené volby platí beze změny (jen dvě shodné řádky se už nepřepínají spolu). Breakdown drawer a npcCr používají stejný klíč z obou stran.
- E Improved Pact Weapon kontroluje `magicBonus.applied` místo `carried`: neatunovaná +1 zbraň → +1 z invokace.
- F `SpellActionData.timeUnit` (= `detail.time[0].unit` ve `spellActionData`, platí i pro řádky z předmětů). Actions: weapon řádky jen pod All/Attack/Action, spell řádky pod All/Attack vždy, jinak jen při `timeUnit === filter`; tabulka se ukáže, když má řádek (nebo se načítá pod All/Attack/Action).
- Docs: D453, STATUS.md.

## Ověření
- `npm run typecheck` OK, `npm run lint` 0 chyb (jen staré warningy), `npm test` 209 souborů / 3818 testů OK (jeden test R5c v CharacterSheet.test zprvu selhal, viz rozhodnutí 3, pak OK).
- Unit: weaponAttacks.test (Kensei Longbow DEX +4 / 1d8 + 2, pact options [dexterity, charisma]; D401 g test přepsán: +1 se uplatní, to-hit 8), spellActionRowData.test (Warlock 5 / Wizard 1 Levitate DC 14, pick Wizarda DC 15), RollButton.test (minimum), weaponAttackData.test (klíče `#0`, `#2`).
- E2E `fixesFSA.spec.ts`: a Kensei Longbow +4 (STR by dalo +5); b Levitate „DC 14“ (CHA 16 + PB 3); c dvě Dagger +5/+5 → +3/+5, po reloadu taky, `attackAbility` jen na prvním řádku; d (desktop + 390×844) Hellish Rebuke jen pod Reaction, Spiritual Weapon jen pod Bonus Action, pod Action jen Unarmed Strike, Other bez tabulky; e Math.random 0, CON 3: toast total „1“ + „(minimum 1)“, historie `1 − 4 = -3 → 1 (minimum 1)`. `actionGroups` R5c c: Sacred Flame pod Action, pod Bonus Action bez tabulky.
- Celé `npm run e2e`: 954 passed, 3,0 min.
- Čísla: Hellish Rebuke = reakce, Spiritual Weapon = bonusová akce s útokem podle reportu bug huntu; e2e d to potvrzuje na reálných datech.

## Rozhodnutí v kódu
1. Wording Hit Die: `… = -3 → 1` + poznámka „(minimum 1)“ (záporné číslo zůstává s ASCII „-“, jak ho tiskne formatRoll).
2. Kouzla s časem minute/hour se ukazují jen pod All a Attack, ne pod Other (zadání Other neměnilo).
3. „Nothing here for this character.“ se pod Bonus Action / Reaction neukáže, když tabulka má řádek kouzla; pod Action zůstává jako dřív (prázdné skupiny, existující unit test).
4. Kensei střelná zbraň dál smí použít Martial Arts kostku, pokud je větší (měnila se jen schopnost).

## Otázky
Žádné.

## Změněné obrazovky (pro kontrolu ze screenshotů)
- Actions: filtry Action / Bonus Action / Reaction (tabulka s kouzly), řádek Kensei střelné zbraně, Attack with u dvou shodných zbraní.
- Toast a Roll history po hodu Hit Die pod 1.

## Manual browser check for the user
Žádný.
