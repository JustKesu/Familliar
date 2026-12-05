Subagenti: 15 agentů, 1 440 027 tokenů, 194 volání nástrojů, ~2 min 39 s (workflow wf_96a9071a-1d5).

# REPORT-BUGS-sheet-actions — multi-agent bug hunt

- HEAD: d125090 (ff-merge z origin/main proběhl).
- Oblast: sheet-actions (Actions část listu: útoky zbraní, řádky schopností a kouzel, počítadla použití, pooly, odpočinky, hody kostkou).
- Fáze: Hunt 8 agentů, Disprove 7 agentů (limit 5 na kus, nevyčerpán). Žádný nález nezůstal neověřený.
- Kusy:
  1. attacks-core: calculation/weaponAttacks.ts, calculation/hands.ts
  2. attack-data: sheet/weaponAttackData.ts, sheet/pactWeapon.ts, actions/combatActions.ts
  3. feature-rows: sheet/featureActionRowData.ts, actions/actionTableFeatureData.ts, sheet/featureReach.ts, calculation/breathWeapon.ts — 0 nálezů
  4. spell-rows: sheet/spellActionRowData.ts, calculation/freeCastResources.ts
  5. pools: calculation/classPools.ts (+ čtení resources.ts) — 0 nálezů
  6. rest: rest/rest.ts + CharacterSheet.tsx ~2580–2910 a drawery ~3620–3810
  7. dice: dice/roll.ts, RollButton.tsx, RollUi.tsx, RollHistory.tsx
  8. sheet-actions-ui: CharacterSheet.tsx ~380–1170 + wiring ~3330–3560

## CONFIRMED

1. **medium** — `src/calculation/weaponAttacks.ts:181-188, 218, 232-234` — Kensei střelná zbraň útočí Sílou.
   Monk (Kensei) 3, Sil 16 / Obr 14, Kensei střelná zbraň Longbow: to-hit i zranění se počítá ze Síly (+3), správně Obratnost (+2). `isMonkWeapon` vrací true pro každou Kensei volbu (i slot 'R' z kensei.ts:94), větev monkWeapon v `abilityFor` bere max(Sil, Obr) a pact větev nabízí Sílu. Martial Arts dovoluje jen Obr místo Sil, nikdy opačně. Test na střelnou Kensei zbraň neexistuje.
   Oprava: ve větvích monkWeapon a pact dávat zbrani s typeCode 'R' bez Finesse jen Obratnost.
2. **medium** — `src/sheet/spellActionRowData.ts:122` (+133, 153) — kouzla z invokací ztratí DC/to-hit v multiclassu s Warlockem.
   Warlock 5 / Wizard 1 s Ascendant Step: řádek Levitate nemá DC, hláška „could belong to more than one casting class“. SpellList.tsx:237-244 u invokace nezaznamená třídu, `casterFor` ji počítá jen do `grantedByClass`, třídní větev potřebuje classOrigins/subclassOwners, při 2 sesílacích třídách padá na řádek 153. Komentář na 121 slibuje čísla Warlocka, platí jen u jedné třídy.
   Oprava: když má záznam optionalFeatureOrigins/itemInvocationOrigins z invokace a existuje Warlock, vrátit Warlockova čísla před kontrolou počtu tříd.
3. **low** — `src/sheet/CharacterSheet.tsx:3632` (takeShortRest 2647, rest.ts:50) — Short Rest jde dokončit při 0 HP.
   Fighter na 0 HP: Finish Short Rest vrátí Second Wind, Warlockovi pact sloty. Long Rest je při 0 HP zakázaný („Needs at least 1 Hit Point“, F-7b), Short Rest ne, přestože XPHB i DATA.md:2046 vyžadují ≥1 HP pro oba. Dvě cesty si odporují.
   Oprava: tlačítko disabled + early return v takeShortRest při currentHp === 0, title `needsHitPointReason`.
4. **low** — `src/dice/RollButton.tsx:89-90` (+ CharacterSheet.tsx:2696) — hod Hit Die ukáže 0 nebo zápor, ale vyléčí 1.
   Kon 6 (−2), d6 padne 1: toast i historie „1 − 2 = -1“, HP +1 (`Math.max(1, total)` v rollHitDie). REPORT-REVIEW-SHEET-B #3 opravil jen léčení, ne zobrazení.
   Oprava: hlásit už oříznutý součet (min 1) do toastu i historie.
5. **low** — `src/sheet/weaponAttackData.ts:64` (+ CharacterSheet.tsx:2496, 851) — dvě stejné držené zbraně sdílí klíč útoku.
   Dvě Dýky vyndané ze stacku (D188 je nechává jako dva řádky): „Attack with: Strength“ na jedné přepne obě. Klíč = `inventoryRowKey`, který je pro shodné řádky stejný; `chooseAttackAbility` přepíše všechny řádky s tím klíčem. Dopad malý, rozdílná volba pro dvě stejné zbraně se v praxi chce zřídka.
   Oprava: klíč `${inventoryRowKey(item)}#${index}` a chooseAttackAbility podle indexu.

## PLAUSIBLE

Žádné.

## Konflikty s rozhodnutím

- Improved Pact Weapon +1 se nepřidá k neatunované zbrani s vlastním bonusem (weaponAttacks.ts:398-405, kontroluje `carried` místo `applied`) → **D401**, test weaponAttacks.test.ts:274 to hlídá úmyslně. Výsledek: neatunovaná +1 zbraň útočí s +0. Může vadit, pokud D401 neměl tenhle případ na mysli (viz otázka 1).
- Filtry Bonus Action / Reaction neukážou kouzla s útokem nebo záchranou (Hellish Rebuke, Spiritual Weapon) a filtr Action je ukáže (CharacterSheet.tsx:858) → **D181/D182**, e2e actionGroups.spec.ts „R5c c“. Chování je podle rozhodnutí, ale u stolu hráč reakční kouzlo pod filtrem Reaction nenajde (viz otázka 2).

## Počty

Zamítnuto 2 (obě jako konflikt s rozhodnutím výše), neověřeno 0. Kusy feature-rows a pools bez nálezu.

## Otázky pro uživatele

1. **Neatunovaná magická zbraň jako pact weapon.** Dnes: Warlock s Improved Pact Weapon, +1 zbraň vyžadující attunement, bez attunementu → útočí s +0 (vlastní +1 nefunguje, invokace +1 také ne). Možnosti: (a) nechat podle D401; (b) dokud zbraň není atunovaná, dát jí +1 z invokace. Doporučení: (b) — pravidlo invokace mluví o zbrani „bez magického bonusu“ a neatunovaná zbraň bonus fakticky nemá. Vyžaduje nové rozhodnutí reverzující část D401.
2. **Reakční a bonusová kouzla s útokem/záchranou ve filtrech.** Dnes: Hellish Rebuke se ve filtru Reaction neukáže vůbec, ve filtru Action ano. Možnosti: (a) nechat (D182); (b) filtrovat řádky kouzel v tabulce podle času seslání, takže Reaction ukáže tabulku jen s reakčními kouzly. Doporučení: (b), filtr, který kouzlo schová, je u stolu matoucí.
