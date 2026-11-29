Spotřeba workflow: 2 076 923 tokenů subagentů, 230 volání nástrojů, doba běhu 158 s (z hlášení Claude Code o dokončení workflow).

# BUGS-dm — multi-agentní lov chyb, oblast DM

- HEAD: d950811 (F-GEN, D443); `git merge --ff-only origin/main` → Already up to date.
- Oblast: `src/dm/`, `src/encounters/`, `src/monsters/`, `src/sheet/combinedSpells.ts`; rozhodnutí D431–D443. Předchozí review: REPORT-REVIEW-MON.md + opravy D440.
- Části (8): run = EncounterRun.tsx · setup = EncounterSetup.tsx, encounterEdit.ts · generator = EncounterGenerator.tsx, generator.ts, fightEstimate.ts · combat = combat.ts, trackedUses.ts, encounterDifficulty.ts · npc = npcStats.ts, npcCharacter.ts, npcCr.ts, NpcList.tsx · store = encounterStore.ts, EncounterList.tsx, DmPage.tsx · monsters = monsterData.ts, monsterFormat.ts, bestiaryFilter.ts, MonsterStatBlock.tsx, Bestiary.tsx · spells = combinedSpells.ts.
- Agenti: 8 hunterů (nálezy 2/2/3/1/1/2/2/0 = 13), 13 vyvraceček (limit 40 nevyčerpán). Celkem 21 agentů.

## CONFIRMED

