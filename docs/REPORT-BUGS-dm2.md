# BUGS-dm2 — lov chyb, oblast DM podruhé

- HEAD: 20bdcbf. Oblast: kód po BUGS-dm (D445–D452): `scaleMonster.ts`, `monsterLibrary.ts`, `generator.ts`, `aiFill.ts`,
  `aiNotes.ts`, `src/ai/`, `EncounterGenerator.tsx`, snímek generátoru a místa, kde se potkávají s `EncounterSetup.tsx`,
  `EncounterRun.tsx`, `combat.ts`, `Bestiary.tsx`.
- Odchylka od `HUNT-BUGS.md`: kvůli limitu účtu lov dělal jeden agent, bez samostatných lovců a vyvraceček. Nálezy ověřil
  průchodem kódu, souhrnným skriptem nad daty a u 1–4 testem po opravě. Nezávislé vyvracení neproběhlo.

## CONFIRMED (opraveno)

1. **medium** — `src/encounters/aiNotes.ts` `writeAiNotes`. Zatímco AI píše poznámky, „Back to generator“ → „Use this“ →
   Replace: druhé volání se zahodilo a dobíhající první uložilo k novým monstrům poznámky o starých. Oprava: platí jen
   nejnovější volání, bez klíče se běžící zruší.
2. **medium** — `src/encounters/scaleMonster.ts` škálování poškození. Útok s poznámkou o formě v názvu („Grave Strike
   (Vampire Form Only)“) se nespároval s názvem v Multiattacku, takže při změně počtu útoků se poškození nepřepočítalo
   (Vampire 13 → 14: tři útoky v plné síle). Týká se Vampire, Harkon Lukas, Mage Hunter, Yuan-ti Malison (Type 3).
3. **low** — `src/dm/EncounterGenerator.tsx`. Nenačtený datový soubor = navždy „Loading bestiary…“. Oprava: hláška.
4. **low** — `src/dm/EncounterGenerator.tsx`. Deník družiny bez max HP, AC nebo poškození generátor tiše vynechal, příprava
   to říká. Oprava: stejná poznámka u návrhu.

## Konflikty s rozhodnutím (všechny vyřešeny 26. 12., D464)

- **D445 krok 4, CR 0** (high; opraveno 26. 12. variantou (a), volba Claude, ne Daniela). Řádek CR 0 má střed poškození 0,5, takže f na CR 1 je 23. Commoner (1d4) dostane na CR 1
  23d4, průměr 57; tabulka chce 9–14. Naopak 17 z 34 monster CR 0 má poškození bez kostek („1 Piercing damage“), to se
  neškáluje vůbec a na CR 1 zůstane 1. Generátor (D447) takhle škáluje sám, až o 4 řádky, tedy CR 0 → CR 1.
- **D445 / D434, změna CR za běžícího boje** (medium). HP v boji jsou uložená čísla, maximum se bere z nového CR: Wolf
  11/11 po změně na CR 3 ukáže 11/27, po snížení CR může mít víc než maximum. Žádné D to neřeší.
- **D452 d, hráči** (low). Po Replace s jinými deníky zůstanou v Players i jména z předchozích deníků.

## Počty

4 CONFIRMED, 0 PLAUSIBLE, 3 konflikty. Knihovna monster, vyplnění z věty a `src/ai/`: 0 nálezů.

## Otázky pro uživatele (zodpovězené, všude varianta a)

1. **Monstra CR 0 zvětšená na vyšší CR.** (a) počítat od skutečného poškození monstra místo od řádku tabulky a škálovat
   i pevné číslo; (b) CR 0 vůbec neškálovat; (c) nechat. Doporučení (a).
2. **Změna CR monstra během boje.** (a) zachovat utržené zranění: zdravý má plné nové maximum, zraněnému chybí stejně HP
   jako předtím; (b) zachovat procento; (c) nechat. Doporučení (a).
3. **Hráči po nahrazení souboje z generátoru.** (a) odebrat jména deníků, které v novém návrhu nejsou, ručně napsaná
   nechat; (b) nechat všechna. Doporučení (a).
