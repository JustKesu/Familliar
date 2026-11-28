# REPORT — GEN-1: odhad délky a nebezpečnosti boje v nastavení střetnutí (D441)

Start z 5fa702e (fetch + `merge --ff-only`: Already up to date). STOP podmínky (a)/(b) nenastaly: max HP, AC i DPR
listu jdou přes existující `loadNpcStats` / `loadNpcOffence`, bez kopírování logiky sheetu; ~10 míst v kódu.

## Co se změnilo
- `src/encounters/fightEstimate.ts` (nový, čistý): `hitChance`, `monsterCombatant`, `sheetCombatant`, `estimatedMember`,
  `estimateFight`, `fightEstimate` (sestaví party/nepřátele + poznámky), `estimateLine`, `estimateDetails`. Pravidla přesně
  dle zadání (D441).
- `encounterStore.ts`: schéma 4, volitelné `partySheets?: string[]`, `migrateV3` (chybí → `[]`), v1/v2 řetězí i v3.
- `EncounterSetup.tsx`: sekce „Party sheets“ (chips + select „Add party sheet“, jen postavy s `npc` ≠ true; výběr přidá
  jméno do players), pod XP lištou `FightEstimateLine` (řádek + detaily „Party DPR x · Enemy HP y · Enemy damage z“ +
  poznámky). Čísla listů (party i NPC) se načtou asynchronně a cachují podle id.
- `index.css`: `.encounter-estimate*`. Docs: D441, STATUS, DATA.md (kontrola cr-statistics).
- E2E `dmNpcCombat` čeká uložené schéma 4. Ostatní DM seedy (schéma 3) beze změny — migrace je načte.

## Ověřeno
- Data (skript): 34 řádků, všechna pole, CR 1–20 existují. Unit testy berou reálné řádky CR 1/4, 1, 2, 5.
- Unit `fightEstimate.test.ts`: clamp obě meze, save 0,65, monstrum (AC číslo i objekt, chybí průměr HP / řádek CR),
  člen bez listu (L2, L5), list bez max HP, 6 vlků vs 4×L2 (DPR 19,25, 3 kola, Medium, „Someone will likely drop“),
  3 délky, 4 nebezpečí, prázdné strany, mix listů + odhadnutých členů, chybějící party, neznámé monstrum, NPC bez max HP.
  `encounters.test.ts`: migrace v1→4, v2→4, v3→4.
- E2E `dmFightEstimate` a–c (řádek odhadu, výběr listu přidá hráče a změní detaily, uloží schéma 4, smazaný list =
  poznámka + „Deleted sheet“ a návrat odhadu), d (390×844: řádek ve viewportu, bez horizontálního scrollu).
- typecheck OK, test 3730/3730, validate-data 195/195, celý e2e 885/885 (3,1 min).

## Rozhodnutí v kódu
- `partySheets` je v typu volitelné (validace: chybí nebo pole stringů) — staré fixtury a testy se nemusely měnit.
- „Počet listů“ v party.size − listy = existující listy včetně těch bez čísel; smazané se nepočítají.
- List / NPC se vynechá i při neznámé AC nebo bez útoku (nejen max HP) — poznámka „… without max HP, AC or damage left out“.
- Monstrum bez průměru HP, bez AC nebo s CR mimo tabulku = „monster without stats left out“; AC = první položka `ac`.
- Party DPR 0 nebo prázdná strana = žádný odhad. Odhad se ukazuje jen když jsou v boji monstra nebo NPC.
- Detaily jsou viditelný druhý řádek, ne tooltip (funguje i na dotyku).
- List, který se ještě načítá, se do odhadu nepočítá, dokud nedorazí čísla.
- Smazaný list zůstává v `partySheets` jako chip „Deleted sheet“ s ×; dialog Delete postavy ho nepočítá (mimo rozsah).

## Otázky
- Dialog mazání postavy na home neříká, že je postava v `partySheets` některého střetnutí (u NPC to D440 dělá).

## Manual browser check for the user
Žádný — vzhled kontroluje plánovací chat ze screenshotů. Změněná obrazovka: nastavení střetnutí (Party sheets, řádek
odhadu pod XP lištou).