1. **medium** — `src/dm/EncounterRun.tsx:231`, `src/dm/EncounterSetup.tsx:363` (dva huntery, sloučeno). Tvorové přidaní v přípravě během běžícího boje se nikdy nedostanou do pořadí. Scénář: boj běží, DM v přípravě zvýší počet Vlků / přidá skupinu / NPC, uloží (D434 boj zachová) → nový tvor nemá řádek, tah, nejde zranit ani hodit záchranu, ale XP ho počítá. Varianta: skupina 1→2 zapne jeden hod iniciativy (encounterEdit.ts:25), ale pořadí drží jen `member` záznam původního člena → nový člen chybí taky. Příčina: `combat.order` se staví jen jednou (EncounterRun.tsx:302), `entryMemberIds` (combat.ts:127-133) přidá nové členy jen do sdíleného záznamu skupiny. Pozn.: známý bod (i) z REPORT-REVIEW-MON.md:99 („opravit později"), D440 ho neopravilo — není nový, ale trvá. Varianta 1→2 v předchozím review chyběla. Oprava: tlačítko „Přidat do iniciativy" / dorovnat `combat.order` při Run, nebo varovat při uložení.
2. **medium** — `src/dm/EncounterGenerator.tsx:90`. Návrh není svázán s nastavením, pro které vznikl. Generuj pro 4× úroveň 5, změň úroveň na 1 (nebo listy, tvar, prostředí), „Použít" bez nového generování → uloží se živý `party`/`sheets`/`defaultName`; odhad v přípravě se liší od přijatého návrhu, řádek XP obtížnosti pod návrhem (živé `thresholds`, ř. 88) nesouhlasí s uloženým odhadem návrhu, název „Horde" místo „Boss + minions". Oprava: uložit party/sheets/defaultName do `result` při generování, nebo `result` mazat při změně vstupů.
3. **medium** — `src/dm/EncounterRun.tsx:220`. `removeNpc` (smazaná postava NPC) staví `EncounterInput` bez `partySheets`; `save()` (encounterStore.ts:196-207) je nepřenese → listy družiny (D441) zmizí, odhad boje ztratí DPR družiny. Oprava: předat `partySheets`, nebo v `save()` `input.partySheets ?? existing?.partySheets` (jako u `combat`).
4. **medium** — `src/dm/EncounterList.tsx:35`. `encounterXp(encounter.groups, index)` bez `npcs`/`crs`/`exists` → seznam ukazuje XP a obtížnost bez NPC (např. „50 XP · Low" vs. 1 850 XP v přípravě a běhu), chybí i poznámka „N NPC nezapočteno". Rozpor s D438. Oprava: předat stejné argumenty jako EncounterSetup.tsx:319.
5. **low** — `src/dm/EncounterRun.tsx:997`. „Ukončit střetnutí" volá `commit(null)` a hned `onEnded()`; `commit` (188-195) chybu zápisu jen uloží do stavu → obrazovka zmizí, chyba se neukáže, uložený `combat` zůstane a další Run obnoví „ukončený" boj. Oprava: `commit` vrací boolean, `onEnded()` jen při úspěchu.
6. **low** — `src/dm/EncounterSetup.tsx:331`. NPC přidané dřív, než se načte encounter-rules, nedostane předvyplněné CR (D439): `addNpc` drží `crs` z renderu = `NO_CRS` (ř. 284). Okno krátké. Oprava: v `.then` ověřovat proti čerstvě načteným pravidlům / ref.
7. **low** — `src/encounters/generator.ts:83`. `secondaryScore` dělí `weakestHp`/`partyHp` bez ochrany nuly; list s `maxHpOverride` 0 (validate.ts:1028 ho přijme, `sheetCombatant` fightEstimate.ts:46 odmítá jen null) → NaN/Infinity v řazení, výběr D443 „nejbližší střed" náhodný. Oprava: `Math.max(1, hp)` nebo `sheetCombatant` vrací null pro maxHp ≤ 0.
8. **low** — `src/encounters/npcStats.ts:58,63`. Neznámá záchrana / iniciativa z listu se v střetnutí stane tichým +0 (zobrazení EncounterRun.tsx:673/695, hod iniciativy :311, skupinová záchrana :789), zatímco AC a max HP vracejí null (D438/D440). Oprava: nullable hodnoty, zobrazit „—", nehodit d20+0.
9. **low** — `src/monsters/MonsterStatBlock.tsx:140,144,153` (+ BeastStatBlock.tsx:188). `titleCase` dělá „Sleight Of Hand" i v historii hodů. Oprava: použít existující `skillLabel` (src/calculation/skills.ts:82).

## PLAUSIBLE

1. **low** — `src/monsters/monsterFormat.ts:73`. Denní kouzla se sdíleným fondem (klíče „1"/„2"/„3") se vypisují vzestupně (1/day před 3/day), protože `Object.entries` řadí celočíselné klíče; „1e"/„2e" drží pořadí dat. Nepotvrzeno, zda nějaká příšera má víc sdílených klíčů (data/ zakázáno; DATA.md cituje jen jeden klíč „1"). Oprava: seřadit podle číslice sestupně.

## Konflikty s rozhodnutím

- `src/encounters/fightEstimate.ts:72` — **D441** (CONFIRMED jako důsledek pravidla). Pro družinu 2 stejných členů je pásmo „Someone will likely drop" prázdné (0,75 × HP družiny = 1,5 × nejslabší), pro 1 člena chybí obě střední pásma. Generátor pak na požadavek „likely drop" vrátí „Closest match · Party could die" (generator.ts:83 míří na 1,8 × nejslabší). Proč na tom záleží: malá skupina / sólo hráč dostane smrtící boj místo požadovaného.
- `src/encounters/combat.ts:232` — **D434** (REJECTED). Hozené záchrany ignorují stavy (Stunned/Paralyzed auto-fail STR/DEX, Restrained nevýhoda). D434 definuje záchranu jako d20 + bonus, stavy jako štítky, ruční přepnutí výsledku je náhrada. Proč může vadit: DM musí na auto-fail myslet sám, jinak „half" polovičí zranění omráčené příšery.

## Počty

Zamítnuto 1 (combat.ts:232, viz konflikty), neověřeno 0. Sloučené duplikáty 1 (run + setup). Část spells: 0 nálezů.

## Otázky pro uživatele

1. **Malé družiny v generátoru (D441).** U 1–2 hráčů „Někdo asi padne" nikdy nenastane a generátor nabídne boj „Družina může zemřít". Možnosti: (a) nejdřív testovat pásma podle nejslabšího člena, pak teprve 0,75 × HP družiny; (b) jen pro malé družiny stropovat cíl pod hranici „může zemřít"; (c) nechat tak. Doporučení: (a) — jednoduché a pásma dávají smysl i pro sólo hráče.
2. **Stavy a záchrany (D434).** Má aplikace u Stunned/Paralyzed/Petrified/Unconscious sama hodit neúspěch STR/DEX záchrany (a u Restrained dát nevýhodu na DEX)? (a) ano, automaticky; (b) jen upozornit u výsledku; (c) nechat ručně. Doporučení: (b) — nic nepřepisuje, ale DM na to nezapomene.
3. **Přidání tvora do běžícího boje.** Přidat tlačítko „Přidat do iniciativy" na obrazovku boje, nebo při uložení přípravy jen varovat? Doporučení: tlačítko (navrhlo už předchozí review), varování je jen náplast.
