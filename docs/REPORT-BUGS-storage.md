Spotřeba běhu: workflow 9 agentů, 1 076 119 tokenů subagentů, 170 volání nástrojů, 142 s (podle Claude Code; hlavní sezení nezapočteno, Claude Code ho v sezení neukazuje).

# BUGS-storage — multi-agentní lov chyb (HUNT-BUGS.md)

- HEAD: 4ad6977 (merge --ff-only z origin/main proběhl, b9667ab → 4ad6977)
- Oblast: storage (postavy, nastavení, knihovna monster, AI nastavení, migrace encounterů v4→v6)
- Agenti: Hunt 8, Disprove 1 (jen 1 nález přežil fázi Hunt). Workflow `bugs-storage`, run wf_86885244-69a.

## Kusy (piece list)

1. migrations — src/storage/migrations.ts, wireFormat.ts, errors.ts
2. validate-a — src/storage/validate.ts ř. 1–900
3. validate-b — src/storage/validate.ts ř. 880–1763
4. store-a — src/storage/characterStore.ts ř. 1–680, choiceMatch.ts, settingsStore.ts
5. store-b — src/storage/characterStore.ts ř. 660–1313 (markNpc, duplicateAsNpc, import/export, oprava při čtení)
6. shape-fills — src/storage/character.ts + load-time fills (spellbookFill v manageSpellsData.ts / CharacterSheet.tsx, withMaxHpFollow)
7. manager-io — src/CharacterManager.tsx (jen import/export/redirect po smazání), src/app/download.ts
8. new-stores — src/monsters/monsterLibrary.ts, src/ai/aiSettings.ts, encounterStore.ts jen migrateV4/migrateV5

Nálezy z Hunt fáze podle kusů: store-a 1, ostatní 0 (všech 7 vrátilo explicitně prázdný seznam, ne chybu).

## CONFIRMED

1. **low** — `src/storage/characterStore.ts:90` (getBrowserStorage, volané z konstruktoru ř. 531)
   Scénář: localStorage je téměř plné (portréty, knihovna monster, encountery) a zbývá míň než ~28 znaků. Při dalším načtení `new CharacterStore()` (CharacterManager.tsx:51, EncounterSetup.tsx:87, EncounterRun.tsx:124) zápis sondy `__familliar_storage_probe__` vyhodí QuotaExceededError, ten se převede na StorageUnavailableError → seznam postav se nezobrazí vůbec, nejde nic otevřít, exportovat ani smazat pro uvolnění místa. Má: seznam se načte (čtení místo nepotřebuje), selže až zápis se StorageFullError.
   Příčina: catch sondy nerozlišuje kvótu; `isQuotaExceeded` se kontroluje jen ve writePayload (ř. 609). Žádné D-číslo sondu nepokrývá.
   Oprava: v getBrowserStorage při `isQuotaExceeded(error)` vrátit `globalThis.localStorage` místo throw (nebo sondovat přes getItem).

## PLAUSIBLE

Žádné.

## Konflikty s rozhodnutím

Žádné.

## Počty

Zamítnuto 0, neověřeno 0 (limit 40 disproverů nebyl dosažen).

## Otázky pro uživatele

- Plné úložiště prohlížeče (vzácné, hlavně s mnoha portréty): dnes se aplikace tváří, že úložiště „není dostupné“, a nepustí k postavám vůbec. Varianty: (a) opravit, aby se postavy daly aspoň otevřít, exportovat a smazat, a chyba přišla až při ukládání; (b) nechat být, je to velmi vzácné. Doporučení: (a), jde o jednořádkovou úpravu a bez ní uživatel nemá v aplikaci jak se z plného úložiště dostat.
