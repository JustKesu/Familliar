# F-SI — opravy z bug huntu sheet-inventory (D456)

HEAD před úkolem f64d508 (fetch + ff, už aktuální). Podklad: docs/REPORT-BUGS-sheet-inventory.md, CONFIRMED 1–12.

## Krok 1: dotčená místa (cca 20, bez rozdělení)
| Soubor | Funkce | Bod |
|---|---|---|
| sheet/ManageInventoryPanel.tsx | CommitNumberField | A |
| 〃 | stav editu + rowsUpTo | C |
| 〃 | toggleAttune | E |
| 〃 | CustomItemForm.submit, addCustom | G |
| 〃 | saveCustom | I |
| inventory/inventoryData.ts | customDefinitionKey, isSameItem | B, E |
| 〃 | splitOneOff, returnToStack + mergedStack | D |
| 〃 | copiedMagicBonusOf, customItemFromRef | G |
| inventory/customItemGrants.ts | grantingCustomRows | D |
| inventory/equipActions.ts | toggleEquip (worn) | J |
| inventory/ammunition.ts | spendAmmo | H |
| sheet/itemFlatBonusData.ts | buildItemFlatBonusGrants | E |
| calculation/itemAbilityScores.ts | describe, itemAbilityScoreContributions | F |
| dm/EncounterGenerator.tsx | EncounterGenerator | Ka |
| spells/knownSpells.ts, sheet/ManageSpellsPanel.tsx | manageSpellsNote | Kb |
| sheet/spellsTabData.ts, SpellList.tsx, CharacterSheet.tsx | spellSubtitle, provenanceLabel, karta seslání druhu | Kc |

Form a describeCustomAbilityScoresProblem záporné hodnoty už přijímaly (0 odmítají); beze změny. Bez nového uloženého pole a beze změny schématu.

## Ověření
- typecheck OK; npm test 211 souborů / 3850 testů OK; validate-data 195/195.
- e2e plný běh: 970 OK, 1 selhání (speciesCantrip S2 a hledal kartu seslání pod starým jménem „Elf; High Elf Lineage“); po úpravě aserce soubor 8/8. Plný běh se po té změně testu neopakoval. Trval 3,1 min (nad 3 min).
- Nové: `src/inventory/fixesFSI.test.ts` (B, D, F, H), `e2e/fixesFSI.spec.ts` a–h (h desktop + 390×844).
- Upravené aserce: sheetSpellsFSS d (nová poznámka), speciesCantrip a CharacterSheet.test („Elf (High Elf Lineage)“), knownSpells.test (`fromSpecies`).
- Data (scripts/fsi-data.js, nekomitnuto): Ring of Protection XDMG +1 AC / +1 saves; všech 8 zbraní s bonusWeapon +2 vyžaduje attunement, g) proto kopii nejdřív attunuje. DATA.md beze změny.
- Subagenti: žádní.

## Rozhodnutí v kódu
- A: reset draftu jen u peněžních polí; množství se ukládá tak, jak je napsané.
- C: edit se nezavírá při jakékoli změně délky, jen když se změní řádky na pozicích 0..editovaný (přidání na konec edit nezruší); platí i pro Equip ze záložky Inventory.
- D: returnToStack najde i stack lišící se jen attunementem, jinak by se odštěpená (neattunovaná) kopie už nevrátila (D188).
- D: „jednou na definici“ platí i pro invokace z předmětu; bere se první řádek, který právě grantuje.
- F: nejdřív zvýšení, potom postihy, aby výsledek nezávisel na pořadí v inventáři.
- Kb: nové znění jen u pevných kouzel druhu. Ostatní zdroje v Manage Spells (i „your species cantrip“) a pickery wizardu mají dál závorky.
- Kc: formatSpeciesName i na kartě seslání druhu a v provenance (detail kouzla, řádek na Actions).
- CLAUDE.md zakazuje dev server a prohlížeč; hook, který chtěl preview, jsem neposlechl.

## Dodatek D457 (na „Yes, fix it“)
- Kopie téhož předmětu počítají flat bonusy, ability score a bonusy familiára jednou i bez attunementu (`repeatCopyDetector`; itemFlatBonusData, itemAbilityScoreData, familiarItemBonuses). Platí i pro předměty z dat, ne jen custom.
- typecheck OK; npm test 3853 OK; validate-data 195/195; plný e2e 972/972 (3,1 min), nový scénář `fixesFSI` i.
- D457 přidáno do DECISIONS.md.

## Pro uživatele
- Ukončím-li attunement na stacku a attunuju jinou kopii téhož custom itemu, její použití kouzel začínají nevyčerpaná.
- Netrackované docs/REPORT-*.md a CLAUDE-1.md nejsou z tohoto úkolu, nekomitnuty.

## Manual browser check for the user
none - the planning chat checks the looks from screenshots. Změněné obrazovky:
- Manage Inventory (měna, hláška u druhé kopie, edit custom itemu).
- Rozpis ability score (záporný předmět).
- Generátor otevřený z encounteru (řádek „For encounter:“).
- Manage Spells (poznámka u kouzla druhu).
- Záložka Spells a Actions u postavy s kouzlem druhu (název druhu).
