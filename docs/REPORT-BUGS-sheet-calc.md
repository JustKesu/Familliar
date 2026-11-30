Tokeny: workflow 1 364 790 tokenů subagentů (14 agentů, 149 volání nástrojů), trvání workflow 2 min 13 s (133 257 ms), jak je ukazuje Claude Code; spotřebu hlavní session Claude Code zvlášť neukazuje.

# REPORT-BUGS-sheet-calc — multi-agentní lov chyb

- HEAD: 5c57860 (fetch + `merge --ff-only`: už aktuální), větev main.
- Oblast: sheet-calc, tedy `src/calculation/` (bez spellSlots, spellcasting, spellCounts, weaponAttacks, item*, attunement, magicBonus) + `src/sheet/{class,species,concentration}SaveAdvantages.ts`.
- Kousky (7):
  - P1 resources.ts
  - P2 classPools, freeCastResources, characterLevel, hitDice
  - P3 armourClass, speciesNatural, hands, fightingStyles
  - P4 abilityScores, featEffects, featureGrants
  - P5 savingThrows, skills, proficiencies, proficiencyBonus, classProficiencies, initiative
  - P6 class/species/concentrationSaveAdvantages, damageResponses, conditionSpeed, featureSpeed
  - P7 maxHitPoints, speciesTraits, breathWeapon, types
- Agenti: Hunt 7, Disprove 7 (jeden na nález). P2 nenašel nic. Žádný agent neselhal.

## CONFIRMED

1. **medium** — `src/calculation/resources.ts:534` (computeResourceMax, volané z ~699-719). Multiclass s jediným dárcem Channel Divinity, kde je druhá třída se stejným sloupcem v tabulce zapsaná dřív: Paladin 2 / Cleric 3 → max 0, nebo „unknown“ (pomlčka v buňce), správně 2 (od Clerika). Smyčka vrací první třídu, která má sloupec, a nekontroluje, že počet > 0; `poolGrantingClasses` zná skutečného dárce, ale nepoužije se. Test classPools.test.ts:74 kryje jen pořadí Cleric-první. Fix: při `granters.length === 1` volat computeResourceMax s `classes: granters`.
2. **medium** — `src/calculation/featEffects.ts:221`. Half-feat +1 z Manage Feats (manual), invokace nebo itemu nerespektuje strop 20: STR 20 + Athlete → STR 21. Strop (D259) hlídá jen karty ASI/Feat ve wizardu; ManageFeatsPanel.tsx:381 nabízí všechny vlastnosti. Fix: v featAbilityScoreContributions ořezat přírůstek na featAbilityCap (20, Epic Boon 30) jako u itemů.
3. **medium** — `src/calculation/abilityScores.ts:52`. Primal Champion (Barbarian 20: STR/CON +4, max 25) a Body and Mind (Monk 20: DEX/WIS +4, max 25) se nikde nepřičítají; promítá se do záchran, dovedností, útoků, HP a AC. Žádné rozhodnutí to nevynechává. Fix: příspěvek třídní schopnosti v computeAbilityScore pro úroveň třídy 20.
4. **medium** — `src/calculation/initiative.ts:31`. Gloom Stalker (XPHB) 3+: Dread Ambusher přičítá WIS mod k iniciativě; list ukazuje jen DEX + Alert + itemy (WIS 16 / DEX 14 → +2 místo +5). Feature existuje jen jako uses řádek v resources.ts:224. Fix: řádek rozpisu „Dread Ambusher“ = WIS mod.
5. **medium** — `src/damageResponses/featureDamageResponses.ts:135` (mimo vyjmenované soubory, ale je to vstup damageResponses.ts:168-194). Stormborn (Druid Circle of the Sea 14) má odolnost Cold/Lightning/Thunder bez `condition`, list ji ukazuje jako trvalou; podle XPHB jen při aktivním Wrath of the Sea. Sweep D198 řádek přeskočil. Fix: `condition: 'while your Wrath of the Sea is active'`.
6. **medium** — `src/calculation/maxHitPoints.ts:146` (+172-176). Chybí minimum 1 HP za úroveň: kostka za úroveň a Con mod × úroveň se sčítají zvlášť. Con 8 a zapsaný hod 1 → úroveň přidá 0; Con 3-5 wizard → 0 nebo méně za úroveň. XPHB: „(minimum of 1)“. Fix: za úroveň `max(1, kostka + conMod)`, nebo korekční řádek.
7. **low** — `src/calculation/armourClass.ts:259-260, :292`. Nasazené vlastní brnění/štít bez AC nebo kategorie jde jen do `gear.incompleteArmour` (armourClassData.ts:164, :216), `gear.armour/shield` zůstane null → Unarmored Defense může vyhrát a Defense +1 se zahodí. Dopad malý, list už hlásí armourNotSet. Fix: neprázdné incompleteArmour počítat jako nasazené brnění/štít.

## PLAUSIBLE

Žádné.

## Konflikty s rozhodnutím

Žádné. Hunteři hledali v DECISIONS.md, žádný nález neodpovídá chování, které zaznamenává rozhodnutí.

## Počty

Nálezů 7, ověřeno 7, zamítnuto 0, neověřeno 0. Nálezy 3 a 4 jsou na hraně „chybějící funkce“ (HUNT-BUGS je vylučuje); ponechány, protože list ukazuje špatné číslo.

## Otázky pro uživatele

- **Primal Champion / Body and Mind (nález 3):** Barbarian nebo Monk na 20. úrovni má mít dvě vlastnosti o 4 vyšší (až 25). Možnosti: (a) přičítat automaticky, (b) nechat hráče zapsat ručně. Doporučení: (a), jde o pevné pravidlo a hráč nemá ruční cestu přes strop 20.
- **Minimum 1 HP za úroveň (nález 6):** XPHB to výslovně uvádí. Týká se jen postav s Con 9 a méně. Doporučení: zavést.
- **Half-feat nad 20 (nález 2):** má Manage Feats u vlastnosti na 20 přírůstek ořezat (tiše), nebo nabídku té vlastnosti zakázat? Doporučení: ořezat ve výpočtu i zakázat v nabídce.
- **Dread Ambusher (nález 4):** přidat WIS do iniciativy automaticky? Doporučení: ano, stejně jako Alert (D289).
