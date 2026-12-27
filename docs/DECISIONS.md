# Decisions

Settled decisions for the Familliar project, and the reasoning behind
them. Entries are added here as decisions are made; they are never
rewritten when the code that implements them later changes. If a
decision is reversed, a new entry records that — this file is not
edited to erase what used to be true.

---

## D1 — Character storage — localStorage, versioned, with file export/import

**Where characters live.** In the browser's localStorage, on the machine
that created them. Keyed per browser: no accounts, no login, no server.
A character made in one browser is not visible in another, and two
players on two machines share nothing.

**What the store holds.** An ARRAY of characters, not a single one —
already decided below, unchanged here.

**The stored payload carries a schema version number, written from the
very first save.** Not added later when it is first needed. The version
is part of the payload from the first line of persistence code that ever
runs.

Rationale: the same argument as the array. Once a save exists in a
player's browser we cannot reach in and fix it. A stored blob with no
version can only be guessed at, so the day the format changes the honest
options are to guess or to discard the save. A number written from the
start means an old save can be recognised and MIGRATED to the new shape
instead of thrown away. Writing it now is one field; retrofitting it is
impossible for saves already on disk.

**Export writes a JSON file to disk; import reads one back.** Both are in
the definition of done, not optional extras.

Rationale, two reasons. First, localStorage is not durable storage — it
is wiped when the user clears browsing data, which people do routinely
and without connecting it to losing a character. Export is the only
backup a player has. Second, export is how a character moves between
machines: with no server and no accounts, a file is the transport.

**Import must validate what it reads, and refuse bad input with a clear
message.** An import that does not recognise the file, or finds it
malformed, or cannot handle its schema version, says so and changes
nothing. It must never write a partially-understood character into the
store, and must never leave the store in a worse state than before the
attempt. A failed import is a no-op plus an explanation the player can
act on.

Rationale: the imported file came from outside the app. It may be an
older export, a hand-edited file, or the wrong file entirely. The store
holds every character the player owns, so the cost of accepting garbage
is not one bad character — it is a store that may no longer load at all.

**Export file format — an ARRAY, always, even for one character.** An
export file's top level is a list of characters, never a bare single
character object. The phase 1 UI only ever exports one character at a
time, so in practice every file holds a one-element array.

Rationale: same argument as the storage array. Exporting the whole
roster at once is a plausible later feature, and with the array shape
already in place it needs no format change — only the UI gains a
button. Committing to a bare-object format now would mean either a
breaking format change later or permanently supporting two shapes.

**Import — never overwrites.** Every imported character is added to the
store as a NEW character with a freshly generated id, regardless of
whether a character with the same name or id already exists. Import
cannot destroy or replace anything already in the store.

Rationale: the whole point of export/import is to protect against loss
(see above). An import path that can silently overwrite an existing
character turns the safety net into a new way to lose one — importing
an old backup by mistake would clobber current progress. Duplicate
names are a cosmetic problem the UI can surface (e.g. showing the
import date), not a destructive one.

## D2 — How many characters per browser — a LIST from day one

Storage holds an ARRAY of characters, not a single character, from the
first line of persistence code.

The phase 1 UI may expose only one of them; that is a UI question and can
stay simple. The STORAGE SHAPE is not a UI question and is decided now.

Rationale: same argument as the multiclass array below. Storing a list
from the start is nearly free; retrofitting one later is expensive —
every load, save, migration and reference would have to change, plus a
migration for characters already saved in players' browsers.

Note the project description places "multiple characters" in phase 2.
That still holds for the UI. Only the data shape moves earlier.

## D3 — TypeScript, strict mode

The app is written in TypeScript with `strict: true` (tsconfig.app.json,
tsconfig.node.json and tsconfig.test.json). Not negotiable per-file: no
opting out with `any` where a real type is possible.

Rationale: the 5etools data is deeply nested and irregularly shaped (see
the whole "Traps" section of DATA.md — blank sources meaning PHB, fields
that are string-or-null, flags that only exist for some item kinds).
Those are exactly the mistakes the compiler catches for free.

Type definitions for the game data are written as the features that
consume them are built, not upfront.

## D4 — Markup renderer — two layers, references are not links yet

`src/markup/` is split so that display decisions never leak into parsing:

    parseMarkup.ts   string -> {name, args} nodes. Syntax only.
    tags.ts          what each tag MEANS: display text + reference target.
    Markup.tsx       React. Owns every visual decision.

Cross-references (`{@spell}`, `{@item}`, `{@condition}`, `{@creature}`)
render as plain styled text, NOT links. Routing does not exist yet.

They are structured so links can be added by changing Markup.tsx alone:
the parser keeps every argument, and the rendered element carries
`data-ref-category`, `data-ref-name` and `data-ref-source`. Nothing that
a link would need is discarded along the way.

Tag display semantics were taken from `js/render.js` in the 5etools
source (class `Renderer.tag`). Reimplemented for React, not copied.

## D5 — Markup — a blank source is preserved, never defaulted

`{@condition prone}` and `{@status concentration||concentrating}` carry no
source. The renderer records that as an empty string rather than filling in
a default.
Rationale: per DATA.md a blank source means the 2014 PHB, not "the current
book". Defaulting it inside the renderer would bury that distinction
somewhere the feature that eventually resolves these links cannot see it.

## D6 — Markup — unknown tags degrade, they never throw

An unrecognised tag renders its first argument, which for every 5etools tag
is human-readable text. Braces are never shown to the player. The same
applies to unrecognised nested entry types, which render their body.

A warning is logged once per distinct tag or type name — not once per
occurrence, which would flood the console on a single class page.

Because that fallback is silent by design, a test renders EVERY entry
structure in data/ and fails the build if anything warns. That is the real
guard; the graceful degradation is only there to protect a player mid-session.

## D7 — Markup — `ref*` entry types show a name, not the feature

`refClassFeature`, `refSubclassFeature`, `refOptionalfeature` and `refFeat`
(335 occurrences) point at a feature defined in a different file. Resolving
them needs a cross-file lookup the renderer does not have and should not
own.
They render as the target's name, with the full UID kept on the element in
`data-ref-uid`. Inlining the real feature text belongs to the feature that
builds class progressions.

## D8 — Tests — static HTML for the renderer, a real DOM for interactive components

Two different test styles now coexist, chosen per component:

Renderer tests (`src/markup/`) still use `renderToStaticMarkup` from
`react-dom/server` and assert on the HTML string. The renderer has no
state, no effects and no event handlers, so a DOM buys nothing there —
that reasoning was correct and is unchanged.

Interactive components — starting with the creation wizard and its
pickers — are tested through `jsdom` and `@testing-library/react`
(`@testing-library/user-event` for simulated clicks/typing), added as dev
dependencies. Vitest's default test environment stays `node`; jsdom is
opted into per file with a `// @vitest-environment jsdom` comment, so the
renderer's tests keep their original cost.

**Why this was revised.** The original decision assumed no component had
real interaction to test. `CharacterWizard.tsx` did: it navigates between
steps and the pickers it wires in own their in-progress selection. A bug
shipped where every picker except the class step lost its selection when
the player navigated away and back — the picker's own state unmounted
with the step; the wizard's state (proven correct by
`wizardState.test.ts`) was never wrong. The existing renderer-style and
pure-reducer tests could not have caught this: neither renders a picker
inside the wizard and drives it with real navigation. The fix was a
state-ownership change (pickers now display a `value` prop the wizard
supplies and only report changes upward) verified by
`CharacterWizard.test.tsx`, which renders the real wizard, makes a
selection on each step, navigates away and back, and asserts the
selection is still shown — the class of test the old decision had ruled
out.

None of this reaches a real browser; see QUESTIONS.md, "Browser
verification by the agent" (deferred, revisit at build order step 5).

Tests also get their own TypeScript project (tsconfig.test.json) because
one of them reads data/ off disk. Keeping Node types out of
tsconfig.app.json means browser code cannot reach for `fs` and still
compile.

## D9 — Manual override of calculated values — NO, except HP

Calculated fields (AC, to-hit, saves, DCs) cannot be hand-edited in
phase 1. HP is the exception: current HP and max HP are manually
editable.
Revisit in phase 2 if real play shows it is needed.

## D10 — Encumbrance and carrying capacity — NOT IMPLEMENTED

Deliberately excluded. Nobody at this table uses the rule.
Inventory is a list of items with no weight tracking.

## D11 — Multiclass — model from day one, UI at the end of phase 1

The character model stores classes as an ARRAY from the start:

    classes: [ { className, classSource, subclass, level }, ... ]

Phase 1 UI allows exactly one entry. All calculation code (HP,
proficiency bonus, spell slots, features) must be written to iterate
over the array rather than assume a single class.

Multiclass UI is the LAST step of phase 1, after everything else works.
Estimated cost with the array model in place: roughly 10-15% on top of
the rest of phase 1.

Multiclass rules that will need implementing at that point — all to be
verified against the 2024 rules text before coding:
- Ability score prerequisites for entering a class
- Reduced proficiencies when gaining a class after the first
- Hit die of the class being levelled, per level
- Proficiency bonus from TOTAL character level, not per class
- Combined multiclass spell slot table; caster level contributions
  (full / half / third) per class; Artificer rounding needs checking
  against EFA specifically
- Warlock Pact Magic slots stay a separate pool but may power spells
  from other classes
- Spells prepared calculated per class separately
- Extra Attack does not stack
- Only one Unarmored Defense applies
- Saving throw proficiency dává POUZE první třída. Dnešní kód ji dá,
  když ji uvede kterákoli z tříd postavy — bez multiclass UI to není
  vidět, ale při kroku 10 se to musí opravit.

## D12 — Fighting Styles resolve through feats.json, not optional-features.json

**Verified.** `data/feats.json` contains 80 XPHB feats, including every
Fighting Style: Dueling, Two-Weapon Fighting, Archery, Defense, Great
Weapon Fighting, Protection, Blind Fighting, Interception, Thrown Weapon
Fighting and Unarmed Fighting. Each carries `category: "FS"` and
`prerequisite: [{ "feature": ["Fighting Style"] }]`.

The 2024 rules moved Fighting Styles out of class features and into
feats. `College of Swords` (XGE) is the one subclass in the data still
written the 2014 way: its `optionalfeatureProgression` grants
`featureType: ["FS:B"]`, a code that pointed at an entry in
`optional-features.json` under the old scheme. That entry no longer
exists — not because anything was deleted by this project, but because
Fighting Styles as a category moved to feats.json when 2014-era
optional-features got superseded by XPHB. Fighter, Paladin and Ranger
don't have this problem: none of them use `optionalfeatureProgression`
for Fighting Style at all, so whatever currently grants them a style
choice must already route through feats.json some other way.

**Decision:** Fighting Styles are feats.json entries with
`category: "FS"`, full stop. Any `FS:*` `optionalfeatureProgression`
reference (currently only College of Swords' `FS:B`) resolves to that
same feats.json category, not to optional-features.json. The `:B`
suffix does not name a different data source — the source is always
feats.json — it constrains WHICH of the category's feats are legal for
that particular grant (Bard subclass text only calls out Dueling and
Two-Weapon Fighting as sensible picks).

**What character creation will have to do:** when a class or subclass
grants a Fighting Style choice, the picker must resolve it against
`feats.json` filtered by `category === "FS"`, not against
`optional-features.json`. Where the grant is restricted to a named
subset (College of Swords: Dueling and Two-Weapon Fighting only), that
subset has to be read from the subclass's flavor text or hand-mapped,
since the `FS:B` code alone does not enumerate which two feats it means.
No resolution code is written yet — this only fixes what the picker
must look up and where.

## D13 — Character creation is a multi-step wizard, organised by category

Character creation is a MULTI-STEP WIZARD, not a single long page. The
player moves through numbered steps and can go back to an earlier step
before finishing. Nothing is written to storage until the flow completes.

The steps are organised by CATEGORY, not by character level:

1. Class and level — including subclass and every class feature choice
   the character is entitled to at that level
2. Species
3. Background — including the background ability bonus distribution
4. Ability scores
5. Spells, for characters that have them
6. Starting equipment and inventory

The order follows PHB 2024 character creation as already recorded in
section A. Ability scores come after background because the background
ability bonus applies to them.

A character created above level 1 still owns every choice granted at
levels 1 up to the target level — section A.1 is unchanged by this.
Those choices are presented within the category step they belong to
(all class feature choices inside the class step, all spells inside the
spell step), rather than as one screen per level.

Every step shows what the choice GRANTS, not just its name: a background
lists its skill proficiencies, tool proficiency, origin feat and starting
equipment; a species lists what it gives; a class feature says what it
does. The player should not have to look anything up elsewhere to choose.

This replaces the temporary `CharacterManager.tsx` flow. The existing
pickers (class/level, ability scores, species) are expected to be reused
inside the wizard rather than rewritten.

## D14 — Temporary scaffolding

Surfaces that exist only to prove a layer works by hand, not as finished
UI, are labelled on screen and in their file's top comment as temporary,
naming what replaces them, so none of them is later mistaken for real work.

## D15 — Level-1-to-target walkthrough — split into three slices

The remaining part of build order step 3 (section A.4) is built as three
separate tasks, not one:

1. Class skills, weapon masteries and fighting style.
2. Subclass and its choices.
3. Feat/ASI.

Rationale: a single task covering all of them is too large — an earlier
attempt at this size already caused one context exhaustion in this
project.

## D16 — Feat/ASI slice moved after the calculation layer

Slices 1 and 2 above stay in build order step 3. Slice 3 (feat/ASI) is
deferred until after step 4 (calculation layer) — see section E.

Rationale: feat prerequisites are stated against FINAL ability scores —
raw scores plus the background bonus, which are deliberately stored
separately and never combined anywhere yet (see D17).
Combining them is a derived value belonging to the calculation layer.
Building feat/ASI first would mean writing that sum twice.

## D17 — Ability-score total — written in the calculation layer, not earlier

The sum of raw ability scores and background bonus is written, when
first needed, in the module that will hold the calculation layer (build
order step 4), not inside whichever feature happens to need it first.
Consumers call it rather than each computing their own copy.

Rationale: putting it anywhere else guarantees a second implementation
later, when step 4 is built.

## D18 — Skill proficiency overlap between class and background

Background skill proficiencies are FIXED — always exactly two, named by
the background, never chosen (see "Background field shapes" in
DATA.md). Only the class's skills are picked by the player. Because the
wizard picks class skills before background is chosen, an overlap
cannot always be prevented at the moment of picking.

- On the background step: if a background's fixed skills collide with a
  skill already picked from the class, say so plainly and point the
  player back to the class step to change it. Nothing is silently
  dropped or reassigned.
- On the class step: when a background is already chosen (true whenever
  the player navigates back), skills the background grants are shown
  but not selectable, labelled with where they come from.

This follows section B's existing requirement that the source of every
proficiency is visible so overlaps can be seen.

## D19 — Feat eligibility — enforced by prerequisites, not by category

The app offers only feats the character qualifies for, and explains why
an ineligible feat cannot be taken rather than hiding it silently. The
feat list is NOT filtered by `category`: the 2024 rule for the level
4/8/12/16/19 choice grants the Ability Score Improvement feat or another
feat of the player's choice for which they qualify, with no category
restriction. Enforcing prerequisites handles categories on its own —
Fighting Style feats require the Fighting Style class feature, Epic Boon
feats require level 19, and an Origin feat remains legal at level 4 if
its prerequisites are met.

This does not contradict "Fighting Styles resolve through feats.json,
not optional-features.json" (D12) — that decision says where a fighting
style is looked up when a class grants one; this says a fighting style
is not separately offered at an ASI level unless the character
qualifies.

## D20 — ASI offered alongside feats

At each ASI level the player first chooses between an ability score
increase and a feat, then sees the options for whichever they chose.
The increase is +2 to one ability or +1 to two, capped at 20. The cap is
enforced.

## D21 — Only structured choices inside class features are driven by the app

Choices the data expresses structurally — `options` entries and
`optionalfeatureProgression` — are presented as real pickers. Choices
stated only in a feature's prose are displayed as text for the player to
resolve themselves.

Rationale: hand-mapping prose choices means a growing table of
per-feature exceptions, not worth it in phase 1.

## D22 — Every stored choice records the level it was made at

A feat, a skill, a fighting style or a subclass choice is stored
together with the character level at which it was taken, so a level 8
character can tell its level 4 feat from its level 8 one. Features the
character receives automatically are NOT stored this way — they are
derived from class and level, which already carries their level. The
sheet displays provenance for both: where a thing came from and at what
level.

## D23 — The species picker lists entries a player cannot act on

Same family of problem as the Magic Initiate parent entry in QUESTIONS.md. Two unrelated causes with
one symptom: a picker that reads `name` off data/species.json and lists
what it finds shows the player entries that are either unreadable or
indistinguishable. Both are recorded here because whatever is decided
about hiding, nesting or labelling entries has to answer both.
STATUS: decided. The built species picker (`src/species/`) implements
the answer:

- Only the newest printing of a species is offered. Entries carrying
  `reprintedAs` are filtered out, since that field is the older entry
  declaring itself superseded. No hand-written list of names is used.
  The filter lives in one place so it can be relaxed later if the table
  ever wants older printings.
- Genasi subraces are displayed with their parent's name prefixed,
  derived from `raceName` — "Genasi; Air" and so on — matching how
  `_versions` variants already name themselves. This is display only;
  the stored `name` is not rewritten.

**Cause 1 — Genasi subraces have names that mean nothing on their own**

Worse than Magic Initiate, because here the variant NAMES do not identify
their parent.

A species picker listing `name` would show five separate entries:

    Genasi
    Air
    Earth
    Fire
    Water

"Air", "Earth", "Fire" and "Water" are the four Genasi subraces. Nothing
in the name says so — the link lives in `raceName: "Genasi"` and
`raceSource: "MPMM"` (see D30, "Species variants come in TWO
shapes").

This is the ONLY species in data/ with that shape. All 87 entries were
checked: no other entry carries a `raceName` or `raceSource` field. The
other 38 variants come from `_versions` and name themselves properly
("Elf; Drow Lineage", "Dragonborn (Red)"), so they are unaffected.

Whatever is decided for Magic Initiate about hiding or nesting parents,
this one additionally needs the subrace to be DISPLAYED differently from
what `name` contains, or the player sees four bare elements.

**Cause 2 — Shifter is in the list twice, and the two are identical on
screen**

This records the situation as it stood before extraction-time
deduplication was added; the picker's `reprintedAs` filter is now a
second guard rather than the only one (see D31).

Nothing wrong with the names this time. The problem is that nine species
names occur twice over, because the species was reprinted in a second
book that is also in ALLOWED_SOURCES and both printings survive
extraction (see D31).

Shifter is the worst of them — the parent and all four of its variants
are doubled, once from EFA and once from MPMM:

    Shifter                 EFA + MPMM
    Shifter; Beasthide      EFA + MPMM
    Shifter; Longtooth      EFA + MPMM
    Shifter; Swiftstride    EFA + MPMM
    Shifter; Wildhunt       EFA + MPMM

So the picker offers ten Shifter rows where the player expects five, and
the two halves of each pair render as the same string. Aasimar,
Goliath, Changeling and Orc are doubled the same way at the parent only.

Unlike Genasi, this is not a display problem — the two entries are
genuinely different rulesets and the mechanics differ. The question is
which printing a player is allowed to pick, not how to label it.

The data can answer "which is older" without a hand-written list: the
superseded entry carries `reprintedAs` pointing at the newer one, and the
newer one has no `reprintedAs`. What it cannot answer is whether this
table wants the 2024 version only, or both.

## D24 — Where does the list of selectable LANGUAGES come from

STATUS: decided. The selectable list is `data/languages.json`, filtered to
`type === 'standard'` — the 2024 rules only allow standard languages to be
chosen at character creation; rare languages come from a DM's permission or
a feature, not the base picker. `src/languages/languageData.ts` implements
the filter.

Common is one of the ten standard entries in the data but is excluded from
the choice list: it is known automatically, not picked. The count of
languages a player CHOOSES (two, in addition to Common) is a PHB 2024 rule
stated only in book prose — nothing in data/ carries it — so it is
hardcoded as `CHOSEN_LANGUAGE_COUNT` in `languageData.ts`, with a comment
citing the rule and naming it as the place to update once class features
start granting extra languages (Rogue's Thieves' Cant plus one, Druid's
Druidic, Ranger's Deft Explorer). Those feature-granted languages are not
built yet — the wizard does not select class features at this slice.

## D25 — _copy resolution

295 entries use `_copy` (inherit from another entry), 77 also use `_mod`.
Six mod operations occur: appendArr, prependArr, insertArr, replaceArr,
removeArr, replaceTxt. All implemented in our own resolver.
Reference for semantics: js/utils.js, class _DataUtilBrewHelper,
method _doMod (~line 6094).
Copies point at sources we don't extract (PHB, DMG, SCAG, PSA, PSK,
DSotDQ), so the order is fixed: load everything → resolve copies →
expand _versions → only then filter by source. Never filter first.

## D26 — _versions and _abstract/_implementations — both implemented

_versions spawns real selectable variants (Magic Initiate → 3 class
versions). _abstract + _implementations is the template form with
{{variable}} substitution (Dragonborn → 10 colours).
Substitution applies to strings at any depth, never to object keys.
The parent entry stays selectable, matching 5etools.

## D27 — Subclass feature levels — RESOLVED, no manual work needed

5etools already ships XPHB-converted versions of XGE/TCE subclasses with
feature levels remapped to the 2024 progression (Forge Domain: level 1
and 2 features folded into level 3, level 8 features dropped).
Originals (classSource "PHB") and conversions (classSource "XPHB") both
exist in the same file. We take the conversions.

## D28 — Subclass filtering rule

classSource must be in ALLOWED_CLASS_SOURCES (XPHB, EFA) — the class
EDITION. AND source must be in ALLOWED_SOURCES — the BOOK it was printed
in. Both conditions.
All 57 XGE/TCE subclasses have XPHB conversions; all 4 TCE Artificer
subclasses have EFA conversions. Nothing is missing.

## D29 — Species scope

2024 species identified by `edition: "one"`. MPMM included as the 2014
species pool; it supersedes VGM/MTF, which are excluded as duplicates
(all 14 have reprintedAs pointing at MPMM).
MPMM has NO `ability` field — MPMM (2022) already replaced fixed ASIs
with floating ones. Nothing to strip. The stripping code is kept as a
guard and the validator asserts no species has an `ability` field.
Ability bonuses always come from the background.

## D30 — Species variants come in TWO shapes, and only one is self-describing

87 species entries include both parents and their variants. Parents stay
selectable alongside their variants (same rule as _versions everywhere).
The two shapes differ in whether the variant's NAME says what it is:

1. `_versions` expansion — 38 entries. The parent name is baked into the
   variant name: "Elf; Drow Lineage", "Dragonborn (Red)",
   "Goliath; Stone Giant Ancestry", "Tiefling; Infernal Legacy",
   "Shifter; Beasthide", "Aasimar; Radiant Soul", "Kobold; Craftiness".
   These read correctly on their own.

2. `subrace` linkage — 4 entries, ALL Genasi, and the only ones in the
   file. They carry `raceName: "Genasi"` + `raceSource: "MPMM"` and are
   named just "Air", "Earth", "Fire", "Water". The parent name appears
   ONLY in those two fields, never in `name`.

Genasi is the sole case of shape 2: no other species in data/ has a
`raceName`/`raceSource` field at all (checked across all 87). See D23 —
a species picker reading `name` alone is the open question.

## D31 — Species reprints — RESOLVED, deduplicated during extraction

Some species were reprinted in a newer allowed book, and originally both
printings survived extraction because both books are in ALLOWED_SOURCES.
That caused several species names — Shifter and its four variants,
Aasimar, Goliath, Changeling, Orc — to occur twice, once per printing.

Deduplication now happens during extraction (`removeSuperseded()`), so
`data/species.json` currently has 78 entries, only 3 of which still carry
`reprintedAs`, and no species name occurs twice.

The older entry always says so itself: a superseded entry carries
`reprintedAs` pointing at the newer one ("Shifter|EFA", "Aasimar|XPHB",
"Goliath|XPHB", "Orc|XPHB", "Changeling|EFA"). The newer entry has no
`reprintedAs`. So a pair is detectable from the data without a
hand-written list — this is the field the species picker's dedup filter
relies on (see D23).

Note this is NOT the same test as the VGM/MTF exclusion. There the whole
book was dropped up front. Here both books are wanted for other species
and only a handful of entries collided.

## D32 — Feature files kept separate, not inlined

classes.json keeps reference strings; feature text lives in
class-features.json and subclass-features.json. The app joins them via
the `id` fields. Avoids duplicating text in two structures.

## D33 — Feature reference IDs

Every feature has a stable `id`; classes/subclasses have matching
`classFeatureIds` / `subclassFeatureIds` alongside the original strings.
  cf|name|className|classSource|level|source
  scf|name|className|classSource|subclassShortName|subclassSource|level|source
All lowercase. Zero collisions, zero dangling references (744 checked).

## D34 — Item code legends

type -> itemType list in items-base.json
property -> itemProperty list, mastery -> itemMastery list (same file)
dmgType -> Parser.DMGTYPE_JSON_TO_FULL, js/parser.js:4483
rarity and weaponCategory need no lookup — already plain words.
Resolved fields added alongside originals: typeFull, propertyFull,
masteryFull, dmgTypeFull.
itemGroup (109 entries) is loaded so _copy resolves, but excluded from
output — it holds groupings, not ownable items.

## D35 — 5etools markup tags

Description text is not plain English. It contains 5etools' own syntax:
{@damage 8d6}, {@dice 1d10}, {@condition prone}, {@spell fireball},
{@item longsword}, {@variantrule Heroic Inspiration|XPHB},
{@filter Origin feat|feats|category=o}, {@scaledamage 8d6|3-9|1d6}.
Extraction leaves these untouched on purpose.

## D36 — `entries` arrays are not plain strings

They mix strings with nested objects ({type: "entries"}, {type: "list"},
tables...). The renderer recurses rather than joining.

## D37 — Languages are their own wizard step

D13 listed six category steps and folded languages into the origin
material. The built wizard has languages as a separate step between
background and ability scores.

Rationale: the number of languages a character chooses depends on
background-independent rules (see D24), and the picker needed its own
state in the wizard. Splitting it out cost nothing and made the step
list match what the player actually does.

## D38 — Kalkulační vrstva jsou čisté funkce, data se předávají dovnitř

Výpočet nikdy sám nenačítá data. Funkce dostane postavu a potřebná
data jako vstup a vrátí výsledek okamžitě.

Rationale: polovina výpočtů (proficiency bonus, modifikátory) žádná
data nepotřebuje. Kdyby si je funkce načítala sama, čekaly by i ony a
testy by musely simulovat síť. Takhle testu stačí podstrčit vymyšlená
data.

## D39 — Jedno místo, které načítá data, sdílené wizardem i sheetem

Soubor z data/ se stáhne nejvýš jednou. Kdo si o něj řekne podruhé,
dostane už staženou kopii. Nenačítá se všechno dopředu — jen to, co
si někdo vyžádal.

Rationale: wizard dneska načítá classes.json opakovaně (viz REPORT
z 2026-07-28). Sheet přidá další čtenáře stejných souborů.

## D40 — Každá spočítaná hodnota vrací rozklad, ne jen číslo

Výsledek je číslo plus seznam příspěvků, ze kterých vzniklo
("STR +3, proficiency +3 z Fightera").

Rationale: mezivýsledky uvnitř funkce stejně existují — rozklad je
jen nezahodí. Cena teď je jeden řádek na funkci; dopsat to později
znamená přepsat každou funkci i každé její volání. Zároveň je to
jediná obrana proti chybě, kterou testy nepředvídaly: u stolu je
vidět, z čeho číslo vzniklo.

## D41 — Rozklad se zobrazuje až na vyžádání

Sheet ukazuje čísla a stav proficiency. Rozklad se dopočítá a zobrazí
teprve když hráč hodnotu rozklikne.

Rationale: sheet má 18 skillů, 6 savů a další hodnoty. Rozklad u všech
naráz je nečitelný pro hráče a zbytečná práce pro prohlížeč.

## D42 — Hodnota vlastnosti je SEZNAM příspěvků, ne součet dvou čísel

Finální hodnota vlastnosti se počítá jako součet seznamu, který dnes
obsahuje základ a bonus z backgroundu. ASI a feats do něj později
přibydou jako další položky.

Nulové příspěvky se do seznamu nezapisují — rozdíl mezi "žádné ASI" a
"ASI za nula" musí být v rozkladu vidět.

Rationale: napsané jako "základ + background" by to krok 4a musel
otevřít a přepsat, a s ním i všechno, co finální hodnotu čte.

## D43 — Chybějící data nikdy neshodí sheet

Když výpočet nedokáže hodnotu určit (třída, kterou v datech nenajde),
vrátí "neznámo" a UI to zobrazí viditelně jako chybu. Funkce nespadne
a zbytek sheetu se vykreslí.

Rationale: hráč u stolu nesmí přijít o celý sheet kvůli jedné hodnotě.
Zároveň se to nesmí tvářit jako platné číslo.

## D44 — Kolize proficiency se hlásí vždy, z jakéhokoli zdroje

Rozšiřuje D18 za dvojici class/background. Jakákoli kolize — class,
background, species, feat — se hlásí a hráč si musí vybrat něco
jiného. Nic se tiše nezahazuje ani nepřeřazuje.

Když už si hráč kolizi vytvořil (například species vybraná až po
class skillech), proficiency se počítá JEDNOU a rozklad ukáže
všechny zdroje.

## D45 — Skill a save vrací číslo A stav, ne jen číslo

Stav je none / proficient / expertise, u Barda navíc poloviční
(Jack of All Trades). Sheet ho zobrazuje tečkou, ne číslem.
Model stavů musí snést přidání dalšího.

Jack of All Trades se s expertise nikdy nepotká — poloviční
proficiency platí jen tam, kde hráč proficiency nemá.

## D46 — Ověřovací skript před funkcí, test po ní

Před každým výpočtem, který čte data/, jde krátký skript, který
zjistí, jestli a v jakém tvaru tam ta data vůbec jsou. Teprve pak se
píše funkce. Testy vznikají po ní.

Rationale: u weapon mastery to odhalilo, že tři třídy počet v datech
nemají vůbec, a ušetřilo slepou implementaci.

Správnost čísel se ověřuje proti ručně dopočítaným postavám:
Fighter 5 (základ), Bard 5 (poloviční proficiency), Rogue 5
(expertise), Barbarian 1 (hraniční úroveň), Fighter 4 vs 5
(zlom proficiency bonusu).

## D47 — Rozsah kroku 4 je to, co má vstupy

Krok 4 staví: hodnoty vlastností a modifikátory, proficiency bonus,
iniciativu, saving throws, skilly, rychlost/velikost/darkvision,
hit dice pool.

AC, maximální HP, útoky a kouzelné DC se do stejné složky
(src/calculation/, rozdělené po tématech) přidají jako NOVÉ soubory
ve svých krocích (7, 8, 6). Nic z kroku 4 se kvůli nim nepřepisuje.

Volat kalkulační vrstvu smí sheet i wizard — feat prerequisity čtou
finální hodnoty vlastností (D16).

## D48 — Pasivní hodnoty patří ke skillům

Passive Perception, Passive Investigation a Passive Insight se počítají
jako 10 + bonus příslušného skillu, ve stejném souboru jako skilly
(build order krok 4). SPEC je nezmiňuje; screenshot z DnD Beyond je má
a hráči je u stolu používají.

## D49 — Expertise má vlastní krok wizardu a tři zdroje, ne jen features jménem "Expertise"

Expertise je samostatný krok mezi backgroundem a languages, zobrazený
jen tehdy, když na ni postava má nárok. Ostatní ho nevidí a číslování
kroků zůstává souvislé.
 b
Rationale: pravidlo 2024 zní "vyber ze svých skill proficiencies" —
tedy ze VŠECH, ne jen z těch od classy. V class stepu ještě není známý
background ani species, takže tam nabídka nemůže být úplná. Stejný
důvod, proč vlastní krok dostaly languages (D37).

**Které features expertise udělují.** Ne jen těch šest, které se tak
jmenují (Bard 2/9, Ranger 9, Rogue 1/6):

- "Deft Explorer" (Ranger, level 2) — ANO. 1 skill, volný výběr.
  Jméno feature to neříká, próza ano.
- "Scholar" (Wizard, level 2) — ANO. 1 skill, ale jen z Arcana,
  History, Investigation, Medicine, Nature, Religion, a jen z těch,
  ve kterých už postava proficiency má. Nabídka je průnik obou
  podmínek; prázdný průnik se hlásí plainem, nespadne.
- "Infiltration Expertise" (Rogue/Assassin, level 9) — NE. Navzdory
  jménu neuděluje skill expertise vůbec: je to Masterful Mimicry
  a výjimka na Speed.

Feature se tedy nepozná podle jména, ale podle prózy obsahující
{@variantrule Expertise|XPHB}.

**Počet skillů ani seznam u Scholara nejsou v datech strukturovaně** —
existují jen v próze. Obojí je natvrdo v expertiseData.ts
s komentářem, odkud pochází. Stejný případ jako CHOSEN_LANGUAGE_COUNT
(D24).

## D50 — Features odkazované zevnitř textu se sbírají rekurzivně

Extrakce sbírá class/subclass features nejen podle seznamů
`classFeatureIds` / `subclassFeatureIds`, ale i podle uzlů `ref*`
uvnitř textu už posbíraných features. Sbírá opakovaně, dokud seznam
roste; každá feature se zpracuje jednou.

Důvod: 295 z 335 odkazů uvnitř textu nemělo v data/ cíl. Circle of
Spores odkazoval na "Circle Spells", "Halo of Spores" a "Symbiotic
Entity" — žádná z nich nebyla vyextrahovaná, protože v žádném ID
seznamu není. Zanoření se ustálí po jednom dalším kole.

Počty: class-features.json 279 -> 302, subclass-features.json
465 -> 786.

**Co D33 ve skutečnosti ověřovalo.** "Zero dangling references, 744
checked" platilo jen pro ID seznamy, ne pro odkazy uvnitř textu. Nebyl
to špatný výsledek, jen užší, než se dalo číst. `check-dangling-refs.js`
teď kontroluje obojí — 420 odkazů uvnitř textu, nula nevyřešených.

Odkaz refOptionalfeature na Fighting Style se kontroluje proti
feats.json category "FS" podle D12, ne proti optional-features.json.

## D51 — Rozbalení odkazu na feature je vlastní vrstva vedle rendereru

`src/featureResolver/` dohledá, na co odkaz ref* ukazuje, a vrátí text
cílové feature. Renderer v src/markup/ se nemění a dál zobrazuje jen
jméno — D7 platí beze změny, tahle vrstva stojí vedle něj, ne uvnitř.

Cíle se hledají podle `id` (D33); UID v odkazu
("Rage|Barbarian|XPHB|1|XPHB") je přesně to `id`. Fighting Style se
resolvuje proti feats.json category "FS" (D12).

Rozbalování je rekurzivní — text feature může odkazovat na další.
Každá feature se v řetězci rozbalí jednou, což je pojistka proti
smyčce.

Zobrazení: `<details>`, výchozí stav sbalený. Sbalení není kosmetika —
bez něj by picker vypsal plný text všech features u všech nabízených
subclass naráz. Nenalezený cíl zobrazí jméno plus viditelnou poznámku
(D43); dnes k tomu nedochází, validátor hlásí nula nevyřešených.

Nasazeno v subclass pickeru, fighting style pickeru a subclass
optional-feature pickeru.

## D52 — Chybu stažení řeší volající, ne loader

Když loader nedokáže soubor z data/ stáhnout, chybu propustí ven a
nechá rozhodnutí na tom, kdo si o data řekl. Sám nezkouší znovu
a nenahrazuje chybějící data prázdnými.

Rationale: jen volající ví, jestli je bez toho souboru obrazovka
nepoužitelná, nebo jde vykreslit zbytek (D43). Prázdná data místo
chyby jsou nejhorší varianta — picker by vypadal jako "není z čeho
vybírat" a hráč by se nedozvěděl, že šlo o výpadek sítě.

Neúspěšné stažení se do cache nezapisuje: další vyžádání téhož
souboru to zkusí znovu, jinak by jeden výpadek zablokoval soubor do
konce session.

## D53 — Subrace dědí od rodiče jen to, co sama nenese

Když entry species nemá pole rychlost / velikost / darkvision, vezme
se hodnota z rodičovské entry přes raceName/raceSource. Vlastní
hodnota má vždy přednost — Genasi; Air si rychlost 35 podrží, dědí se
jen chybějící pole. Když pole nemá ani rodič, je to "neznámo" (D43).

Rationale: 5etools u subrace zapisuje jen to, čím se liší od rodiče.
Chybějící pole tedy neznamená chybějící údaj, ale shodu s rodičem.
Je to stejný mechanismus, jaký speciesData.ts už používá na zobrazení
jména (D30) — jen rozšířený na další pole.

Rozklad musí ukázat, že hodnota přišla od rodiče, ne holé číslo.

## D54 — Nevybraná velikost je "neznámo", ne Medium

23 species (Human, Aasimar, Tiefling a další) nabízí volbu Small nebo
Medium. Dokud ji hráč neudělá, velikost se hlásí jako nevyřešená —
nedosazuje se Medium.

Rationale: jiný případ než D53. Tam data mlčí, protože hodnota je
jednoznačná. Tady mlčí, protože se hráč ještě nerozhodl. Dosazený
default se na sheetu tváří jako spočítaná hodnota a hráč nepozná
rozdíl mezi "vybral jsem Medium" a "appka to zvolila za mě". Rozdíl
mezi Small a Medium přitom u některých zbraní a průchodnosti je.

Až přibude krok wizardu na volbu velikosti, "neznámo" zmizí samo —
nebude co přepisovat.

## D55 — Feat se strukturovaným efektem se aplikuje, prózový se zobrazí a ohlásí

113 ze 128 featů nese aspoň jedno strukturované pole (nejčastěji
bonus k vlastnosti: 82 featů, z toho 13 pevných a 70 s volbou).
Ty se aplikují automaticky — bonus k vlastnosti přibude jako další
položka do seznamu příspěvků (D42), stejně tak skill/save/tool
proficiency, expertise, resistance, smysly a bonusová kouzla.

15 featů má efekt jen v próze. Ty se hráči zobrazí jako text
a použije je ručně, jako u papírového sheetu. Neaplikovaný neznamená
chybějící.

**Prózový feat, který mění POČÍTANOU hodnotu, se u té hodnoty
ohlásí.** Nedopočítá se — v rozkladu (D40) se objeví poznámka, že
feat efekt má a není započítaný. Hráč si ho přičte sám a ví proč.
K tomu slouží krátký ruční seznam "feat -> dotčená hodnota", jen pro
tyhle případy. Není to tabulka 128 výjimek, které se D21 vyhýbá —
je to nejvýš 15 položek a většina z nich žádnou počítanou hodnotu
nemění.

Známý případ dnes: Alert mění iniciativu, která se počítá od kroku 4.
Dueling, Archery a Defense míří na útoky a AC (kroky 7 a 8) — tam se
seznam doplní, až ty hodnoty vzniknou.

Prerekvizity mají 13 různých tvarů, 15 featů žádnou nemá. Vynucují se
podle D19.

"Ability Score Improvement" je ve feats.json obyčejný záznam se stejným
tvarem jako half-featy — D20 ho nemusí řešit jako zvláštní případ
mimo seznam.

## D56 — Úrovně s nárokem na feat/ASI se čtou z dat, ne z pevného výčtu

SPEC.md uvádí úrovně 4/8/12/16/19. To je zjednodušení a neplatí:
většina tříd má "Ability Score Improvement" na 4/8/12/16, Fighter
navíc na 6 a 14, Rogue navíc na 10. Nárok se proto čte
z class-features.json, ne z konstanty.

Úroveň 19 je v datech samostatná feature "Epic Boon", ne opakování
ASI. Nabízí ale stejnou volbu.

**Kategorie EB není omezení.** V datech vypadá jako filtr, pravidlo
jím ale není — ověřeno proti PHB 2024: hráč si bere Epic Boon feat
NEBO jiný feat dle své volby, na který splňuje podmínky. D19 tedy
platí i na úrovni 19: seznam se nefiltruje podle kategorie, EB featy
se jen řadí nahoru jako doporučená zásoba.

Dva tvary prerekvizit appka vyhodnotit nemůže: `campaign` (kampaň
v Eberronu) a `otherSummary` (vázané na okamžik, kdy třída sama
uděluje fighting style). Obojí se hlásí jako nesplněné s viditelným
důvodem — stejně jako každá jiná nesplněná podmínka, ne zvláštní
případ.

## D57 — Vybraná vlastnost se u featu ukládá jen tam, kde je co vybírat

Feat s volbou vlastnosti (68 kusů) nese u uložené volby i to, kterou
vlastnost hráč zvolil. Feat s pevným bonusem (13 kusů) takové pole
nemá vůbec — nezapisuje se prázdné.

Rationale: stejný důvod jako u nulových příspěvků v D42. Prázdné pole
se později čte jako "hráč nevybral", což u featu s pevným bonusem
není pravda — vybírat nebylo co.

Krok wizardu nejde dokončit, dokud volba u takového featu chybí.
Jinak by vznikla postava s featem, u kterého se neví, co zvyšuje.

## D58 — Feat čekající na volbu se hlásí jinak než feat nezapočítaný

Dvě různé poznámky v rozkladu, které se nesmí splést:

- "efekt není započítaný" (D55) — appka ten druh efektu neumí
  spočítat vůbec. Hráč si ho dopíše natrvalo.
- "čeká na volbu" — mechanismus je známý a strukturovaný, chybí jen
  pick hráče, protože wizard nemá kam ho uložit. Až picker přibude,
  poznámka zmizí sama.

Týká se 5 featů (Keen Mind, Observant, Prodigy, Squat Nimbleness,
Skill Expert) plus pole `expertise` u tří featů, které je vždy
"vyber jeden skill, ve kterém už proficiency máš". Poznámka se
připojí ke každému skillu, na který volba může dopadnout — u
`expertise` tedy ke všem, ve kterých postava proficiency má.

## D59 — Resilient: uložená vlastnost řeší i save proficiency

Resilient jako jediný feat nese `savingThrowProficiencies` a jeho
seznam je totožný s jeho vlastním `ability` seznamem. Uložený
`chosenAbility` (D57) tedy určuje obojí — žádné druhé pole se
neukládá.

Ověřeno čtením textu featu, ne odhadem z tvaru dat.

## D60 — Příspěvek bez čísla

Položka v rozkladu (D40) může nést poznámku místo částky; částka je
pak nula, takže se součet nemění. Slouží jen pro případy z D55 a D58.

## D61 — Cantrips and leveled spells are returned in one list, flagged by level

The class-spell-list function returns cantrips (level 0) and leveled spells
(1-9) in a SINGLE list, each spell carrying its own level, rather than split
into two separate lists at the function level. Splitting into "cantrips" vs
"spells" happens only at display time. Rationale: filtering by level is needed
regardless (a character can only take spells up to a level it has access to),
so a cantrip is just "level 0" in the same filter; splitting early would mean
two parallel code paths for what is one operation.

## D62 — Subclass additionalSpells: first pass supports only the `prepared` shape

72 of 114 subclasses carry an `additionalSpells` field, but in 14 distinct key
shapes (`prepared`, `known`, `innate`, `expanded`, plus variants carrying
`ability`/`resourceName`/`name`) — confirmed by scripts/investigate-spells.js.
The first implementation of subclass-granted spells (a later slice of step 6)
will support only the `prepared` shape — the always-prepared domain/oath/circle
spells that don't count against preparation limits, which is both the most
common shape and the SPEC-critical one. The other shapes are deferred and added
incrementally, not all at once. Rationale: supporting all 14 shapes in the
first pass would balloon that slice; `prepared` covers the core case and the
rest can follow one shape at a time. (This decision is RECORDED now but
implemented later — it is NOT part of slice (c), which does class spell
lists, not subclass spells.)

## D63 — Class feature choices are a new build order step (6a), separate from play-tracking

The build order gains step 6a, "Class feature choices," covering selectable class/subclass features the player must choose — Warlock Eldritch Invocations, Fighter Battle Master Maneuvers, and other "choose N from a list" features — including their wizard picker, storage, sheet display, and the subset whose choice modifies a calculated value (e.g. an invocation adding a Charisma bonus to a cantrip's damage), which feeds the affected value's breakdown the same way feats already feed the calculation layer.

Scope boundaries. IN: the selection of these features, their persistence, their display, and calculation effects that follow directly from the selection. NOT IN (deferred to step 9, Play tracking and rests): usage trackers and rest replenishment — Rage count, Channel Divinity charges, Lay on Hands HP pool, and long/short-rest refresh of any resource. Step 6a records WHICH features a character has; step 9 tracks their per-day/per-rest USE. Unchanged: pure-text features already shown by the feature renderer (e.g. Rage's description) need no new work here.

Rationale. These selectable features were absent from the original build order. They are creation-time choices like spells and feats, so they belong near those steps (hence 6a, after spells). They are distinct from usage tracking, which is inherently a play-time concern already scoped to step 9. Separating the two keeps each step bounded.

Existing coverage. Some selectable features are already partially handled — the optional-feature picker (src/optionalFeatures/) covers Battle Master Maneuvers, Rune Knight Runes, Arcane Shot, and College of Swords Fighting Style. Step 6a's first task is to assess this existing coverage and extend it (Warlock Invocations being the main known gap) rather than rebuild it.

## D64 — Volby, jejichž podmínky závisí na kouzlech, mají krok až za kouzly

D13 říká, že všechny class volby patří do class kroku. Platí to dál
s jednou výjimkou: class-level optional features (Sorcerer Metamagic,
Warlock Eldritch Invocations) dostávají vlastní krok wizardu až ZA
krokem Kouzla.

Rationale: několik invokací má prerekvizitu na už známý cantrip
s poškozením — Agonizing Blast, nejčastěji braná invokace ve hře, je
jednou z nich. V class kroku, který běží před výběrem kouzel, jsou
takové volby při prvním průchodu nedostupné a hráč se k nim musí
vracet. Přesunutí kroku ten problém odstraní místo toho, aby ho
vysvětlovalo.

Subclass-level optional features (Battle Master Maneuvers, Rune Knight
Runes, Arcane Shot, College of Swords Fighting Style) zůstávají v class
kroku beze změny — žádná z nich na kouzlech nezávisí.

## D65 — Poznámka v rozkladu platí i pro hodnoty, které nejsou součtem

D60 zavedl položku rozkladu bez čísla pro dva případy z D55 a D58.
Rozšiřuje se na každou hodnotu, která vzniká výběrem maxima místo
součtem — dnes darkvision ze species a z feature.

Vítězný zdroj nese svou hodnotu, ostatní nulu a poznámku, proč neplatí.

Rationale: součet položek rozkladu se musí rovnat výsledku, jinak by
rozklad u stolu nedával smysl. Kdyby každý zdroj nesl svou skutečnou
hodnotu, darkvision 60 od species a 120 od feature by se sečetly na 180.

## D66 — Podmínky kroků wizardu cestují jako pojmenovaný objekt

Funkce ve `wizardState.ts`, které rozhodují o viditelnosti a
dokončitelnosti kroků, neberou podmínky jako poziční parametry, ale jako
jeden objekt `WizardStepConditions` s pojmenovanými poli. Výchozí hodnoty
se dosazují na jednom místě, ne v každé funkci zvlášť.

Rationale: každý nový podmíněný krok přidával další poziční parametr;
došlo se na devět, většinou čísel a booleanů, kde prohození dvou projde
typovou kontrolou a projeví se až jako přeskočený nebo zablokovaný krok
u hráče. Další podmíněný krok proto přidává POLE do objektu, ne parametr
do funkce.

Nahrazuje otevřenou otázku "wizardState.ts — poziční parametry se blíží
limitu" (QUESTIONS.md), která tímto z toho souboru odchází.

## D67 — XMM je povolený zdroj, ale jen pro beasty

Monster Manual 2024 (XMM) se přidává do extrakce výhradně pro tvory typu
beast do CR 6, kvůli Wild Shape a Find Familiar. Ostatní monstra z něj se
neextrahují.

Rationale: projekt jinde důsledně drží edici 2024 (XPHB) a Find Familiar
ve svém vlastním textu odkazuje přímo na XMM záznamy. Brát beasty ze
starého Monster Manualu by znamenalo mít na sheetu statblok z jiné edice,
než jaká se hraje — a u zvířat se hodnoty mezi edicemi liší. Jediný zdroj
zároveň znamená, že nemůže vzniknout dvojí verze téhož zvířete, takže
odpadá deduplikace, kterou si u species vyžádal D31.

## D68 — Když si data a pravidla 2024 odporují, platí pravidla

5etools nese u některých záznamů příznaky a seznamy zděděné z edice 2014.
Kde takový příznak nesouhlasí s textem pravidla 2024, appka se řídí
pravidlem a příznak ignoruje. Nemaže se z dat — jen se nepoužije.

První případ: `familiar: true` označuje 25 tvorů, ale Find Familiar
v edici 2024 dovoluje beasta s CR 0, kterých je 24. Navíc je označený
Venomous Snake (CR 1/8), kterého jmenovitě dovolovala pravidla 2014.
Seznam forem pro familiara se proto odvozuje z CR, ne z příznaku.

Rationale: SPEC říká, že appka nabízí jen platné možnosti. Příznak od
dodavatele dat není pravidlo a nikdo ho neudržuje kvůli téhle appce.
Odvození z pravidla je zároveň odolnější — když přibude nový beast s CR 0,
objeví se v nabídce sám, i kdyby ho nikdo neoznačil.

## D69 — Od příštího bumpu schématu se píše migrace

Dosud každá změna verze schématu uloženou postavu odmítla (D1 verzování
zavedl právě proto, aby to jednou nemuselo platit). Od příští změny to
končí: každý další bump MUSÍ umět načíst postavu z bezprostředně
předchozí verze a převést ji.

Zpětně se nic nedohání — postavy ve verzích 1 až 16 nikdo nemá.

Rationale: migrace fungují jako řetěz kroků, kde každý umí jen o jednu
verzi zpět. Začít až v okamžiku, kdy existuje postava, o kterou nechceš
přijít, znamená mít v řetězu díru přesně tam, kde na ní záleží. Cena
jednoho kroku je malá, cena chybějícího kroku je ztracená postava.

Import souboru se řídí týmž pravidlem: exportovaná postava o verzi starší
se převede, ne odmítne. D1 dál platí v tom, že nerozpoznaný nebo poškozený
soubor se odmítá a nic nemění.

## D70 — Počty, které data nesou jen v próze nebo ve jméně feature, se opisují do krátké tabulky

Weapon Mastery u Paladina, Rangera a Roguea (počet zbraní je jen v próze
feature) a Extra Attack (počet útoků je ve jméně feature — "Extra Attack",
"Two Extra Attacks", "Three Extra Attacks") se řeší ručně opsanou tabulkou
s komentářem citujícím PHB 2024, ne parsováním textu.

Stejný precedens jako CHOSEN_LANGUAGE_COUNT (D24), počty skillů
v expertiseData.ts (D49) a EXTRA_CANTRIP_OPTIONS. Jde o jednotky položek,
ne o rostoucí seznam výjimek, kterému se vyhýbá D21.

Rationale: parsování prózy je křehké vůči formulaci a špatně se testuje;
u tří tříd a čtyř úrovní je ruční tabulka menší, čitelnější a poznatelně
špatná, když se splete. Obojí se dodělá až těsně před krokem 7, kde se to
poprvé použije.

## D71 — Kolize se hlásí i u kouzel, nejen u proficiencies

D18 a D44 říkají, že dovednost, kterou postava už má z jiného zdroje,
zůstane v pickeru vidět, ale nejde vybrat a je u ní napsáno, odkud ji má.
Totéž platí pro kouzla.

Kouzlo, které postava už má — z kroku Kouzla, jako always-prepared od
subclassy, z featu nebo z vybrané invokace — se v každém jiném pickeru
nabízí zašedle s uvedením zdroje. Nikdy se tiše neschová a nikdy se tiše
nezahodí.

Dvě pojistky, obě nutné: picker nikdy nezakáže položku, kterou drží jeho
vlastní výběr (jinak by ji nešlo odebrat), a už zaškrtnutá položka se
nezakazuje nikdy — jinak by mohla uvíznout nezapočítaná a neodebratelná.

Rationale: hráč v jednom kroku wizardu nevidí, co si vybral o tři kroky
dřív ani co dostal zadarmo od subclassy. Bez tohohle pravidla utratí
jeden ze tří cantripů Pact of the Tome za kouzlo, které už má — což se
při ručním testu Warlocka skutečně stalo. Zákaz sám nestačí: bez uvedení
zdroje hráč nepozná, jestli je volba zakázaná chybou, nebo právem.

Platí i pro každý budoucí picker, který nabízí kouzla.

## D72 — XMM má druhý, jmenný vstup: tvory, které nějaká feature vyjmenuje

Doplňuje D67, které říkalo, že z XMM se berou výhradně beasti do CR 6. To
už doslova neplatí a tenhle záznam to opravuje, D67 se nepřepisuje.

Extrakce má nově dva vstupy z XMM:

1. tvorové typu beast do CR 6 (D67, beze změny), a
2. krátký JMENNÝ seznam tvorů, které nějaká feature v appce výslovně
   uvádí. Dnes je to osm forem, které jmenuje Pact of the Chain: Imp,
   Pseudodragon, Quasit, Skeleton, Slaad Tadpole, Sphinx of Wonder,
   Sprite a Venomous Snake. Sedm z nich není zvíře.

Jména se čtou z textu té feature, ne z paměti, a rozšířit seznam smí jen
další feature, která nějakého tvora jmenuje — ne úvaha, že by se něco
hodilo. Cokoli, co žádná feature nejmenuje, zůstává venku.

Důsledek, na který se musí myslet: `beasts.json` už neobsahuje jen
zvířata. Každý filtr, který předpokládal opak, musí typ ověřovat sám —
jinak by Wild Shape nabídl podobu kostlivce. Na to se přišlo hned při
zavedení tohohle druhého vstupu.

Rationale: bez těch forem je Pact of the Chain prázdná invokace, protože
právě ony jsou důvod, proč si ji hráč bere. Jmenný seznam je zároveň
nejužší možné rozšíření — nepouští dovnitř celý bestiář ani celou
kategorii, a validátor hlídá, že v datech opravdu jsou.

## D73 — Popisek použití říká, co říká text zdroje, ne co je v datech

Kouzlo udělené nějakou feature nese na sheetu popisek toho, jak se sesílá
(„bez slotu", „1/dlouhý odpočinek"), jen tehdy, když to text té feature sám
určuje. Obal v datech je vodítko, ne pravda.

Konkrétně: klíč `daily` znamená v edici 2024 téměř vždy „jednou za dlouhý
odpočinek", ne „jednou denně". Ověřeno na všech 51 zdrojích, které ho nesou —
49 z nich mluví o dlouhém odpočinku, dva o krátkém nebo dlouhém a ani jeden
o dni nebo o úsvitu. Popisek „1/day" se proto nepoužívá vůbec.

Kde se text vymyká, je to ručně zapsaná výjimka s citací té věty, ne
odvozování z tvaru dat (stejný precedens jako D70). Kde text neříká nic,
popisek se nezobrazuje — nikdy se nedomýšlí frekvence.

Rationale: špatný popisek je horší než žádný. Hráč, který u kouzla čte
„1/day", ho použije podruhé po půlnoci; hráč, který nečte nic, si to dohledá
v knize. Chybějící informace se pozná, vymyšlená ne.

Platí i na frekvenci, kterou by šlo vyčíst z prózy: parsovat text na počty
se nedělá (D21). Buď je to strukturované, nebo v ručním seznamu, nebo se
mlčí.

## D74 — Peníze jsou jedno číslo v měďácích

Uloženo je `currencyCopper`, jedno nezáporné celé číslo. Mince — platina,
zlato, stříbro, měď — existují jen při zobrazení a zadávání; převod je
funkce nad tím jedním číslem, ne pět uložených polí.

Elektrum se nemodeluje: edice 2024 ho zrušila. Platina ano, 1 pp = 10 gp.

Rationale: pět samostatných polí umí být ve sporu samo se sebou — co
znamená uložených 15 stříbrných a zároveň 200 měďáků? — a každý výpočet by
je musel nejdřív srovnat. `value` v items.json je navíc taky v měďácích,
takže nakupování v pozdější slici nepotřebuje žádný převod.

Cena, kterou to má: zadaná částka se při dalším vykreslení normalizuje.
Napíšeš 25 do stříbra a uvidíš 2 zlaté a 5 stříbrných. Je to správně
spočítané, jen se číslice přesunou mezi poli.

## D75 — Předmět smí do dat mimo povolené zdroje, jen když ho nějaká feature jmenuje

Extrakce items.json má druhý, JMENNÝ vstup vedle filtru zdrojů: předmět,
který výslovně jmenuje výchozí výbava nějaké třídy nebo backgroundu, se
vezme i z knihy, která jinak povolená není.

Dnes je to jediná položka — Spellbook z PHB. Edice 2024 vlastní záznam
nemá a Wizard bez knihy kouzel nedává smysl; bez tohohle vstupu by ho
appka zapsala jako odkaz, který se nikdy nedohledá.

Je to přímá obdoba D72, které totéž zavedlo pro tvory (formy, které
jmenuje Pact of the Chain). Rozšířit seznam smí jen další feature, která
něco jmenuje — ne úvaha, že by se předmět hodil. Validátor kontroluje, že
jmenované položky v datech opravdu jsou, aby je příští změna extrakce
tiše nevyhodila.

Neplatí to na kategorie: kódy jako „hudební nástroj", „svatý symbol",
„sada na hry" a „druidské ohnisko" nejsou chybějící předměty, ale skupiny,
ze kterých si hráč vybírá. Ty řeší picker ve výchozí výbavě, ne extrakce.

## D76 — Co appka nevidí jako aktivní, to nezapočítá

Když appka pozná, že postava nějakou schopnost nebo kouzlo MÁ, ale neumí
zjistit, jestli je právě teď v účinku, nezapočítá to do výsledné hodnoty.
Zobrazí to jako zváženého kandidáta s poznámkou, kolik by to dělalo
a proč se to nepoužilo.

První případ: Mage Armor. Wizard, který ho má připravené, má AC 10 + Dex,
ne 13 + Dex; v rozkladu stojí, že s ním by to bylo o tři víc a že se
kouzlo sesílá při hraní.

Rationale: chyba směrem nahoru je horší než dolů. Nízké číslo
s vysvětlením donutí hráče se podívat; vysoké vypadá správně a pozná se,
až ho něco trefí.

Platí to i na Barkskin, Shield of Faith, Haste a každý další buff, který
mění spočítanou hodnotu. Až krok 9 bude vědět, co je právě v účinku,
změní se kandidát v započítanou položku — bez další změny pravidla.

Nezaměňovat s D55 („efekt není započítaný", protože ho appka neumí
spočítat vůbec) ani s D58 („čeká na volbu"). Tady appka efekt spočítat
umí; jen neví, jestli platí.

## D77 — Kterou vlastností se útočí, rozhoduje zbraň, ne hráč

Melee zbraň používá Sílu, ranged (type R) Dexteritu. Výjimku dělá jen
Finesse: tam appka vezme vyšší z obou a hráč to smí přepsat volbou
uloženou na řádku inventáře — volba tak zanikne spolu se zbraní a nemůže
ji přežít.

Monk je druhá výjimka a jiného druhu: Martial Arts nedává volbu, ale
nahrazuje pravidlo. U Unarmed Strike a monk zbraní se počítá Dexterita,
pokud je vyšší. Monk zbraň se pozná strukturálně — simple melee, nebo
martial melee s vlastností Light — ne z textu feature (D21).

Ostatní zbraně volbu nemají a picker ji nenabízí. Kdo chce útočit Silou
s lukem, nedělá chybu v appce, ale v pravidlech.

## D78 — Attunement se zobrazuje celý, vynucuje se jen to, co je jisté

Naladění je stav na řádku inventáře, ne samostatný seznam. Vynucuje se
počet — tři předměty, u Artificera 4/5/6 od úrovně 10/14/18 — protože to
je ploché pravidlo.

Podmínka vyjádřená slovy („by a spellcaster", „by a creature of good
alignment") se ukáže hráči tak, jak ji píšou data, a appka ji nekontroluje:
půlku z nich zjistit neumí a číst je by znamenalo rozebírat prózu (D21).
Strukturální je jen „vyžaduje / nevyžaduje", a podle toho se řídí, jestli
se u předmětu vůbec objeví přepínač.

Naladění samo o sobě nic nepočítá. Je to brána, kterou si přečtou slice e
(magic bonusy) a f (resistance) — prsten s resistancí nenaladěný nefunguje.

Překročený limit, který přišel zvenčí — z importu nebo z ručně upraveného
úložiště — se zobrazí, jak je („5 ze 4"), a neořezává se potichu. Odmítá se
jen nové naladění, ne existující stav; jinak by appka mazala data, kterým
nerozumí.

## D79 — Magický bonus: datový a ruční se nikdy nesčítají

Předmět může mít bonus ze dvou stran: z dat (`bonusWeapon`, `bonusAc`) nebo
ručně nastavený hráčem (+1/+2/+3). Použije se vždy jen jeden — ruční nahrazuje
datový — a v rozkladu je vidět, který vyhrál a co by dal ten druhý. Sčítat je
by z „+1 Longswordu" nastaveného na +1 udělalo +2.

Ruční bonus se nabízí na každé zbrani, zbroji a štítu, které postava vlastní,
a nevyžaduje naladění: je to způsob, jak si hráč nebo DM udělá magickou verzi
běžného předmětu, ne skutečný magický předmět z knihy. Naladění se vynucuje jen
tehdy, když ho vyžaduje sám předmět v datech — pak se bonus nezapočítá a ukáže
se jako zvážený kandidát s důvodem (D76, D78).

Bonus je vidět v názvu („Longsword +1"), protože v inventáři vedle sebe stojí
dva jinak stejné předměty. Název skládá jedno místo, takže se stejná zbraň
nikde nejmenuje jinak. Barevné odlišení sem nepatří — to je vizuální průchod,
mimo fázi 1.

## D80 — Deset prstenů odolnosti dostává naladění zpátky

`Ring of Fire Resistance` a jeho devět sourozenců v datech XDMG postrádají pole
o naladění, které kniha z roku 2024 vyžaduje. Extrakce jim ho vrací. Není to
nové pravidlo, jen použití D68: když se data a pravidla rozcházejí, platí
pravidla.

Rozšířit ten seznam smí jen další doložený rozpor s knihou, ne dojem, že by se
něco hodilo jinak. `Eyes of the Eagle` v něm schválně není — tam edice 2024
naladění zrušila doopravdy, takže data mají pravdu a kniha z roku 2014 je
zastaralá.

Validátor kontroluje, že těch deset v datech je a nese příznak, aby je příští
změna extrakce tiše nevyhodila (stejná ochrana jako u D75).

Co tím ale nevíme: že jinde problém není. Porovnání proběhlo jen na jednom poli
a jen mezi předměty, které v obou edicích existují pod stejným názvem. Rozpor,
který 5etools nikdy nezapsal, se takhle najít nedá — není co s čím porovnat.
Je to oprava jednoho doloženého případu, ne důkaz, že data jsou jinak správně.

## D81 — Rasa s neprovedenou volbou neprojde wizardem

Když rasa nese volbu, kterou kniha vyžaduje při tvorbě postavy — elfí linie,
dračí předky, tieflingovo dědictví, gnómí linie, obří předky — wizard nepustí
dál, dokud ji hráč neudělá. Nezobrazí se nedodělaná postava s poznámkou; prostě
to nejde odklikat.

Data nabízejí obojí: holý záznam („Elf") i předrozbalené varianty
(„Elf (Drow)"). Varianty čísla nesou správně, holý záznam má na jejich místě
nevyřešenou strukturu — a hráč, který klikne na něj, dostane postavu
s darkvision 60 místo 120 a nemá jak poznat, že je to špatně. Dvoje dveře,
jedny nikam.

Platí to jen na volby, které kniha váže k tvorbě postavy. Aasimarova Celestial
Revelation se vybírá při každé proměně, ne jednou — ta sem nepatří a řeší ji
krok 9.

Tohle je zúžení D58: „čeká na volbu" je správné zobrazení pro volbu, kterou
hráč udělat teprve může. Volbu, kterou udělat musel, appka nemá vykreslovat
jako čekající, ale vynutit.

## D82 — Vynucení volby u rasy má dvě podmínky, ne jednu

Doplňuje D81. Tam stálo, že wizard nepustí dál rasu s nevyřešenou volbou.
To je správně, ale nepokrývá to všechno.

Průzkum dat našel osm rodin variant: Dragonborn (10), Goliath (6), Shifter (4),
Genasi (4), Elf (3), Kobold (3), Tiefling (3), Gnome (2). U části z nich se
varianty od základního záznamu liší v polích, která appka počítá — Genasi
v devíti polích včetně `resist`, `speed` a `darkvision`. Ale u Goliatha
a Shiftera se liší **jen v próze**. Základní záznam u nich nenese nevyřešenou
volbu, protože není co nechat nevyřešené, a přesto kniha volbu vyžaduje.

Volba se tedy vynutí, když je splněna kterákoli z těchto podmínek:

1. záznam nese nevyřešenou volbu (`choose`) — sem patří Genasi, Elf,
   Dragonborn, Tiefling;
2. záznam je základem rodiny variant — sem navíc patří Goliath a Shifter.

Druhá podmínka je ta důležitá, protože ji nejde odvodit z jednoho záznamu:
poznává se tím, že vedle něj v datech stojí sourozenci. Kdo by hledal jen
nevyřešené volby, dvě rasy by minul a nepoznal by to.

Vedlejší zjištění: hypotéza, že rasy z MPMM přidávají atributy jako edice 2014,
je vyvrácená. MPMM je právě ta kniha, která rasové bonusy zrušila — `ability`
nenese ani jeden z 78 záznamů v `data/species.json` a `computeAbilityScore`
sčítá jen základ, povolání a featy. Rasa do atributů nemluví vůbec.

## D83 — O tom, kam volba patří, rozhoduje kniha, ne to, jak vypadá

Volby vypadají zvenčí stejně — vybíráš jednu možnost z několika a něco na tom
závisí. Rozdíl je v tom, kdy ji kniha nechá udělat, a podle toho se liší, kam
v appce patří.

Volba, kterou hráč udělá jednou při tvorbě postavy nebo při postupu na úroveň,
se ukládá a vynucuje ve wizardu: druh džina u Warlocka, božská spřízněnost
u Divine Soula, prostředí u Storm Heralda, linie u ras.

Volba, kterou pravidla nechají změnit po odpočinku nebo při každém použití, se
neukládá jako součást postavy a do wizardu nepatří vůbec. Je to stav při hraní
a řeší ji krok 9: krajina u Circle of the Land (po dlouhém odpočinku),
souhvězdí u Circle of the Stars (při každé proměně), model zbroje u Armorera
(po odpočinku), Celestial Revelation u Aasimara (při každé proměně).

Rozpoznat to podle dat nejde — obojí vypadá v JSON stejně. Pozná se to jen
z věty v knize, která říká „whenever you finish a Long Rest" nebo „when you
select this species". Proto se každý nový případ ověřuje proti knize, ne proti
datům.

Do kroku 9 to nepadá tiše: dokud tam ten stav není, sheet hodnotu nezobrazí
jako správnou, ale jako nedostupnou s důvodem (D76).

## D84 — Rodinu pozná jen sourozenectví, ne nevyřešená volba

D82 uvádělo dvě podmínky, za kterých wizard vynutí volbu u rasy. Při
implementaci se ukázalo, že první z nich — „záznam nese nevyřešenou volbu" —
vzatá doslova blokuje 33 ras, které volbu mají, ale žádnou variantu, kterou by
ji šlo vyřešit: jsou to volby dovedností a kouzel, ne linií. Zúženo na pole,
která appka počítá, splňují první podmínku jen Dragonborn a Tiefling, a ti jsou
rodiny tak jako tak.

Operativní test je tedy jediný: **je ten záznam základem rodiny variant?**
Druhá podmínka z D82 je nadmnožinou první a stačí sama.

Rodinu přitom poznáš třemi tvary, ne dvěma:

1. `"Elf; Drow Lineage"` — středník;
2. `"Dragonborn (Black)"` — závorky;
3. `raceName` / `raceSource` — Genasi, jehož varianty se jmenují jen „Air",
   „Earth", „Fire", „Water".

Kontrola postavená na jednom z těch tvarů propustí deset Dragonbornů.

Popisek volby se bere z nadpisu, kterým ji pojmenovává rodičovský záznam —
„Elven Lineage", „Draconic Ancestry", „Giant Ancestry", „Fiendish Legacy",
„Gnomish Lineage", „Kobold Legacy", „Shifting". Genasi žádný takový nadpis
nemá, a proto se u něj používá „Element": hráč tam hledá vzduch, zemi, oheň
a vodu, ne rodokmen.

## D85 — Co postava drží, se počítá na ruce, ne na kusy

Slice b určila, že zbraň se drží bez omezení a pravidlo jednoho kusu platí jen
na zbroj a štít. Při proklikání se ukázalo, že to pouští greatsword a greataxe
naráz, a že obouruční zbraň nesundá štít.

Správný model není limit na počet zbraní, ale **dvě ruce**: štít zabere jednu,
obouruční zbraň obě, ostatní zbraně jednu. Co se nevejde, vytlačí to nejstarší
drženou věc a řekne se to. Dva shortswordy tím zůstávají legální — jsou to dvě
jednoruční zbraně, ne výjimka z pravidla.

Versatile zbraň drží hráč jednou nebo obouruč, volba se ukládá na řádku
inventáře a mění kostku poškození, místo aby se obě jen vypsaly. Přepnutí do
obou rukou tedy taky vytlačuje — je to obsazení ruky, ne jen větší kostka.

Nerozlišený případ: řádek, který se nepodaří dohledat v datech, obsadí jednu
ruku (D43). Jinak by rozbitý záznam nechal postavu držet tři věci.

Kolik stojí zbraň tasit nebo schovat uprostřed boje appka neřeší — to je
pravidlo u stolu, ne stav postavy.

## D86 — Řádek do tabulky akcí pozná appka podle `consumes` nebo tagu {@variantrule Long/Short Rest}

Navazuje na REPORT.md ze session "sheet rebuild slice 1", které zjistilo, že
žádné strukturované pole neoznačuje featuru jako "usable action" napřímo, a
že `consumes` označuje jen ~125 SPENDERŮ pojmenovaného poolu (Ki, Channel
Divinity, Sorcery Point...), ne featury, které pool GRANTUJÍ (Second Wind,
Action Surge, Bardic Inspiration, Font of Magic...).

**Pravidlo:** featura patří do tabulky akcí, pokud nese pole `consumes`,
NEBO její `entries` (rekurzivně, kdekoli v textu) obsahují tag
`{@variantrule Long Rest|...}` nebo `{@variantrule Short Rest|...}`.

Ověřeno na datech (class-features, subclass-features, feats,
optional-features): tag samotný pokrývá 168 distinct featur a zasahuje
všech 13 dříve ručně vyjmenovaných "jistě usable" featur (Second Wind,
Action Surge, Indomitable, Rage, Bardic Inspiration, Lay on Hands, Font of
Magic, Channel Divinity, Monk Ki/Focus features, Innate Sorcery, Magical
Cunning) — 100 %. Ze 168 jich 157 nenese `consumes` vůbec, takže tag je
právě ta chybějící vrstva, kterou `consumes` sám neviděl.

**Vědomě přijaté false negatives.** Existují featury s limitovaným použitím
(fráze "X times", pojmenovaný zdroj), které tag ani `consumes` nenesou —
buď mají jiný limit než rest (např. "jednou za kolo"), nebo je to starší/
reprintovaný záznam s volným textem místo tagu. Nedohledávají se ručně a
nedoplňují se do žádného seznamu výjimek. Featura, která tímhle pravidlem
propadne, zůstane zobrazená jako text ve Schopnostech a rysech — stejné
chování jako u prózových featů (D55), ne pád ani tichá chyba.

Rationale: dvousignálové pravidlo (`consumes` + explicitní 5etools tag) je
strukturální test, ne parsování volné prózy — narozdíl od širší heuristiky
navržené v REPORT.md (fráze typu "as a bonus action"), která by měla vysokou
míru falešných zásahů. Cena je několik desítek featur bez limitu poznaného
appkou; cena alternativy (a) — ručně vyjmenovaný seznam 150–300 featur — je
seznam, který se musí ručně udržovat při každé nové knize dat, což D21
zásadně nechce.

Zůstává otevřené (REPORT.md, bod "Pool definitions"): kolik použití pool
má a kdy se obnovuje (Rage 2×/long rest na 1. úrovni, Ki = úroveň Mnicha...)
není v těchto čtyřech souborech strukturovaně vůbec — to je samostatná
otázka pro krok 9 (Play tracking), ne pro tenhle řádek identifikace.

## D87 — Plná množina udělených class/subclass featur: seed z id-seznamu + tranzitivní uzávěra přes ref* v prostém textu

Navazuje na `scripts/investigate-full-feature-resolution.js`. Resolver
(`src/sheet/grantedClassFeatures.ts`) vrací celou množinu class a subclass
featur, které postava má, a `CharacterSheet.tsx` ji vypisuje jako novou sekci
na záložce "Schopnosti a rysy". Nevstupuje do tabulky akcí ani do
`src/actions/` — to je slice 5 část A.

**Pravidlo:**

1. **Seed.** Pro třídu (a podtřídu, jakmile je udělená) vezmi záznamy z
   `class-features.json`/`subclass-features.json`, jejichž `id` je v
   `classFeatureIds`/`subclassFeatureIds` té třídy/podtřídy A jejichž `level`
   je ≤ úroveň postavy. Match třídy/podtřídy sdílí `featureNamesFor` přes
   `src/sheet/featureReach.ts` (`buildFeatureReachTest`) — nepíše se podruhé.
2. **Tranzitivní uzávěra.** Rozšiř seed sledováním `ref*` uzlů
   (refClassFeature/refSubclassFeature/refOptionalfeature/refFeat) v prostém
   textu `entries` každé posbírané featury, dokud množina neroste. Páruje se
   přes `id`/uid, nikdy přes jméno (Cleric i Druid mají vlastní „Potent
   Spellcasting" a chovají se různě). `ref*` uzly uvnitř counted `options`
   uzlu se NESLEDUJÍ — to jsou alternativy volby, ne grant.
3. **Choice kontejnery se do výsledku nedávají.** Featura, jejíž vlastní
   counted `options` uzel je plný `refOptionalfeature` nebo `refClassFeature`
   (dnes 6 + 3), je z výstupu vynechaná celá — její vybraná varianta se už
   ukazuje jinde (`classFeatureChoices`, `classOptionalFeatures`/fighting
   style). Strukturální test, ne jmenný seznam.
4. **Placeholder refy `gainSubclassFeature: true`** ("Cleric Subclass" apod.,
   ~51 v `classes.json`) se vynechávají — strukturální příznak, ne jméno.
   Skutečná podtřída je v hlavičce sheetu.
5. **Wrapper featury se nijak zvlášť neskrývají.** "Life Domain" (Cleric),
   která hlavně uvádí další featury přes ref, je ve výsledku jako běžný
   záznam vedle featur, které uvádí. Strukturální způsob, jak wrapper poznat,
   nebyl nalezen a jmenný seznam výjimek je přesně to, čemu se projekt vyhýbá
   (D21). Kosmeticky k přehodnocení po revizi skutečného sheetu.
6. Co projde (1079 „plain" class/subclass featur, párováno přes id/uid), je
   nový seznam. Je to NOVÁ, samostatná sekce — nenahrazuje ani neslučuje
   stávající sekce feats / `classFeatureChoices` / `classOptionalFeatures`.

Nový export `featureIdForRef` v `src/featureResolver` (id cíle classFeature/
subclassFeature refu, s defaultováním prázdných segmentů jako `resolveRef`).

## D88 — Tabulka akcí: `consumes` u optional feature voleb, a proč se nepoužil `chosenClassOptionalFeatures`

Navazuje na D86/D87 a na scripts/investigate-choice-option-usability.js
(slice 5 část A).

**`OptionalFeatureOption` nese `consumes` nečtený.** Stejné jednořádkové
protažení jako u `GrantedFeature` (D87) — `optionalFeaturesByType` a
`fightingStyleFeats` v `src/optionalFeatures/optionalFeatureData.ts` teď
mapují i tohle pole. Nic v pickerech ho nečte, je to čistě přídavek pro
tabulku akcí.

**Třetí zdroj tabulky akcí je `chosenOptionalFeatureOptions`, ne
`chosenClassOptionalFeatures`.** `chosenClassOptionalFeatures` se ptá, která
PROGRESE featuru udělila (aby sekce "Class options" měla nadpis), a ta
otázka nemá odpověď pro podtřídové volby — Maneuvers, Arcane Shot, Runes,
College of Swords styly. Nový resolver čte každou uloženou volbu
(`Character.optionalFeatureChoices`, `Character.fightingStyle`) napřímo
a znovu ji dohledá v datech při čtení — žádná změna uložení, schéma
zůstává 28.

**Zjištěná mezera, mimo rozsah tady:** podtřídové optional feature volby
(Maneuvers, Arcane Shot, Runes, College of Swords) se nikde na sheetu
nezobrazují — sekce "Class options" ukazuje jen ty class-level. Battle
Master teď v tabulce akcí uvidí řádek "Trip Attack", ale nikde si
nepřečte, co dělá.

## D89 — Kouzla z rasy: pátý konzument `additionalSpells`, bez nové volby

Uzavírá první polovinu bodu "Kouzla z rasy nikam nevedou" z QUESTIONS.md.
Modul je `src/spells/raceSpells.ts`.

**Data mají jen 4 tvary, a `prepared`/`expanded` mezi nimi nejsou.** Z 78
záznamů `data/species.json` nese `additionalSpells` 30, v klíčových tvarech
`["ability","innate","known"]` (15), `["ability","known"]` (8),
`["ability","innate","known","name"]` (6) a `["ability","innate"]` (5). Na
rase se nikdy nevyskytne `prepared` ani `expanded` — celá mašinérie kolem
`expanded` (pact-slot ranky, rozšiřování nabídky pickeru) sem tedy nemá co
aplikovat. Úrovně jsou klíčované prostou ÚROVNÍ POSTAVY (ne úrovní ve třídě
— rasa není vázaná na třídu, stejná úvaha jako D11 u featů), plus
nečíselný klíč `"_"` ve významu "vždy".

**Dohledává se přímo na uložené variantě, disambiguace se neřeší.**
`Character.species` je díky D81/D82/D84 vždy vyřešená varianta ("Elf; Drow
Lineage"), nikdy nejednoznačný rodinný základ. Modul proto dělá jediné
přímé dohledání podle name+source (stejné, jaké už dělá
`buildSpeciesGrants` v `damageResponseData.ts`) a nikdy nemusí rozhodovat
mezi variantami. Tvar `["ability","innate","known","name"]` je právě ta
nevyřešená vícevariantní forma a sedí jen na třech rodinných záznamech
(Elf, Kobold, Tiefling) — postava ho nemůže mít uložený, takže se nečte a
nic se pro něj nestavělo.

**Dvě opravy ve sdílených parserech, obě kvůli rase.**
`parseSpellRef` utínalo `#...` jen ze zdrojové poloviny reference. 11 z 81
rasových referencí je psaných jako `"light#c"` / `"mage hand#c"` — bez
`|source` — takže `#c` zůstávalo ve JMÉNĚ a dohledání selhalo. Utíná se
teď z obou polovin; je to totéž pravidlo aplikované dvakrát, ne nové.
`parseDailySubkey` umí nově podklíč `"pb"` (Gnome; Rock Gnome Lineage,
jediný výskyt v datech) — počet seslání rovný proficiency bonusu za dlouhý
odpočinek. Na rozdíl od `freePerLongRestByAbility`, kde se ukazuje jen
jméno vlastnosti, se tady ukazuje ČÍSLO: proficiency bonus se dá spočítat
jen z úrovní postavy, které volající už má. Odpočinek se čte jako dlouhý,
stejně jako u všech ostatních podklíčů `daily` (D68).

**`ability: {choose}` zůstává v tomhle úkolu viditelně nerozhodnuté.**
33 ze 34 záznamů nese volbu vlastnosti (`{"choose":["int","wis","cha"]}`),
pevnou má jen Aasimar (XPHB). Žádné nové ukládané pole se tady nezavádí:
kouzlo se udělí a zobrazí, ale místo útočného bonusu a DC nese text
"spellcasting ability not chosen yet" — stejná konvence viditelné mezery
jako D58. Řádek v tabulce akcí se přitom NESMÍ tiše spočítat z vlastnosti
třídy, kterou postava má; taková čísla by byla nepravdivá, proto se
i tam vypíše důvod. Zavírá to navazující úkol (picker + uložená volba
vlastnosti), ne tenhle.

**5 záznamů s volbou cantripu dostává jednu řádku, ne picker.** Elf
(základ) + Elf; High Elf Lineage, Khoravar, Kobold (základ) + Kobold;
Draconic Sorcery mají pod `known` `choose`-filtr ("vyber si cantrip ze
seznamu kouzelníka"), ne jmenované kouzlo. Picker ani úložiště se pro ně
nestavělo; místo toho se u kouzel vypíše jedna označená řádka, že to appka
zatím neumí — aby to byla přiznaná mezera, ne tichý výpadek (D43/D58).

**Výpočet útoku/DC zůstává v kalkulační vrstvě.** Zadání říkalo spočítat
rozklad přímo v `raceSpellsFor`; to nejde udělat správně — modifikátor
vlastnosti potřebuje i efekty featů, které podpis `(character,
parsedSpecies, parsedSpells)` nenese. Modul proto nese jen vyřešenou
vlastnost (nebo důvod, proč ji nemá) a čísla počítá
`computeSpeciesSpellcasting` v `src/calculation/spellcasting.ts`, přesně
podle vzoru `computeFeatSpellcasting`. Jeden vědomý rozdíl proti němu:
rasa s nevyřešenou vlastností se přeskočí, místo aby celý výsledek přepnula
na `unknown` — jinak by 33 ze 34 ras zhaslo sekci Spellcasting i pro
třídu.

## D90 — Uložená volba sesílací vlastnosti u rasy: pole, krok wizardu, migrace beze změny dat

Zavírá druhou polovinu D89 ("kouzlo se udělí a zobrazí, ale místo útočného
bonusu a DC nese text 'spellcasting ability not chosen yet'"). 33 ze 34
záznamů `additionalSpells` nese `ability: {"choose":["int","wis","cha"]}` —
tenhle úkol dodává, kam si appka tu volbu uloží a kde ji hráč udělá.

**Nové pole kopíruje D57, ne se od něj liší.** `Character.speciesSpellcastingAbility?: Ability`
je nepovinné přesně jako `FeatAsiChoice.chosenAbility` — chybí, dokud
uložená rasa nenabízí volbu (pevná vlastnost jako Aasimar, žádné
`additionalSpells` vůbec), i když nabízí a hráč ji ještě neudělal (starý
save, nebo wizard nějak obejitý). `WizardData.speciesSpellcastingAbility`
je naproti tomu `Ability | null` jako zbytek rozpracovaného stavu wizardu
(`speciesChoice`, `fightingStyle`) — `null` = "zatím nevybráno", na rozdíl
od uloženého pole, kde nic neznamená totéž jako "nebylo co vybírat".

**Krok SPECIES dostává třetí podmínku, ne nový krok.** D81/D82 už krok
species blokují na nevyřešené linii a na dokončených species skillech;
`speciesSpellcastingAbilityComplete` je stejná podmínka potřetí —
`true`, když uložená rasa (jednou vyřešená varianta, D81/D82/D84) nemá
co vybírat, jinak jen když je `speciesSpellcastingAbility` vyplněné.
Picker (`SpeciesSpellcastingAbilityPicker`, vzor `SpeciesSkillPicker`) se
načítá vlastní kopií dat stejně jako `speciesSkillShape` — wizard
potřebuje vědět, jestli volba visí, dřív než by se panel vůbec vykreslil.
Nabízené možnosti jsou přesně ty, co `additionalSpells.ability.choose`
v datech vyjmenuje (typicky int/wis/cha), ne napevno tři možnosti.

**Volba se čte přímo v `raceSpellsFor`, výpočet zůstává v kalkulační
vrstvě.** `raceSpells.ts` teď při `ability: {choose}` zkusí
`character.speciesSpellcastingAbility` — pokud je vyplněné, kouzlo dostane
`ability` stejně jako Aasimarovo pevné `"cha"`; pokud ne, zůstává
`unresolvedAbilityReason` beze změny. `computeSpeciesSpellcasting` se
NEMĚNIL VŮBEC — bere `ability`, ať přišlo z pevné hodnoty nebo z uložené
volby, přesně jak D89 popisuje.

**Migrace 28→29 je jen tag, žádná data se nedopočítávají.** Stará
postava nemá volbu uloženou nikdy, a chybějící pole už dnes znamená
přesně "not chosen yet" — stejná úvaha jako u každé aditivní migrace od
D69 (naposledy D9 pro `currentHp`/`maxHp`). Otevřená otázka, kterou tenhle
úkol neřeší: appka nemá editaci uložené postavy ani žádné znovuspuštění
species kroku wizardu na existující postavě — taková postava tedy zůstane
u "not chosen yet" navždy, dokud nevznikne editační cesta. Zapsáno do
REPORT.md, ne rozhodnuto zde.

**Volba cantripu ze seznamu třídy (5 záznamů) zůstává mimo tenhle úkol.**
Elf (základ) + Elf; High Elf Lineage, Khoravar, Kobold (základ) + Kobold;
Draconic Sorcery mají pod `known` `choose`-FILTR, ne volbu vlastnosti —
jiný tvar dat, jiný picker, viz QUESTIONS.md.

## D91 — Maximum HP se neukládá jako číslo, ale jako příspěvek za každou úroveň

Maximum hit points se NIKDY neukládá jako jedno hotové číslo. Ukládá se
příspěvek za každou úroveň zvlášť (`Character.hitPointLevels`), a to BEZ
Constitution: každý záznam nese úroveň, samotný výsledek kostky a to, jak
vznikl (maximum / průměr / hod / ručně zadané).

Constitution se přičítá až při výpočtu (`src/calculation/maxHitPoints.ts`),
násobená celkovou úrovní postavy.

Důvod: zvýšení Constitution (ASI) zvyšuje životy ZPĚTNĚ za všechny dosavadní
úrovně. Uložené hotové číslo by tiše zůstalo nízko — a nikdo by si toho
nevšiml, protože by nic nehlásilo chybu.

Vedle toho existuje jedno nepovinné ruční přebití výsledku
(`Character.maxHpOverride`). Když je nastavené, vyhrává nad vším spočítaným a
rozklad to říká výslovně. Migrace 29→30 do něj přesouvá dosavadní ručně
napsané `maxHp` (D9), takže postavě, která číslo měla, se zobrazené maximum
nezmění. `currentHp` zůstává ruční a nedotčené.

## D92 — Úroveň 1 je vždy maximum kostky

Úroveň 1 je vždy maximum třídní kostky, nikdy hod ani průměr. Platí i tehdy,
když je pro úroveň 1 uložený jiný záznam — výpočet ho pro tuhle jednu úroveň
ignoruje. Pevný průměr pro ostatní úrovně je hodnota z PHB: polovina kostky
zaokrouhlená dolů plus jedna (d6 → 4, d8 → 5, d10 → 6, d12 → 7).

Postava bez jediného uloženého příspěvku (dnes každá) spadne na úroveň 1 =
maximum a všechny další = pevný průměr, a rozklad řekne, že jde o výchozí
hodnoty, ne o volby hráče. Výběr hod/průměr po úrovních je slice 8b.

## D93 — Ručně psaná tabulka tří bonusů k maximu životů: vědomá výjimka proti D21

Bonusy k maximu životů za úroveň mají ručně psanou tabulku tří položek
(Tough, Dwarven Toughness, Draconic Resilience) v
`src/calculation/maxHitPoints.ts`.

Je to vědomá výjimka proti D21: v datech nejsou čísla vůbec, jen próza, a
textový vzorec kandidáty najde, ale neumí je roztřídit — 7 z 10 zásahů
maximum životů vůbec nemění (Arcane Ward je maximum WARDU, Preserve Life je
strop léčení, …). Viz investigaci v REPORT.md předchozí session.

Výjimka je omezená na ČÁSTKU. Zda postava schopnost má, se rozhoduje
strukturálně: z udělených class/subclass featur (D87), ze vzatých featů a z
pojmenovaných rysů uložené rasy (`src/sheet/speciesTraitNames.ts`) — nikdy
podle jména třídy, rasy nebo podtřídy. Klíčem tabulky je jméno FEATURY, a
všechna tři jsou napříč feats.json, subclass-features.json i rysy ras
jedinečná.

Tabulku bude hlídat validace dat v následující slice.

## D94 — Tabulka bonusů si u každé položky pamatuje úrovňovou osu

Draconic Resilience se odvíjí od úrovně SORCERERA, ne od úrovně postavy.
Každá položka tabulky proto nese tři věci: plochou část, část za úroveň, a
osu, kterou ta část za úroveň násobí — buď úroveň postavy, nebo úroveň v
jedné konkrétní třídě.

Dnes je appka single-class a obě čísla jsou stejná, takže osa nic nemění.
Zaznamenává se přesto: multiclass je krok 10 a osu, kterou tabulka nikdy
nezapsala, by tam už nešlo dohledat.

## D95 — Tabulka bonusů k maximu životů je hlídaná validací dat

D93 slíbilo, že ručně psanou tabulku tří bonusů (Tough, Dwarven Toughness,
Draconic Resilience) bude hlídat `npm run validate-data`. Slice 8a-guard tenhle
slib plní: jména z tabulky se ověřují proti datům a množina kandidátů z
frázového vyhledávání je připnutá na deset známých položek.

Jména se ověřují proti datům — každé musí odpovídat právě jednomu featu,
rysu rasy, class featuře nebo subclass featuře, jinak validace selže a řekne
proč. Množina kandidátů je připnutá — nový zdroj životů z budoucí knihy by se
projevil jako jedenáctý kandidát a shodí validaci místo aby zůstal
nepovšimnut; zmizelý známý kandidát (přejmenování, zrušený zdroj) shodí
validaci stejně.

## D96 — Krok wizardu pro životy: pozice, skrývání, opakovaný hod, přebití, blokace

Slice 8b přidává krok wizardu "Hit points", který plní `Character.hitPointLevels`
za úrovně 2 a výš (úroveň 1 se neukládá vůbec — D92).

**Pozice: až za featem/ASI, ne dřív.** Feat i ASI můžou zvýšit Constitution a
Tough přidává životy za úroveň; krok umístěný dřív by ukázal průběžný součet,
který by se o krok později změnil, aniž by hráč cokoliv na TOMHLE kroku udělal.

**Skrývání na úrovni 1.** Na úrovni 1 není co vybírat — je to vždy maximum
kostky (D92) — takže krok se schová úplně, stejně jako `expertise` (D49) nebo
`featAsi`, a číslování kroků zůstává souvislé.

**Hod lze opakovat bez omezení.** Appka nezamyká hozenou hodnotu a nelimituje
počet opakování. Je to hráčův vlastní sheet; hlídání poctivosti hodu není
úkol appky.

**Ruční přebití zůstává jen v hlavičce sheetu.** `Character.maxHpOverride`
(D91) se do tohoto kroku nedává — žije jen v hlavičce, jinak by stejné pole
mělo dvě místa k úpravě a ta by se časem rozešla.

**Nevybraná úroveň nepustí dál.** Krok se nedá dokončit, dokud každá úroveň od
2 výš nemá vlastní záznam — stejně jako ostatní kroky wizardu blokují
nedokončenou volbu (D57, D81). Důvod: záznam pro postavu BEZ voleb (výchozí
maximum + průměr, D92) musí zůstat rozeznatelný od záznamu, kde hráč vědomě
zvolil průměr — jinak by "nevybráno" a "vybral průměr" v úložišti vypadaly
stejně.

## D97 — `Character.masteries` nese úroveň volby: pole `level`, volby z tvorby postavy ji nemají

D22 chce, aby si každá uložená volba hráče pamatovala úroveň, na které padla.
`masteries` byla holá pole jmen, takže to nešlo doplnit polem — musel se změnit
TVAR. Od schématu 31 je to pole objektů `{ name, level? }`; `name` je přesně ten
řetězec, který tam byl dřív. Tímhle je D22 pro `masteries` splněné.
`expertiseSkills` a `optionalFeatureChoices` jsou stejný případ a přijdou ve
slice 8c2 podle tohohle vzoru.

**Pole se jmenuje `level`, ne `grantedAtLevel`.** Shoduje se s `featAsiChoices`
a `hitPointLevels`. `grantedAtLevel` u `CharacterClassFeatureChoice` a
`subclassSpellChoices[].picks` odpovídá na jinou otázku — kdy schopnost tu volbu
NABÍDLA, ne kdy si hráč vybral. U masteries se ptáme na to druhé.

**Volby z tvorby postavy úroveň NEMAJÍ.** Wizard vybírá všechny masteries v
jednom kroku, i když se postava tvoří rovnou na 5. úrovni — přiřazení konkrétní
úrovně by bylo vymyšlené. Kdyby se zapsala aktuální úroveň postavy, pozdější
"odeber tuhle úroveň" by sebralo i volby, které k ní nepatřily. Úroveň zapisuje
jen level-up (slice 8d).

**Chybějící úroveň je platný stav „nevíme", ne chyba.** Validace ji nevyžaduje a
čtenáři se kvůli ní nechovají jinak. Migrace 30→31 je první krok v řetězu, který
hodnotu nechává NEZNÁMOU místo aby ji přesunul nebo zachoval: postava uložená
před touhle slice nemá záznam o tom, kdy se co vybralo, a hádat by znamenalo
tiše lhát (D43).

## D98 — `Character.expertiseSkills` nese úroveň volby podle vzoru D97; tvar i helper jsou sdílené

Od schématu 32 je `expertiseSkills` pole objektů `{ name, level? }`, migrace
31→32 dělá z každého jména `{ name }` bez úrovně a volby z tvorby postavy úroveň
nemají. Důvody jsou D97, neopakují se. Tímhle je D22 splněné pro druhé ze tří
polí; třetí je `optionalFeatureChoices`.

**Tvar se nekopíroval, zobecnil se.** `LeveledChoice` je jedno rozhraní,
`CharacterMastery` i `CharacterExpertiseSkill` jsou jeho aliasy; `masteryNames()`
se přejmenoval na `choiceNames()`, validátor i konverze jsou parametrizované
jménem pole. Druhá kopie stejného tvaru by znamenala, že slice 8c3 píše třetí.

**Rozdíl proti `masteries`: tohle pole má produkčního čtenáře.** `computeSkill`
(`src/calculation/skills.ts`) podle něj zdvojuje proficiency bonus — jediné
místo, jedna změna `includes(skill)` na `choiceNames(...).includes(skill)`.
Úroveň u volby se čtenáře netýká: s ní i bez ní vychází stejné číslo, stejný
rozklad (D40/D41) i stejný stav proficiency (D45). Tohle je zároveň rozdíl, kvůli
kterému má slice 8c3 vlastní odhad rozsahu — počet čtenářů, ne tvar, je to, co
tuhle změnu prodražuje.

## D99 — `optionalFeatureChoices`: úroveň nese jednotlivá volba, ne záznam `featureType`; vnořené `spellChoices` jsou z D22 venku

Od schématu 33 je `choices` v každém záznamu
`CharacterOptionalFeatureChoice` pole `LeveledChoice` místo `string[]`, migrace
32→33 dělá z každého jména `{ name }` bez úrovně a volby z tvorby postavy úroveň
nemají. Tvar, helper `choiceNames()`, validátor i konverze jsou ty z D97/D98 a
neopakují se. Tímhle je D22 splněné pro všechna pole, která ho potřebují.

**Úroveň sedí na JEDNOTLIVÉ volbě, ne na záznamu.** Jeden `featureType` sbírá
volby z několika úrovní: sorcerer bere Metamagic na 3., 10. i 17. úrovni, a
všechny tři sedí pod `MM`. Jedna úroveň na záznamu by tedy byla nepravdivá u dvou
ze tří voleb — a `featureType` se rozdělit nedá, protože ho určují data
(`optionalfeatureProgression`), ne appka.

**Vnořené `spellChoices` se z D22 vynechávají.** Ze stejného důvodu jako
`wildShapeForms` a `familiar`: kouzla se dají kdykoli vyměnit, takže zapsaná
úroveň by tvrdila provenienci, kterou pravidla nedávají. Migrace se jich proto
nedotýká vůbec.

**Rozdíl proti D97/D98: osm produkčních čtenářů, ne jeden.** Všichni matchují na
jméno a jdou teď přes `choiceNames()` — invocations (Pact of the Chain → formy
familiara), udělené smysly, udělená i vybraná kouzla z options, tři čtenáři v
`optionalFeatureData.ts` (prerekvizity a počty v pickeru, sekce sheetu, tabulka
akcí) a počítání požadavků na kouzla ve wizardu. Žádnému z nich se výsledek
nemění, ať volba úroveň nese nebo ne; testy to u každého ověřují dvojicí
„s úrovní / bez úrovně".

## D100 — Wizard umí běžet nad existující postavou: uložení ji přepíše, úroveň jen nahoru, a už zapsané volby si nechávají svou úroveň

Slice 8d1. Doteď wizard běžel jen dopředu z prázdné postavy; level up (8d3)
i obyčejná oprava po vytvoření potřebují totéž.

**Uložení přepíše, nezdvojí.** `CharacterStore.update(id, input)` bere stejný
objekt jako `create` a nechává jen `id` a verzi schématu; všechno ostatní je
z `input`, takže pole, které se nepředá, opravdu zmizí. `saveCharacter`
dostane postavu, ze které se wizard naseedoval, a volá `update` místo
`create`. Dokud se nezmáčkne uložení, ve storage se nemění nic — zrušení
úpravy nechá postavu přesně tak, jak byla.

**Maže se při změně TŘÍDY, ne při změně úrovně.** `setClassChoice` čistil
tucet polí při každé změně. To je správně, když se změnila třída — jiná třída
má jiné dovednosti, jiné mastery, jinou kostku života. Při změně samotné
úrovně je to špatně: smazalo by to všechny už zapsané volby včetně úrovní, na
kterých byly vzaté (D97/D98/D99), tedy přesně tu historii, kterou 8e potřebuje.
Rozlišuje se podle `className` + `classSource`.

**Úroveň smí při úpravě jen nahoru.** Snížení úrovně je ve skutečnosti
ODEBRÁNÍ úrovně: musí spadnout přesně ty volby, které byly vzaté na rušených
úrovních, a nic víc. To je slice 8e a používá k tomu právě ty úrovně uložené
u jednotlivých voleb. Kdyby to směla udělat úprava, udělá se totéž potichu a
špatně. Nabídka úrovní tedy pod úrovní postavy nezačíná (`ClassPicker`
`minLevel`) a `saveCharacter` nižší úroveň odmítne. Zvýšení úrovně nepotřebuje
nic navíc — viditelné kroky se přepočítají a krok, který nově něco vyžaduje,
blokuje uložení stejně jako při tvorbě.

**Volba, která na postavě už byla, si nechá svou úroveň; nově přidaná žádnou
nedostane.** `WizardData` drží u masteries, expertise a optional features holá
jména, storage `LeveledChoice`. Při uložení se tedy každé jméno porovná s tím,
co na postavě bylo: co tam už bylo, si nese svou úroveň dál, co přibylo teď,
je bez úrovně — stejné rozdělení, jaké už dělá `ClassOptionalFeaturePicker.toggle`.

**Krok „Starting equipment" se při úpravě nezobrazuje.** Které možnosti se při
tvorbě vzaly, se neukládá, takže se nedá ani předvyplnit; odvodit inventář
znovu z nabídek by přepsalo to, co hráč mezitím měnil na sheetu, a ptát se
znovu by blokovalo uložení na volbě, která je už utracená. Inventář, peníze,
aktuální HP a familiar tedy projdou úpravou beze změny.

## D101 — „Co přibylo na úrovni N" je rozdíl dvou kumulativních dotazů, ne tabulka úrovní

Slice 8d2. Modul `src/levelUp/levelGains.ts` odpovídá, co na úrovni N přibývá,
pro každý krok `WIZARD_STEPS`. Nepotřebuje k tomu nic nového z dat.

**Odvozuje se, nepíše se.** Každá existující funkce odpovídá kumulativně —
„co má postava DO úrovně N" (`featAsiGrantsFor` filtruje `level <= N`,
`countAtLevel` bere nejvyšší klíč `<= N`, `expertiseEligibilityFor` a
`masteryCountFor` sčítají stejně, `cantripProgression` je pole indexované
úrovní). Odpověď na jednu úroveň je tedy rozdíl dvou takových volání, N a N-1.
Ručně psaná tabulka „na 4 je ASI, na 6 expertise" by byla druhý zdroj pravdy
vedle dat a při každé změně dat by tiše zestárla; navíc už dnes neplatí ani ta
zdánlivě univerzální (Fighter má ASI i na 6 a 14, Rogue na 10 — D16).

**Co zjistil ověřovací skript.** `scripts/investigate-closure-level-drift.js`
se ptal, jestli tranzitivní uzávěr v `grantedClassFeaturesFrom` (D87, bod 2)
umí přitáhnout featuru, jejíž vlastní `level` je jiný než úroveň té, která ji
přitáhla. Umí: z 338 ref hran v prostém textu jich 45 kříží úrovně, a všech 45
**dolů** (Cleric Order Domain na úrovni 3 táhne své vlastní featury psané na
úrovni 1); nahoru ani jedna. „Featury nové na úrovni N" tedy NEJDE udělat jako
uzávěr filtrovaný na `level === N` — přišlo by se právě o těch 45. Bere se
rozdíl dvou celých uzávěrů podle `id` featury.

**Podtřída se na straně N-1 odebírá.** Postava má podtřídu uloženou, ale
vzala si ji až na úrovni, kterou dává `subclassLevelFor`. Kdyby se dotaz na
N-1 ptal i s podtřídou, featura podtřídy psaná na úrovni 1 by se počítala jako
už držená a všechny volby, které podtřída přináší, by z odpovědi na úrovni 3
tiše zmizely.

**Kroky, které po tvorbě postavy nikdy nic nepřidají** (v odpovědi mají status
`never` i s důvodem, ne prázdnou nulu): `species` (rasa, její varianta,
dovednosti i sesílací vlastnost se volí při tvorbě, nic v `species.json` není
vázané na úroveň), `background` (pozadí, rozdělení bonusů, nástroj),
`languages` (dvě volené řeči jsou pevný grant při tvorbě), `abilities`
(hodnoty se zapisují při tvorbě; pozdější zvýšení jde výhradně krokem
`featAsi`), `equipment` (startovní výbava je jednorázový grant, D100) a
`review` (nesbírá nic nikdy, je to obrazovka uložení). Krok `hitPoints` naopak
přidává právě jednu položku na KAŽDÉ úrovni od 2 výš (D92), takže „úroveň,
která nepřidá vůbec nic" v praxi znamená „nic než hit pointy".

**„Nepřidává nic" a „nedá se zjistit" nesmí splynout** (D43). Multiclass
postava, třída, která ve `classes.json` není, uložená podtřída, která tam
není, a neplatná úroveň vracejí `unknown` s důvodem — u multiclassu proto, že
nic nezaznamenává, do které třídy nová úroveň patří, a hádat by znamenalo
odpovědět na otázku jiné třídy (multiclass je krok 10).

## D102 — Level up přidá přesně jednu úroveň ve stávající třídě a projde jen kroky, které ta úroveň nabízí

Slice 8d3. Tlačítko "Level up" na sheetu a zkrácený průchod wizardem.

**Vždy přesně jedna úroveň, vždy ve stávající třídě, na třídu se neptá.**
Multiclass je krok 10. Tlačítko je nedostupné na úrovni 20 a tehdy, když
`levelGainsFor` vrátí `unresolved` (víc tříd, třída chybějící v datech); v obou
případech nese důvod přímo na sobě (D43), ne jen zašedlé. Krok `class`, pokud
se v průchodu ukáže, místo pole pro jméno a `ClassPicker` jen vypíše
"Fighter 4 → 5". `saveCharacter` odmítne zápis, který nezvedá jednu uloženou
třídu právě o jednu úroveň.

**Které kroky se ukazují.** Podle stavů z `levelGainsFor` pro NOVOU úroveň:
každý krok se stavem `adds`; každý krok se stavem `unknown`, s poznámkou, že
appka neumí říct, jestli tahle úroveň do kroku něco přidává, i s důvodem, aby to
hráč zkontroloval ručně — schovat ho by potichu přeskočilo volbu, na kterou může
mít postava nárok; a vždy `hitPoints` (D92, kostka na každé úrovni od 2) a
`review`. Kroky `none` a `never` se neukazují. Jde to přes stávající
`visibleSteps`: nová podmínka `WizardStepConditions.levelUpSteps`, kterou plní
`levelUpStepConditions` (`src/levelUp/levelUpSteps.ts`); když je nastavená,
rozhoduje o viditelnosti sama.

**`newFeatures` se vypisují na review jako text ke čtení.** Žádný krok je
nesbírá, a přitom jsou to právě ony, kvůli kterým se leveluje — bez nich hráč
proklikne pickery a nedozví se, co mu úroveň dala. Jména přesně tak, jak je
nesou data.

**Úroveň se zapisuje atomicky až na konci.** Jedno `update` (D100) se všemi
volbami z průchodu. Zavřené nebo zrušené okno nechá postavu na původní úrovni;
žádný rozpracovaný stav ani koncept se neukládá. Volby přidané během průchodu
nesou NOVOU úroveň (D97/D98/D99); volby z tvorby postavy dál žádnou — 8e na tom
rozlišení staví.

## D103 — Krok životů se při level upu ptá jen na nově získanou úroveň

Slice 8d5. `HitPointsPicker` a `WizardStepConditions.levelUpTargetLevel`.

**Level up ukazuje a vyžaduje jen jeden řádek** — úroveň, na kterou postava
právě postupuje — místo všech úrovní od 2 nahoru (D92/8b). Postava založená
před 8b nemá `hitPointLevels` vůbec, a bez tohohle by první level up žádal o
kostku za každou dosavadní úroveň, než by se dostal k té skutečně nové.
Tlačítko "Průměr pro každou úroveň" (D92) v level-upu nemá smysl s jediným
řádkem, a proto se v tomto průchodu nezobrazuje.

**Starší úrovně bez uloženého příspěvku zůstávají na výchozích hodnotách.**
Level up jim žádný záznam nedoplňuje ani nemaže ty, co tam jsou — úroveň 1 je
podle D92 vždy maximum kostky, každá další bez záznamu je pevný průměr, a
rozklad na sheetu už tohle hlásí jako výchozí hodnoty, ne jako hráčovu volbu.

**Doplnit si historii jde přes úpravu postavy (D100/8d1), ne přes level up.**
Editační průchod dál ukazuje každou úroveň od 2 nahoru beze změny — míchat
„doplň si minulost" do „postoupil jsi o úroveň" by bylo matoucí a level up by
zase žádal o víc, než kolik ta jedna nová úroveň skutečně dává.

## D104 — Odebrání úrovně: spodní hranice je úroveň, na které postava vznikla; maže se jen to, co nese odebíranou úroveň

Slice 8e. `Character.createdAtLevel` (schéma 34), `src/levelUp/levelRemoval.ts`,
`RemoveLevelButton`.

**Nové pole `createdAtLevel`** — úroveň, na které wizard postavu vytvořil.
Nastaví ho jen tvorba, úprava ani level up ho nemění. Je to spodní hranice
odebírání: volby z tvorby úroveň nenesou (D97), takže postava vytvořená rovnou
na úrovni 5 by po odebrání úrovně nic neztratila a zůstala by postavou úrovně 4
s volbami úrovně 5. Migrace 33→34 nepřidává nic — u starší postavy úroveň vzniku
známá není (mohla mezitím postoupit) a chybějící hodnota je platný stav
„neznámo" (jako D97). Odebrání je pak odmítnuto s důvodem.

**Ovládací prvek odebere přesně jednu úroveň.** Nedostupný (důvod přímo na
prvku, D43) na úrovni 1, na úrovni vzniku, bez známé úrovně vzniku a u
multiclassu (krok 10 — nic neříká, které třídě úroveň vzít).

**Co se maže při odebrání úrovně N:** každá uložená volba s `level === N`
(masteries, expertise, volby optional features, feat/ASI) nebo
`grantedAtLevel === N` (class feature choices, picky subclass spell choices),
záznam `hitPointLevels` pro N a úroveň třídy o jedna. **Volba bez úrovně se nikdy
nesahá** — je z tvorby, tedy na hranici nebo pod ní. Záznam optional features /
subclass spell choices, kterému nezbyde žádná volba, zmizí celý (tvorba prázdné
záznamy neukládá, takže level up + odebrání vrátí postavu bajtově stejnou).

**Podtřída a fighting style se odvozují z dat, neukládá se jim úroveň.**
Podtřída se maže, když ji třída volí právě na N (`subclassLevelFor`), fighting
style, když ho třída dává na N (`grantsFightingStyleAt`, stejná funkce jako v
`levelGainsFor`). Když úroveň podtřídy z dat vyčíst nejde, odebrání se odmítne.

**Kouzla zůstávají.** Známá a připravená kouzla úroveň nenesou záměrně — appka
dovoluje kouzla kdykoli vyměnit, takže nic neříká, která patřila k odebírané
úrovni. Postava tak může znát kouzlo, které už nesešle, nebo víc kouzel, než
nová úroveň dovoluje. To je známá mez, ne chyba: smazaný pick by se opětovným
level upem nevrátil. Označení na sheetu je další slice. Sloty se ukládat
nemusí, počítají se z třídy a úrovně. Totéž platí pro Wild Shape formy (bez
úrovně podle D22).

**Potvrzení je prvek uvnitř appky, ne `confirm()`.** Skript, který appku ovládá,
zavře prohlížečový dialog jako „ne" (QUESTIONS.md), takže akce za ním by nešla
nikdy vyzkoušet. Zrušení nic nezapisuje; potvrzení zapíše jednou přes
`CharacterStore.update` (D100).

## D105 — Úprava postavy úroveň vůbec nemění

Slice 8e3. Ruší tu část D100, která při úpravě dovolovala úroveň zvýšit.

**Zvyšování úrovně v úpravě byla díra.** Volby sebrané při úpravě nenesou
žádnou úroveň (D97/D100 — jen level up ji zapisuje), takže postava zvýšená
úpravou ze 4 na 6 měla neoznačené volby nad svou spodní hranicí (`createdAtLevel`,
D104) a odebrání úrovně 6 by je nechalo stát — přesně to, čemu D104 měla
zabránit.

**Oprava nic nestojí, protože level up už existuje.** Zvednutí úrovně má svůj
vlastní ovládací prvek (tlačítko Level up), který na každou sebranou volbu
úroveň zapisuje (D102). Postava založená na špatné úrovni se opraví tlačítkem
Level up, což je pro appku míň rozhodování a pro data správnější výsledek, než
jaký by dala úprava. Úprava se tím vrací k tomu, k čemu je: opravě jména,
dovednosti, špatně zvolené volby.

**Nabídka úrovní v `ClassPicker` má při úpravě jedinou hodnotu.** Prop
`minLevel` (spodní hranice, D100) je nahrazen propem `fixedLevel`: když je
zadaný, `<select>` je disabled a nabízí jen tu jednu úroveň, takže uživatel
jinou nikdy nezvolí. `saveCharacter` navíc odmítne zápis, kde se úroveň při
úpravě (bez `levelUpTo`) liší od uložené — kdyby frontend přece jen poslal
jinou. Snížení úrovně zůstává odmítnuté (D100) a odebrání úrovně má dál svůj
vlastní krok (D104); tahle změna se týká jen zvyšování.

## D106 — Přebytek nad úroveň (kouzla, Wild Shape) se hlásí, ne maže

Slice 8e2. `src/sheet/CharacterSheet.tsx`, `src/sheet/SpellList.tsx`,
`src/spells/spellLevelFilter.ts` (`highestSlotLevel` exportovaná).

**Kouzla ani Wild Shape formy nenesou úroveň záměrně** (D104) — appka dovoluje
kouzla i formy měnit kdykoli, takže po odebrání úrovně appka neví, která volba
patřila k té úrovni. Smazaná volba by se navíc opětovným level upem nevrátila.
Řešení je proto zobrazit přebytek, nikdy nic smazat.

**Jednotlivě se označuje jen to, na co appka umí ukázat.** Kouzlo ze
`spellChoices` (hráčova volba — jediná věc, co appka volně mění) nad
nejvyšší sesílatelnou úrovní (`highestSlotLevel`, teď exportovaná ze
`spellLevelFilter.ts` — jedno místo, ne druhý výpočet) dostane na sheetu v
záložce Kouzla text "(unavailable at this level)" u svého jména; zůstává v
seznamu i v úložišti. Kouzlo z podtřídy/featu/optional feature/rasy se nikdy
neoznačuje — to jsou pevné granty, vždy platné.

**Zbytek se hlásí jako počet, ne jako konkrétní položka** — appka neví, KTERÉ
kouzlo nebo forma je navíc: "Cantrips: N known, M allowed", "Spells
known/prepared: N, M allowed" (z `computeSpellCounts`, beze změny), a
"<Class> Wild Shape forms: N known, M allowed" (z `wildShapeLimits`, beze
změny) — každý jen když N > M, jinak nic.

**Multiclass (víc než jedna třída) hlásí "nejde zjistit", ne ticho ani číslo
z jedné třídy.** Stejná mez, kterou `spellSlots.ts`/`spellCounts.ts`/
`spellLevelFilter.ts` už pojmenovávají (D11 — kombinování napříč třídami je
krok 10): `combineSpellEntries` navíc ztrácí, KTERÁ třída si které kouzlo
vybrala, takže „nejvyšší sesílatelná úroveň" pro sloučený seznam nejde určit
ani principiálně, dokud krok 10 tabulky nespojí. Ukazuje se jedna věta místo
obou notic výše — nikdy číslo spočtené jen z jedné z tříd. Wild Shape touhle
mezí netrpí (jeho limit čte jen tu jednu Druid třídu), takže zůstává určený i
u multiclassu; neurčený je jen tehdy, když postava tu třídu z
`wildShapeForms` záznamu už vůbec nemá (D43).

**Postava v mezích neukazuje nic.** Žádná ze tří notic se nerenderuje, dokud
není co hlásit — přebytek nikdy neukazuje nulu ani prázdný řádek.

## D107 — Current HP se automaticky vyplní: na plno při tvorbě, o rozdíl při level upu

Implementováno. `src/calculation/maxHitPoints.ts` (`currentHpAfterMaxHpChange`,
`maxHitPointsDelta`), `src/hitPoints/hpDefault.ts`, `src/creation/wizardState.ts`
(`saveCharacter`'s `computedCurrentHp`), `src/creation/CharacterWizard.tsx`,
`src/CharacterManager.tsx` (odebrání úrovně).

Při TVORBĚ postavy se `currentHp` nastaví rovnou na vypočtené `maxHp` —
postava začíná nezraněná. Při LEVEL UPU se `currentHp` zvýší o stejné číslo,
o kolik vzrostlo `maxHp` — ne na plno. Odpovídá pravidlu 2024: úroveň zvedne
current HP o stejnou částku jako max HP, není to léčení jako long rest.

Manuální přepsání (D9) zůstává možné kdykoliv v obou případech — tohle jen
mění výchozí hodnotu, kterou pole dostane, než do něj hráč sáhne.

**`maxHp` se počítá stejnou cestou jako na sheetu** (`computeMaxHitPoints` nad
classes.json/feats.json/species.json daty), ale `CharacterStore`/`saveCharacter`
k datům přístup nemají (D38) — volající (`CharacterWizard.tsx`) hodnotu spočítá
předem a předá ji přes nový parametr `computedCurrentHp`, stejně jako už dělá
u `backgroundSkillProficiencies`/`startingEquipment`. Necháno `undefined`
(výchozí, žádná změna chování) při obyčejné úpravě (D105) i když `maxHp` ještě
není spočtené.

**Odebrání úrovně (D104) — vlastní rozšíření tohoto úkolu, D107 to výslovně
nepokrývalo.** Ze symetrie: `currentHp` se sníží o stejné číslo, o kolik
kleslo `maxHp`, opět jen když už bylo nastavené. Bez toho by po odebrání
úrovně mohlo zůstat nad novým, nižším maximem. Řešeno v
`CharacterManager.tsx`'s `onRemoveLevel` (ne v `levelRemovalPlan` samotném,
aby zůstal čistý a testovatelný bez načítání dat).

## D108 — Level up volby z dřívějších úrovní jen ukazuje, nikdy je znovu neotevře

Oprava 8d3 (D102). `src/levelUp/heldPicks.ts`, `CharacterWizard.tsx`, pickery
masteries / manévrů / expertise / class feature choices.

**Chyba.** D102 v kroku `class` nahradila při level upu jen jméno a
`ClassPicker`; všechny ostatní pickery kroku se vykreslovaly jako při tvorbě.
Fighter Battle Master 3 → 4 (krok `class` se ukáže kvůli další weapon mastery)
tak mohl přepnout podtřídu, fighting style, class skills i odškrtnout starší
mastery a manévry — a uložení to přijalo.

**Volba s jednou hodnotou, kterou postava už má, se při level upu nevykreslí.**
Podtřída, fighting style a class skills: picker je jen tehdy, když postava tu
volbu ještě nemá (podtřída na úrovni volby, starší postava bez fighting stylu).
Chybějící volba, na kterou má postava nárok, se tím doplnit dá; hotová se
přepsat nedá.

**Seznamové volby ukazují starší picky zaškrtnuté a zamčené**, nové sloty
zůstávají otevřené: weapon masteries, manévry podtřídy (optionalfeatureProgression),
expertise, a u class feature choices (Divine Order apod.) celá skupina, která
už má vybranou verzi. `SearchableOptionList` dostal `locked` — jedinou výjimku
z pravidla D71, že vybraná položka nikdy není disabled.

**Co drží, se čte z uložené postavy, ne z `levelGainsFor`.** Tak to platí i pro
krok se stavem `unknown` (D102), kde appka neví, co úroveň přidává.

**`saveCharacter` s `levelUpTo` odmítne zápis, který drženou volbu změní nebo
vypustí** (`overwrittenHeldPicks`) — pojistka pro případ, že by UI přece jen
poslalo jinou hodnotu, stejně jako D105.

**Wild Shape formy, kouzla a class optional features (invocations, metamagic)
se nezamykají.** Formy a kouzla jde podle D104/D106 měnit kdykoli; class optional
features a feat/ASI nejsou v kroku `class` a touhle opravou se neřešily.

## D109 — D108 platí i pro feat/ASI a class optional features (D64 krok)

Rozšíření D108. `src/levelUp/heldPicks.ts`, `FeatAsiPicker.tsx`,
`ClassOptionalFeaturePicker.tsx`.

**Chyba.** D108 zamklo podtřídu, fighting style, class skills, masteries,
manévry, expertise a class feature choices — všechno v kroku `class`. Feat/ASI
(krok `featAsi`) a class-level optionalfeatureProgression (krok
`classOptionalFeatures`, D64) žijí mimo krok `class` a D108 je vědomě
nechalo otevřené (viz jeho poslední odstavec). Level up tak mohl přepsat
feat vzatý na dřívější úrovni nebo odebrat dřívější Metamagic/invocation.

**Stejný vzor jako D108, aplikovaný na tyhle dva kroky.** `HeldPicks` nese
navíc `featAsiChoices` (celé uložené `FeatAsiChoice[]`, srovnávané podle
`level`) a `classOptionalFeatureChoices` (uložené `optionalFeatureChoices`
bez podtřídiny vlastní progrese, srovnávané podle `featureType`). Shoda se
u feat/ASI kontroluje na `kind` + `name`/`source` (feat) nebo `increases`
(ASI) — vnořené `chosenAbility`, `magicInitiate` a `filterChoiceSpells` se
nekontrolují, stejně jako se u subclass optional features nekontrolují
vnořené `spellChoices`.

**`FeatAsiPicker` dostal `lockedLevels`**: fieldset dřívějšího grantu je
`disabled` (nativní chování vypne i vnořené radio/select prvky) a legenda
říká „chosen at an earlier level". **`ClassOptionalFeaturePicker` dostal
`lockedChoices`**: každá skupina (`featureType`) počítá vlastní zamčená
jména a `SearchableOptionList` je vykreslí stejně jako u subclass optional
features (D108) — `locked`, ne `disabled`, aby zůstala vidět jako vybraná.

**`overwrittenHeldPicks` odmítá stejně jako u D108** — změnu i zahození
dřívějšího feat/ASI pick nebo class-option pick.

**Wild Shape formy a kouzla se pořád nezamykají** — D104/D106 beze změny.

## D110 — Dočasné životy jsou druhá hromádka; poškození a léčení je panel v hlavičce; current HP nikdy neklesne pod 0

Slice 9a1, první stavební slice kroku 9 a **pilot pro ukládání play state**.
`src/storage/character.ts` (`temporaryHitPoints`, schéma 35),
`src/hitPoints/damageHealing.ts`, `src/sheet/SheetHeader.tsx`,
`CharacterStore.setHitPoints`.

**Úložiště.** `Character.temporaryHitPoints?: number` — nepovinné pole, jehož
NEPŘÍTOMNOST znamená „žádné". Schéma 34→35, migrace jen tag: nepřítomnost je
správná hodnota pro každou existující postavu, protože dočasné životy vznikají
až ve hře. 0 se ukládá jako nepřítomnost pole (na rozdíl od `currentHp`, kde 0
je platný stav — postava v bezvědomí); „žádné dočasné životy" má jen jeden
význam. Tenhle tvar (nepovinné pole, absence = nic nespotřebováno, migrace jen
tag) je vzor, který kopírují další slice kroku 9 — sloty, hit dice, death saves,
pool uses.

**Dočasné životy jsou DRUHÁ hromádka, nikdy se nepřičítají k current.**
Hlavička je ukazuje jako samostatnou položku — „30 / 39 + 8 temporary", nikdy
„38 / 47". Poškození jde nejdřív z nich a teprve zbytek z current. Léčení je
neobnovuje (nejsou to utržená zranění). Nový grant se NESČÍTÁ — vyhrává vyšší
hodnota, nižší grant nechá stávající hromádku být.

**Panel poškození/léčení v hlavičce.** Jedno pole „Amount" a tři tlačítka
(Damage / Heal / Gain temporary HP); každé zapíše obě hromádky JEDNÍM zápisem,
takže sheet nikdy neukáže půlku zásahu. Cíl clampu léčení je
`computeMaxHitPoints`, ne uložené číslo — `maxHpOverride` existuje a uložené
maximum neexistuje vůbec. Léčení nikdy nesnižuje current, které už sedí NAD
maximem (to nechá po sobě snížené maximum).

**D43 na obou vstupech panelu.** Bez nastaveného `currentHp` jsou všechna tři
tlačítka nedostupná a panel řekne proč — „not set" se nesmí tiše číst jako 0.
Když `computeMaxHitPoints` vrátí `unknown`, je nedostupné jen Heal a nese
důvod; Damage zůstává, protože maximum k němu není potřeba.

**Přímé zadání zůstává (D9).** Pole Current HP i nové Temporary HP se dál dají
vyplnit ručně vedle panelu — tak hráč opraví chybu nebo zapíše postavu, která
je už zraněná. Panel je pohodlí, ne jediná cesta.

**Current HP nikdy nejde pod 0.** Záporné životy podle pravidel 2024 nic
neznamenají. Clamp je na každé cestě zápisu: `buildCharacter` a `setHitPoints`
v `CharacterStore` (takže úložiště zápornou hodnotu nepobere bez ohledu na
volajícího), `HitPointField` a `currentHpAfterMaxHpChange` (D107) — ta mohla
při odebrání úrovně těžce zraněnou postavu poslat do minusu. Tím se zavírá
otevřená otázka z kroku 8. Clamp SHORA se pořád nedělá: maximum se neukládá a
čerstvě snížené maximum legitimně nechá current výš.

**`setHitPoints` bere objekt, ne poziční argumenty** — `setHitPoints(id, {
currentHp, maxHpOverride, temporaryHitPoints })`. Stejný důvod jako u 8c0:
poškození i léčení hýbou dvěma poli v jednom zápisu a zapomenutá pozice by
tiše vymazala hromádku. Vzor „jeden setter na starost" zůstává — hit pointy
jsou jedna starost.

## D111 — Death saves jsou nepovinné pole vázané na `currentHp === 0`; hod appky a ruční klik vedle sebe; stabilizace a smrt zastaví hody, ale panel nezmizí

Slice 9a2, druhá stavební slice kroku 9. Kopíruje tvar z D110.
`src/storage/character.ts` (`deathSaves`, schéma 36),
`src/hitPoints/deathSaves.ts`, `src/sheet/SheetHeader.tsx`,
`CharacterStore.setHitPoints` / `buildCharacter`.

**Úložiště.** `Character.deathSaves?: { successes: number; failures: number }`
— jedno nepovinné pole se dvěma počty 0–3. NEPŘÍTOMNOST znamená „žádný death
save neběží"; nula-nula se ukládá jako ta nepřítomnost, stejně jako dočasná 0
v D110. Které konkrétní políčko je zaškrtnuté nenese žádný význam, takže se
ukládají jen počty, ne pole boolů. Schéma 35→36, migrace jen tag: death save
běží jen ve hře a nic před touhle verzí ho nemohlo zaznamenat.

**Death saves existují VÝHRADNĚ při `currentHp === 0`.** Není to jen podmínka
zobrazení — je to invariant úložiště. `deathSavesAfterHitPointChange(currentHp,
deathSaves)` je jediná implementace toho pravidla a volá ji jak `buildCharacter`
a `setHitPoints` (takže žádný zapisovatel — léčení, přímé zadání, level up,
odebrání úrovně — nemůže nechat nemožnou dvojici), tak hlavička (aby hodnota,
kterou předává, už četla pravdivě). Jakmile je current nad 0, postup je pryč;
žádný „zbytek", ke kterému by se šlo vrátit. „Nenastaveno" není 0 (D43) —
postava bez `currentHp` neumírá a panel nemá.

**Dvě cesty vedle sebe, bez přepínače.** Tlačítko „Roll death save" hodí
appka vlastní d20 — hod bez jakéhokoli bonusu, takže není co sdílet s obecným
hodítkem kostek, které staví pozdější krok; hozené číslo se hráči VŽDY ukáže,
protože kostku neviděl. Tlačítka „Success" / „Failure" jsou pro hráče, který
hodil fyzickou kostkou: přičtou jedno políčko a nic neinterpretují — hráč už
ví, co padlo. Obě cesty jsou dostupné pořád.

**Přirozená 20 a přirozená 1 platí jen pro hod appky.** Nat 20 = postava má
hned 1 current HP, postup se maže a panel zmizí — je to léčení jako každé
jiné (zavírá se tím i přes obecné pravidlo výš). Nat 1 = DVA neúspěchy naráz,
zastropované na 3 (nat 1 při dvou neúspěších dá tři, ne čtyři). 10–19 úspěch,
2–9 neúspěch.

**Tři úspěchy = stabilizováno, tři neúspěchy = smrt; obojí zastaví všechna tři
tlačítka.** Stabilizovaná postava zůstává na 0 a v bezvědomí; „za 1k4 hodin"
appka neumí, protože nesleduje čas, takže ji zpátky dostane jen léčení —
což je už pokryté obecným pravidlem. **Panel po smrti NEZMIZÍ a nevynuluje
se**: prázdný nebo zmizelý panel by se četl jako chyba appky, ne jako smrt
postavy. Zmizí až se změnou `currentHp` (typicky přímé zadání, kterým hráč
opravuje omyl).

**`HitPointFields` nese čtvrté pole.** `setHitPoints` zapisuje death saves
spolu s hit pointy jedním zápisem — jsou na `currentHp` vázané a dva zápisy by
mezi sebou nechaly nemožný mezistav.

## D112 — Deployment data: public repo, revisit only if usage grows

Data (5etools content) deploys with the app as a public repository — option
1 from the now-closed QUESTIONS.md question "Where data lives at
deployment". No change from today's default.

Rationale: the app is for the author and a handful of friends, not a paying
product or public release. The licensing risk of an unpaid, small hobby
deployment is low enough not to justify a private repo or per-user uploads
now. Revisit if usage grows beyond a private circle or the project is
monetised.

## D115 — Hod na zásah stojí munici bez ohledu na to, jestli zasáhne

Slice 9d4. `CharacterSheet.tsx` `weaponAttackRow`, to-hit `RollButton` → `onSpend`.

Appka neadjudikuje zásah/minutí (SPEC.md) — hod na zásah proto odečte munici
hned při kliknutí na Roll, ne až po vyhodnocení výsledku. Odpovídá tomu, jak
hráč skutečně střílí: šíp je vystřelený, ať trefí nebo ne. Poškození munici
neodečítá — odečet už proběhl u to-hit hodu ve stejném útoku.

## D116 — Volná textová pole na sheetu se zapisují odloženě (500 ms nečinnosti, nebo blur), ne při každém stisku

Slice 9d2, oprava zpoždění psaní. `CharacterSheet.tsx` `TextSection`.

Zobrazená hodnota `<textarea>` je jen lokální draft. `onEdit` (→ `store.setText` →
`refresh()`) se volá až po 500 ms bez psaní, okamžitě při blur a při unmountu
(zavření sheetu / přepnutí postavy nevyvolá blur). Čekající zápis, který blur
předběhne, se zruší, takže se stejný text nezapíše dvakrát; blur bez změny nezapíše
nic. Dřívější zápis při každém stisku znovu naparsoval všechny uložené postavy,
dal `character` novou identitu a tím přerenderoval celý sheet po každém znaku.

Cena: při pádu karty v okně 500 ms po posledním stisku se poslední úsek textu ztratí;
blur a unmount to pokrývají v běžném použití.

**Širší problém zůstává a je vědomě odložený:** v celé kódové bázi není žádná
memoizace (`useMemo`/`useCallback`/`React.memo`), 13 `useEffect`ů je klíčovaných na
identitu celého `character` a všech šest panelů záložek je stále připojených. Každý
jiný zápis (inventář, HP, spotřeba zdrojů) tak dál platí plný přerender. Tady se řeší
jen příznak u tří textových polí; oprava příčin je samostatná práce. Z vyšetřování:
`refresh()` po každé mutaci vrací `store.list()`, tedy nově naparsované objekty, takže
`character` mění identitu při každém zápisu; efekty přepočítávají extraktory, které
se necachují (cachují se jen fetche, D39); `ResolvedEntries` volá `buildExpansions` při
každém renderu a `resolveRef` → `findById` je lineární průchod polem featur na každý
výskyt odkazu; `Markup` znovu parsuje každý řetězec. Pořadí příspěvků je odhad ze čtení
kódu, neměřený.

## D117 — Záchranné hody proti smrti se hází stejným kostkovým mechanismem jako ostatní hody a zapisují se do historie hodů

Slice 9a2 + 9c3b. Ruší část D111, která dala death save vlastní lokální d20
(`rollDeathSaveDie`) mimo sdílený roller.

`DeathSavePanel` teď hází `rollKeepOne(20, 0, 'normal')` z `src/dice/roll.ts` — tutéž
funkci, kterou používá `RollButton` — bez modifikátoru a bez výhody/nevýhody, protože
death save ani jedno nemá. Každý hod (i ruční tlačítka Natural 20 / Natural 1) se hlásí
sheetu přes `onRoll` a objeví se v historii hodů jako jeden záznam
`Death save: Rolled N — …`. Tlačítka Success / Failure zůstávají mimo historii: nejsou
hod, jen zatržení políčka.

Text záznamu je `describeDeathSaveRoll` ("Rolled 1 — two failures."), ne obvyklý rozpis
`N + 0 = N`. Death save nemá modifikátor, takže by rozpis nic nepřidal, a u přirozené 1
je podstatné, že se počítá za dvě neúspěchy — to se vejde do jednoho záznamu a nemusí
se to štěpit na dva.

Hozené číslo se zobrazuje v hlavičce (`.sheet__death-save-roll`, `role="status"`), ne
uvnitř panelu: přirozená 20 panel odpojí (postava je na 1 HP), a s ním by zmizelo i to,
co padlo — hráč by neviděl vůbec nic. Hláška zůstává až do dalšího death save hodu nebo
do zavření sheetu; je to poslední věc, která se s HP stala, a mizet sama nemá proč.

Pravidla samotná se nemění: prahy, přirozená 20 / 1 i stabilizace zůstávají v
`deathSaves.ts` beze změny.

## D118 — Volná textová pole se zapisují i při zavření karty (`beforeunload`, `pagehide`)

Doplňuje D116, jehož poslední odstavec uváděl ztrátu textu při pádu nebo zavření karty
v okně 500 ms po posledním stisku jako přijatou cenu. `TextSection` nově registruje
tentýž `flush()` na `beforeunload` a `pagehide` okna. `flush()` je idempotentní (zruší
čekající timer, bez čekajícího zápisu nedělá nic), takže se nic nezapíše dvakrát.
`pagehide` pokrývá případy, kdy `beforeunload` neproběhne (mobilní prohlížeče, bfcache).
Zbytek D116 — 500 ms prodleva, blur, unmount — beze změny.

## D119 — Implicitní jedno použití: zmínka o vlastnosti/modifikátoru ho neblokuje; Aberrant Dragonmark a Natural Recovery zůstávají bez trackeru

Step 9. Mění pravidlo `isImplicitSingleUse` z commitů 0e657a2 a 15eee36: feature, jejíž
text říká jen "can't … again until you finish a Short/Long Rest" a neuvádí počet, má
jedno použití (max 1).

**Vypuštěna výjimka `NAMES_A_STAT`.** Přeskakovala každou feature, která kdekoli v textu
jmenuje vlastnost, "modifier" nebo "Proficiency", z obavy, že jde o počet spočítaný ze
statu. Prošlo se všech 18 takto přeskočených features: v 17 je zmínka záchranný DC, bonus
k útoku nebo vzorec zranění, nikdy počet použití. Těch 17 (Avenging Angel, Beguiling
Defenses, Beguiling Magic, Bulwark of Force, Clairvoyant Combatant, Greater Mark of
Hospitality, Hand of Ultimate Mercy, Holy Nimbus, Hurl Through Hell, Intimidating
Presence, Living Legend, Mage Slayer, Rend Mind, Searing Vengeance, Spell Thief,
Unbreakable Majesty, Warping Implosion) tedy dostává Uses tracker s max 1. Počet
použití vyjádřený statem by pořád chytil `STATES_A_COUNT` ("number of times", "uses").
Tři z nich (Clairvoyant Combatant, Mage Slayer, Unbreakable Majesty) se nabíjejí i na
Short Rest ("Short Rest or Long Rest"); `singleUseRechargesOnShortRest` je vrací beze
změny.

**Osmnáctá feature, Aberrant Dragonmark, a Natural Recovery jsou jiný problém.** Každá
nese v jednom záznamu DVA nezávislé limity (Aberrant Dragonmark: schopnost jen na Long
Rest a zvlášť použití kouzla na Short nebo Long Rest; Natural Recovery: bezplatné
seslání kouzla Kruhu na Long Rest a zvlášť obnova slotů). Jeden max-1 tracker by je
tiše slil. Obě jsou v `TWO_INDEPENDENT_LIMITS` a zůstávají "not in the data" (D43), dokud
nepůjde modelovat víc zdrojů na jednu feature. Natural Recovery tím z trackeru vypadává:
patřila mezi původních 24 a před tímto rozhodnutím ukazovala jeden tracker s max 1.

Nemodeluje se nic nového; víc limitů na feature je samostatný úkol. Celkem je teď
40 implicitních jednoduchých použití (24 − Natural Recovery + 17), hlídaných testem
proti reálným datům v `resources.test.ts`.

## D120 — Action Surge a Indomitable mají ručně psanou tabulku úrovní: vědomá výjimka proti D21/D43; `STATES_A_COUNT` zúžen; Magic Item Tinker bez trackeru

Step 9. Navazuje na D119.

**Ručně psaná tabulka dvou features.** Action Surge a Indomitable (Fighter) mají skutečný,
úrovní odstupňovaný počet použití, který data nesou jen v próze — žádný sloupec v
`classTableGroups`, žádné pole. Action Surge: 1 na úrovních 2–16, 2 od 17 ("use it twice
before a rest"). Indomitable: 1 na 9–12, 2 na 13–16, 3 od 17 ("twice … starting at level
13 and three times … starting at level 17"). Každý záznam obou features nese celý text,
takže stačí úroveň třídy Fighter z `character.classes`. `LEVEL_SCALED_USES` v
`calculation/resources.ts` je tabulka klíčovaná jménem (className + zlomy úrovní),
opsaná z textu features. Je to vědomá výjimka proti D21 a D43 („nečíst číslo z volné
prózy") ve stejném duchu jako D93: číslo v datech existuje, je vázané na úroveň a
potřebují ho jen 2 features. Záměrně to NENÍ obecný parser počtů z prózy — další
feature se přidává jen novým rozhodnutím. Action Surge se obnovuje i na Short Rest
("Short Rest or Long Rest"), celý pool; Indomitable jen na Long Rest.

**`STATES_A_COUNT` zúžen na počet vlastních použití.** Nechytá už násobitel ("twice your
Artificer level", "three times your Paladin level", "twice your Speed") ani "uses"
jiného poolu ("uses of Rage", "uses of Wild Shape"). Superior Atlas, Undying Sentinel,
Psi-Powered Leap, Persistent Rage, Wild Resurgence a Archdruid tak dostávají max 1;
Psi-Powered Leap se obnovuje i na Short Rest. U Wild Resurgence a Archdruid se sleduje
jen ta část textu, která má limit na odpočinek, pod jménem feature.

**Magic Item Tinker** (Artificer) má stejný tvar jako Aberrant Dragonmark a Natural
Recovery: Drain Magic Item a Transmute Magic Item jsou každý zvlášť jednou za Long Rest,
Charge Magic Item bez limitu. Přidán do `TWO_INDEPENDENT_LIMITS`, tracker nemá.

Celkem 48 známých maxim bez tabulky: 46 jednoduchých použití (40 z D119 + 6) a 2 z
ručně psané tabulky. 9 z nich se obnovuje na Short Rest.

## D121 — Nejdřív rework sheetu, wizard až po něm

Zdroj: plán reworku sheetu, 21.-22. 9. 2026. Wizard sdílí stejný vizuální základ, proto jde druhý.

## D122 — Cílem je laptop/monitor (1366–1920 px); mobil mimo rozsah

Zdroj: plán reworku sheetu, 21.-22. 9. 2026.

## D123 — Záložky Actions, Spells, Inventory, Features & Traits, Notes, Extras; dnešní záložka statistik se rozpouští do pevného levého sloupce

Zdroj: plán reworku sheetu, 21.-22. 9. 2026. Levý sloupec nese záchranné hody, smysly, proficience a dovednosti.

## D124 — Položky v Actions jsou sbalené řádky, rozbalí se kliknutím

Zdroj: plán reworku sheetu, 21.-22. 9. 2026.

## D125 — Výběr kouzel se stěhuje do draweru „Manage Spells" na sheetu; wizard ho použije znovu

Zdroj: plán reworku sheetu, 21.-22. 9. 2026. Povinně filtr úrovně kouzla (víc úrovní naráz) a zvýraznění už vybraných kouzel.

## D126 — Žádný společný inventář družiny, žádná váha/zatížení; kontejnery mimo rozsah

Zdroj: plán reworku sheetu, 21.-22. 9. 2026.

## D127 — Políčka použití: jeden záznam, zobrazený v Actions i ve Features & Traits

Zdroj: plán reworku sheetu, 21.-22. 9. 2026.

## D128 — Manage Feats jen pro extra featy (dar od DM); featy z úrovní jsou zamčené

Zdroj: plán reworku sheetu, 21.-22. 9. 2026.

## D129 — Featy s volbou dovedností (Skilled apod.) jsou povinná samostatná oprava

Zdroj: plán reworku sheetu, 21.-22. 9. 2026.

## D130 — Záložka Extras: familiár a Wild Shape formy, statblock v draweru, HP familiára se sledují

Zdroj: plán reworku sheetu, 21.-22. 9. 2026.

## D131 — Heroic Inspiration, Defenses a Conditions na sheetu; Conditions jsou štítek plus text pravidel, bez automatických efektů

Zdroj: plán reworku sheetu, 21.-22. 9. 2026.

## D132 — Bonusy od DM/homebrew přes rozšířený custom item (pasivy, dovednosti, smysly), nikdy přes override pole

Zdroj: plán reworku sheetu, 21.-22. 9. 2026.

## D133 — Detaily a úpravy se schovávají za ikonu ozubeného kola, ne do nových prvků na sheetu

Zdroj: plán reworku sheetu, 21.-22. 9. 2026.

## D134 — Jeden sdílený boční drawer ~460 px; sheet se kvůli němu nikdy nezužuje

Zdroj: plán reworku sheetu, 21.-22. 9. 2026. Vedle sheetu, když se vejde, jinak přes jeho pravou část; otevřený jen jeden; zavírá X a Esc.

## D135 — Téma „Tyrkys" (akcent #00f4f8 tmavé / #007c80 světlé), tmavé výchozí, přepínač

Zdroj: plán reworku sheetu, 21.-22. 9. 2026.

## D136 — Pozadí s žhavými jiskrami reagujícími na kurzor, oddělené od sheetu, vypínatelné, respektuje reduced motion

Zdroj: plán reworku sheetu, 21.-22. 9. 2026.

## D137 — Ověřovací postava pro rework a step 10: Mistari, Tiefling Warlock 6 / Sorcerer 3

Zdroj: plán reworku sheetu, 21.-22. 9. 2026.

## D138 — Inventář, attunement a custom item si nechávají dnešní ovládání, přesunuté do draweru

Zdroj: plán reworku sheetu, 21.-22. 9. 2026.

## D139 — CAST utratí jeden slot úrovně sekce, pod kterou řádek stojí; při 0 slotech je vypnutý

Zdroj: plán reworku sheetu, 21.-22. 9. 2026.

## D140 — Volby featů jsou editovatelné v Manage Feats, i u zamčených featů z úrovní

Zdroj: plán reworku sheetu, 21.-22. 9. 2026.

## D141 — Appka hlídá počty připravených/známých kouzel, ne to, kdy se smějí měnit

Zdroj: plán reworku sheetu, 21.-22. 9. 2026.

## D142 — Multiclass (step 10) přichází až po reworku sheetu a wizardu

Zdroj: plán reworku sheetu, 21.-22. 9. 2026.

## D143 — Tlačítko Level Up v hlavičce sheetu

Zdroj: plán reworku sheetu, 21.-22. 9. 2026.

## D144 — Fonty: Bricolage Grotesque (nadpisy), Source Sans 3 (text)

Zdroj: plán reworku sheetu, 21.-22. 9. 2026.

## D145 — Seznam postav a sheet jsou oddělené pohledy; wizard dostane vlastní plný pohled místo sheetu (ne drawer); `main` max-width 48rem padá

Zdroj: plán reworku sheetu, 21.-22. 9. 2026.

## D146 — Rozpady hodnot (D40/D41) se stěhují z inline `<details>` do draweru

Zdroj: plán reworku sheetu, 21.-22. 9. 2026. Otevírá je ikona ozubeného kola / popisek; klik na hodnotu dál hází. Nahrazuje část D41 o inline rozpadu (D41 se needituje).

## D147 — Hit dice malým řádkem pod HP; velikost v hlavičce u druhu; pasivní hodnoty a darkvision pod Senses; defenses ve stavovém řádku

Zdroj: plán reworku sheetu, 21.-22. 9. 2026.

## D148 — Popisky UI záložek anglicky

Zdroj: plán reworku sheetu, 21.-22. 9. 2026.

## D149 — Fonty self-hostované přes @fontsource; za běhu žádný požadavek na cizí origin

Zdroj: plán reworku sheetu, 21.-22. 9. 2026. Appka musí fungovat offline.

## D150 — Nastavení appky v samostatném úložišti (`familliar:settings`), ne v postavě

Zdroj: plán reworku sheetu, 21.-22. 9. 2026. Bez zvýšení verze schématu.

## D151 — Aktuální pohled appky žije v URL hash; Back prochází pohledy; žádná routovací knihovna

Zdroj: task R1b (rework sheetu, D145), 22. 9. 2026. Seznam, sheet a wizard (`#/`, `#/new`, `#/character/<id>`, `#/character/<id>/edit`, `#/character/<id>/level-up`, `#/markup-demo`) jsou jeden `parse`/`format` pár v `src/navigation/route.ts` plus jeden `useRoute` hook na úrovni `App`, který poslouchá `hashchange`; pohledy dostávají route/navigate jako props, nevolají hook samy. F5 zůstává na stejném pohledu. Otevření postavy, New, Edit, Level up a horní záložky PUSHují novou položku historie; dokončení nebo zrušení wizardu ji REPLACE, takže Back wizard znovu neotevře. Neznámý hash nebo neexistující id postavy REPLACE na seznam — týž efekt řeší i smazání postavy, jejíž sheet byl otevřený. Level-up route nese jen id, ne spočtený `LevelGains` (ten se ztrácí při F5) — `src/levelUp/LevelUpWizardGate.tsx` ho dopočítá znovu z postavy stejně jako `LevelUpButton`, protože `levelUpTarget`+`loadLevelGainsFor` jsou čisté/deterministické (D101).

## D152 — Auto-scroll na wizard (část opravy 4e67cad) je zrušený — wizard má vlastní pohled

Zdroj: task R1b, 22. 9. 2026. D145 oddělil sheet a wizard na samostatné pohledy (D151 je zapojil do hash routingu); wizard už nesdílí stránku se sheetem, takže `wizardRef`/`scrollToWizard`/`ResizeObserver` z opravy 4e67cad (scroll na wizard po Level up / Edit character) i jejich test v `CharacterManager.test.tsx` odpadají jako mrtvý kód. Zbytek 4e67cad (proč k scrollování vůbec docházelo) zůstává platný jako historický záznam — tento zápis ruší jen samotný scroll efekt, ne důvod, proč vznikl.

## D153 — Sheet je layout na jeden viewport; scrolluje jen levý sloupec a pravý panel

Zdroj: task R2 (rework sheetu), 22. 9. 2026. Pohled sheetu má výšku viewportu (100dvh): hlavička, pás čísel a stavový řádek mají přirozenou výšku, zbytek vyplní řádek těla. Stránka sama nescrolluje; vlastní vertikální scroll mají jen levý sloupec (pevná šířka ~580px) a pravý panel se záložkami (tab bar zůstává stát, scrollují panely pod ním). Na nízké obrazovce levý sloupec scrolluje uvnitř, pás čísel nad ním se kvůli němu nezmenšuje.

## D154 — Stats tab se rozpouští do levého sloupce; size a hit dice mají nové domovy; Proficiencies vynechány

Zdroj: task R3 (rework sheetu), 22. 9. 2026.

Záložka "Vlastnosti a hody" (dnešní `stats` v `SHEET_TABS`) přestává
existovat. Zůstává pět záložek (Kouzla, Inventář, Schopnosti a rysy,
Akce, Vzhled a poznámky), pořadí a české popisky beze změny — D123
(pořadí Actions-první) a D148 (anglické popisky) na zbylých pěti
záložkách tímto úkolem NEaplikovány, jsou mimo jeho rozsah.

Levý sloupec (`.sheet__left-column`, prázdný od D153/R2) dostal obsah,
dvě sub-sloupce: `.sheet__left-a` (Saving throws — dvě sub-sub-sloupce
po třech, STR/DEX/CON | INT/WIS/CHA — Passive values, Darkvision,
Senses) a `.sheet__left-b` (~252px, Skills, všech 18). Žádný výpočet se
nemění, jen kontejner a pozice; každá hodnota si drží svůj inline
rozklad (D40/D41) přesně jako dřív — D146 (rozklady do draweru) na tenhle
task nedopadá, přijde s R4.

**Proficiencies (Armor / Weapons / Tools / Languages) vynechány.** D123
je počítala jako součást levého sloupce, ale sheet je nikdy nikde
nezobrazoval — `character.masteries` a `character.languages` se ukládají
a nikde nečtou, a pro zbrojní/zbraňové kategorie neexistuje žádný
výpočet. Uživatel při task R3 potvrdil vynechat a založit jako otevřenou
otázku (QUESTIONS.md), ne stavět novou kalkulační vrstvu uvnitř téhle
layoutové úlohy.

**Ability scores přestávají mít vlastní seznam.** R2 zavedla
`AbilityModifierCards` v pásu čísel jako DOČASNOU duplikaci vedle
textového seznamu ve stats tabu (`.sheet__abilities`, s roll tlačítky a
rozkladem). R3 seznam maže beze zbytku — karty v pásu jsou od teď JEDINÉ
místo, kde se vlastnosti zobrazují. Karty samy roll tlačítko ani rozklad
nemají a tenhle task jim ho nepřidává: bylo by to nová funkcionalita nad
rámec "dissolve stats tab", ne přesun existující. Hráč tak ztrácí
možnost hodit si ability check a rozkliknout rozklad vlastnosti přímo na
sheetu — zaznamenáno jako vědomý úbytek funkce, ne přehlédnutí.

**Size** se přesouvá do identity řádku v hlavičce, vedle jména druhu —
`"Tiefling (Medium) · Warlock 6 / Sorcerer 3 · Level 9 · <background>"`
(`.sheet__size`). Bez rozkladu tady (na rozdíl od levého sloupce) — jde o
řádek s `white-space: nowrap`, kam `<details>` nepatří, a D146 stejně
brzy přesune rozklady jinam.

**Hit dice** se přesouvá pod HP blok uvnitř `.sheet__strip`
(`.sheet__hit-dice`, zmenšeno CSS, stejná třída i markup jako dřív —
žádná změna chování, spend/restore přes Short/Long Rest beze změny).
`SheetHeader` dostal nový nepovinný prop `hitDice: ReactNode` — obsah
staví volající (`CharacterSheet`, který drží spend/roll stav), stejný
vzor jako `identity`/`abilities`/`defenses`.

`.sheet__traits` teď nese jen Darkvision (nadpis "Size and
darkvision" → "Darkvision"); Passive values a granted Senses zůstávají
samostatné sekce vedle sebe v `.sheet__left-a`, ne sloučené pod jeden
nadpis — žádný test ani zadání nevyžadovaly jeden spojený nadpis a
oddělené sekce zachovaly víc existujících testovacích selektorů beze
změny.

## D155 — Ability-check roll se vrací na karty v pásu čísel; rozklad zůstává vynechaný do draweru (R4)

Zdroj: task R3b (rework sheetu), 22. 9. 2026.

D154 smazala roll tlačítko u ability scores jako vědomý úbytek funkce
při rozpouštění stats tabu — v zadání R3 šlo o chybu, ne o záměr. R3b ho
vrací: `AbilityModifierCards` dostala nepovinný `onRoll`, karta pod
modifierem vykresluje stejný `RollButton` a stejné zapojení do
`recordRoll`/roll historie jako saves a skills v levém sloupci, se
stejným accessible name jako před D154 (`"Roll Strength check"` apod.).
Nevyřešená vlastnost (karta "—") nemá roll tlačítko, jako dřív.

RollButton je umístěn POD modifier span, ne jako obal/trigger čísla
samotného — `RollButton` renderuje vlastní `<select>` + `<button>` +
výsledek, takže by z modifieru udělal netriviální strukturu jen kvůli
vzhledu; umístění pod ním dává stejnou funkci bez přestavby komponenty.

Rozklad (`ValueBreakdown`) na kartách se NEVRACÍ — D146 ho stěhuje z
inline `<details>` do sdíleného draweru a ability cards na něj čekají
jako jediné místo, kde vlastnosti žijí. Do R4 tedy sheet nemá rozklad
ability score vůbec, jen re-implementovaný roll.

## D156 — Origin featy přes `grantedFeats`; feat z backgroundu se odvozuje; všichni čtenáři přes `featInstances`

Zdroj: task A1, 22. 9. 2026.

Feat, který nezaplatila ASI úroveň, se ukládá do `Character.grantedFeats`
(`origin: 'background' | 'species'`, jméno, zdroj a podvolby
`FeatChoiceDetails`, sdílené s featem v `featAsiChoices`). Feat
z backgroundu se NEukládá — odvozuje se z backgroundu a dat. Záznam
s `origin: 'background'` nese jen podvolby a platí, jen když jméno a zdroj
sedí na origin feat aktuálního backgroundu; jinak se ignoruje. Klíč
instance: `asi:<level>` | `background` | `species`. Každý čtenář efektů
featů jde přes `featInstances`, nikdy přímo přes `featAsiChoices`.

## D157 — Human Versatile: tvar dat teď, picker až s přestavbou wizardu

`origin: 'species'` existuje v typu a validátoru, ale nic ho nezapisuje
ani nečte, dokud přestavba wizardu nepřinese picker volného Origin featu.

## D158 — Jazyk z featu (Prodigy) se ukládá jen na instanci featu

Ne do `Character.languages`. Zdroj jazyka tak zůstává u featu, který ho dal.

## D159 — Expertise z featu smí padnout na skill, který dal tentýž feat

Prodigy a Skill Expert dávají skill i expertise; expertise smí jít na
skill vybraný tímtéž featem.

## D160 — Skill nebo nástroj, který postava už má, picker featu nenabídne

Stejné pravidlo jako D18 u skillů z backgroundu.

## D161 — Poznámka D58 se na nástroje a jazyky nerozšiřuje

Poznámka „čeká na volbu" zůstává jen u skillů; volby nástrojů a jazyků
z featů místo ní dostanou picker.

## D162 — R3c: sdílená šířka stránky 1440px, čitelná délka řádku 75ch, úzká čísla

Zdroj: task R3c (rework sheetu), 22. 9. 2026.

**Šířka stránky.** `--page-max-width: 1440px` (`src/index.css`, `:root`) —
jediná proměnná, kterou čte element `main`
(`max-width: var(--page-max-width); margin: 0 auto;`). Seznam postav, wizard
a sheet vykreslují do `<main>` (sheet navíc nese `.sheet-view`), takže
tahle jedna deklarace na `main` je platí všechny tři beze zbytku — R3c jí
nahradila dřívější `max-width: 48rem` (seznam/wizard) a `max-width: none`
(`.sheet-view`, mazáno). Pod 1440px `main` dál vyplňuje okno (`width: auto`
se přirozeně zmenší, žádný jiný zásah netřeba). Horní `.tabs` lištu (D148)
task záměrně nechává na vlastním `max-width: 48rem` — zadání ji z rozsahu
vyjímá. D153 (sheet na jeden viewport) beze změny — `.sheet-view` dál nese
`flex:1; min-height:0; box-sizing:border-box`, jen bez vlastního stropu
šířky.

**Čitelná délka řádku.** `.mk-p` (nová třída na každém `<p>`, který
`Entry()` v `src/markup/Markup.tsx` vykreslí ze stringu/čísla — string i
number case) a `.mk-list` (`<ul>` z entry typu `list`, třídu už nesla)
dostaly `max-width: 75ch` v `src/index.css`. Jde o JEDINÉ místo, kam pravidlo
patří — `Entry()`/`TypedEntry()` jsou jediný zdroj odstavců a seznamů napříč
celým rendererem (feature/feat/spell/item popisy, `ResolvedEntries`,
`ItemDescription`, `MarkupDemo` — všechny jdou skrz tutéž funkci), takže
třída na volajícím místě by se musela opakovat u každého callsite. Tabulky
(`.mk-table-wrap`/`.mk-table`) jsou jiný element a limit nedostaly — mají
zůstat široké, jak potřebují. Čtyři testy v `Markup.test.tsx`, které
assertovaly `<p>` bez třídy, jsou přepsané na `<p class="mk-p">`.

**Úzká číselná pole.** Dvě sdílené třídy v `src/index.css`:
`.input--narrow` (6ch — množství, životy) a `.input--narrow-money` (8ch —
peníze). Nasazené na všech osm `type="number"` polí v appce:
`CommitNumberField` (množství v inventáři defaultně `narrow="qty"`, zlato/
stříbro/měď na peníze volají `narrow="money"`), `CommitGoldField` (custom
item cena ve zlatě) a `AddPlatinumField` — obě vždy peníze — `OptionalNumberField`
(AC/rychlost/darkvision/Strength requirement custom itemu — vždy qty),
`HitPointField` (Current HP / Max HP override / Temporary HP —
`SheetHeader.tsx`), pole Amount v `DamageHealingPanel`, ruční zadání
vlastnosti (`AbilityScorePicker.tsx`) a ruční výsledek kostky
(`HitPointsPicker.tsx`) ve wizardu. Jen šířka — typ pole, chování ani
validace se nemění.

**Vědomě ponecháno.** Pruh čísel v hlavičce (D153/D147) se při 1440px
přestane vejít na jeden řádek a HP blok spadne pod ně na vlastní řádek —
očekávané, oprava je R4c (kompaktní HP blok), tenhle task ji záměrně
nedělá.

## D163 — R4: sdílený boční drawer (460px), karta Senses, rozpad ability score pod jménem vlastnosti

Zdroj: task R4 (rework sheetu), 22. 9. 2026. Provádí D134/D146/D133.

**Drawer.** `src/sheet/Drawer.tsx` — tři exporty: `Drawer` (obal),
`DrawerSection` (rozbalovací sekce, defaultně otevřená) a `DrawerRow`
(rozbalovací řádek, defaultně zavřený). Sekce i řádek jsou `<details>`, takže
stav otevření i klik drží prohlížeč, stejně jako u `ValueBreakdown` (D41);
značku ▾/▸ kreslí `::before` (sekce) a `::after` (řádek) v `src/index.css`,
nativní marker je vypnutý.

Šířka `--drawer-width: 460px`, `position: fixed` přes celou výšku okna, vlastní
scroll má jen `.drawer__body`. Protože je fixed, sheet se kvůli němu nikdy
nezužuje a na pořadí v DOM nezáleží. Dvě polohy, rozdělené jedinou media query
na `1900px` (= `--page-max-width` 1440 + 460): nad ní drawer stojí vpravo
těsně vedle sheetu (`left: calc(50vw + var(--page-max-width)/2 -
var(--drawer-width)/2)`) a `main:has(.drawer)` posune sheet o půl draweru
doleva, takže dvojice je vycentrovaná jako celek; pod ní leží drawer přes pravou
část sheetu — bez tmavého pozadí, zbytek sheetu zůstává klikatelný.

Který obsah je otevřený, drží jeden `useState<DrawerContent | null>` v
`CharacterSheet.tsx`. Je to výhradně UI stav: nikam se neukládá, není v URL a
po reloadu je pryč. Otevřít druhý obsah znamená přepsat tu jednu hodnotu, takže
"nejvýš jeden najednou" není pravidlo navíc, ale důsledek. Zavírá `×` v hlavičce
draweru a Esc (posluchač na `document`, odhlašovaný při unmountu).

**Karta Senses.** Bloky "Passive values" a "Darkvision" v levém sloupci jsou
jedna karta `.sheet__senses-card` s nadpisem Senses a ikonou ozubeného kola
(accessible name "Senses details", inline stroke SVG). Hodnoty jsou stejné, jen
bez inline rozpadu — `CalculatedValueOnly` (nový, `calculatedValue.tsx`)
vykreslí číslo bez `<details>`. Rozpady všech čtyř hodnot (Passive Perception,
Investigation, Insight, Darkvision) jsou teď dostupné JEDINĚ v draweru, jedna
`DrawerSection` na hodnotu, obsah beze změny přes `CalculatedNumber` /
`ValueBreakdown` (D40/D76). Bez textu pravidel, bez editovatelných polí a bez
overridů — to je na pozdější slice. Seznam udělených smyslů (`SensesList`,
`.sheet__senses`) je vnořený do téže karty a jeho nadpis se z `<h2>Senses`
změnil na `<h3>Granted senses`, aby v levém sloupci nestály dva bloky téhož
jména; jeho pravidlo "žádný prázdný nadpis" platí dál.

**Rozpad ability score.** Jméno vlastnosti na kartě v pásu čísel (STR, DEX…) je
tlačítko (`.ability-card__name-button`, accessible name "Strength score
breakdown"), které otevře drawer s celým jménem vlastnosti v titulku. Obsah je
ten, co ukazoval zrušený stats tab před 8507ed3: `score (modifier)` plus
`ValueBreakdown` nad `result.breakdown` z `computeAbilityScores` — stejná
hodnota, stejný seznam příspěvků, stejný renderer, mění se jen místo. Roll
tlačítko a advantage select na kartě zůstávají beze změny (D155).

## D164 — R4-fix: šířka stránky 1400px, breakpoint draweru 1860px, rozpady v draweru otevřené

Zdroj: task R4-fix, 22. 9. 2026. Dodatek k D162 (šířka stránky) a D163
(breakpoint draweru) — D162 a D163 se nepřepisují, tohle je oprava obou.

**Šířka.** `--page-max-width` (`src/index.css`, `:root`) z 1440px na 1400px.
Uživatelovo okno na 1920px monitoru je o něco užší než 1900px, takže se při
1440+460=1900 drawer položil přes sheet místo vedle něj. Breakpoint jde s ním:
`1900px` na `1860px` (= nová `--page-max-width` 1400 + `--drawer-width` 460),
i s komentářem u media query, že číslo musí sedět na součet obou proměnných —
CSS media query samo proměnné číst neumí. Obě polohovací formule
(`.drawer { left: calc(...) }` a `main:has(.drawer) { margin-left:
calc(...) }`) už dřív počítaly jen z `--page-max-width` a `--drawer-width`,
žádné další pevné číslo v nich nebylo, takže je nebylo co opravovat.
`--drawer-width` zůstává 460px.

**Rozpady v draweru otevřené.** `ValueBreakdown` (`src/sheet/ValueBreakdown.tsx`,
D41) dostal nepovinný prop `open` (`<details open={open}>`) — mimo drawer se
nepředává, takže D41 (sbalené, dokud si o rozklad uživatel neřekne) platí dál
beze změny. `CalculatedNumber` (`src/sheet/calculatedValue.tsx`) ho posílá dál
jako `breakdownOpen`. V draweru ho nastavují všechna čtyři volání v Senses
(Passive Perception/Investigation/Insight přes `CalculatedNumber`, Darkvision
přímo) a `AbilityScorePanel` — dřív se muselo kliknout dvakrát (otevřít drawer,
pak rozbalit Breakdown), teď stačí jednou.

## D165 — R4d: globální přepínač advantage, toast s výsledkem hodu, „Rolls" v horní liště, bez nadpisu „Familliar"

Zdroj: task R4d (rework sheetu), 24. 9. 2026. Mění D146/D163 v tom, kde se hody
spouštějí a zobrazují; ničemu dřívějšímu neodporuje kromě per-tlačítkového
`<select>` režimu (slice 9c3a) a inline výsledku (9c1), které se ruší.

**Přepínač.** Segmentovaný ovladač Normal · Advantage · Disadvantage v hlavičce
sheetu, těsně vlevo od Short Rest (`RollModeSwitch`, `src/dice/RollUi.tsx`).
Režim drží `useState` v `CharacterSheet` a rozdává ho přes `RollModeContext` —
čistě UI stav, neukládá se na postavu a není v URL. `RollButton` (d20) ho čte a
po KAŽDÉM hodu ho vrací na Normal. `DamageRollButton` a death save v hlavičce
advantage nikdy neměly, přepínač ignorují a nechávají ho být. `RollButton` už
nemá vlastní `<select>` ani stav výsledku.

**Toast.** Po každém hodu (i damage, hit die a death save) vpravo dole fixní
toast, 300px, jeden najednou — nový hod ho nahradí, po 6 s zmizí sám, má ×
a je v `aria-live="polite"` regionu, který je v DOM pořád. Ukazuje label
(stejný jako v historii), kostky (u advantage obě d20, nepoužitá přeškrtnutá v
`--text-mute`) a `kostky ± modifikátor = součet`. Data nese `RollReport.detail`
(`dice`, `keptIndex`, `modifier`, `total`); hod bez `detail` (death save) ukáže
jen `text`. Stav i časovač jsou uvnitř `RollToast`; `CharacterSheet` mu jen
volá funkci přes ref, takže tik časovače nepřekresluje sheet (D116).

**Rolls v horní liště.** Tlačítko „Rolls" vedle „Markup demo" a „Light" otevře
sdílený drawer (D163) s titulkem „Roll history" a stejným seznamem jako dřív
(pořadí, limit 50). `App` nese prázdný `<span>` slot v `<nav>` a dává ho do
`RollsNavSlot`; `CharacterSheet` do něj tlačítko vykreslí portálem, takže existuje
jen dokud je sheet otevřený. Disclosure „Roll history" v hlavičce sheetu je pryč.
Historie dál přežívá přepnutí na jinou postavu — samostatná chyba, tady se
neřeší.

**Nadpis.** `<h1>Familliar</h1>` z `CharacterManager` (všechny pohledy) je pryč
a nic ho nenahrazuje; `<title>` dokumentu zůstává. `MarkupDemo` má vlastní
`<h1>` beze změny.

## D166 — R4b: hodnota je tlačítko hodu, jméno/štítek otevře rozklad v draweru, ozubené kolo ukáže rozklady všech řádků

Zdroj: task R4b (rework sheetu), 24. 9. 2026. Zpřesňuje D146/D163/D165 pro
levý sloupec a pás čísel; nic z nich neruší kromě inline „Roll" tlačítek a
inline `Breakdown` v těchto oblastech.

**Model.** (1) HODNOTA sama je tlačítko hodu: modifikátor vlastnosti = ability
check, hodnota záchrany = saving throw, hodnota dovednosti = skill check,
hodnota Initiative = initiative. Stejná logika a stejný přepínač advantage jako
dřív (`RollButton` s `children`, třída `roll-value`, accessible name
`Roll <label>` beze změny). Útoky/damage dál používají tlačítko „Roll".
(2) JMÉNO řádku (save, skill) nebo ŠTÍTEK karty (Prof., Speed, Initiative,
Armour Class) je tlačítko, které otevře rozklad v draweru — nový obsah
`save`/`skill`/`stat` v `DrawerContent`. (3) Ozubené kolo na kartách Saving
throws a Skills otevře drawer se VŠEMI řádky, každý jako `DrawerSection`
s otevřeným rozkladem (obsahy `saves`/`skills`). Inline `<details>` v těchto
oblastech už nejsou.

**Co se z karet přesunulo.** Karta Armour Class je 86px, takže její hlášky
(equipped-but-unknown, brnění bez AC, Stealth disadvantage, chyba formulí)
žijí celé v draweru (`ArmourClassNotes`); na kartě zůstává jednořádková
poznámka (`⚠ incomplete`, `Stealth disadv.`). Létání/plavání/lezení u Speed
jsou malá poznámka pod hodnotou a celé v draweru.

**Značky proficiency** zůstávají textové (○ ● ◐ ★, D45) — vzhled tečky řeší
CSS (`data-status`), takže poloviční proficiency a expertise si drží vlastní
symbol.

## D167 — R4b: Heroic Inspiration je ruční boolean na postavě, automatické udělování odloženo

Zdroj: task R4b, 24. 9. 2026. Pole neexistovalo. `Character.play.heroicInspiration`
(pravda = zapnuto; vypnuto se ukládá jako absence, stejně jako ostatní pole
`play`), schéma 44, migrace 43→44 jen tag, `CharacterStore.setHeroicInspiration`.
Karta v pásu čísel za Armour Class: checkbox s accessible name „Heroic
Inspiration"; bez handleru je jen ke čtení. Nic ho neuděluje ani nespotřebovává
— ani odpočinek, ani druh, ani hod. Automatika je odložená, dokud nebude
rozhodnuto, kdy se uděluje a co ho utratí.

## D168 — R4c: kompaktní HP karta s death saves uvnitř, drawer Hit Points, status row se třemi kartami

Zdroj: task R4c, 24. 9. 2026. Zpřesňuje D110/D111/D117/D147 co do umístění;
logika hit pointů, death saves ani hit dice se nemění.

**HP karta** (`src/sheet/HitPoints.tsx`, `HitPointsCard`) je poslední karta
pásu čísel, `flex-grow 1`, výška 86px ve VŠECH stavech. Vlevo sloupec HEAL /
Amount / DAMAGE (stejná logika jako dřívější panel: dočasné HP se utrácí
první, léčení končí na maximu), štítek HIT POINTS (tlačítko „Hit points
details" → drawer) nad „current / max", vpravo TEMP („—" při 0). Při
`currentHp === 0` (a zapisovatelném sheetu) nahradí blok HIT POINTS ve stejné
kartě blok DEATH SAVES: řádek značek úspěchů, řádek značek neúspěchů a hod d20
(bez modifikátoru a bez přepínače advantage, D117; toast + historie). Po
stabilizaci / smrti místo tlačítka slovo STABLE / DEAD. HEAL/DAMAGE zůstávají
vidět. `SheetHeader` death saves nemá; kartu jen umisťuje (slot `hitPoints`).
Poslední hozené číslo death save drží `CharacterSheet` (přežije nat 20).

**Drawer „Hit Points"**: rozklad maxima (otevřený, D164), Current HP, Max HP
override (existující pole, přesunuté beze změny), Temporary HP (přímé zadání)
a „Gain temporary HP" s vlastním polem „Temporary HP to gain" (Amount zůstal
na kartě jen pro heal/damage), Hit dice (zbývající, hod, rozklad), při 0 HP
ruční záznam death saves (Success / Failure / Natural 20 / Natural 1 — D111
„fyzická kostka") s vysvětlujícím textem, a poslední hozené číslo death save.

**Status row** pod pásem čísel: DEFENSES (jednořádkový souhrn toho, co platí
teď — „Resistant: X · Immune: Y · Vulnerable: Z", jinak „—"; štítek otevře
drawer „Defenses" s původní sekcí včetně podmíněných a zdrojů), CONDITIONS
(jen placeholder: štítek a zakázané „+ Add condition" s titulkem „Coming
later" — žádný stav ani schéma, dokud nepřijde slice podmínek),
CONCENTRATION (kouzlo nebo „—", Drop; logika 9d1 beze změny).

## D169 — Poškození při 0 HP přidá automaticky jeden neúspěch death save; critický zásah ručně

Zdroj: task R4c-fix, 24. 9. 2026. Provádí SPEC C; doplňuje D111 a D168.

Poškození, které při `currentHp === 0` projde přes dočasné HP (zbytek > 0),
přidá jeden neúspěch (`deathSavesAfterDamageAtZero`, `damageHitPoints` v
`HitPoints.tsx`; jediná cesta poškození je tlačítko Damage na HP kartě).
Poškození plně pohlcené dočasnými HP nepřidá nic; pád z kladných HP na 0
nepřidá nic; mrtvé postavě se nepřidá nic. Stabilní postava (tři úspěchy —
samostatný příznak „stable" neexistuje, stabilita je `successes >= 3`) poškozením
přestane být stabilní: úspěchy se vynulují a započte se jeden neúspěch. Třetí
neúspěch = stav „dead" jako u ručního tlačítka. Bez změny tvaru dat.

Critický zásah se nedetekuje (aplikace nerozhoduje); druhý neúspěch hráč přidá
tlačítkem Failure v draweru Hit Points, kde je to napsáno jednou větou.

## D170 — B2: karta Proficiencies, řádky ARMOR a WEAPONS

Zdroj: task B2, 24. 9. 2026 (rozhodnutí uživatele 1–6). Řeší část otázky
„Sheet nikdy nezobrazoval Proficiencies" (QUESTIONS.md); tools a languages
přijdou v B3/B4.

**Rozhodnutí.** (1) Z grantů podtříd/featur jen 2024 (XPHB): Cleric Protector,
Druid Warden, Bard College of Valor od L3. Ne-2024 podtřídy (Hexblade, Forge,
Twilight, Bladesinging, College of Swords, …) jsou samostatný pozdější task;
do té doby se jejich proficiency neukazují. (2) Stejná proficiency z více zdrojů
= jeden záznam se všemi zdroji; náhradní volba se nenabízí. (3) Zbraň Pact of
the Blade se neuvádí. (4) Weapon masteries na kartě nejsou (patří k útokům).
(5) Magické předměty udělující proficiency se ignorují. (6) Neudělané volby se
budou ukazovat jako „— not chosen" (relevantní od B4).

**Návrh.** `src/calculation/proficiencies.ts` (`computeProficiencies`, čistý):
`Record<'armor' | 'weapons', ProficiencyItem[]>`, položka = `key`, anglický
`label`, `sources` (`kind` + zobrazované jméno). Nová kategorie = nový klíč,
tvar se nemění. Startovní proficiency jen z PRVNÍ třídy (multiclass je
pozdější krok); třída přes `classPrereqInfoFor` (armor) a
`weaponProficiencyGrantsForClass` (weapons, D70), featy přes
`weaponProficiencyGrantsForFeats` + `armorProficiencies`; Tavern Brawler
„Improvised weapons" se ukazuje, i když ho `weaponProficiency.ts` pro útoky
zahazuje. XPHB granty podtříd/featur jsou malá ruční tabulka (jen text, DATA.md).
Monk/Rogue podmnožina martial zmizí, má-li postava celé Martial weapons.
Rozhodování o zdatnosti pro útoky (`weaponProficiency.ts`) se nemění.
Karta v sub-sloupci A pod Senses, `flex-grow`; ozubené kolo → drawer
„Proficiencies" (vzor D166 pro kolo; nadpis karty klikací není, stejně jako u
Saving throws/Skills).

## D171 — B3: řádek LANGUAGES na kartě Proficiencies

Zdroj: task B3, 24. 9. 2026. Pořadí řádků karty: ARMOR / WEAPONS / (TOOLS,
později) / LANGUAGES. Languages patří do stejného `computeProficiencies`
(klíč `languages`) a do stejného draweru jako armor a weapons.

**Zdroje.** (1) `character.languages`: Common (`automatic`) se ukazuje jako
„Every character", výběr při tvorbě (`creation`) jako „Chosen at creation".
(2) XPHB class featury v ruční tabulce vedle grantů podtříd, pro libovolnou
třídu v `character.classes` na potřebné úrovni: Druid L1 Druidic (zdroj
„Druid"); Rogue L1 Thieves' Cant (zdroj „Rogue") + 1 volný jazyk; Ranger L2
Deft Explorer, 2 volné jazyky. (3) Featy z `languageProficiencies` v feats.json:
Fey Teleportation (XGE) Sylvan pevně; Prodigy (XGE) `{any: 1}` = 1 volný. Zvolený
jazyk Prodigy se čte z `FeatChoiceDetails.proficiencies.languages` instance
(D158). Všech pět zdrojů ověřeno proti datům.

**Nezvolené volby.** Rogue +1, Ranger +2 a Prodigy +1 nemají picker; každá se
ukazuje jako položka „N language(s) — not chosen" (`pending: true`) se zdrojem
„Rogue — Thieves' Cant", „Ranger — Deft Explorer", „Prodigy (feat)". Picker
později jen uloží volbu; u Prodigy počet čekajících = `any` minus uložené
jazyky, takže položka zmizí sama. Rogue/Ranger uložení zatím nemají — bez
schématu se nic nemění.

**Řazení a slučování.** Stejný jazyk z více zdrojů = jedna položka se všemi
zdroji (Sylvan při tvorbě + Fey Teleportation). Pořadí: Common, ostatní známé
abecedně, nezvolené položky nakonec.

## D172 — B3b: volba extra jazyků Rogue (Thieves' Cant) a Ranger (Deft Explorer)

Zdroj: task B3b, 24. 9. 2026 (místa volby rozhodl uživatel). Navazuje na D171.

**Úložiště.** Existující `character.languages`, nové hodnoty `grantedBy`:
`thievesCant` (Rogue L1, 1 jazyk) a `deftExplorer` (Ranger L2, 2 jazyky). Žádné
nové pole. Schéma 45, migrace 44→45 jen tag (vzor 43/44); staré postavy se
načtou beze změny a volba se u nich ukáže jako nezvolená. Pevné jazyky featur
(Thieves' Cant, Druidic) se dál neukládají, jen odvozují.

**Kde se volí.** (a) Wizard, krok languages: pod dvěma jazyky z tvorby jeden
select na každý volný jazyk featury, která na zvolené třídě a úrovni platí
(Rogue +1; Ranger vytvořený rovnou na L2+ dostane +2 stejně). Změna třídy
volbu smaže; při uložení se zahodí volby featury, která už neplatí. Edit
Character volbu ukáže a nevyplněná blokuje krok. (b) Level-up: krok languages
se prochází, když level přidá volné jazyky (Ranger 2); ukazuje jen selecty
featury, jazyky z tvorby ne. Odebrání toho levelu jazyky featury smaže
(odvozeno z úrovně featury, bez uložené úrovně). (c) Drawer Proficiencies:
pod seznamem jazyků selecty všech platných featur — volba, změna i smazání,
uloží se hned.

**Nabídka.** Text obou featur: „from the language tables in chapter 2" =
Standard i Rare (DATA.md). Nikdy Common, nikdy jazyk známý z jiného zdroje
(ve wizardu: Common, jazyky z tvorby, pevné jazyky featur a ostatní sloty;
v draweru: všechny známé jazyky z `computeProficiencies`). Jazyk zvolený
featurou se nenabízí mezi jazyky z tvorby.

**Znění nezvolené položky.** „Extra language (Thieves' Cant) — not chosen";
„2 extra languages (Deft Explorer) — not chosen", po jedné volbě „1 extra
language (Deft Explorer) — not chosen". Prodigy (feat) beze změny.

## D173 — B4: řádek TOOLS na kartě Proficiencies

Zdroj: task B4, 24. 9. 2026. Navazuje na D170–D172. Pořadí řádků: ARMOR /
WEAPONS / TOOLS / LANGUAGES; stejný drawer (sekce Tools) a `computeProficiencies`
(klíč `tools`).

**Zdroje.** (1) `character.background.toolProficiency`, zdroj „<Background>
(background)". (2) Strukturované `startingProficiencies.toolProficiencies` první
třídy (ne prózní `tools`): Druid Herbalism Kit, Rogue Thieves' Tools, Artificer
(EFA) Thieves' + Tinker's Tools a 1 artisan's tool, Bard 3 nástroje, Monk
alternativa. Prvky pole jsou ALTERNATIVY, jedna položka „1 artisan's tool or
musical instrument". (3) Ruční tabulka XPHB podtříd od L3: Warrior of Mercy
Herbalism Kit, Battle Master 1 artisan's tool. (4) Featy: Chef, Poisoner pevně;
Crafter, Musician, Artificer Initiate, Prodigy z uložených
`FeatChoiceDetails.proficiencies.tools`, zbytek je nezvolená položka. Skilled:
uložené nástroje se ukážou, nezvolená položka nikdy (volby mohou být dovednosti).
Druhové nástroje (Githyanki, Warforged, Satyr, ne-2024) mimo rozsah.

**Znění a řazení.** „3 musical instruments (Bard) — not chosen", „1 artisan's
tool (Battle Master) — not chosen", „2 musical instruments (Musician) — not
chosen". Popisek = jméno nástroje; stejný nástroj z více zdrojů = jedna položka
(Thieves' Tools — Rogue, Criminal (background)). Abecedně, nezvolené nakonec,
prázdné = „None". Bez změny úložiště; picker jen uloží volbu.

**Tajné jazyky.** Sloty extra jazyků (Rogue +1, Ranger +2) nenabízejí Druidic a
Thieves' Cant. Už uložená volba jednoho z nich zůstává a zobrazuje se.

## D174 — B5: volba nástrojů třídy a podtřídy

Zdroj: task B5, 24. 9. 2026. Navazuje na D172 (stejný vzor) a D173.

**Úložiště.** Nové nepovinné pole `Character.toolChoices: { grantedBy, name }[]`,
`grantedBy` = `bard` | `monk` | `artificer` | `battleMaster`, `name` = jméno
položky z items.json. Nové pole, ne `languages`: to je typované jazyky se
zdrojem a `background.toolProficiency` je jeden řetězec. Schéma 46 (společné s
D175), migrace 45→46 jen tag; staré postavy se načtou beze změny a volba se u
nich ukáže jako nezvolená.

**Granty.** Ruční tabulka `src/toolProficiencies/classToolChoices.ts`: Bard XPHB
L1 3 nástroje (instrumenty), Monk XPHB L1 1 z sjednocení artisan + instrument,
Artificer EFA L1 1 artisan, Fighter XPHB / Battle Master L3 1 artisan. Feat
volby (Crafter, Musician, Prodigy, Artificer Initiate) zůstávají nezvolené.

**Nabídka.** Stejné seznamy jako picker nástroje pozadí
(`loadToolCategoryOptions`: artisan `AT`, instrument `INS` jen `rarity: none`).
Nikdy nástroj, který postava už má z jakéhokoli zdroje ani který drží jiný slot;
vlastní volba slotu zůstává. Ve wizardu se „už má" počítá z nástroje pozadí,
jmen z uložených slotů a pevných nástrojů grantu (Artificer: Thieves' a
Tinker's Tools); nástroje z featů se tam nevidí. V draweru z `computeProficiencies`.

**Kde se volí.** (a) Wizard, krok languages, pod sloty jazyků (krok už level-up
prochází a je to místo, kde se volí třídní featury). Změna třídy volby smaže;
uložení zahodí volbu grantu, který už neplatí; Edit Character volby ukáže a
nevyplněná blokuje krok. (b) Level-up: Battle Master L3 — podtřída se volí
právě na tom levelu, takže krok languages je u Fighter 3 bez zvolené podtřídy
„unknown" (projde se a zůstane prázdný, když podtřída žádný nástroj nedává);
krok žádá jen granty, které level přináší. Odebrání L3 volbu smaže (odvozeno z
úrovně grantu). (c) Drawer Proficiencies, sekce Tools: sloty všech platných
grantů, volba / změna / smazání se uloží hned (`CharacterStore.setToolChoices`).

**Znění.** Uložená volba se ukáže jako nástroj (zdroj „Bard", „Battle Master");
částečná volba nechá zbytek nezvolený: „2 musical instruments (Bard) — not
chosen", „1 musical instrument (Bard) — not chosen".

## D175 — B5: volba velikosti druhu (Small / Medium)

Zdroj: task B5, 24. 9. 2026. Uzavírá otázku „Volba velikosti chybí ve wizardu"
a mění D54 jen tím, že velikost už lze zvolit; bez volby zůstává „neznámo".

**Úložiště.** Nové nepovinné pole `Character.speciesSize` (písmeno velikosti z
`species.json`, např. `S`); schéma 46 společné s D174. Nic jiného velikost
nečetlo, kromě předpokladu feta „small race" ve wizardu (`FeatAsiPicker`), který
teď bere uloženou volbu, když ji data sama nerozhodnou.

**Wizard.** Krok species: Small / Medium (radio, stejný styl jako skilly druhu)
u druhu, jehož data nabízejí víc než jednu velikost (po rozhodnutí varianty, jako
skilly). Bez volby krok nedokončí; nezobrazí se u druhu s jednou velikostí. Změna
druhu volbu smaže; Edit Character ji ukáže.

**Sheet.** `computeSize` bere uloženou volbu, je-li jednou z nabízených velikostí
(zastaralá volba, kterou druh nenabízí, se ignoruje); jinak zůstává „unresolved"
z D54. Hlavička ukáže „Small" / „Medium".

## D176 — B6b: proficiency z ne-XPHB podtříd (pevné granty a volby)

Zdroj: task B6b, 24. 9. 2026. Navazuje na D170 bod (1), D172–D174. Podklad:
průzkum B6a (DATA.md, „Subclass proficiency grants (non-XPHB)").

**Pevné granty.** Ruční tabulka v `proficiencies.ts` (`FEATURE_GRANTS`, dřív
`XPHB_FEATURE_GRANTS`, nově i jazyky), vše od úrovně třídy 3 (data nesou 1/2 z
2014). Záznam je klíčovaný jménem podtřídy A zdrojem: uložené jméno se přes
classes.json převede na zdroj nabízené položky, takže stejnojmenná podtřída
jiného zdroje nic nedostane. Artificer (EFA): Alchemist, Armorer, Artillerist
(„Martial ranged weapons"), Battle Smith, Cartographer; College of Swords
(Medium armor, Scimitar); Forge, Order, Twilight; Shepherd (Sylvan); Rune Knight
(Smith's Tools, Giant); Drunken Master; Mastermind (Disguise + Forgery Kit);
Storm (Primordial); Hexblade (Medium armor, Shields, Martial weapons).

**Volby.** Stejný vzor slotů jako D172/D174 (wizard krok „Languages & Tools",
level-up na úrovni grantu, drawer). Mastermind: 1 herní sada (`toolChoices`,
`mastermind`) + 2 jazyky (`languages`, `grantedBy: mastermind`). Kensei: 1 z
Calligrapher's / Painter's Supplies (`kensei`). Tabulky voleb
(`classToolChoices.ts`, `classFeatureLanguages.ts`) jsou klíčované jménem —
žádné dvě nabízené podtřídy jedné třídy jméno nesdílejí (ověřeno B6b).

**Náhrada u Artificera.** Za každý pevný nástroj podtřídy, který postava už má
z jiného zdroje, jeden slot „artisan's tool" (`artificerSubclass`), max. 2.
Počet se neukládá, počítá se: na kartě a v draweru z nástrojů
`computeProficiencies` s jiným zdrojem než podtřída (včetně featů), ve wizardu
z nástroje pozadí a ostatních slotů (featy wizard nevidí, jako v D174). Zmizí-li
duplicita, uložená volba se NEMAŽE: zůstane uložená, na kartě jako „<nástroj> —
no longer owed, not counted" (proficiency nedává), ve slotech jako navíc slot
„(no longer owed — not counted)", kde ji hráč může smazat; krok wizardu ji
nevyžaduje ani neblokuje.

**Odloženo.** Kensei zbraně: bez pickeru, jen řádek „Kensei weapons — not
chosen" ve WEAPONS. Dovednosti, Cavalier/Samurai (dovednost nebo jazyk), Scout
expertise a nástroje druhů → B6c. Proficiency pro útoky z grantů podtříd
(`weaponProficiency.ts`) → B6d.

**Úložiště.** Schéma 47, migrace 46→47 jen tag (nové hodnoty `grantedBy`).
Stará postava bez nové povinné volby má krok zablokovaný v Edit Character, dokud
ji nezvolí (jako D172/D174).

**Level-up banner.** Krok languages u úrovně volby podtřídy je „unknown", dokud
podtřída není zvolená; banner jmenuje podtřídy s volbou (u Artificera
s poznámkou, že jen pro už držený nástroj). Jakmile ji class step zvolí, banner
zmizí a sloty jsou přesné (Champion žádný, Battle Master jeden).

## D177 — B6c: dovednosti z podtříd, volby nástrojů druhů, skrytý prázdný krok level-upu

Zdroj: task B6c, 24. 9. 2026. Navazuje na D44, D172, D174, D176. Podklad:
DATA.md, „Subclass proficiency grants (non-XPHB)".

**Úložiště.** Nové volitelné pole `Character.subclassSkills?: { grantedBy:
SubclassSkillSource; name: string }[]` (tvar jako `toolChoices`; `name` je klíč
dovednosti ze `skills.ts`). `grantedBy`: `battleMaster`, `orderDomain`,
`peaceDomain`, `arcaneArcher`, `cavalier`, `samurai`. Nové `grantedBy` jazyka
`cavalier`, `samurai`; nástroje `warforged`, `satyr`, `khoravar`. Schéma 48,
migrace 47→48 jen tag.

**Pevné granty se odvozují, volby ukládají.** Ruční tabulka
`classSkills/subclassSkillGrants.ts`, vše od úrovně třídy 3, klíč třída XPHB +
jméno podtřídy (jména jsou v datech jedinečná). Pevné: Drunken Master
(Performance), Scout (Nature, Survival **s expertise**), Warrior of Mercy
(Insight, Medicine). Scoutova expertise se neukládá; expertise picker ji
nenabízí, jako by byla už zvolená. Volby: Battle Master (Student of War, 1
z dovedností Fightera L1 — dřív nikde uložená ani nabízená nebyla), Order
(Intimidation/Persuasion), Peace (Insight/Performance/Persuasion), Arcane Archer
(Arcana/Nature). Dovednost, kterou postava už má odjinud, se nenabízí. Zdroj ve
skills: „subclass (<jméno>)", D44 platí (proficiency jednou, všechny zdroje
jmenované). Nezvolená volba dává na kandidátních dovednostech poznámku „waiting
on a player pick" stejným mechanismem jako featy.

**Výlučnost.** Cavalier/Samurai: jeden select se dvěma skupinami — dovednost
(`subclassSkills`) NEBO jazyk (`languages`, `grantedBy` podtřídy); volba jednoho
smaže druhé. Khoravar stejně: dovednost NEBO nástroj, dovednost jde do
`speciesSkills` (zdroj „species"), nástroj do `toolChoices` (`khoravar`).

**Druhy.** Warforged (`{any:1}` = artisan's tools + gaming sets + hudební
nástroje + typ `T`) a Satyr (`{anyMusicalInstrument:1}`): trvalá volba ve
`toolChoices`, slot v kroku „Languages & Tools"; level-up je nežádá. Dočasné
granty se nezobrazují: nástroj Githyanki, dovednost Kalashtar, volby Trance
(Eladrin, Sea Elf, Shadar-Kai). Dovednost Githyanki (`any:1`) beze změny.

**Level-up.** Volba dovednosti podtřídy patří k úrovni podtřídy (3): level-up ji
žádá, odebrání úrovně 3 ji smaže (včetně jazyka Cavaliera/Samuraie). Krok
„Languages & Tools" se při level-upu na úrovni volby podtřídy neprochází, pokud
podtřída zvolená v class stepu nic nedluží (Fighter 3 Champion); dluží-li
(Battle Master, Order Domain), krok se objeví. Stará postava bez nové volby má
krok zablokovaný v Edit Character (D172/D174).

## D178 — B6d: jeden zdroj zbraňové proficiency pro kartu i útoky

Zdroj: task B6d, 25. 9. 2026. Navazuje na D70, D170, D176.

Proficiency se zbraněmi ze subclass/class-option grantů (Hexblade, Twilight,
Battle Smith, Artillerist, College of Swords, Protector, Warden, Valor) má jeden
zdroj: `FEATURE_GRANTS` v `calculation/featureGrants.ts`, kde `weapons` jsou
`WeaponProficiencyGrant[]`. Čte ho Proficiencies karta (`computeProficiencies`)
i `weaponProficiencyGrantsFor` (útoky), takže se nemohou rozejít. Nový tvar
grantu: `ranged` u kategorie (typ `R`; „Martial ranged weapons") a `named`
(jediná zbraň podle jména — Scimitar). Kensei zůstává pending řádek a útokům
nic nedává. Beze změny: Tavern Brawler, tabulka D70, rozdíl `classes[0]` vs.
všechny třídy.

## D179 — A3: podvolby featu lze nechat na později; sdílený picker

Zdroj: task A3, rozhodnutí uživatele 24. 9. 2026. Navazuje na D156–D161.

Volby dovedností, nástrojů, jazyků a expertise z featů a kouzla + vlastnost
Magic Initiate z backgroundu nikdy neblokují Next ve wizardu, v level-upu
ani v Edit Character. Záměrně jinak než pravidlo B3b/B5/B6, které pro volby
třídy, podtřídy a druhu platí dál. Hráč se o otevřené volbě dozví: pod
featem ve wizardu a level-upu řádek „You can make this choice later in Edit
Character.", na sheetu „Choices not made yet: … — make them in Edit
Character.". Magic Initiate vybraný na ASI úrovni zůstává povinný jako
dosud (d5b-2).

Picker je jedna komponenta `FeatSubChoicePicker` (D8, bez přístupu ke
store), kterou sdílí ASI krok a krok backgroundu; znovu ji použije Manage
Feats (R13). Změna featu nebo backgroundu podvolby dané instance maže.

## D180 — E2E-1: chování ověřují Playwright scénáře, uživatel jen vzhled

Zdroj: task E2E-1, rozhodnutí uživatele 25. 9. 2026.

Behaviorální kontroly (co se objeví, co se povolí, co se uloží, co ukáže
sheet) už neprokliká uživatel. Agent je píše jako Playwright scénáře v `e2e/`
a spouští je sám přes `npm run e2e` — headless Chromium, produkční build
servírovaný `vite preview` na portu 4173 (`--strictPort`, bez kolize s dev
serverem na 5173), každý test s prázdným localStorage. Běží bez okna a bez
ručně spuštěného serveru, takže funguje i přes Remote Control. Neprošlý e2e
blokuje commit stejně jako unit testy. Uživatel na nasazené appce kontroluje
jen to, co se musí posoudit okem: layout, velikosti, zalamování, vzhled.
Jiný prohlížeč než ten, který spustí Playwright, agent dál nepoužívá.

## D181 — R5: záložka Actions ve třech řezech; mastery jen u ovládnutých zbraní

Zdroj: task R5a (rework sheetu), 25. 9. 2026.

**Rozdělení.** R5a: tabulka útoků v novém vzhledu, filtry All / Attack,
oprava mastery. R5b: průzkum — zařazení featur do Action / Bonus Action /
Reaction podle tagů `{@variantrule Bonus Action}`, `{@variantrule Reaction}`
a `{@action …}` v jejich textu. R5c: skupiny Action / Bonus Action / Reaction
/ Other, sbalitelné řádky, use-boxy a zbývající filtry. Actions in Combat
(potřebuje 5etools `actions.json`, zatím neextrahovaný) je samostatný pozdější
slice. Do R5c jsou použitelné featury prostý seznam „Other" pod tabulkou;
filtr Attack ho skryje.

**Kouzla.** Kouzla s útokem nebo záchranou zůstávají v tabulce útoků. Ostatní
kouzla s časem seslání Bonus Action / Reaction přijdou v R5c do těchto skupin;
kouzla s časem Action bez útoku a záchrany se v Actions neuvádějí.

**Rozklad hodnot.** Stejně jako levý sloupec (D166): hodnota zásahu a damage
je tlačítko hodu, jméno řádku otevře rozklad v draweru; „Attacks per Action"
otevře rozklad počtu útoků. Inline `<details>` v tabulce nejsou.

**Mastery.** Poznámka „Mastery: X" jen u zbraně, jejíž druh má postava
v `Character.masteries` (holá jména zbraní, D97); porovnává se jméno zbraně
z items.json. Neovládnutá zbraň řádek Mastery nemá vůbec.

## D182 — R5c: skupiny Actions podle „R-phrase"; use-boxy

Zdroj: task R5c (rework sheetu), průzkum R5b, 25. 9. 2026.

**Zařazení (R-phrase).** `classifyActionType` prochází text featury ve stejném
tvaru stromu jako `hasRestTag` (entries/entry, items, rows, row.row), v pořadí
dokumentu; vyhrává první rámec. Bonus Action / Reaction: `(as|use|take|takes|
taking|using|spend) (a|an|your|one) {@variantrule Bonus Action|Reaction}`.
Action: `(as|take|takes|taking|use) (the|a|an|one) {@action X} action(s)`
a `take (both) the {@action X} and (the) {@action Y} actions` — ne když
hned následuje „as/using a Bonus Action|Reaction" (Step of the Wind → Bonus).
„(no action required)" → Other. Shoda, před níž stojí `(when|whenever|if|after|
once|until|before) (you|it|they|the target|a creature) (can)`, je spouštěč,
ne aktivace, a přeskakuje se. „its" není determinant (Commander's Strike —
Reaction spojence). Bez shody → Other. Uzavřené seznamy slov kolem tagu jsou
přijaté pod D21 ve stejném duchu jako D86; žádná tabulka jmen.

**Přijaté limity.** 26 záznamů TCE/XGE bez aktivačního tagu (próza z 2014)
→ Other. Rodič Channel Divinity → Other; jeho efekty (Divine Spark, Turn
Undead) jsou vlastní řádky Action.

**Rozsah.** K dnešní množině D86 (udělené class/subclass featury, featy,
zvolené optional features, bez duplicit podle jména) přibývá z týchž tří
zdrojů každá featura, kterou D86 odmítá, ale R-phrase dá Action / Bonus Action
/ Reaction (Cunning Action, Uncanny Dodge). Druhové rysy a Actions in Combat
jsou pozdější slice.

**Kouzla.** Kouzla s útokem nebo záchranou jen v tabulce. Ostatní kouzla
postavy podle strukturovaného `time[0].unit`: `bonus` → Bonus Action,
`reaction` → Reaction; ostatní časy seslání se v Actions neuvádějí. Jeden
řádek na položku seznamu záložky Spells.

**Use-boxy.** Tentýž záznam `play.resourceUses`. Známé maximum ≤ 10: tolik
políček, vyplněná zleva = spotřebované použití; klik na prázdné označí použití,
na vyplněné ho vrátí. Maximum > 10: kompaktní „spent / max" s −/+. Za tím
„/ Short Rest", když 9b5 čte obnovu na Short Rest, jinak „/ Long Rest".
Neznámé maximum (D43): nic.

## D183 — Short Rest otevře boční panel s kostkami života

Zdroj: task Short Rest drawer, 25. 9. 2026.

Tlačítko Short Rest v hlavičce už neodpočívá hned: otevře sdílený boční panel „Short Rest" se sekcí Hit Dice (stejné řádky a hod jako dřív, včetně záznamu hodu v historii). Odpočinek (obnova zásob, `afterShortRest`) se provede až tlačítkem **Finish Short Rest**, které pak panel zavře. Zavření křížkem nebo Esc bez Finish ponechá už provedené hody (utracené kostky i získané HP), ale zásoby neobnoví. Kostky života už nejsou v panelu Hit Points. Long Rest beze změny. Schéma postavy beze změny.

## D184 — R6: záložka Features & Traits; ikony u rest tlačítek

Zdroj: task R6 (rework sheetu), 25. 9. 2026.

**Filtry.** Nahoře pilulky All · Class Features · Species Traits · Feats (stejná
komponenta jako Actions). Filtr jen skrývá skupiny; stav filtru je UI stav (D116).

**Skupiny.** „<Třída> Features" — jedna skupina za každou třídu v seznamu tříd
postavy (iteruje se, nikdy `classes[0]`; připraveno na multiclass). Subclass
featury patří do skupiny své třídy; řazení podle úrovně, pak jména. Dál
„Species Traits" (pojmenované prvky `entries` druhu) a „Feats" se zdrojem
„From Background" / „From Species" / „From <Třída> <úroveň>". U featu z ASI se
třída zná jen u jedné třídy; u multiclassu se zdroj neukazuje.

**Řádky.** Každá featura / rys / feat je sbalený řádek stejný jako ve skupinách
Actions (▸/▾, jméno, šedý zdroj + úroveň, vpravo use-boxy). Klik na jméno
rozbalí plný text.

**Volby pod featurou.** Zvolená volba (Metamagic, Eldritch Invocations,
manévry, fighting style) je v kompaktním seznamu pod featurou, která ji dává —
viditelná i sbalená, každá volba rozbalitelná na svůj text. Vazba: text featury
nese 5etools filtr `{@filter …|optionalfeatures|feature type=<kód>}`, u fighting
style `{@filter …|feats|category=FS}`; bere se featura s nejnižší úrovní. Volba,
kterou žádná featura nepropojí (dnes RN, AS, FS:B — rodič je choice container,
D87 pravidlo 3), je vlastní řádek na konci skupiny třídy. D21 volby (Divine
Order…) dostanou řádek rodiče sestavený z volby. Sub-volby featu (dovednosti,
nástroje, jazyky, expertise, schopnost, kouzla) jsou řádky seznamu pod featem,
bez rozbalení (vlastní text nemají). Oddíly „Class options" / „Subclass
options" / „Class feature choices" (D88) zanikají.

**Use-boxy.** Tatáž komponenta a tentýž záznam `play.resourceUses` jako Actions
(D182) — klik v jedné záložce je vidět v druhé, Short/Long Rest nuluje obojí.
Neznámé maximum (D43): nic.

**Wild Shape formy a familiar** zůstávají na záložce, za skupinami tříd;
viditelné pod All a Class Features.

**Ikony.** SHORT REST (plamen z D183) a LONG REST (měsíc) v hlavičce mají ikonu
14 px vlevo, mezera 8 px, barva `currentColor`.

## D185 — Rysy druhu v záložce Actions

Rysy druhu (pojmenované prvky nejvyšší úrovně `entries` záznamu druhu) prochází
stejnými testy jako class featury: D86 (`consumes` nebo tag odpočinku) nebo
R-phrase mimo „Other" (D182). Stejný řádek, stejné skupiny a filtry; šedý zdroj
je název druhu. Na pořadí za featurami, featy a volbami nezáleží (deduplikace
podle jména).

**Políčka použití** jen tam, kde appka zná maximum. Rysy druhu se do
`computeCharacterResources` nepředávají, takže žádná zatím políčka nemá; nový
parser počtů ani nové pooly tento řez nepřidal.

**Úroveň.** Data druhu žádnou úroveň nenesou a Features & Traits žádné
podmiňování nemá, takže se nic nepodmiňuje: Celestial Revelation je vidět i na
úrovni 1.

## D186 — Rysy druhu v Actions: Breath Weapon, úroveň, šum, políčka

Navazuje na D185 a v bodech úrovně a políček ho mění.

**Nahrazení útoku → Action.** Věta „When you take the Attack action … you can
replace one of your attacks with …“ je nový R-phrase rámec (D182) se skupinou
Action; trigger „When you take“ ho nepřeskakuje. Pravidlo textem, ne seznamem
jmen (D21). V datech mění skupinu jen Breath Weapon (11 záznamů Dragonborn),
War Magic (XPHB) a Commander's Strike (XPHB) — obojí je podle pravidel součást
akce Attack, ponecháno.

**Podmínění úrovní.** Rys druhu, jehož první věta začíná „When you reach
character level N“, „Starting at character level N“, „Starting at/When you
reach Nth level“ nebo „Once you reach …“, se ukáže (Actions i Features &
Traits) až od celkové úrovně postavy N. Úroveň zmíněná až dál v textu rys
nepodmiňuje — zvyšuje jen jeho část (Fey Step, kouzla Elven Lineage).

**Šum.** Rys druhu jde do Actions jen se skupinou R-phrase Action / Bonus
Action / Reaction, nebo se sledovaným počtem použití. Samotný tag odpočinku
(Trance, Fiendish Legacy, Elven Lineage) nestačí; takový rys zůstane jen ve
Features & Traits. Class featury, featy a volby beze změny (D86).

**Políčka.** Rysy druhu jdou do `computeCharacterResources` jako samostatný
vstup, čtený jen dvěma vzory: „Once you …, you can't do so / use it / use this
trait again until you finish a Long Rest“ (i Short or Long) → max 1; „a number
of times equal to your Proficiency Bonus … regain(ing) all expended uses when
you finish a … Rest“ → max PB. Short Rest je vrací, jen když to věta říká;
Long Rest vrací vše. Rys se oběma vzory (Merge with Stone) má dva nezávislé
limity a nemá žádná políčka (jako D119). Cokoli jiného: bez políček (D43).
Klíč v `play.resourceUses` je jméno rysu — stejný tvar, schéma beze změny.

## D187 — Actions in Combat v záložce Actions

**Data.** Extrahuje se `actions.json`, jen zdroj XPHB (vlastní konstanta
`ACTIONS_SOURCE`, jako `BEAST_SOURCE` v D67), ne `ALLOWED_SOURCES` — ty by
pustily XGE Identify a Spell a Waking Someone. Výsledek: `data/actions.json`,
18 záznamů.

**Skupina** z `time[].unit`: action → Action, bonus → Bonus Action,
reaction → Reaction. `time` jako řetězec („Free", „Varies": End Concentration,
Improvising an Action) → Other.

**Rozsah.** Všech 18 záznamů kromě Two-Weapon Fighting, které je podmíněné
(níže). Grapple/Shove se nepřidávají — ve 2024 jsou volbami Unarmed Strike,
ne akcemi. Tagy `{@action X}` v textu featur a kouzel zůstávají stylovaný
text bez rozbalení.

**Forma.** Na konci každé skupiny (Action, Bonus Action, Reaction, Other) jeden
řádek „Actions in Combat: Attack · Dash · …", jména abecedně. Klik na jméno
rozbalí jeho text pod řádkem, druhý klik ho zavře, klik na jiné jméno přepne
(nejvýš jedno otevřené na skupinu). Bez políček použití a bez zdroje. Řádek patří
ke své skupině a filtry ho skrývají s ní; skupina jen s akcemi v boji (Reaction
s Opportunity Attack) se vykreslí i bez řádků featur. Read-only list ho ukazuje
také.

**Two-Weapon Fighting** je v řádku Bonus Action, jen když postava drží dvě
položky inventáře se zbraní s vlastností Light (držené = stejná množina jako
tabulka útoků, `equipped: 'held'`; batoh se nepočítá). Počítají se držené
**řádky**, ne množství: držený řádek je jedna věc v jedné ruce (kontrola rukou
počítá ruce po řádcích, tabulka útoků má řádek na držený záznam), takže řádek
Dagger ×2 je pořád jedna dýka v ruce. Dual Wielder a jiné výjimky mimo rozsah.

**Markup.** Tag `{@note …}` se vykresluje kurzívou, vnořené tagy se řeší.

## D188 — Dvě zbraně ze stohu

**Problém.** Equip na řádku Dagger ×2 dal `equipped: 'held'` celému řádku
(množství 2 zůstalo), takže stoh byl jedna věc v jedné ruce a druhou dýku
nešlo vzít — D187 počítá držené řádky, Two-Weapon Fighting se neobjevil.

**Vzetí do ruky ze stohu** (množství > 1) oddělí jeden kus do vlastního
drženého řádku hned pod stohem; stoh má o jeden méně a jeho Equip zůstává.
Řádek s množstvím 1 (nebo 0) se vezme celý jako dosud. Držené řádky se nikdy
neslučují — každý je jedna věc v jedné ruce.

**Odložení** (Put down i vytlačení jinou věcí) vrátí řádek do stohu: sloučí
se s řádkem, který má po odložení stejný `inventoryRowKey`, a množství se
sečtou. Slučují se jen právě odložené řádky; jiné shodné řádky, které hráč
drží odděleně (dvě stejné custom položky), zůstávají.

**Pravidlo rukou beze změny** (hands.ts): druhá dýka jde přes
`makeRoomForHands` jako každá jiná zbraň — co se nevejde, se odloží
(nejvýš v seznamu první) a oznámí; štít ani obouruční zbraň se neodmítá.
Pravidlo D187 (dva držené řádky s Light) beze změny. Bez změny schématu;
staré uložené postavy s drženým řádkem ×2 fungují dál (jedna zbraň v ruce).

## D189 — R7a: záložka Spells

Zdroj: task R7a (rework sheetu), 25. 9. 2026.

**Rozložení.** Nahoře sady čísel MODIFIER · SPELL ATTACK · SAVE DC, jedna na
každý zdroj kouzlení, který sheet počítá (třída, feat, druh); při více zdrojích
štítek „Cleric (WIS)" nad sadou. SPELL ATTACK a SAVE DC jsou tlačítka do
sdíleného Draweru s rozpadem; vpravo „Spell Slots" (jen když má postava sloty)
otevře rozpad běžných slotů a Pact Magic pod vlastním nadpisem (D11). Pod tím
vyhledávání podle jména a pilulky All · Cantrips · 1st … (jen existující sekce) ·
Concentration · Ritual — lokální stav, nic se neukládá (D116). Pak sekce po
úrovních („CANTRIPS", „1ST LEVEL" …, poslední „UNRESOLVED") s boxy slotů v
nadpisu (stejné `UseBoxes` a stejný záznam `play.spentSpellSlots` jako dřív) a
řádky: CAST / AT WILL / štítek použití · jméno (▸/▾ rozbalí text, plný
původ a Concentrate) · Time · Range · Hit / DC · Effect · Notes.

**Pact Magic.** Postava s pact sloty a bez běžných slotů (single-class Warlock):
každé kouzlo sesílané slotem (vybrané, subclass, invokace bez podmínky použití)
do úrovně paktu stojí v sekci úrovně paktu s odznakem své úrovně („1st"), boxy
pactu s tagem PACT a „/ Short Rest" — 2024 Pact Magic sesílá vždy na úrovni
slotu. Kouzla nad úrovní paktu a kouzla jen z featu/druhu zůstávají ve své
úrovni. Postava s oběma pooly: kouzla ve své úrovni, boxy pactu s tagem PACT v
nadpisu sekce úrovně paktu vedle běžných boxů. Výběr poolu je otázka kroku 10
(QUESTIONS.md).

**CAST** utratí jeden slot poolu sekce, pod kterou kouzlo stojí (běžný slot té
úrovně; pact slot v sekci paktu; při obou poolech běžný). Když pool nemá nic
volného nebo sekce sloty nemá, je CAST disabled. CAST nic nehází. Kouzlo s
koncentrací navíc přes `onEditConcentration` spustí koncentraci (nahradí
dosavadní). Na read-only sheetu CAST není.

**Effect.** Cantrip: kostky z `scalingLevelDice` na úrovni postavy (tlačítko
hodu jako v Actions). Jinak typy poškození z `damageInflict`, jinak podmínky z
`conditionInflict`, jinak prázdné. Kostky levelovaných kouzel jsou jen v próze
(D21) — až R8.

**Volné použití.** Levelované kouzlo jen z featu/druhu/volby s podmínkou
použití (1/long rest bez slotu apod.) má místo tlačítka jen krátký šedý štítek
(„1/LR", „1/SR", „PB/LR", „At will", „Ritual"). Tlačítko USE s počítadlem až
R7b; úložiště se pro to teď nezakládá. Schéma beze změny (48).

## D190 — R7b-1: volná seslání, data a počítadla

Zdroj: task R7b-1, rozhodnutí Daniela 25. 9. 2026 (průzkum R7b-0). Schéma beze
změny (48).

**Slotem?** Ruční tabulka ve stylu D21/D70 (`alsoCastableWithSlot.ts`), klíč =
jméno zdroje, hodnota ano/ne, u každé položky citovaná věta. ANO: 12 Marks,
Magic Initiate, Artificer Initiate, Fey-/Shadow-Touched, XPHB Tiefling ×3 a Elf
lineages, Duergar, Triton, Yuan-Ti a implicitně Forest Gnome, Archfey Patron,
The Fathomless, Psi Warrior. Ostatní NE. Zdroj mimo tabulku = NE; unit test
porovná tabulku se všemi dosažitelnými zdroji volného seslání v datech.

**Granty.** `combineSpellEntries` dál vrací jeden záznam na kouzlo (Actions beze
změny) a nese `grants: {origin, originName, usage}[]`; `usages` zůstává
odvozené pro `provenanceLabel`. Dedupe subclass kouzel drží kouzlo zvlášť pro
každý odlišný usage (Archfey Misty Step: slot i CHA/LR).

**Počítadla** v `play.resourceUses`, jedno na kouzlo na zdroj, klíč
`spell:<druh zdroje>:<jméno zdroje>:<kouzlo malými>|<SOURCE>`. Maximum: 1/LR a
1/SR → 1 (1/SR vrací Short Rest), schopnost → modifikátor, min. 1, PB → PB.
Sheet je připojí k resources, takže clamp i Short Rest jdou stávající cestou.
Level removal: clamp při zobrazení, `levelRemoval.ts` beze změny.

**Sdílení vlastníci.** Kde feature/rys už boxy má, volné seslání utrácí jeho
záznam: Gnomish Lineage (Forest Gnome), Serpentine Spellcasting, Chemical
Mastery (Tasha's Bubbling Cauldron), Steps of the Fey, Restorative Reagents.
Posledním dvěma dává maximum modifikátor schopnosti (min. 1), takže mají boxy i
ve Features & Traits a Actions. `resource` (Monk) utrácí `cost` z Focus Point.

**Řádky (model, UI až R7b-2).** CAST jen s nějakými sloty (bez slotů skrytý),
sekce podle D189. USE a štítek vždy ve vlastní úrovni kouzla. Štítek jen bez
CAST i USE. Hit/DC po řádcích jen v Spells: USE podle zdroje grantu, CAST podle
třídy; Actions beze změny.

## D191 — R7b-2: Spells tab na řádcích CAST / USE

Zdroj: task R7b-2. Schéma beze změny (48).

**Spells tab renderuje `spellsTabActionSections`.** Sekce, záhlaví, sloty,
pilulky, hledání a sloupce jako D189, mění se jen řádky. `spellsTabSections` a
`castsWithSlot` odstraněny (nikdo je nepoužíval); `filterSpellsTabSections` je
generické přes sekce. Kouzlo může mít CAST řádek a řádek USE na každé počítadlo,
pod jménem se rozbalují každý zvlášť; podtitulek USE řádku jmenuje jeho zdroj
(„Tiefling“), CAST řádku třídu.

**USE tlačítko** vypadá jako CAST (stejná třída a rozměry). Klik utratí
`cost` z počítadla řádku stávající cestou `spendResource` (`play.resourceUses`,
stejný clamp), u `resource` řádku (Monk) z Focus Point. Zakázané, když
`canSpendResource` řekne ne (0 zbývá, maximum neznámé). Kouzlo s koncentrací ji
USE spouští stejně jako CAST. Read-only list: žádné tlačítko, boxy zakázané.

**Počítadlo v Notes** USE řádku: `UseBoxes` (týž záznam jako Features & Traits a
Actions u sdílených vlastníků), za nimi „/ Long Rest“ nebo „/ Short Rest“, pak
obvyklé poznámky. U `resource` řádku místo boxů text „Focus Point 2 / 3“;
neznámé maximum = `UnresolvedValue`. Bez slotů se CAST řádek neukazuje (D190),
takže vybrané kouzlo postavy bez slotů je jen štítek.

## D192 — A-S1: always-prepared kouzla ze záznamu třídy

Zdroj: task A-S1 (průzkum v DATA.md). Schéma beze změny (48).

**Čte se `additionalSpells` záznamu třídy** (9 pevných grantů: Bard 20, Druid 1
a 2, Paladin 2 a 5, Ranger 1, Warlock 9, Artificer EFA 1). Nový původ grantu
`class`, štítek „always prepared (<Třída>)“. Klíč = úroveň v TÉ třídě (Fighter 5
/ Paladin 1 nemá Divine Smite). Do limitu připravených kouzel se nepočítají a
řádek se neduplikuje, když je hráč připraví také — jako u podtříd. Kouzlo se
sesílá s vlastností a Hit/DC té třídy a umisťuje se jako kouzlo té třídy
(Warlock: pact pravidla D189). Free casty (Hunter's Mark, Divine Smite, Find
Steed, Find Familiar, Contact Other Plane) přijdou v dalším tasku; `usage` je
zatím null. Bard `expanded` (Magical Secrets) se nečte, patří do Manage Spells.

## D193 — A-S2: volná seslání class always-prepared kouzel

Zdroj: task A-S2, pravidla 2024 PHB určil Daniel. Schéma beze změny (48).

Záznam třídy žádný wrapper nenese, proto ruční tabulka `CLASS_FREE_CASTS`
(třída|kouzlo → usage) v `subclassPreparedSpells.ts`:
- Ranger Hunter's Mark: `resource`, cost 1, Favored Enemy (existující boxy).
- Druid Find Familiar: `resource`, cost 1, Wild Shape (existující boxy).
- Paladin Divine Smite / Find Steed, Warlock Contact Other Plane: 1× za Long Rest.
  Počítadlo vlastní feature přes `SHARED_OWNERS` (klíč = název třídy): Paladin's
  Smite, Faithful Steed, Contact Patron — boxy jsou i ve Features & Traits.
Všech pět je i slotem: `ALSO_CASTABLE_WITH_SLOT` má Ranger, Paladin, Warlock,
Druid (CAST řádek zůstává). Bard Power Words, Speak with Animals a Mending bez
volného seslání. `alsoCastableWithSlot.test.ts` prochází i záznamy tříd.

## D194 — Kniha RHW, dedupe reprintů podtříd, Dark Gift featy

Zdroj: task D194, rozhodnutí Daniela 26. 9. 2026 (průzkum REPORT-KNIHY.md).
Schéma beze změny (48).

- **RHW celá kniha** v ALLOWED_SOURCES (extract, validate, subclassData.ts).
  FRHoF a SCC ne.
- **Dedupe reprintů podtříd (Q7).** `reprintedAs` podtřídy se porovnává jako
  4dílné uid `shortName|className|classSource|source` v extrakci i ve validate.
  Podtřída s načteným cílem vypadne i se svými features; s nenačteným cílem
  (Bladesinging → FRHoF) zůstane v datech a app ji dál skrývá (`!reprintedAs`).
- **Dhampir|RHW zůstává venku** (chybí `edition`, filtr species beze výjimky).
- **Bladesinging|TCE se neodkrývá**, čeká na FRHoF.
- **Dark Gift featy (DG).** Pravidlo knihy: DG místo Origin featu. App dnes volbu
  Origin featu nikde nenabízí, proto žádný DG picker. Backgroundy RHW: Haunted
  One a Investigator dávají svůj pojmenovaný feat (alternativa „any Dark Gift“
  se ignoruje, výměna je pozdější task); Mist Wanderer a Spirit Medium (jen DG)
  se v pickeru nenabízejí.
- **Prerekvizita `campaign` je vždy splněná** (app kampaně nesleduje, DG pravidlo
  už chce svolení DM). Picker ji ukazuje jako poznámku („Ravenloft campaign“) a
  DG featy nese štítkem „Dark Gift“. Týká se i 13 EFA Dragonmark featů; jejich
  `exclusiveFeatCategory` se proto vyhodnocuje (žádný jiný feat té kategorie).

## D195 — Smysly z class a subclass features

Zdroj: task D195, 26. 9. 2026. Navazuje na D176, D194. Schéma beze změny (48).
Smysly jsou jen v textu features, proto ruční tabulka `CLASS_SENSE_GRANTS`
(`grantedSenses.ts`), podtřídy přes jméno A zdroj (`hasSubclassBySource`, úroveň
3 dle D176). Provenance „from class feature (Name)“.

- **Pevné (největší vyhrává):** Ranger XPHB 18 Feral Senses → Blindsight 30;
  Twilight Domain|TCE Eyes of Night → Darkvision 300 (data L1, app od 3, D176);
  Shadow Sorcery|RHW 3 Eyes of the Dark (uvnitř Power of Shadow) → Darkvision
  120 + Blindsight 10.
- **Aditivní darkvision (nové pravidlo):** Gloom Stalker|XPHB 3 Umbral Sight
  a Warrior of Shadow|XPHB 3 Shadow Arts (podfeatura „Darkvision“; provenance
  „Shadow Arts“). Text zní „if you already have Darkvision, its range increases
  by 60“, ne „větší z obou“: hodnota = největší jiný (neaditivní, nezadržený)
  zdroj + 60, bez jiného zdroje 60. Tím vždy vyhraje max; ostatní řádky
  breakdownu „does not exceed“ ji. Dvě aditivní se navzájem nesčítají.
- **Mimo:** Wild Heart Aspect of the Wilds (Owl) — volba bez pickeru a
  úložiště; Watchers Mortal Bulwark — dočasný buff na 1 minutu; Diviner The
  Third Eye — dočasná volba do odpočinku; Scribes Manifest Mind — smysl patří
  vyvolané mysli, ne postavě.

## D196 — Pool existuje, když ho dává tabulka třídy, ne až když ho někdo utrácí

Zdroj: task D196, 26. 9. 2026. Navazuje na 9b1, D191, D194. Schéma beze změny (48).

- **Problém A:** `computeCharacterResources` zakládal pojmenovaný pool jen přes
  `consumes` nějaké držené featury. Beasts of Ill Omen (Shadow Sorcery|RHW 6)
  utrácí 3 Sorcery Points jen v próze; bez Metamagic volby pool chyběl a USE u
  Summon Beast byl vypnutý s „not known“.
- **Oprava A:** druhá, doplňková cesta: kterékoli z 8 jmen poolů, které má
  vlastní class/subclass tabulka postavy na její úrovni jako číslo > 0
  (`tableGrantedPools`, stejné `lookupInTableGroups` jako maximum), pool založí.
  Pomlčka v buňce (Sorcerer 1) nic nezakládá. Cesta přes `consumes` zůstává
  (pool z featu/předmětu bez tabulky).
- **Problém B se nepotvrdil:** USE u Summon Beast nečte `consumes`, ale cenu
  z `resource` wrapperu v additionalSpells (`freeCastCounter` → cost 3) a
  odečítá ji celou (`spendResource`, `canSpendResource`). Ruční tabulka cen
  proto nevznikla — neměla by čtenáře: řádek featury v Actions `consumes.amount`
  nečte nikdy, jen ±1 na poolu. Ostatní prózové utrácení (23 featur) je v
  DATA.md.

## D197 — Strength of the Grave: počítadlo 1/Long Rest přes „use this benefit“

Zdroj: task D197, 26. 9. 2026. Navazuje na D119, D194, D195. Schéma beze změny (48).

- **Kde byla mezera:** jen v regexu, ne v dělení. Žádný mechanismus nedělí
  pojmenované `entries` podzáznamy na samostatné záznamy; „Eyes of the Dark“
  je jen řetězec v ruční tabulce `CLASS_SENSE_GRANTS` (D195). resources.ts vidí
  celý záznam „Power of Shadow“ (s rest tagem), ale `EXPENDED_USES`,
  `SINGLE_USE_RECHARGE` a `SINGLE_USE_RECHARGE_RESTS` znaly jen „do so / use it
  / use this feature“, ne „can't use this benefit again“.
- **Oprava:** všechny tři regexy navíc berou „use this benefit“. V datech jsou
  přesně 2 výskyty: Power of Shadow|RHW a Ritual Caster|XPHB (Quick Ritual) —
  oba dostanou 1 použití / Long Rest. Ostatní odlišné formulace jsou v DATA.md,
  regex je nebere.
- **Jméno (rozhodnutí uživatele):** počítadlo je pod jménem záznamu „Power of
  Shadow“ a box je na jeho řádku ve Features & Traits (stejně jako Ritual
  Caster na řádku featu). Žádný alias ani dělení podzáznamů.

## D198 — Podmíněné odolnosti: 5 rysů tříd a ruční tabulka featů

Zdroj: task D198, 26. 9. 2026. Navazuje na D70, D76. Schéma beze změny (48).

- **Přidáno do `FEATURE_DAMAGE_RESPONSES`** (zobrazeno s podmínkou, nikdy se
  nepočítá, D76): Superior Defense (Monk 18, vše kromě Force), Umbral Form
  (Shadow Sorcery 18, vše kromě Force a Radiant), Full of Stars (Circle of the
  Stars 14, B/P/S), Aura of Warding (Oath of the Ancients 7, jen vlastní
  odolnost postavy, ne spojenci), Rage of the Gods (Zealot 14,
  Necrotic/Psychic/Radiant).
- **Nová tabulka `FEAT_DAMAGE_RESPONSES`:** featy dostávají odolnost jen přes
  strukturované `resist` (`buildFeatGrants`); Boon of the Night Spirit ho nemá
  (jen próza). Kontrola feats.json našla jen tento jeden feat; Elemental Adept,
  Poisoner, Touch of Death a Boon of Irresistible Offense odolnost ignorují,
  ne dávají. Ruční záznam se použije jen když feat nemá strukturované pole, takže
  se nic nedvojí.
- **Rage of the Wilds zůstává vynechán:** odolnost závisí na volbě
  Bear/Eagle/Wolf, kterou aplikace neukládá (stejný důvod jako Storm Herald,
  The Genie, Four Elements, Circle of the Land).

## D199 — Kniha SCC: kouzla a předměty, featy skryté, backgroundy a Owlin venku

Zdroj: task D199, 26. 9. 2026. Mění D194 („SCC ne“) pro SCC; FRHoF dál venku.
Schéma beze změny (48).

- **SCC v ALLOWED_SOURCES** (extract-data.js, validate-data.js). Kopie
  v subclassData.ts beze změny — SCC nemá žádnou podtřídu.
- **Kouzla (5) a předměty (18)** bez omezení, stejný filtr jako ostatní knihy.
  Třídy kouzel z gendata (XPHB/EFA třídy), žádná nová cesta.
- **Backgroundy SCC (5) se neextrahují:** `EXCLUDED_BACKGROUND_SOURCES = ["SCC"]`
  jen v kroku backgroundů, podle vzoru ALLOWED_CLASS_SOURCES. Jsou 2014 (bez
  `ability`, bez origin featu); ALLOWED_SOURCES je jeden seznam pro všechny
  kategorie, proto výjimka zvlášť.
- **Featy Strixhaven Initiate a Strixhaven Mascot** jsou ve feats.json, ale
  v HIDDEN_FEAT_KEYS (featAsiData.ts): každý potřebuje vlastní picker (volba
  koleje s 5 bloky `additionalSpells`; Mascot vyvolává SCC tvory). Pickery jsou
  další task. validate-data hlídá, že SCC featy jsou přesně tyto dva názvy.
- **Owlin|SCC vypadne sám** — nemá `edition`, stejný filtr species jako
  Dhampir|RHW (D194); ověřeno po extrakci (SCC species 0), bez výjimky.

## D200 — Strixhaven Initiate je hratelný; výběr jednoho z pojmenovaných bloků

Zdroj: task D200, 26. 9. 2026. Zpřesňuje D199 (Initiate už není skrytý).
Schéma beze změny (48) — nové pole je nepovinné.

- **Strixhaven Initiate odstraněn z HIDDEN_FEAT_KEYS.** Je to běžný feat na
  úrovni ASI (bez kategorie Origin, D19: featy se nefiltrují podle kategorie).
  Strixhaven Mascot a Boon of Siberys zůstávají skryté a mimo rozsah.
- **`FeatChoiceDetails.blockName`** drží jméno zvoleného bloku `additionalSpells`
  („Quandrix 2“); kolej je jeho prefix. Picker je dvoukrokový: kolej (5), pak
  dvojice cantripů (3 bloky, zobrazené jako „Druidcraft + Mage Hand“), plus
  schopnost (int/wis/cha do existujícího `chosenAbility`, D57).
- **Zbytek jede existující cestou:** Initiate je ve `FILTER_CHOICE_FEAT_KEYS`
  (1. úroveň = `filterChoiceSpells`, 1/Long Rest bez slotu i se slotem,
  D21/D70/D73); pevné cantripy čte `extractFixedFeatSpells` jen ze zvoleného
  bloku (`NAMED_BLOCK_FEAT_KEYS`). Změna koleje zahodí vybrané kouzlo 1. úrovně
  (jiný seznam tříd). `CLASS_NAME_LOOKUP` získal `bard`.
- **Nedokončená volba (D57/D58):** bez `blockName`/`chosenAbility` feat nic
  neuděluje, wizard krok nejde dokončit a sheet ukáže „college“/„ability“ jako
  nevybrané.
- Mechanismus bloků je připravený pro Boon of Siberys (přidat klíč do
  `NAMED_BLOCK_FEAT_KEYS` a odskrýt), ale to se v D200 nedělá.

## D201 — Kniha FRHoF v omezeném rozsahu

Zdroj: task D201, 26. 9. 2026. Mění D194 („FRHoF celá“) a dřívější „jazyky
FRHoF ano“: uživatel nehraje ve Forgotten Realms. Schéma beze změny (48).

- **FRHoF ve všech třech kopiích ALLOWED_SOURCES** (extract-data.js,
  validate-data.js, subclassData.ts).
- **Bere se:** 8 podtříd (56 featur), 19 kouzel, 27 předmětů (24 item + 3
  baseitem; frakční Trinkets a Thayan Spell Tattoo zůstávají), featy kategorií
  EB (13) a G (5 z 13).
- **Nebere se:** backgroundy (`EXCLUDED_BACKGROUND_SOURCES`), jazyky
  (`EXCLUDED_LANGUAGE_SOURCES`), všech 8 featů kategorie O a G featy, jejichž
  prerekvizitou je vyřazený O feat (`EXCLUDED_FEAT_KEYS`): Dragonscarred, Enclave
  Magic, Harper Teamwork, Lordly Resolve, Order's Resilience, Purple Dragon
  Commandant, Zhentarim Tactics a Spellfire Adept (jediný nefrakční — vyžaduje
  Spellfire Spark). D19 by je jinak ukazovalo trvale zablokované.
- **Cold Caster** je ve feats.json, ale v HIDDEN_FEAT_KEYS: dva nepojmenované
  alternativní bloky `additionalSpells`, jeden s filtrem „jiný cantrip Wizarda“;
  žádný existující picker to nepokrývá. Nový picker je další task.
- **Bladesinging|TCE** už není v classes.json (odstraněn jako reprint stejně
  jako Blade of Disaster|TCE); aplikace nabízí Bladesinger|FRHoF.
- Deities a bastiony extrakce nečte; jazyky, backgroundy a O featy mají v
  validate-data hlídaný počet 0 / žádná kategorie O.
- Prózní udělení proficiencí nových podtříd (D176) je další task.

## D202 — Proficience z featů a druhů RHW/FRHoF jsou ve strukturovaných polích

Zdroj: task D202, 26. 9. 2026. Oprava D176/DATA.md: Aberrant Anatomy, Boon of
Terror, Echoing Soul, Symbiotic Being a druhy Lupin, Reborn nejsou „próza“.
Schéma beze změny (48).

- **Už fungovalo:** pevné `skillProficiencies` (`{perception:true}`) přes
  `featFixedSkillProficiencyNames`; `{any:N}` a `{choose:{from}}` u featů přes
  `featProficiencyChoiceShape` + `FeatSubChoicePicker` (D179); jazyk `{any:1}`;
  druhy Lupin (`choose`) a Reborn (`any`) přes `SpeciesSkillPicker` (D81/D82).
- **Opraveno:** nový tvar **pevné expertise** `expertise:[{perception:true}]`
  (dosud jen `{anyProficientSkill:N}`). `featFixedExpertiseSkills` /
  `featFixedExpertiseNames` → expertise ve `computeSkill` se zdrojem `feat
  (název)` (D44); pevná expertise se nepočítá jako výběr (žádná „čeká na volbu“
  poznámka) a žádný výběr expertise (feat ani třída) tu dovednost znovu
  nenabízí (`heldExpertise`, `fixedExpertise` ve wizardu).
- **Echoing Soul: text přebíjí data.** Data říkají `{any:1}`, text „two skills
  of your choice“ → 2 dovednosti (`SKILL_COUNT_FROM_TEXT` v featEffects.ts).
  Expertise (1 výběr) se ukládá jako u Skill Expert; přeučení po Long Rest se
  nemodeluje.
- Bez nového pole ani změny schématu. Mimo rozsah zůstávají prózní podtřídy
  (Bladesinger, Knowledge, Banneret, Noble Genies, Moon, Spirits, Reanimator).

## D203 — Prózní proficience z podtříd RHW/FRHoF

Zdroj: task D203, 26. 9. 2026. Navazuje na D176, D177, D178, D202. Podklad:
DATA.md (pasáže RHW a FRHoF).

- **Pevné granty** (`FEATURE_GRANTS`): Bladesinger — nová varianta zbraňového
  grantu `category` s `melee` a `noneOfProperties` („Martial melee weapons
  without the Two-Handed or Heavy property“), jeden zdroj pro kartu i útoky
  (D178); College of Spirits — Playing Cards jen jako proficience, do inventáře
  nic; Reanimator — Alchemist's Supplies, náhradní slot `artificerSubclass`
  (D176) pokrývá „už máš → jiný artisan's tool“ beze změny kódu.
- **Volby** (vzor D177): dovednost Bladesinger, Banneret, Oath of the Noble
  Genies, College of the Moon (1 z výčtu); Knowledge Domain 2 dovednosti
  s expertise — `choice.count` + `choice.expertise`; nabízí i dovednost, kterou
  postava už má (hodnota je expertise), expertise se neukládá zvlášť a žádný
  jiný expertise picker ji nenabízí. Knowledge: 1 artisan's tool
  (`toolChoices`, `knowledgeDomain`); Banneret: 1 jazyk standard/rare
  (`languages`, `banneret`; výměna po Long Rest se nemodeluje).
- **Unfettered Mind** (Knowledge 6): proficience v Int záchranách, zdroj
  „subclass (Knowledge Domain)“. Má-li ji postava odjinud, žádný picker —
  v rozpisu záchrany poznámka „Unfettered Mind: already proficient in
  Intelligence saves — choose another save (not tracked)“.
- **Oprava mezery D202:** třídní Expertise krok (tvorba, level-up, Edit
  Character — všechno jeden wizard) dostával celý seznam dovedností; teď bez
  pevné expertise (Scout, featy, Knowledge). Feat picker (`heldExpertise`) ji
  vylučoval už dřív, nově i volby Knowledge. Manage Feats jako samostatný tok
  neexistuje.
- **Úložiště:** schéma 49, migrace 48→49 jen tag (nové `grantedBy`:
  `bladesinger`, `knowledgeDomain`, `banneret`, `nobleGenies`,
  `collegeOfTheMoon`; jazyk `banneret`; nástroj `knowledgeDomain`).

## D204 — Kouzla featů Dark Gift, Boon of Revelry, Telepathic/Telekinetic; schopnost znamení

Zdroj: task D204, rozhodl Daniel 27. 9. 2026. Schéma beze změny (49).

1. **Výběr „Spellcasting ability“** (Int/Wis/Cha, ukládá se do `chosenAbility`,
   D57) pro 17 featů: 5 Dark Gift s kouzly + 12 znamení. Pravidlo z dat, ne
   seznam jmen: vybíratelný feat, `ability.choose` uvnitř `additionalSpells`,
   žádná volba v horním `ability`, mimo rodinu Magic Initiate a featy
   s pojmenovanými bloky. Ve `FeatSubChoicePicker` (tvorba, level-up, Edit
   Character, origin feat pozadí). Povinný: blokuje krok featAsi;
   `missingFeatSubChoices` hlásí `ability`.
2. **featSpells.ts:** 5 Dark Gift dostává stejné zacházení jako znamení
   (pevné granty, schopnost = `chosenAbility`); jmenná stráž `isMarkFeat`
   nahrazena pravidlem z bodu 1. Boon of Siberys (skrytý) a Magic Initiate
   dál nic.
3. **Boon of Revelry, Telepathic, Telekinetic:** kouzlí schopností, kterou
   feat zvyšuje (`chosenAbility`), stejně jako „inherit“ u Fey-Touched.
   U Revelry text mlčí — Danielovo rozhodnutí.
4. **Užití:** Augury, Alter Self, Beast Sense, Speak with Animals (každé
   zvlášť), Detect Thoughts — 1× zdarma za Long Rest a lze se sloty
   (`ALSO_CASTABLE_WITH_SLOT`). Otto's Irresistible Dance: data holá, text
   „once without a spell slot … Long Rest“ → ruční tabulka
   `FEAT_BARE_GRANT_USAGE` + se sloty. Triky bez termínu. Doplňky (bez
   komponent, Second Skin bez koncentrace, Revelry, Touch of Death, neviditelná
   ruka) zůstávají textem.
5. **`computeFeatSpellcasting`:** feat bez vyřešené schopnosti se přeskočí;
   jeho kouzla nesou důvod D43 („spellcasting ability not chosen yet“),
   ostatní featy si čísla drží.
6. Bez změny schématu.

## D205 — Dark Gift místo origin featu u každého backgroundu

Zdroj: task D205, rozhodl Daniel 27. 9. 2026. Navazuje na D156, D179, D194.
Schéma 50.

1. **Pravidlo (RHW):** „With the DM's permission, whenever you would gain a feat
   from the Origin category, you can instead gain a Dark Gift feat.“ Nabízí se
   u **všech backgroundů**, ne jen u čtyř z RHW (Daniel 27. 9.). Human
   Versatile (origin feat druhu) mimo rozsah.
2. **Mist Wanderer a Spirit Medium** (jen `anyFromCategory` DG) se nabízejí;
   `BackgroundEntry.originFeat` je `null` a krok Background čeká na výběr
   Dark Gift featu. Ostatní backgroundy mají pojmenovaný feat jako výchozí.
3. **Úložiště:** `CharacterBackground.originFeatOverride?: {name, source}`.
   `featInstances` ho čte místo odvozeného featu — jediné místo, přes které
   jdou všichni čtenáři (D156). Změna backgroundu override i podvolby featu
   backgroundu maže; změna override maže podvolby. Schéma 50, migrace 49→50
   jen tag; staré postavy beze změny.
4. Podvolby efektivního featu zůstávají podle D179 neblokující.
5. Nahrazuje body D194 „alternativa ‚any Dark Gift‘ se ignoruje“ a „Mist
   Wanderer a Spirit Medium se v pickeru nenabízejí“.

## D206 — Kostky leveled kouzel ve sloupci Effect (R8a)

Zdroj: zadání R8a, 27. 9. 2026. Navazuje na D21, D189, D68. Tvar dat v DATA.md
„Leveled spell dice“.

1. **Řádky kostek:** každý tag `{@damage X}` z `entries` (i vnořených), v pořadí
   textu, každý na vlastním řádku; `{@dice X}` jen u kouzel s `{@scaledice}`.
   Jiné `{@dice}` (Bless, Confusion, Chaos Bolt) se neukazují. Čtou se tagy,
   ne próza kolem nich — D21 tím není porušen.
2. **Úroveň L:** hodnota rovná základu tagu `{@scaledamage|scaledice
   BASES|MIN-MAX|INC}` se nahradí základ + (L − MIN) × INC. Stejná kostka se
   sčítá (8d6 → 10d6), čísla se sčítají (Heal 70 → 80). Základ bez tagu v
   `entries` je vlastní řádek. Jiná velikost kostky → text „základ + k×INC“.
3. **Text pod kostkami:** typy z `damageInflict`, jinak podmínky; u kouzla s
   `miscTags` HL a `{@scaledice}` „Healing“. Modifikátor sesílatele se k léčení
   nepřičítá (jen v próze, D21).
4. **Tlačítko hodu:** řádek „NdM“ nebo „NdM + K“; cokoli jiného (Chaos Bolt
   „2d8 + 1d6“) je jen text, nikdy částečný hod.
5. **Která úroveň:** Spells tab — CAST řádek úroveň své sekce (D189 pact řádek s
   odznakem na úrovni pact slotu, Warlock 5 Hellish Rebuke = 4d10); USE a label
   řádky vlastní úroveň kouzla. Actions tab vlastní úroveň kouzla. Cantripy
   beze změny (`scalingLevelDice`).
6. **Ice Storm (XPHB)** má ve scale tagu základ 2d8, `entries` i kniha 2d10 —
   extrakce ho opravuje na 2d10 (D68), validate-data to hlídá.
7. Upcast řádky pod vyššími sekcemi jsou R8b; výpočet `leveledSpellDice(detail,
   slotLevel)` bere libovolnou úroveň.

## D207 — Upcast řádky ve Spells tabu (R8b)

Zdroj: zadání R8b, 27. 9. 2026. Navazuje na D189, D190, D206.

1. Kouzlo s CAST řádkem (pravidla beze změny) a neprázdným `entriesHigherLevel`
   dostane další CAST řádek v každé vyšší sekci L (`detail.level < L <= 9`),
   kde postava má běžný slot (`ordinarySlots[L-1] > 0`) — i bez scale tagu
   (Magic Missile, Scorching Ray): Effect zůstává základní, mění se jen
   rozbalený text. Kouzlo bez `entriesHigherLevel` (Shield, Mage Armor) žádný
   upcast řádek nedostane.
2. Upcast řádek nese odznak vlastní úrovně kouzla, `castWithSlot: true`, akci
   `cast`, klíč `${spellKey}#cast@${L}`; Effect počítá na L stávající cestou
   (`spellEffect` podle `section.key`), CAST utrácí slot úrovně L stávající
   cestou (`castSpell` podle `section.key`) — nic nového.
3. Žádný upcast pro USE a label řádky, cantripy, nenalezená kouzla a vybraná
   kouzla označená `unavailable` (D106).
4. Pact Magic beze změny (D189): s pact sloty a bez běžných slotů žádné extra
   řádky (pact sekce už je na své úrovni). Při obou poolech jdou upcast řádky
   jen do běžných sekcí, protože CAST tam stojí ve vlastní úrovni kouzla.
5. Řazení v každé sekci (pact nevyjímaje): řádky bez odznaku první (podle
   jména), pak odznačené podle úrovně odznaku vzestupně, pak podle jména.
6. `leveledSpellDice` slučuje shodné řádky po přepočtu do jednoho (Enervation,
   Backlash, Wall of Light místo dvou stejných řádků jeden).
7. Hod ze škálovaného léčení (`isScaledHealing`) je v historii hodů i
   aria-labelu tlačítka „healing", ne „damage" (`SpellDamageLine`).

## D208 — Panel Manage Spells na listu (R9a)

Zdroj: zadání R9a, 27. 9. 2026. Navazuje na D46, D62, D104, D106, D116, D134,
D163, D192.

1. Tlačítko „Manage Spells" ve Spells tabu otevírá sdílený drawer pro KAŽDOU
   sesílající třídu (známé i připravované kouzla stejně). Každé kliknutí se
   ukládá hned do `Character.spellChoices`; beze změny schématu.
2. Kontrolují se jen POČTY (`computeSpellCounts`), nikdy kdy se smí kouzlo
   vyměnit. Panel smí mít méně výběrů než maximum; plný čítač zakáže další
   Prepare/Add.
3. Čítač „Prepared" pro všechny třídy, i known castery (terminologie 2024).
   Počítají se jen výběry třídy ze `spellChoices`; always-prepared (D62/D192)
   a výběry podtřídy (subclassSpellChoiceData.ts) ne.
4. Always-prepared a výběry podtřídy jsou v „Prepared Spells" jen ke čtení
   (šedý štítek); výběry podtřídy se dál mění v Edit Character. Kouzla druhů,
   featů a volitelných schopností se v panelu neukazují.
5. Pool je jedna funkce (`classSpellPool.ts`: seznam třídy + D46 rozšíření +
   `expanded` featů), kterou používá SpellPicker v průvodci i panel.
6. Hledání, filtry úrovní a rozbalené řádky jsou stav panelu (D116).

## D209 — Bard Magical Secrets rozšiřuje pool (R9b)

Zdroj: zadání R9b, 28. 9. 2026. Navazuje na D46, D208.

1. `additionalSpells[].expanded` třídy (data: jen Bard XPHB) se čte strukturálně,
   ne tabulkou ani jménem třídy: dotaz `{"all": "level=…|class=…"}` → úrovně
   kouzel + seznamy tříd. Číselný klíč je brána podle úrovně ve třídě; klíč
   `sN` vlastní bránu nemá, drží ho filtr slotů.
2. Kouzla se přidají do sdíleného poolu (`classSpellPool.ts`, vstup `classLevel`);
   duplicita podle name|source, kouzlo už ze seznamu Barda se neoznačuje.
3. Kouzla přidaná jen touto cestou nesou `viaClassExpanded` a šedý štítek
   „Magical Secrets" v Add Spells, Prepared Spells i ve SpellPickeru. Výběry se
   ukládají do `spellChoices` Barda a sesílají s jeho vlastností; beze změny
   schématu.
4. Kantripy se nenabízejí. Odebrání úrovně pod 10 se neřeší: výběry z cizích
   seznamů zůstanou v `spellChoices`.

## D210 — Krok Spells v průvodci používá sekci třídy z panelu Manage Spells (R9c)

Zdroj: zadání R9c, 28. 9. 2026. Navazuje na D208, D209.

1. Krok Spells ve všech režimech průvodce (tvorba, Edit Character, level-up)
   vykresluje `ClassSpellsManager` přímo v panelu kroku, bez Spell Slots a Pact
   Magic. Stav průvodce (`spellChoices: SpellPick[]`) a uložená postava se nemění.
2. Next zůstává zablokované, dokud počty nejsou přesně splněné
   (`isCompleteSpellChoices`); na listu stačí méně.
3. Kouzla „always prepared" třídy a podtřídy jsou v Prepared Spells se štítkem;
   seznamy „Always prepared from …" zanikly. Výběr podtřídy
   (`SubclassSpellChoicePicker`) zůstává pod sekcí.
4. `SpellPicker` a `AlwaysPreparedSpellsList` odstraněny i s testy.

## D211 — R10 Inventory (Daniel 28. 9.)

R10 rozdělen na R10a (panel Manage Inventory, veškeré ovládání inventáře
přesunuto do panelu) a R10b (záložka Inventory: tabulka, filtry). ADD v panelu
přidá vždy 1 kus a sloučí se se stejným obyčejným řádkem; odebírá se jen v My
Inventory (REMOVE). Množství −/+ s editovatelným číslem. Add Items ukáže nejvýš
20 výsledků abecedně s poznámkou o zbytku. Pro R10b: sloupec Active
(zaškrtávátko = Equip/Put down) jen u věcí, které jde nasadit; filtry Equipment
= jde nasadit, Attunement = vyžaduje naladění, Other possessions = zbytek; Notes
= způsob držení (held/worn/two-handed), attuned, requires attunement + podmínka,
custom; počet naladění v hlavičce záložky vedle peněz i v panelu nad My
Inventory; ▸ popis předmětu i v záložce. Formulář custom předmětu se v R10
nerozšiřuje (rozšíření = R14a–d).

## D212 — Záložka Extras a panel Manage Extras (R11a)

Zdroj: zadání R11a, 28. 9. 2026. Navazuje na D68, D104, D106, D116, D163, D208,
D211.

1. Nová poslední záložka „Extras" (vždy viditelná): pills All/Familiar/Wild Shape,
   tlačítko MANAGE EXTRAS (jen když má postava aspoň jednu kategorii a list dostal
   editační callbacky), tabulka NAME · AC · HIT POINTS · SPEED · NOTES. Jméno
   otevře stat block ve sdíleném draweru.
2. Postava má nejvýš JEDNOHO familiara. V panelu je tlačítko ADD, když žádný není,
   a REPLACE, když už jeden je; forma, kterou familiar právě má, nese šedý štítek
   „Current". Kategorie Familiar = Find Familiar v celkovém seznamu kouzel;
   pool je `familiarFormOptions`, formy z Pact of the Chain nesou štítek.
3. Wild Shape: sloupec HIT POINTS říká „Uses your HP" (2024: druid v Divoké podobě
   si drží vlastní životy, žádný panel). Kategorie Wild Shape =
   `wildShapeLimitsFor(classes) !== null`.
4. Formy Wild Shape se dají měnit v průvodci i v panelu (`setWildShapeForms`,
   beze změny schématu). Kontrolují se jen POČTY („Known forms: X / N", plný čítač
   zakáže další ADD); kdy smí být forma vyměněna, se nehlídá (D104/D106).
5. Sekce Familiar a Wild Shape forms z Features & Traits zmizely; chyba načtení
   beasts.json, hláška o nerozpoznané formě a oznámení o překročení počtu (D106)
   jsou nad tabulkou v Extras.
6. `beasts.json` se načítá i pro třídu s Wild Shape bez uložených forem (panel
   nabízí formy). Initiative ve stat blocku = Dex modifikátor plus proficiency
   bonus podle CR u tvorů s `initiative: { proficiency: 1 }` (DATA.md).
7. Hledání a filtry v tabu i v panelu jsou stav komponenty (D116).

## D213 — Životy familiara a Manage Extras pro uložené extras (R11b)

Zdroj: zadání R11b, 28. 9. 2026. Navazuje na D9, D43, D55, D110, D116, D212.

1. Familiar má VLASTNÍ životy, oddělené od postavy: maximum = průměrné HP jeho
   stat blocku (`beastAverageHp`), žádné pole pro ruční přepsání (D9/D55). Formy
   Wild Shape dál říkají „Uses your HP".
2. Uloženo na `CharacterFamiliar`: `currentHp` a `temporaryHitPoints` (nezáporná
   celá čísla, schéma 51, migrace jen tag). Chybějící `currentHp` = plné životy,
   chybějící/0 `temporaryHitPoints` = žádné.
3. Poškození, léčení a dočasné životy používají stejná pravidla jako postava
   (`applyDamage`, `applyHealing`, `grantTemporaryHitPoints`, D110): poškození bere
   nejdřív dočasné, léčení nepřekročí maximum, dočasné se nesčítají. Death saves
   familiar nemá.
4. Na 0 HP se familiar podle pravidel ztratí — appka jen ukáže text „At 0 HP the
   familiar disappears. Resummon it when you cast Find Familiar again." a
   familiara sama nemaže.
5. Plné životy (dočasné vymazány): Long Rest, ADD/REPLACE formy v Manage Extras
   (nová forma vždy začíná čerstvá — `setFamiliar` obě pole zahodí), tlačítko
   RESUMMON. Short Rest nic nemění.
6. Nelze-li stat block familiara určit (načítání, chyba načtení, uložená forma
   není legální), životy nejdou upravit a ukáže se `UnresolvedValue` (D43: neznámé
   se nečte jako 0).
7. UI: buňka HIT POINTS familiara v Extras je tlačítko „current / max" (+ „+N temp"
   šedě, dokud dočasné životy existují); otevře drawer „<jméno> — Hit Points"
   s panelem Heal / částka / Damage / Temp, RESUMMON a nápovědou. Částka je
   lokální stav, postava se zapisuje jen kliknutím na tlačítko (D116).
8. Opravená mezera z D212: tlačítko MANAGE EXTRAS se zobrazí i tehdy, když má
   postava uloženého familiara nebo formu Wild Shape, ale kategorie už není
   dostupná (postava ztratila kouzlo/třídu); panel pak ukáže jen Current Extras
   s DELETE, bez sekce Add an Extra.

## D214 — Conditions (R12)

Conditions (R12): texty stavů z 5etools XPHB (data/conditions.json). Uloženo v play.conditions + play.exhaustion (1–6). Long Rest sníží Exhaustion o 1 (pravidla 2024). Nic se nepřepočítává: postih Exhaustion (−2 d20 a −5 ft za úroveň) jen jako text ve štítku; Exhaustion 6 ani 0 HP nic automaticky nedělají — jen text pravidla. Rozhodl Daniel 28. 9.

## D215 — Manage Feats (R13)

Manage Feats (R13): R13a přidání/odebrání ručního featu (grantedFeats, origin 'manual', štítek „Added manually“), R13b úprava voleb v panelu. Featy z úrovní a z backgroundu jsou v panelu zamčené se štítkem „From Background“ / „From level N“ (úroveň postavy, ne třída — u multiclassu nejde určit); úrovně vzaté jako ASI se ukazují jako zamčený řádek „Ability Score Improvement“. Výměna featu na úrovni se v panelu nedělá (zůstává v Edit Character). Fighting Style z třídy jako zamčený řádek „From <Class>“, pokud jde čistě spárovat s featem FS. Rozhodl Daniel 28. 9.

## D216 — Rozšířený custom předmět (R14a)

Custom předmět má umět „všechno, co jde“ (Daniel 28. 9.): čísla, smysly, proficiency,
odolnosti/imunity (i vůči condition), feat, kouzlo, invokaci, bonusy familiara. Rozděleno
na R14a1 (seznam bonusů), R14a2 (fly/swim/climb, blindsight/tremorsense/truesight),
R14b–d; bonusy k vlastnostem (typ Belt of Giant Strength) jako samostatný R14e.
- Brána zůstává naladění (7h, e2b): předmět s naladěním platí jen naladěný, bez naladění
  platí vždycky, i v batohu. Žádné „nasazení“ pro worn/other.
- Číselné bonusy jsou seznam `bonuses` (cíl + částka), každý cíl nejvýš jednou; pět
  dřívějších polí `bonus*` převádí migrace (schéma 54).
- Max HP: pevné číslo, nebo „za každou úroveň“ (× celková úroveň postavy).
- Útok a damage: všechny útoky zbraní, ne kouzla ani unarmed strike.
- Rychlosti fly/swim/climb a smysly blindsight/tremorsense/truesight (R14a2): dosah ve
  stopách, platí nejvyšší ze všech zdrojů, nesčítají se.
- Bonus ke skillu zvedá i jeho pasivní hodnotu (pravidla); cíl „Passive …“ jen pasivní.

## D217 — Custom předmět: proficiency a obrany (R14b)

Daniel 29. 9.:
- Proficiency z předmětu: kategorie zbraní i konkrétní zbraň, zbroj (Light/Medium/Heavy/Shields),
  nástroj, jazyk, záchrana, skill. U skillu volba Proficient / Expertise; z více zdrojů platí
  nejvyšší stav.
- Zranitelnost vůči typu poškození jde nastavit vedle odolností a imunit.
- Imunita vůči condition: řádek „Immune:“ na kartě Defenses a poznámka u stavu v draweru
  Conditions. Stav jde zapnout dál, nic se nehlídá (rozhodnutí 11).
- Výhoda na záchranu proti condition jen jako poznámka pod Saving Throws.
- Brána jako D216 (naladění).

## D218 — Custom předmět přidává feat a invokaci (R14c1)

Daniel 29. 9.:
- Feat z předmětu: volby featu se ukládají u předmětu a zmizí s ním. V Manage Feats je zamčený
  se štítkem „From item (…)“, volby jdou měnit tam. Prerekvizity se nekontrolují (dárek od DM).
- Invokace z předmětu: jakákoli invokace, bez kontroly prerekvizit a třídy. Stejná invokace
  od Warlocka i z předmětu se počítá jednou. Metamagic a manévry z předmětu se nedělají.
- Kouzlo z předmětu je samostatný krok R14c2: at will / N× za Long Rest / Short Rest, úroveň
  seslání, DC a útok pevné z předmětu nebo vlastní. Nabití hůlek (charges) se nedělají.
- Brána jako D216 (naladění).

## D219 — Custom předmět dává kouzla (R14c2)

D219 (R14c2): Custom předmět může dávat kouzla. Použití at will / N× za Long Rest / N× za Short
Rest (Short Rest doplní i Long Rest), úroveň seslání od úrovně kouzla do 9 (kostky jako upcast
R8, řádek v sekci úrovně seslání se štítkem původní úrovně). DC a útok buď pevné z předmětu (dvě
nepovinná pole, chybějící potřebné číslo = důvod místo čísla), nebo vlastní: hráč zvolí Int/Wis/Cha
přímo u kouzla v předmětu (výběr jen tam, předvyplněný vlastností první kouzlící třídy). Kouzlo
z předmětu nejde seslat vlastními sloty. Cantrip vždy at will. Brána D216. Počitadlo zmizí
s předmětem.

Počitadlo se ukládá přímo na řádek inventáře (`spellUses`, klíč `jméno|zdroj` kouzla), stejně jako
naladění — odejde s předmětem, přežije odebrání či přesun jiných řádků a nový předmět začíná plný.

## D220 — Custom předmět dává bonusy familiarovi (R14d)

D220 (R14d): Custom předmět může dávat bonusy familiarovi: AC, max HP (pevně nebo za úroveň
postavy), útok, damage, všechny záchrany, rychlost chůze. Nové cíle v seznamu Bonuses. Platí jen
pro familiara v Extras (ne Wild Shape, ne výběr v Manage Extras a wizardu). Brána D216 — předmět
nese postava. Útok a damage se přepíšou přímo v textu akcí statbloku; drawer ukazuje řádek
Bonuses from items.

## D221 — Magické předměty z dat mění hodnoty vlastností (R14e1)

D221 (R14e1): Magické předměty z dat mění hodnoty vlastností. Platí jen předměty s naladěním a jen
naladěné — tím vypadnou lektvary, knihy Manual/Tome a Deck of Many Things (žádný naladění nemá).
Přičtení s maximem (maximum vytahuje extraktor z věty „maximum of N“, validate-data hlídá) po
základu, pozadí a featech, pak nastavení na N, jen když je vyšší (víc takových: platí nejvyšší).
Book of Vile Darkness (volba vlastnosti) nepodporován, jen nulový řádek v rozkladu. Wizard,
level-up, Edit Character a prerekvizity featů počítají bez předmětů. Custom předměty napojí R14e2
na stejný výpočet.

## D222 — Custom předmět nastavuje nebo zvyšuje vlastnosti (R14e2)

D222 (R14e2): Custom předmět může nastavit vlastnost na N nebo přičíst N s maximem (výchozí 20).
Jde do stejného výpočtu jako skutečné předměty (D221). Brána D216 — bez naladění platí vždy, na
rozdíl od skutečných předmětů, kde platí jen předměty s naladěním. Formulář: blok Ability scores.

## D223 — Texty pravidel v detailních panelech (R15)

D223 (R15): Drawery Saving Throws, Skills, Proficiencies a Senses (ozubené kolečko i klik na jednu
záchranu/dovednost) ukazují texty pravidel 2024 z 5etools (XPHB, nový soubor data/rules.json:
glosář variantrules, senses.json, skills.json). Všechny sbalené (▸). Nástroje a jazyky text nemají
(v XPHB glosáři žádné heslo není). Senses drawer vypisuje i Blindsight/Tremorsense/Truesight, které
postava má, se zdroji jako karta; smysly, které nemá, se nevypisují. Nic se tam needituje, žádné
override pole; dole věta, že extra bonus se přidá custom předmětem v Manage Inventory. Karta na
listu se nemění. Nový řádek kouzla custom předmětu začíná na „Use my own“ s předvybranou vlastností
první sesilatelské třídy (bez ní prázdná, řádek neplatný); uložená kouzla drží svou volbu. Beze
změny schématu.

## D224 — Tyrkysový plamen za kurzorem (R16)

D224 (R16): Za celou appkou (jedno pevné plátno v kořeni, za obsahem, bez zachytávání myši) hoří
měkký tyrkysový plamen, který sleduje kurzor a zanechává souvislou stopu. Je vidět jen na okrajích
mimo obsah: `<main>` (seznam, sheet i wizard) má neprůhozné pozadí, takže mezi kartami uvnitř sheetu
se plamen nezobrazuje. Výchozí stav je zapnuto. Vypínač „Flame: On/Off“ je v horní liště vedle
přepínače tématu a ukládá se do nastavení appky (`familliar:settings`, pole `flame`), ne do postavy.
Při `prefers-reduced-motion: reduce` se plátno vůbec nepřipojí (vypínač zůstává). Pozice myši a
částice žijí jen v proměnných komponenty a smyčka `requestAnimationFrame` se zastaví, když je karta
skrytá nebo kurzor mimo okno a žádná částice nežije — pohyb myši nikdy nepřekreslí React. Barvy jdou
z CSS proměnných (`--accent`, nová `--flame-hot`). Beze změny schématu.

## D225 — Wizard používá téma listu (W1, W-1)

D225 (W1): Celý wizard (všechny kroky, všechny režimy, pickery uvnitř) používá barvy, písma,
tlačítka, vstupy, checkboxy a pilulky listu, žádný vlastní vzhled. Seznamy uvnitř wizardu nemají
odrážky ani odsazení (vykreslený text pravidel `.mk-list` své odrážky drží).

## D226 — Vodorovná sticky lišta kroků, „ASI / Feat" (W8, W-1)

D226 (W8): Svislý seznam kroků nahradila vodorovná lišta „1. CLASS AND LEVEL · 2. SPECIES · …"
(velká písmena jen přes CSS, text v DOM zůstává). Aktuální krok: barva textu a 2px spodní akcent;
dosažitelné text-sub, nedosažitelné text-mute. Lišta je `position: sticky` nahoře (D116, žádný JS),
neprůhledná, popisky se nezkracují — když se nevejdou, seznam kroků se zalomí na další řádek. Krok
„Ability Score Improvement / Feat" se jmenuje „ASI / Feat".

## D227 — Skákání mezi kroky (W9, W-1)

D227 (W9): Každý dosažitelný krok v liště je tlačítko. Krok je dosažitelný, když jsou hotové všechny
viditelné kroky před ním — tedy dozadu kamkoli, dopředu jen tam, kam by došlo opakované Next.
Pravidlo hlídá i reducer (akce `goTo`), ne jen UI. Skok sám nic nemaže. V Edit Character je vše
dosažitelné; level up má stejné pravidlo nad svým zkráceným seznamem.

## D228 — Rozložení tlačítek, větší uložení (W10, W-1)

D228 (W10): Tlačítka jsou v liště vpravo i pod krokem. Cancel je tiché textové tlačítko, oddělené
mezerou od dvojice Back (obrys) + Next (plný akcent). Pod krokem Cancel úplně vlevo, Back + Next
úplně vpravo. Na Review nahrazuje Next tlačítko uložení (CREATE CHARACTER / SAVE CHANGES / SAVE
LEVEL N), plné a viditelně větší. Cíl: netrefit Cancel místo uložení.

## D229 — ASI/Feat zůstává samostatný krok (W11, W-1)

D229 (W11): Výběr ASI nebo featu zůstává vlastním krokem wizardu, neslučuje se s jiným.

## D230 — Hierarchie nadpisů a karty (W21, W-1)

D230 (W21): Nahoře krok má nadpis (heading font ~22px, 600, barva textu). Nadpisy sekcí (legend,
h3) jako nadpisy sekcí listu (13px, velká písmena, akcent). Skupiny obsahu jsou karty (surface,
linka, radius 12, padding 14/16, mezera 14); fieldsety wizardu se stylují jako karty, legenda uvnitř
karty. Tlačítka a vstupy radius 6–8, pilulky 14, bez stínů a přechodů.

## D231 — Potvrzovací dialog v appce při Cancel (W23, W27, W-1)

D231 (W23/W27): Sdílený modální dialog (`ConfirmDialog`), nikdy `window.confirm`. Bezpečná volba
plná a zaměřená, destruktivní obrys; Esc a klik na pozadí = bezpečná volba; fokus se vrací na
spouštěcí tlačítko. Cancel ve wizardu: „Cancel character creation?" / „Discard your changes?" /
„Cancel level up?", tlačítka „Keep editing" / „Discard". Když se nic nevyplnilo ani nezměnilo (data
= prázdná, resp. = seed), Cancel odchází hned bez dialogu.

## D232 — Remove level používá stejný dialog (W28, W-1)

D232 (W28): Remove level místo dialogu vloženého do stránky používá ConfirmDialog: „Remove level N?",
„Choices made at this level will be lost.", seznam toho, co zmizí (plan.dropped) zůstává, tlačítka
„Keep level" / „Remove level". Tlačítko v hlavičce vypadá jako Level up.

## D233 — Level up zůstává zkrácený celostránkový wizard (W25, W-1)

D233 (W25): Level up se dál prochází jako celostránkový wizard s jen těmi kroky, které úroveň nabízí.

## D234 — Nové texty anglicky (W29, W-1)

D234 (W29): Všechny nové texty v UI jsou anglicky.

## D235 — Centrovaný obsah wizardu (W30, W-1)

D235 (W30): Obsah wizardu je centrovaný s max. šířkou ~960px, lišta kroků přes celou šířku stránky.
Panel kroku Spells se roztahuje na šířku obsahu.

## D236 — Pořadí kroků beze změny, tvorba zůstává samostatná obrazovka (W32, W-1)

D236 (W32): Pořadí kroků se nemění (D13/D64). Tvorba postavy zůstává samostatná obrazovka krok po
kroku.

## D237 — Seznamy voleb v kroku Class: CHOOSE / CHOSEN s rozbalovacím textem (W5, W-2)

D237 (W5): Podtřída, bojový styl, mastery, volby podtřídy (manévry…), třídní volby (invokace,
metamagie), formy Wild Shape a „pick one version“ volby třídních rysů (Divine Order…) ukazují jen
jména; pravidlový text se rozbalí přes ▸ (jako Manage Feats / Manage Spells). Volba se dělá tlačítkem
vpravo: CHOOSE (obrys) / CHOSEN (plné). Jednoduchá volba: CHOOSE jinde přesune volbu, klik na CHOSEN
nedělá nic. Vícenásobná volba: CHOSEN odebere, při plném počtu jsou CHOOSE zakázaná a počítadlo ukazuje
„X / N · FULL“. Zamčené (D108) položky jsou CHOSEN a neklikatelné. Krátké seznamy bez textu (třídní
dovednosti) zůstávají checkboxy. Implementace: varianta `choose` sdíleného SearchableOptionList,
ostatní použití beze změny.

## D238 — Karta druhu s vlastnostmi v kroku Species (W6, W-3)

D238 (W6): Výběr druhu zůstává rozbalovací (jméno + kniha). Pod ním jsou volby (dovednosti, velikost,
vlastnost kouzlení) a na téže kartě řádek Creature Type · Size · Speed a všechny vlastnosti druhu s
plným textem (bez skládání, bez lore). Texty jsou stejné jako v záložce Features & Traits listu
(`speciesTraitsFrom`), načítají se v efektu podle vybraného druhu (D116). Nic se neukazuje, dokud není
vybrán druh a případná varianta (D81). Creature Type je v datech jen u 57 z 81 druhů; u ostatních se
dvojice vynechá, nic se nedomýšlí.

## D239 — Kroky Background, Expertise, Proficiencies, Spells v kartách; přejmenování (W7, W-3)

D239 (W7): Logika kroků Background, Expertise, Languages & Tools a Spells se nemění, dostávají vzhled
listu (W1) v novém shellu: obsah v kartách, nadpisy sekcí, žádné odrážky. Krok „Languages & Tools“ se
jmenuje „Proficiencies“ (lišta kroků i nadpis kroku). Panel Manage Spells v kroku Spells leží v kartě
na plnou šířku obsahu. Karta bez obsahu (postava nemá žádný slot) se skryje.

## D240 — Krok Class pustí Next jen s každou volbou, kterou ukazuje (W-3)

D240: Next v kroku Class je zamčený, dokud není hotová každá volba, kterou krok pro danou třídu a úroveň
ukazuje: podtřída (když ji třída na úrovni dává), bojový styl, přesný počet weapon masteries, přesný
počet voleb podtřídy (manévry, runy…) plus dosavadní kontroly (jméno, třída, třídní volby, formy Wild
Shape). Důvod: SPEC „žádná volba se nesmí přeskočit“; Fighter 3 bez podtřídy byl dosud vytvořitelný.
Požadavky se čtou stejnými loadery jako pickery, takže brána a UI se nemohou rozejít. Level up: držené
(zamčené) volby už jsou v datech, takže se počítají jako zvolené. Edit Character u starší postavy, které
volba chybí: krok je neúplný, Next i skoky v liště kroků vpřed jsou zamčené, dokud se volba nedoplní
(W9). Chybějící volba se hlásí v záhlaví seznamu („Choose a subclass.“, „Choose 2 more…“). Selhání
načtení požadavků krok nezamyká (pickery ukazují vlastní chybu).

## D241 — Sdílená tabulka výsledků vlastností (W12, W-4)

D241 (W12): Komponenta `AbilityScoreTable` ukazuje po sloupcích STR…CHA řádky Base · Background ·
ASI / Feats · Total · Modifier. Total a Modifier počítá `computeAbilityScore` (D17), tabulka nic
nesčítá sama. ASI / Feats bere featy jako vstup; bez nich ukazuje „—“ (krok Ability scores). Krok
ASI / Feat (W-5) tutéž komponentu použije a featy předá. Feat bez vlivu na vlastnost nic nepřidá.
Žádný řádek Override ani Other modifier (D9). Řádek Species není: postava nemá pole pro bonus
vlastností od druhu a data druhů pole `ability` nemají (validace „species: no ability field“).

## D242 — Rozložení kroku Ability scores (W13, W-4)

D242 (W13): Nahoře pilulky metody (Standard Array · Point Buy · Manual / Rolled, vzhled přepínače
Normal/Advantage/Disadvantage). Pod nimi jedna tabulka: první řádek jsou vstupy metody (jeden na
sloupec), pod ním řádky z D241, takže sloupce lícují. Point Buy: záhlaví „Points remaining N / 27“ živě,
výběr 8–15 u každé vlastnosti, v textu volby cena („13 (5)“), volby nad zbývající rozpočet jsou
zakázané. Standard Array: výběr 15 / 14 / 13 / 12 / 10 / 8. Uložený tvar se nemění (`method`,
`scores`, `rolledSets?`).

## D243 — Standard Array: prohození místo zákazu (W14, W-4)

D243 (W14): Sloupce začínají prázdné („—“) a každý výběr nabízí všech šest hodnot. Volba hodnoty,
kterou má jiná vlastnost, hodnoty prohodí: druhá vlastnost dostane předchozí hodnotu této (nebo zůstane
prázdná). Hodnota nikdy není dvakrát. Next až po přiřazení všech šesti.

## D244 — Manual / Rolled jako jedna metoda (W15, W-4)

D244 (W15): „Roll for me“ a „Enter physical dice results“ jsou jedna metoda (uložená jako `roll`).
Každý sloupec má číselný vstup 3–18 pro fyzické kostky. Tlačítko ROLL hodí 6 × 4d6; každý výsledek je
karta se čtyřmi kostkami (nejnižší šedá, přeškrtnutá), součtem a výběrem „Assign to…“. Přiřazení
vyplní vstup; přiřazení výsledku vlastnosti, která drží jiný výsledek, prohodí jako D243. REROLL je
neomezený, nahradí všech šest výsledků a vyprázdní sloupce, které držely starý výsledek (napsaná čísla
zůstanou). Hody se ukládají v `rolledSets` (i když vlastnost nese napsané číslo); přiřazení se při
Edit Character dopočítá shodou součtu v pořadí vlastností.

## D245 — Krok Class chce i třídní dovednosti (W-4)

D245: Next v kroku Class je zamčený i do výběru přesného počtu třídních dovedností
(ClassSkillPicker), podle SPEC „žádná volba se nesmí přeskočit“. Počet se čte stejným loaderem jako
picker (D240). Level up, který už dovednosti drží (picker je skrytý, D108), se nekontroluje; ručně
založená postava bez třídních dovedností je při level upu musí doplnit.

## D246 — Krok ASI / Feat: tabulka a karta úrovně s jedním výběrem (W16, W-5)

D246 (W16): Nahoře kroku je `AbilityScoreTable` z D241 s featy a volbami kroku; řádek ASI / Feats se
mění hned (ASI +2 / +1+1, zvolená vlastnost half-featu, pevný bonus featu; feat bez vlivu nic).
Předměty se v tabulce nepočítají, stejně jako v kroku Ability scores. Pod ní jedna karta na každou
úroveň s ASI (úrovně z dat jako dřív). Záhlaví „Level 4 — Athlete“ / „— Ability Score Improvement“ /
„— Choose a feat or ASI“ se ▸/▾. V kartě: jeden nativní `<select>` „Feat or ASI“ (první volba Ability
Score Improvement, pak všechny featy „Name · Book“ v `<optgroup>` podle kategorie: Origin, General,
Fighting Style, Epic Boon, Dark Gift, ostatní kódem z dat; na úrovni Epic Boon je skupina Epic Boon
první), pod ním chybějící podvolba řádkem „Choose …“ v barvě accent, podvolby (AsiSubPicker, výběr
vlastnosti half-featu, FeatSubChoicePicker, kouzla) a text featu. Nahrazuje rádia ASI/Feat a dlouhý
seznam featů. „Choose …“ ukazuje i volby, které D179 dovoluje odložit (Skilled); Next zamyká dál jen
`isCompleteFeatAsiChoice`. Tvar volby a onChange kontrakt se nemění.

## D247 — Karta úrovně otevřená, nebo sbalená (W17, W-5)

D247 (W17): Při vstupu do kroku je karta, které něco chybí (stejný seznam jako řádek „Choose …“),
otevřená; hotová je sbalená se souhrnem v záhlaví: „Level 4 — Athlete (+1 DEX)“, „Level 8 — Ability
Score Improvement (+2 STR)“, „Level 12 — Skilled“. Otevření/sbalení je jen stav karty: nastaví se při
vstupu a dál ho mění jen hráč, karta se sama nesbalí. Úroveň držená z dřívějška (level up, D110) je
sbalená a zamčená jako dřív („(chosen at an earlier level)“).

## D248 — Nedostupné featy v nabídce (W18, W-5)

D248 (W18): Feat s nesplněnou prerekvizitou zůstává v nabídce zakázaný s důvodem v textu volby
(„Heavy Armor Master · XPHB (needs STR 13)“; text je zkrácená podoba důvodů `evaluateFeatPrerequisites`).
Neopakovatelný feat, který postava už má z pozadí, ručně, z předmětu nebo z jiné úrovně ASI, je zakázaný
s „(already taken)“ (dřív se featy jiných úrovní nehlídaly). Kontext prerekvizit je beze změny: skóre
z pozadí bez ASI tohoto průchodu a featy dřívějších úrovní. Nabídku počítá jedna funkce `featOffers`
(featAsiData.ts), kterou sdílí Manage Feats (tam držené featy vynechá).

## D249 — Krok Hit points: maximum nahoře, pilulky metody u každé úrovně (W19, W-6)

D249 (W19): Nahoře kroku je „Maximum hit points“ (štítek 11px, číslo 34px/600 jako na listu) a vedle něj
rozpis čísla (`ValueBreakdown`, otevřený; stejné `computeMaxHitPoints` jako dřív, žádný druhý součet).
Tlačítko „Use the average for every level“ je outline accent. Tabulka Level · Method · Result: metoda
jsou tři pilulky ve stylu přepínače Normal / Advantage / Disadvantage (`roll-mode__option`, vybraná
vyplněná accentem), technicky rádia (jedna volba na řádek). Roll ukazuje hozenou kostku jako kostky
v kroku Ability scores (`ability-roll__die`) a malé Reroll; Manual dává číselné pole do sloupce Result.
Level 1 zůstává řádkem jen ke čtení. Level up ukazuje jen řádek nové úrovně a tlačítko „všechny
průměrem“ skrývá jako dřív. Nový `HitPointLevelRow.tsx`; beze změny schématu postavy.

## D250 — Ruční hodnota hit pointů: 1 až kostka, a nikdy se neuloží, co uložená data odmítnou (W20, W-6)

D250 (W20): Manual přijme jen celé číslo 1 až velikost kostky (d8 → 1–8). Prázdné nebo mimo rozsah:
pole má červený okraj (`--damage`), pod ním je nápověda „1–8“ a Next zůstává zamčený. Volba Manual
začíná prázdným polem; v uložených datech je „nic zatím nezadáno“ hodnota 0 (prázdné, desetinné,
záporné text se zapíše jako 0), takže to, co wizard zapíše, vždy projde `describeHitPointLevelsError`.
Brána `isStepComplete('hitPoints')` kontroluje každou úroveň podle metody (`isValidHitPointEntry`):
average = pevná hodnota kostky, roll a manual = celé 1..kostka; velikost kostky přichází jako podmínka
`hitDieFaces` (null při načítání = jen „celé ≥ 1“). Starší postava s ruční hodnotou 0 (uložená data ji
připouštějí) v Edit Character ukáže na řádku chybu a Next je zamčený do opravy. Pojistka: `buildCharacter`
(tedy `create` i `update`) odmítne `hitPointLevels`, které by `describeHitPointLevelsError` odmítla
(záporné, desetinné, NaN), s běžnou chybou uložení (`ImportValidationError`), takže `CorruptDataError`
celého seznamu postav už z wizardu vzniknout nemůže. Uložená validace zůstává laxnější než brána
(0 a hodnota nad kostkou projdou) — kostku storage nezná (D43).

## D251 — Snížení úrovně nové postavy prořeže volby kroku Class (F-1)

D251: U nové postavy (ne Edit Character, ne level up — tam je úroveň pevná) se po načtení požadavků
kroku Class pro novou třídu/úroveň/podtřídu zahodí volby, jejichž picker na té úrovni zmizí: podtřída
(i s tím, co čistí `setSubclass`: volby podtřídy, kouzla, subclass spell picks, formy Wild Shape,
dovednosti a jazyky podtřídy), bojový styl, volby podtřídy při počtu 0, třídní volby D21, které úroveň
nedává (Elemental Fury), a formy Wild Shape, když úroveň Wild Shape nedává. Volby, jejichž picker
zůstává (menší počet masteries, manévrů, forem), nechává hráči. Brána kroku Class navíc odmítne
podtřídu, bojový styl a třídní volbu D21, které úroveň nedává, takže se taková postava nikdy neuloží.
Požadavek, jehož loader selhal, je neznámý (`null`): nevyžaduje se ani nezakazuje a nic se neprořezává.

## D252 — Skok zpět v liště kroků je vždy povolený (F-1)

D252: Krok s indexem ≤ aktuálnímu kroku je v liště kroků i v akci `goTo` vždy dosažitelný, i když je
některý dřívější krok neúplný (jako tlačítko Back). Pravidlo pro skok dopředu z D227 se nemění.
Upřesňuje D227.

## D253 — Prerekvizity featů a cap 20 počítají skóre pod úrovní karty (F-2a)

D253: Prerekvizity featů i cap 20 v kroku ASI / Feat čtou skóre vlastností tak, jak stojí POD úrovní
karty: základ + background + každé ASI, half-feat a pevný bonus featu ze všech nižších úrovní (filtr podle
`choice.level`, ne podle pořadí) + origin feat backgroundu + ručně přidané featy (Manage Feats, origin
`manual`). Magické předměty se nepočítají nikdy (žádné attuned ani custom předměty, ani featy z předmětů).
Platí při tvorbě, v Edit Character i při level upu; level up započítá i ASI/featy z dřívějších úrovní
uložené postavy, včetně dřívějších level upů. Počítá se přes calculation layer (`computeAbilityScores`),
memoizovaně (`featAsiLevels.ts`). Nahrazuje omezení „volba z téže session se nezapočítá“ z modul-docu
featAsiData.ts (D16/D17 beze změny: žádný druhý součet mimo calculation layer).

## D254 — Zvolený feat, který přestal platit, je označený a zamkne Next (F-2a)

D254: Vybraný feat je neplatný, když je už vzatý (origin feat backgroundu, ruční feat, feat z předmětu
nebo NIŽŠÍ úroveň), když už nesplňuje prerekvizitu (počítanou podle D253), nebo při konfliktu exkluzivní
kategorie (Dark Gift). Konflikt se hlásí jen vůči granted featům a nižším úrovním, takže ze dvou karet se
stejným featem je označená jen vyšší. Označená karta se otevře, ukáže větu („Tough is already taken
(Background) — choose another feat.“ / „Great Weapon Master no longer meets its prerequisite (needs
STR 13) — choose another feat.“), ta je součástí řádku „Choose …“, a Next kroku (i brána uložení) je
zamčený. Platí i pro staré uložené postavy v Edit Character. Výjimka: při level upu jsou karty dřívějších
úrovní zamčené — věta má navíc „Fix it in Edit Character.“, ale Next nezamyká. Rozšiřuje D248.

## D255 — Stejné jméno featu ze dvou knih je jeden feat (F-2a)

D255: Feat se stejným jménem z jiné knihy (např. Alert PHB a Alert XPHB) se počítá jako tentýž feat:
drží-li postava jeden, druhý je „already taken“, pokud feat není opakovatelný. Platí ve wizardu (nabídka
i D254) i v nabídce Manage Feats. Dnešní feats.json žádné jméno ve dvou knihách nemá (DATA.md).

## D256 — Snížení úrovně nové postavy prořeže i volby mimo krok Class (F-2a)

D256: Jako D251 a jen u nové postavy: po snížení úrovně se zahodí volby ASI / Feat nad novou úrovní,
volby kroku Class options (invokace, metamagie), když jejich progrese na nové úrovni nic nedává (počet 0
nebo žádná), a jazyky, nástroje a dovednosti kroku Proficiencies, které třída nebo podtřída dává jen nad
novou úrovní. Rozšiřuje D251.

## D257 — Prerekvizita „level“ featu se porovnává s úrovní karty (F-2b)

D257: V kroku ASI / Feat se prerekvizita featu s klíčem `level` (např. Epic Boons „Level 19+“) porovnává
s úrovní KARTY, ne s celkovou úrovní postavy. Nová postava úrovně 20 tak na kartě úrovně 4 Epic Boon
nedostane (je zakázaný s důvodem „needs character level 19“), na kartě 19 ano. Stejné pravidlo používá
varování z D254. Manage Feats na listu zůstává u celkové úrovně postavy (feat přidaný tam nemá úroveň).
Upřesňuje D253 (karta čte skóre i úroveň pod sebou).

## D258 — Oprava kroku Hit points: znovu použitelný Average, „—“, neznámá kostka zamyká (F-2b)

D258: (1) Pilulka Average se použije i při kliknutí na už zaškrtnutou (onClick), takže jeden klik opraví
starý uložený řádek se špatnou hodnotou; hint je podle metody („Average is 6“, jinak „Whole number 1–N“),
bez `role="alert"`, propojený přes `aria-describedby` s radiogroupem i polem. (2) Dokud je řádek nevalidní
(prázdné Manual, starý uložený výsledek), velké maximum ukazuje „—“ a řádek se do rozpisu nepočítá (rozpis
ho ukáže jako „no choice recorded“). (3) Manual přijme jen číslice (`/^\d+$/`), „1e1“ je nevalidní.
(4) Neznámá kostka (lookup selhal nebo ještě nedoběhl) už není „libovolné číslo ≥ 1“: brána kroku zůstává
nesplněná a picker ukáže svou chybu. (5) `setLevel` drží `hitPointLevels` seřazené podle úrovně. Upřesňuje
D250.

## D259 — Strop vlastnosti platí na každé kartě ASI / Feat (F-3)

D259: Strop skóre platí pro ASI, pro +1 half-featu i pro pevný bonus featu. Strop je 20; Epic Boon má strop
z dat — feats.json nese `max: 30` u položky `ability` všech 26 Epic Boonů, ostatní feat `max` nemají (`featAbilityCap`).
Karta se kontroluje proti skóre pod její úrovní (D253) plus příspěvku jen její vlastní volby
(`featAbilityScoreContributions`). Karta, jejíž volba strop překročí, je označená jako u D254: otevře se,
věta „+2 STR would take Strength above 20 — choose another ability.“ je součástí řádku „Choose …“ a Next
(i brána uložení) je zamčený. Platí i když strop překročí až pozdější změna NIŽŠÍ karty. Výjimka jako u D254:
zamčené dřívější úrovně při level upu ukážou větu s „Fix it in Edit Character.“ a Next nezamykají. Výběr
vlastnosti half-featu zakáže volby přes strop, důvod je v textu volby („Strength (would exceed 20)“), jako
u ASI. Upřesňuje D20 a D254.

## D260 — Snížení úrovně nové postavy prořeže i řádky Hit points (F-3)

D260: Rozšíření D256, opět jen u nové postavy: `pruneClassPicks` zahodí i `hitPointLevels` nad novou úrovní. Bez
toho zůstaly staré hody v uložené postavě a pozdější level up je našel a krok Hit points přeskočil bez nové
volby. Edit Character a level up nemažou nic (stejný `character === undefined` strážce jako D251/D256).

## D261 — Konflikt featu s featem z předmětu je jen varování (F-3)

D261: Feat zvolený na kartě, který dává i předmět (origin `item`), už Next nezamyká: karta se otevře s větou
„Alert is also granted by <předmět> — you may keep it or choose another feat.“, ale krok je platný. Předmět lze
kdykoli odebrat, volba na kartě je trvalá. Konflikt s origin featem backgroundu, ručním featem nebo nižší
úrovní zůstává blokující (D254) a má přednost, i když feat drží zároveň předmět. Upřesňuje D254.

## D262 — Hit points: Retry u selhaného lookupu kostky, jedno načtení kroku ASI / Feat (F-3)

D262: (1) Chyba pickeru Hit points při selhaném načtení má tlačítko „Retry“; přepočítá načtení pickeru i
wizardův lookup kostky (brána D258) přes čítač v deps efektů. `loadDataFile` odmítnutý promise nekešuje,
takže nový pokus opravdu načítá znovu. (2) Wizard předává `FeatAsiPicker` svůj `featAsiLoad` jako prop
(`load`) a `abilityDraft` je povinný; tabulka nahoře čte stejný draft jako karty (`FeatAsiLevels.draft`,
včetně origin featu backgroundu). Brána `featAsiChoicesValid` je čistá funkce `featAsiStepValid`, jejíž deps jsou
jen `abilityScores`, `backgroundChoice`, `grantedFeats` a `featAsiChoices`.

## D263 — Krok Starting equipment: karty voleb a tabulka „You will start with“ (W22, W-7)

D263 (W22): Čistě vzhled, logika kroku beze změny (co která volba dává, jak se skládá inventář a peníze, co se
ukládá; bez změny schématu). Každá nabídka („From your class (…)“, „From your background (…)“) je skupina
s nadpisem ve stylu sekcí wizardu a volby (Option A, B, případně C) jsou vedle sebe stejně široké karty
(`EquipmentOptionCard.tsx`; poloměr 12, `--surface`, rámeček `--line`, padding 14×16, mezera 14, na úzkém okně
pod sebou). Karta nahoře nese popisek volby (11px, verzálky) a tlačítko CHOOSE / CHOSEN, pod nimi řádky toho, co
volba dává; vybraná karta má rámeček `--accent`. Klik kamkoli na kartu volbu vybere, tlačítko je cesta pro
klávesnici a čtečku (názvy „Choose class option A“, „Choose background option B“, jedinečné). Opětovný klik na
už zvolenou volbu nedělá nic (jako dřív rádio), takže jí nezahodí category picky; přepnutí na jinou je zahodí
jako dřív. Balíček (pack) je sbalený řádek ▸ / ▾ „<pack> contents“ s položkami; jeho otevření volbu nevybírá.
Samostatná položka a mince jsou obyčejné řádky. Category pick zvolené volby (hudební nástroj, artisan’s tools,
herní sada) je pod kartami přes celou šířku sekce jako `SearchableOptionList` ve variantě `choose` (CHOOSE /
CHOSEN s hledáním jako W-2), nadepsaný názvem kategorie, a objeví se jen u zvolené volby. „You will start with“
(jen když jsou zvolené obě volby) je karta (`StartingTable.tsx`): v záhlaví vpravo peníze „15 gp · 0 sp · 0 cp“,
pod ním tabulka NAME · QTY ve stylu záložky Inventory na listu; bez položek zůstává věta „No items — this
character starts with money only.“. Hlášky o načítání a chybě zůstávají v sekci. Rádia a odrážkové seznamy zmizely.

## D264 — Portrét postavy: nahrání a dialog ořezu (W2, upraveno 1. 10. 2026, W-8)

D264 (W2, ve znění Daniela z 1. 10. 2026; ruší dřívější znění „bez nástroje na ořez, výřez ze středu“, které
tu zapsané nebylo): Hráč může postavě nahrát obrázek portrétu. Je nepovinný — bez něj vše funguje jako dřív,
Next nikdy nezamyká a list ukazuje písmeno jména. Po výběru souboru se otevře dialog „Crop portrait“: obrázek
v pevném ČTVERCOVÉM rámu (poměr rámu portrétu na listu, 320×320, na úzkém okně menší). Obrázek se posouvá tažením
(myš i prst, pointer events), zoom posuvníkem „Zoom“ a kolečkem myši. Minimální zoom = obrázek právě pokryje
celý čtverec (nikdy prázdné okraje, posun se omezí tak, aby rám byl vždy pokrytý), maximum 4× minima. Šipky
posouvají obrázek, když má rám fokus. Cancel (obrys), Apply (plné `--accent`); Esc nebo klik mimo = Cancel
(tažení, které skončí mimo dialog, se za klik mimo nepočítá). Apply vykreslí viditelný čtverec do 256×256
canvasu a uloží JPEG data URL (kvalita 0.85; kdyby přesáhl strop z D267, zkusí 0.7 a 0.5). Průhledné části
vyplní barva `--surface` aktuálního tématu přečtená přes `getComputedStyle`. Ukládá se jen ořezaný JPEG, nikdy
originál; nový ořez = nové nahrání. Je to pole postavy, takže jde s Exportem/Importem. Dekódování jde přes
`<img>` (`image.decode()`), které respektuje EXIF orientaci, a `drawImage` z něj taky — ověřeno e2e
`portrait.spec.ts` h (JPEG s orientací 6 je 400×600 a ořízne se nastojato). Nečitelný soubor (ne obrázek,
HEIC, který prohlížeč neumí, poškozený) → „This image could not be read. Try a JPEG or PNG.“, soubor nad 20 MB
→ „This image is too large (max 20 MB).“, text vedle ovládání, nic se neuloží. Tažení a zoom mění jen stav
dialogu (D116); do úložiště se nic nepíše a nic mimo dialog se nepřekresluje až do Apply.

## D265 — Portrét v hlavičce listu (W3, W-8)

D265 (W3): Portrét nahrazuje písmeno v rámu hlavičky (`.sheet__portrait`): stejná velikost, poloměr i
rámeček, obrázek ho vyplní (`object-fit: cover`), alt „Portrait of <jméno>“. Rám je tlačítko „Portrait“;
klik (s obrázkem i s písmenem) otevře malé menu u rámu: „Upload image“ (výběr souboru, pak dialog D264) a
„Remove“ jen když portrét existuje. Remove platí hned, bez potvrzení. Esc nebo klik mimo menu zavře. Menu je
absolutně umístěné, hlavičku neposune. Chyba čtení souboru se ukáže v témž menu. Na listu jen ke čtení (bez
`onEditPortrait`, stejně jako chybí tlačítka odpočinku) rám není klikatelný a jen ukazuje obrázek nebo
písmeno. Zápis jde přes `CharacterStore.setPortrait` a `withErrorHandling` jako ostatní zápisy listu, takže
`StorageFullError` se ukáže jako jejich chyba nad listem a předchozí portrét zůstane.

## D266 — Portrét v prvním kroku wizardu (W31, W-8)

D266 (W31): V kroku Class je vlevo od pole „Character name“ v jedné řadě čtverec 88×88 (poloměr 12,
`--surface-2`, rámeček `--line`, uprostřed „+“ 28px `--text-mute`), pod ním „Portrait (optional)“
(11px/600, verzálky, .08em, `--text-sub`). Klik otevře výběr souboru a dialog D264; s portrétem ukazuje
obrázek, další klik ho nahradí, pod ním textové tlačítko „Remove“. Edit Character ukáže uložený portrét a
umí ho změnit/odebrat. Level up ovládání neukazuje (krok Class v level-upu neukazuje ani jméno) a portrét
nemění. `WizardData.portrait` (akce `setPortrait`) není svázaný s třídou, backgroundem ani podtřídou, takže
ho žádné prořezávání nesmaže; přežije Back/Next i skoky v liště. Review ho zatím neukazuje (W-9).

## D267 — Uložení portrétu: validace při zápisu a importu, zahození při čtení (W-8, schéma 55)

D267: `Character.portrait` (schéma 55, migrace 54→55 jen tag). Platný portrét je řetězec začínající
„data:image/jpeg;base64,“ o nejvýš 200 000 znacích (`isValidPortrait`). Kontroluje se na každé cestě zápisu
(`buildCharacter` — tedy `create`, `update` a uložení z wizardu — a `setPortrait`; neplatný → 
`ImportValidationError`, nic se nezapíše) a při Importu (soubor s vadným portrétem se odmítne zprávou
„… portrait must be a JPEG data URL …“). Při ČTENÍ už uložených dat (`list()`) se vadný portrét zahodí
(postava je bez portrétu) místo toho, aby byl celý seznam postav nečitelný — jedno vadné pole jinak
zablokuje celý seznam (`writeAll`/`list` validují všechno), a portrét to způsobit nesmí. Import zůstává
přísný, protože odmítnutí souboru nic uloženého neohrožuje.

## D268 — Velké obrázky se po dekódování zmenší na 2048 px (F-4, doplňuje D264)

D268 (Daniel, odpověď na Q1 review W-7/W-8): Strop 20 MB na soubor zůstává, ale omezuje bajty, ne pixely.
Po dekódování (`image.decode()`, tedy s EXIF orientací) se obrázek, jehož delší strana přesahuje 2048 px,
JEDNOU zmenší na delší stranu 2048 px se zachovaným poměrem stran (`downscaledSize`; menší obrázek se nechá
být) a veškerý ořez v dialogu D264 jde z této kopie; hráč nic nepozná. Kopie je PNG (kvůli průhlednosti,
kterou ořez později vyplní barvou tématu) v novém object URL; plnohodnotný dekódovaný obrázek se uvolní
(revokuje se jeho URL). Selže-li zmenšení, platí „This image could not be read…“. Apply, které
nevyprodukuje JPEG (canvas nejde zakódovat: tainted nebo bez paměti), dialog zavře, ukáže stejný text a nic
neuloží. Nedokumentovaná poslední záchrana s kvalitou 0.3 z D264 je zrušena: zůstává 0.85 → 0.7 → 0.5 a když
ani 0.5 nesedí do stropu D267, je to totéž selhání (u 256×256 se to v praxi nestane).

## D269 — Klik v obsahu rozbaleného balíčku volbu nevybírá (F-4, doplňuje D263)

D269 (Daniel, odpověď na Q2): Klik na řádek uvnitř rozbaleného obsahu balíčku (`.equip-card__contents`) volbu
nikdy nevybere, stejně jako přepínač ▸ / ▾. Klik kamkoli jinam na kartu ji vybírá dál (D263).

## D270 — Vadný uložený portrét se při čtení zahazuje beze zprávy (F-4, potvrzuje D267)

D270 (Daniel, odpověď na Q3): Vadný uložený portrét se při čtení dál tiše zahazuje (D267) a hráč se o tom
nedozví; žádné oznámení se nepřidává. Potvrzeno jako správné chování, ne přehlédnutí.

## D271 — Origin feat od druhu se volí v kroku Background a ukládá jako `grantedFeats` 'species' (S1)

Druh, jehož záznam v species.json nese `feats` = jeden `anyFromCategory` s kategorií `["O"]` a `count` 1
(dnes jen Human|XPHB, trait Versatile), dává hráči jeden Origin feat. Volí se v kroku Background na vlastní
kartě pod kartou origin featu pozadí („Species feat: Versatile (Human)“). Ukládá se jako položka
`grantedFeats` s `origin: 'species'` (tvar z D157, schéma zůstává 55) včetně svých podvoleb. `featInstances`
ji čte celou hned za featem pozadí (klíč `species`), takže efekty featu jdou stávajícími čtenáři. Změna druhu
na jiný (jiné name/source) položku smaže; level-up se na ni nikdy neptá. Žádný název druhu není natvrdo.

## D272 — Výběr featu druhu: dropdown jen s kategorií „O“, bez Dark Gift (S1)

Ovládání je dropdown jako na kartě ASI / Feat; nabízí feats.json s `category` „O“ (skryté varianty Magic
Initiate; Class vypadají jako jinde). Výměna za Dark Gift (D205) zůstává jen u featu pozadí; dropdown druhu
žádný Dark Gift nenabízí. Pod dropdownem je text featu a FeatSubChoicePicker s prefixem `species` a stejnými
vstupy held/alreadyKnown/laterNote jako u featu pozadí, takže dovednosti Skilled kolidují správně.

## D273 — Feat druhu nesmí být týž neopakovatelný feat jako feat pozadí (S1)

Neopakovatelný feat se stejným jménem (D255) jako origin feat pozadí (odvozený i Dark Gift z D205) je v
dropdownu druhu zakázaný s „(already taken: Background)“; zvolený takový feat ukáže „X is already taken
(Background) — choose another feat.“. Opakovatelný (Skilled, Magic Initiate) zůstává povolený. Opačně se
feat druhu počítá jako „already taken“ s původem „Species“ všude, kde se počítá feat pozadí
(`grantedFeatsOf`, karta ASI / Feat, Manage Feats → Add Feats).

## D274 — Next kroku Background čeká na platný feat druhu (S1)

Má-li druh grant (D271), Next kroku Background je zamčený, dokud není zvolen feat, který D273 nezakazuje;
podvolby nezamykají (D179). Pozdější změna pozadí na takové, které dává tentýž neopakovatelný feat, ukáže
důvod a Next znovu zamkne (jako neplatný feat na kartě ASI, D254). Během načítání je krok zamčený, selhané
načtení ho odemkne a karta ukáže chybu (jako krok ASI / Feat, F-3).

## D275 — Manage Feats edituje podvolby featu druhu, feat sám ne (S1)

Podvolby featu druhu jdou v Manage Feats měnit stejně jako u featu pozadí (výjimky Strixhaven Initiate a
filter-choice featy platí dál). Feat sám se v Manage Feats vyměnit nedá; mění se v Edit Character. Úložiště
(`setFeatChoiceDetails`, klíč `species`) mění jen existující položku, novou nevytváří.

## D276 — Starší postava bez featu druhu: řádek ve Features & Traits a zamčený Background (S1)

Postava, jejíž druh grant má, ale uloženou položku 'species' nemá (Human uložený před S1), ukáže pod traitem
druhu, jehož text zmiňuje Origin feat (Versatile): „Origin feat not chosen yet — choose it in Edit
Character.“. Edit Character pak zamkne Next kroku Background, dokud feat není zvolen (D274). Žádná migrace.

## D277 — validate-data stripuje tag se 3+ segmenty na zobrazovaný segment (S1)

`stripEtoolsTags` ve scripts/validate-data.js bere u odkazových tagů segment podle tabulky REFERENCE_TAGS ze
src/markup/tags.ts (většinou třetí, `{@variantrule Hit Points|XPHB|Hit Point}` → „Hit Point“), jinak první —
stejně jako je vykresluje aplikace. Tabulka je v skriptu zkopírovaná, protože node skript TS modul neimportuje.

## D278 — Cantrip druhu se ukládá jako `Character.speciesCantrip` (S2, schéma 56)

Druh, jehož `additionalSpells.known` nese `choose` filtr `level=0|class=…` (High Elf, Khoravar, Kobold;
Draconic Sorcery — DATA.md), dává jeden cantrip ze seznamu tříd. Ukládá se jako `speciesCantrip: { name,
source }` (jedna volba, tvar spell ref). Schéma 56, migrace 55 → 56 jen přepíše verzi; starší postava pole
nemá. validate.ts odmítne import, kde pole není objekt s neprázdným `name` a `source`.

## D279 — Výběr cantripu: dropdown v kroku Species, Khoravar jeden sloučený seznam (S2)

Dropdown „Species cantrip“ stojí pod výběrem spellcasting ability a zobrazí se jen pro druh (variantu) s
grantem. Nabízí cantripy (level 0) ze seznamů jmenovaných tříd přes classSpellListData (včetně
`classVariants`, jako Magic Initiate). Khoravar má jeden seznam Cleric + Druid + Wizard, každá položka nese
třídy v závorce („Light (Cleric, Wizard)“); jednotřídní seznamy nesou třídu taky.

## D280 — Cantrip druhu je „already known“ pro ostatní výběry a naopak (S2)

`collectKnownSpells` dostává `speciesCantrip` s textem „your species cantrip“ a klíčem `speciesCantrip`.
Krok Spells, feat pickery (Magic Initiate z pozadí apod.) a Manage Spells na sheetu ho nabízejí zakázaný s
„(already have it from your species cantrip)“. Dropdown druhu zakazuje kouzla známá odjinud stejným textem
(„from the Spells step“ apod.).

## D281 — Next kroku Species čeká na cantrip; změna druhu ho zahodí (S2)

Next je zamčený, dokud uložená volba není na seznamu aktuálního druhu; během načítání a při chybě načtení
(chyba se ukáže) taky. Změna druhu nebo linie (jiné name/source) volbu smaže, opětovné nahlášení téhož druhu
ji nechá. Level-up se neptá (krok Species v něm není); měnit jde jen v Edit Character.

## D282 — Sheet: cantrip druhu je běžný řádek kouzla druhu; bez volby řádek „not chosen“ (S2)

raceSpells.ts dává uložený cantrip jako řádek druhu s úrovní grantu (`1` nebo `"_"`) a schopností ze
`speciesSpellcastingAbility`, takže Spells i Actions ho ukazují jako ostatní cantripy druhu. Bez uložené
volby (postava před schématem 56) místo dřívějšího „not yet supported“ ukáže „Cantrip not chosen yet —
choose it in Edit Character.“ a Edit Character zamkne Species (D281). Žádná migrace.

## D283 — Každý Magic Initiate postavy má jiný seznam tříd (F-5, nález 1)

Pravidlo XPHB Repeatable: při každém vzetí jiný seznam. Ve výběru seznamu (FeatSubChoicePicker, wizard i
Manage Feats) je třída, kterou už používá jiná instance Magic Initiate postavy (pozadí včetně „Magic
Initiate; Class“, druh, úroveň ASI, ruční, z předmětu), zakázaná s „(already chosen: Background)“ (popisek
původu jako `featOriginLabel`). Seznamy nese `FeatChoiceHeld.magicInitiateLists` (`magicInitiateListsOf`).
Už zvolená třída zůstává zaškrtnutá a jen ukáže důvod; Next se tím nezamyká.

## D284 — Krok Expertise je neúplný, dokud uložená expertise leží mimo jeho nabídku (F-5, nález 2)

Podmínka `expertiseSkillsAvailable`: každá uložená dovednost expertise musí být v nabídce kroku (dovednosti
třídy, pozadí a druhu bez pevné expertise, u Scholara průnik — D49, D203). Jinak je krok neúplný i při plném
počtu. ExpertisePicker takovou dovednost ukáže zaškrtnutou s „(not proficient)“, nad seznamem „Not proficient
in Arcana any more — uncheck it and choose another skill for Expertise.“ a dovolí ji odškrtnout i u zamčené
volby z dřívější úrovně. Reducer expertise při změně featu druhu ani Dark Gift nemaže.

## D285 — Data featu a cantripu druhu se čtou jen pro druh s grantem (F-5, nález 3)

`loadSpeciesCantripChoice` čte spells.json až po nalezení slotu, `useSpeciesOriginFeat` feats.json až když
druh grant má; selhání tedy zasáhne jen High Elf / Khoravar / Kobold; Draconic Sorcery, resp. Human. Výsledek
i chyba se klíčují druhem: pro nový druh hook vrací `loading`, dokud jeho načtení nedoběhne (brána zavřená).
Selhání species.json se dál hlásí u každého druhu (grant nejde zjistit).

## D286 — Dropdown featu druhu počítá featy ze všech původů (F-5, nález 5, rozšiřuje D273)

Obsazené featy = `grantedFeatsOf` (pozadí, ruční, z předmětu) + featy z úrovní ASI (`pickedFeats`), popisek
„(already taken: Added manually)“ apod. Neopakovatelný feat z jiného původu Next zamkne, feat z předmětu jen
varuje („is also granted by …“, jako D261). Selhané načtení odkazů pozadí → origin feat (feats.json /
backgrounds.json) ukáže na kartě druhu „Could not load the background feats: …“ a Next drží zamčený; během
načítání odkazů je krok pro druh s grantem taky zamčený. Střet featu druhu s featem úrovně ASI se tak v Edit
Character odmítne už v kroku Background („(already taken: level 4)“); karta ASI ho dál hlásí s „(Species)“.

## D287 — Cantrip High Elf zůstává volnou volbou; výměna jen přes Edit Character (F-5, nález 6)

Rozhodnutí uživatele: model D278/D279 zůstává. Prestidigitation je na seznamu, výchozí volba se nedoplňuje a
výměna po Long Rest se na sheetu nemodeluje; cantrip se mění v Edit Character.

## D288 — Vadný uložený `speciesCantrip` se při čtení zahodí (F-5, jako D267/D270)

`withoutMalformedDroppableFields` (dřív `withoutMalformedPortrait`) zahodí při čtení seznamu vadný portrét i
`speciesCantrip`, který není objekt s neprázdným `name` a `source`; postava se načte bez něj a Spells ukáže
„Cantrip not chosen yet“. Bez oznámení (D270). Import vadnou hodnotu dál odmítá (D278).

## D289 — Alert přidává Proficiency Bonus k iniciativě; seznam próza featů D55 zrušen (F-5)

Alert|XPHB („When you roll Initiative, you can add your Proficiency Bonus to the roll.“) z jakéhokoli původu
(pozadí, druh, ASI, ruční, předmět) přidá k iniciativě Proficiency Bonus jako vlastní řádek „feat (Alert):
+2“, jednou i při více instancích. Jiný Alert feats.json nemá (DATA.md). Neznámý Proficiency Bonus (postava bez
třídy) → řádek 0 s poznámkou. Mění D55 pro Alert: `PROSE_FEAT_EFFECT_TARGETS` / `proseFeatEffectNotes` měly
jen Alert, takže jsou odstraněny; poznámku „not computed“ dnes nedává žádný feat.

## D290 — Manage Feats zná kouzla postavy (F-5, nález 8, rozšiřuje D280)

Sheet předá ManageFeatsPanel `alreadyKnown` sestavené jako u Manage Spells (všechny třídy, featy, options,
cantrip druhu, bez duplicit), takže Magic Initiate v Manage Feats zakazuje i cantrip druhu a kouzla z kroku
Spells.

## D291 — Poznámka „Cantrip not chosen yet“ jen pro uzel, který krok Species umí vybrat (F-5, nález 7)

raceSpellsFor dává poznámku i uložený cantrip jen tehdy, když `extractSpeciesCantripSlot` vrátí slot
(`level=0|class=…`). Jiný tvar `choose` uzlu by hráče posílal do Edit Character, kde výběr není; dnes žádný
takový v datech není.

## D292 — Expertise vybírá z každé dovednosti, ve které je postava zdatná (E-1)

Pool kroku Expertise (Wizard / Edit Character / level-up) = dovednosti třídy, pozadí a druhu (D49) + vybrané
dovednosti featů (každá instance z `draftFeatInstances`, tj. i Skilled) + pevná dovednost featu (Boon of Skill,
`featProficiencyChoiceShape(feat).fixedSkills`) + volby dovedností podtřídy + pevné dovednosti podtřídy +
Khoravar extra skill. Bez duplicit, první zdroj vyhrává. Scholar (`restrictedTo`), pevná expertiza (D177, D202)
i brána F-5 („(not proficient)“ blokuje Next) platí beze změny nad větším poolem. Seznam Scholar se nerozšiřuje.

## D293 — `expertiseSourceSkills` je samostatný seznam; `proficientSkills` zůstává pro `heldForFeat` (E-1)

`proficientSkills` je i základ `heldForFeat` („co postava drží mimo editovaný feat“). Kdyby se do něj přidaly
dovednosti featů, Skilled by viděl vlastní volby jako držené jinde. Pool Expertise proto staví
`expertiseSourceSkills` = `proficientSkills` + zdroje z D292; `heldForFeat` se nezměnilo. Hlídá to unit test
(Skilled: vlastní volba není v jeho pickeru označená „(from Skilled)“).

## D294 — Pořadí kroků zůstává: Expertise je hned po Background (E-1)

Dovednosti zvolené v pozdějších krocích (ASI featy v kroku ASI / Feat, volby podtřídy v kroku jazyků) se do poolu
dostanou, až se hráč vrátí na Expertise přes lištu kroků, a v level-upu / Edit Character, kde už existují.
Změna pořadí kroků se nedělá (rozhodl uživatel). Uložená Expertise na dovednosti, kterou pozdější krok odebral,
zůstává blokovaná (brána F-5), ale na kroku Review k tomu není žádný vysvětlující text — viz REPORT.md.
## D295 — Review je hlavička s portrétem a karty (W-9, W24)

Krok Review = hlavička (portrét 52×52 nebo první písmeno jména, jméno Bricolage 28px, pod ním „Druh · Třída N ·
Pozadí“, druh s variantou jako dřív) a pod ní karty jako na sheetu: Ability scores (tabulka W12, jen čtení),
Proficiencies (Skills, Expertise, Armor, Weapons, Tools, Languages z `computeProficiencies` nad draftem
wizardu), Spells, Feats (původ: Background / Species / Level N; ASI jako „Level 4: STR +2“), Hit points
(maximum a hit dice) a Equipment (jen při vytváření, tabulka z W-7). Hodnoty počítá `CharacterWizard`, komponenta
`src/creation/review/ReviewStep.tsx` jen zobrazuje. Staré řádky „Name: … / Class: …“ jsou pryč.

## D296 — Level-up Review má kartu „Level N — What's new“ (W-9, W26)

Nad běžnými kartami: nové features levelu (`levelUp.newFeatures`) jako rozbalovací řádky se stejnými třídami a
`ResolvedEntries` jako Features & Traits, text se dohledá přes `loadGrantedClassFeatures` pro draft postavy;
přírůstek HP „+5 → 33“ = maximum po uložení minus maximum před (D107); přidaná kouzla = rozdíl proti uložené
postavě; ASI nebo feat vzatý na tomto levelu. Řádek bez obsahu se vynechá. Seznam „Features gained at level N“
je pryč.

## D297 — Review vysvětluje zastaralou Expertise (W-9, doplňuje D294)

Když `expertiseSkillsAvailable` je false, Review nahoře ukáže řádek (role alert, třída jako v ExpertisePickeru):
„Expertise in Arcana needs a proficiency you no longer have.“ s tlačítkem „Go to Expertise“ (`goTo`). Uložení
zůstává zakázané přes `isReadyToSave`; nic se samo neodebírá.

## D298 — Nadpis karty je tlačítko jen tehdy, když je jeho krok v tomhle průchodu (W-9)

Ability scores → abilities, Proficiencies → background, Spells → spells, Feats → featAsi, Hit points → hitPoints,
Equipment → equipment, přes stávající `goTo` (zpět je vždy povolené, D252). Krok mimo `visibleSteps` (level-up
vynechává kroky, které daný level nemění) nechá nadpis prostým textem. Pozn.: krok „Proficiencies“ v liště je
`languages`, ale karta Proficiencies vede na `background` (zadání).

## D299 — Prázdná karta se na Review nezobrazí (W-9)

Spells a Feats se vynechají, když postava nemá žádné kouzlo / feat ani ASI; Equipment se ukazuje jen při
vytváření (Edit i level-up inventář nemění). Ability scores, Proficiencies a Hit points jsou vždy; prázdný řádek
Proficiencies je „—“.

## D300 — Efekt maximálních HP závisí i na ability scores (W-9, nález)

`loadCharacterMaxHp` v CharacterWizardu se spouštěl jen při změně třídy/druhu/featů/HP volby, ne při změně
ability scores ani bonusu pozadí. Při vytváření zůstal snímek z kroku Class (bez skóre, tedy Constitution
neznámá) až do Review, takže karta Hit points ukázala „—“ a výchozí `currentHp` (D107) se nepočítal. Do závislostí
přibyly `abilityScores` a `abilityBonus`.

## D301 — Nadpis karty Proficiencies vede na krok Proficiencies (W-9, mění D298)

Rozhodl uživatel: nadpis karty Proficiencies na Review skočí na krok, který lišta kroků jmenuje „Proficiencies“
(`languages`), ne na `background`. Zbytek D298 (tlačítko jen u kroku v tomto průchodu) platí.

## D302 — Karta Spells ukazuje jen vybraná kouzla (W-9)

Rozhodl uživatel: karta Spells na Review vypisuje kouzla, která hráč vybral (třída, volby podtřídy, volby options,
cantrip druhu). Vždy připravená kouzla (třída, podtřída) se na ní neuvádějí. Beze změny kódu.

## D303 — Dovednosti z featů od předmětu se nepočítají do poolu Expertise (F-6, upřesňuje D292)

Rozhodl uživatel: feat s původem `item` přispívá do `expertiseSourceSkills` ničím; dovednost, která odejde s předmětem,
není trvalý zdroj Expertise. Ostatní instance (ASI, pozadí, druh, ruční) platí dál. Karta Proficiencies na Review
dovednosti z předmětu dál vypisuje.

## D304 — Zastaralá Expertise při level-upu bez kroku Expertise neblokuje uložení (F-6)

Rozhodl uživatel: když průchod level-upu nemá krok Expertise, Review ukáže varování s textem „Fix it in Edit
Character.“ místo tlačítka „Go to Expertise“ a Save zůstane povolený. Tlačítko je jen tehdy, když `steps` krok
`expertise` obsahuje.

## D305 — Při `maxHpOverride` Review neukazuje „+gain → max“ (F-6)

Rozhodl uživatel: s ručním maximem je v kartě What's new řádek Hit points „Manual maximum: N“. Override je na obou
stranách level-upu, takže rozdíl by byl vždy +0.

## D306 — „Spells added“ zahrnuje kouzla z voleb třídy (F-6)

Rozhodl uživatel: do „Spells added“ patří i `classOptionalFeatureChoices[].spellChoices` vzatá na tomto levelu
(základ i aktuální stav se porovnává včetně nich).

## D307 — Zastaralá Expertise se měří proti zdrojovým dovednostem a má slovo podle důvodu (F-6)

Pick se měří proti `expertiseSourceSkills`, ne proti poolu. Tři důvody: ztracená proficiency („needs a proficiency you
no longer have“), už má Expertise z pevného zdroje nebo z volby featu („already has Expertise from another source“),
mimo povolený seznam třídy (Scholar; „is not in this class's allowed list“). Pool i krok Expertise navíc vynechávají
dovednosti, které mají vybranou Expertise z featu (`instance.proficiencies.expertise`). Znění obou nových vět zvolil
agent jako krátké neutrální; uživatel je může změnit.

## D308 — Seznam postav jako mřížka karet (U1–U7)

Nadpis „Your characters“, „Import character“ jako obrysové tlačítko vedle něj, „+ New character“ jako první karta
mřížky, klik na kartu otevře sheet, Rename/Export/Delete jsou v menu ⋯ na kartě. Záložka Markup demo z lišty zmizela,
stránka zůstává na `#/markup-demo`.

## D309 — Jedna hlavička ve všech pohledech

Wordmark FAMILLIAR vlevo vrací na seznam postav; vpravo Rolls (jen na sheetu), Flame a téma. Tlačítko Characters je
zrušeno. Místo vpravo nahoře zůstává volné pro pozdější „Sign in“.

## D310 — Rename přímo v kartě

Jméno karty se změní na vstup: Enter nebo opuštění pole uloží, Esc zruší; prázdné nebo nezměněné jméno nic nezapíše.
Přejmenování dvojklikem je zrušeno.

## D311 — Delete postavy přes ConfirmDialog

„Delete <name>?“, „This removes the character from this browser. It cannot be undone.“, tlačítka Keep (výchozí) /
Delete; Esc a klik na pozadí znamenají Keep. `confirm()` je pryč. Po smazání se focus přesune na kartu New character.

## D312 — Úvodní animace FAMILLIAR (U8, U9)

Podle docs/mockups/intro-preview.html: jen při prvním načtení appky v záložce (sessionStorage), jen když první adresa
je seznam postav (jinak se přeskočí a v záložce už nespustí), klik nebo klávesa přeskočí, při prefers-reduced-motion
se nespustí, e2e běží globálně s reducedMotion 'reduce'.

## D313 — Breath Weapon: DC, dosah a zranění v Actions (S3)

Řádek Breath Weapon (D186) ukazuje hodnoty jako řádek kouzla: dosah obě oblasti („15-foot cone / 30-foot line“),
záchranu „DC n DEX“, zranění jako tlačítko hodu (stejná komponenta jako u kouzel, záznam „Breath Weapon damage“)
a za ním typ. DC = 8 + modifikátor CON (včetně předmětů) + PB. Kostky podle celkové úrovně postavy z ruční
tabulky (PHB): 1d10, 2d10 od 5, 3d10 od 11, 4d10 od 17. Typ zranění z Draconic Ancestry (`resist` varianty);
nezvolený předek → „unresolved“ s důvodem. Rozhodl Daniel 3. 10. 2026.

## D314 — Výhoda na záchrany z rasy pod Saving Throws (S4)

Ruční tabulka (D21) podle záznamu rasy (jméno + zdroj, včetně linií/variant) a jména rysu, všechny knihy, ne jen
XPHB. Každý rys = jeden řádek v seznamu pod kartou Saving Throws (za řádky předmětů) a dole v jejím draweru,
s jménem rysu v závorce, např. „Advantage on saves to avoid or end Charmed (Fey Ancestry)“. Šest řádků záchran
beze značek. Shell Defense (Tortle) má podmíněný řádek „Advantage on Strength and Constitution saves while in your
shell (Shell Defense)“; Escaped Death (Reborn, death saves) zahrnut.
Rozhodl Daniel 3. 10. 2026.

## D315 — CAST řádek kouzla z rasy/featu sesílá s jejich vlastností (ruší část D190)

Mění část D190 „CAST podle třídy“. CAST řádek ve Spells bere čísla třídy jen u kouzla, které třída udělila
nebo které hráč vybral do třídy (`chosen`, class/subclass/optional-feature původ). Kouzlo udělené jen rasou nebo
featem sesílá i přes slot s vlastností té rasy/featu, stejně jako Actions a USE řádek. O všech třech řádcích
rozhoduje jedna funkce (`casterFor` v spellActionRowData.ts). Identita featu = instance featu (FeatInstance.key),
ne jméno: dvě Magic Initiate mají každá svou vlastnost a své počítadlo volného seslání; starý klíč počítadla
se dál čte jako záloha. Task F-7a, rozhodl Daniel 4. 10. 2026.

## D316 — Multiclass pojistka před krokem 10 (M0)

Edit Character je zablokovaný pro postavu s víc než jednou třídou, dokud nebude multiclass (M9): tlačítko na listu je
vypnuté s důvodem, přímá adresa úprav vrátí na list a saveCharacter při úpravě takové postavy vyhodí chybu (úprava by
zahodila všechny třídy kromě jedné). Import souboru kontroluje, že součet úrovní tříd je nejvýš 20 a že se žádná třída
(className + classSource) neopakuje; soubor se odmítne celý. Uložená data se záměrně nekontrolují: jedna špatná uložená
postava nesmí znepřístupnit celý seznam. Task M0, rozhodl Daniel 4. 10. 2026.

## D317 — Historie úrovní `Character.levelOrder` (M1a, schéma 57)

`levelOrder?: { className, classSource }[]`: položka i je třída, která vzala úroveň postavy i+1. Chybějící pole znamená
„neznámé“ (styl D43), ne prázdnou historii. Platné je jen tehdy, když délka = celková úroveň postavy a každá třída
(className + classSource) se v něm vyskytuje přesně tolikrát, kolik je její `level` v `classes`. Migrace 56→57: žádná
třída → `[]`, jedna třída → ta třída `level`krát, víc tříd → pole chybí (pořadí neznáme, nehádá se). Nekonzistentní nebo
poškozené pole se při čtení uložených dat i při importu zahodí (postava pak historii nemá), nikdy kvůli němu neselže
seznam ani import; export ho nese. Zápis: vytvoření a Edit (jen jedna třída od M0, Edit může třídu změnit) ho přestaví
jako uloženou třídu `level`krát, level up přidá položku na konec, Remove level odebere poslední; bez historie zůstává bez
ní. Zatím ho nic nečte (M4, M6, M8). Task M1a, rozhodl Daniel 4. 10. 2026.

## D318 — Styl boje po třídách a zdroj voleb (M1b, schéma 58)

`Character.fightingStyle?: string | null` nahrazuje `fightingStyles?: { className?, classSource?, name, source? }[]`,
nejvýš jedna položka na třídu (className + classSource); className a classSource jsou buď obě, nebo žádná. Každá volba
v `CharacterOptionalFeatureChoice.choices` (manévry, runy, Arcane Shot, styly College of Swords i třídní Eldritch
Invocations, Metamagic) má volitelný `source` ve vlastním typu `CharacterOptionalFeaturePick`; sdílený `LeveledChoice`
(masteries, expertise) se nemění. Jedno pravidlo shody v jednom místě (choiceMatch.ts), které používají všichni čtenáři:
volba se zdrojem sedí na jméno A zdroj, volba bez zdroje jen na jméno, první shoda, přesně jako dřív. Migrace 57→58:
null/chybějící → pole chybí; jedna třída → položka s tou třídou, bez zdroje; víc tříd (importovaný multiclass, pořadí
neznáme) nebo žádná třída → jedna položka bez className/classSource (nepřiřazená, čte se jako dřív, pro libovolnou třídu);
staré volby beze změny. Poškozený `fightingStyles` v uložených datech je chyba validace jako dřív `fightingStyle`; neznámé
klíče uvnitř položek se při čtení zahodí jako u ostatních vnořených polí. Každé nové uložení z průvodce (vytvoření, Edit,
level up) zapíše třídu stylu a zdroj; volbě bez zdroje doplní zdroj řádku, na který ji jméno dnes vede (první shoda), takže
se uloží to, co list už ukazoval. `CharacterClass.subclass` zůstává záměrně jen jménem: classes.json nemá žádné jméno
podtřídy s víc než jedním zdrojem (DATA.md) a změna by zasáhla 26 souborů. Task M1b, rozhodl Daniel 6. 10. 2026.

## D319 — Zdroj koncentrace a stálá id ručních featů (M1c, schéma 59)

`play.concentratingOn?: { name, source? } | null` místo holého jména kouzla. Shoda podle pravidla D318 (choiceMatch.ts):
se zdrojem jméno A zdroj, bez zdroje jen jméno, jméno porovnané přesně jako dřív. Každý nový zápis (Concentrate, CAST,
USE) uloží i zdroj kouzla; Long Rest a zrušení koncentrace dál zapisují null. Hlavička ukazuje jen jméno. Ruční featy
(`grantedFeats` s origin 'manual') mají uložené `id: string` a klíč instance je `manual:<id>` (i uvnitř klíčů
`resourceUses` pro free casty). Nový ruční feat dostane náhodné id, které na postavě nikdy nebylo; jiný origin id nemá.
Odebrání ručního featu smaže i jeho `resourceUses` (klíče `spell:…#manual:<id>:…`). Migrace 58→59: řetězec → `{ name }`
bez zdroje, null/chybějící beze změny; ruční featy dostanou id "0", "1", … podle dosavadního pořadí, takže id
migrovaných featů = jejich stará pozice a uložené klíče se nezmění ani o bajt. Featy z vlastních předmětů
(`item:<řádek>:<n>`) mají stejný problém s pořadím, ale řeší se až se stálými id řádků inventáře — mimo rozsah. Task M1c.

## D320 — Oprava při čtení a pojistka při zápisu (F-8, schéma zůstává 59)

Rozšiřuje D317, zpřesňuje D316, D318 a D319 (z nich se mění jen to, že uvedené chyby už nejsou fatální). Postava ve
schématu 59 se při čtení uložených dat i při importu opraví, nikdy kvůli tomu neselže seznam: `play.concentratingOn`,
které není `{ name, source? }` s neprázdnými řetězci (holý řetězec, prázdné jméno či zdroj), se zahodí (null);
`fightingStyles` si nechá první položku na vlastníka (className + classSource, nepřiřazené jako jeden vlastník), špatně
tvarované položky a další položky téhož vlastníka se zahodí; ruční feat bez id, s id mimo formát nebo s opakovaným id dostane
deterministické id: pozici mezi ručními featy jako v migraci 58→59 ("0", "1", …), a když je zabrané, `repaired-<n>`, pak
`repaired-<n>-2`, … (zabraná id se sbírají předem, první držitel platného id si ho nechává, kolize nevznikne); `id` na
featu jiného původu než manual se zahodí jako dřív neznámé klíče. `fightingStyles`, které není pole, a ostatní kontroly
zůstávají fatální. Starší schémata se neopravují (odmítají se jako dřív). Id ručního featu musí odpovídat
`^[^:#|]+$` (jinak by `manual:<id>` a klíče resourceUses šly zaměnit), na zápisu to validátor odmítne. Zápis: každý úzký
setter, který mění `play` nebo `grantedFeats` (včetně HP, odpočinků, koncentrace, ručních featů), spustí
`describeCharacterError` na změněné postavě a před zápisem vyhodí chybu, stejně jako W20 u HP. `removeManualFeat` vyhodí
„No manual feat at key“, když nic neodebral, a odebere i starý (před A2-1) čítač `spell:feat:<jméno>:…`, pokud na
postavě nezůstala jiná instance téhož featu. `hasFightingStyle` bere uložené jméno jako zálohu jen tehdy, když
v datech není žádný řádek toho jména (D318). Migrace 56→57 nestaví `levelOrder` pro úroveň nad 20. Task F-8.

## D321 — Záchranné hody a zdatnosti multiclass postavy z první třídy (M2, schéma zůstává 59)

Zpřesňuje D11: záchranné hody se už neberou ze všech tříd v poli, ale jen z první třídy. První třída = první položka
`levelOrder` (D317), když chybí, první položka `classes`; jeden helper `firstClass` v characterLevel.ts. První třída dává
své startovní zdatnosti (zbroj, zbraně, nástroje, volby nástrojů i nástroje podtřídy jako dřív). Každá další třída dává
jen pevnou část `multiclassing.proficienciesGained` (zbroj, zbraně, pevné nástroje ze strukturovaného
`toolProficiencies`; textové `tools` se nečte); Monk, Sorcerer a Wizard nic. Multiclass nikdy nedává záchranné hody.
Ostatní zdroje záchran (rysy, předměty, featy) beze změny. Kartu Proficiencies, její drawer, útoky zbraní a
prerekvizity featů v Manage Feats čte jedna funkce `classProficiencyGrants`; řádek nese původ „<Třída> (multiclass)“.
Volby (nástroj Barda, multiclass dovednost Barda/Rangera/Rogua/Artificera, nástroje podtřídy nepočáteční třídy —
Battle Master, Knowledge Domain) odloženy do M7 s level upem. Task M2, rozhodl Daniel 6. 10. 2026.

## D322 — Společné sloty kouzel multiclass sesilatele (M3, schéma zůstává 59)

Společná tabulka (XPHB „Multiclassing > Spell Slots“) platí jen pro postavu se Spellcasting ze DVOU a více tříd; s jednou
nebo žádnou zůstávají sloty z tabulky té třídy. Pact Magic (Warlock) není Spellcasting a nikdy se nepočítá; pact sloty
zůstávají oddělené beze změny (D11). Úroveň sesilatele = součet: celé úrovně `casterProgression` "full", polovina
zaokrouhlená NAHORU u "artificer" (Paladin XPHB, Ranger XPHB, Artificer EFA), třetina zaokrouhlená DOLŮ u "1/3"
(Eldritch Knight, Arcane Trickster), jakákoli jiná hodnota polovina dolů. Podtřída "1/3" se počítá až od úrovně, kde
její tabulka dává první slot (EK/AT od 3). Řádek tabulky = `rowsSpellProgression` Wizarda XPHB pro tu úroveň (shodný s
tabulkou v knize). `spentSpellSlots.ordinary` zůstává jeden sdílený pool po úrovních slotu. Všichni čtenáři maxim berou
`characterSpellSlotMaxima` (spellSlots.ts). Mimo rozsah (M5): které úrovně kouzel třída smí připravit, `spellLimitReason`,
`highestCastableLevel` po třídách, Hit/DC multiclass kouzel, volba poolu u CAST, upcast do pact slotů. Task M3, 6. 10. 2026.

## D323 — Maximum HP po úrovních z historie úrovní (M4, schéma zůstává 59)

Kostka každé úrovně postavy = kostka třídy té úrovně: jedna třída = ta třída pro všechny úrovně, víc tříd = podle
`Character.levelOrder` (D317). Jediná implementace `hitDiePerLevel` (maxHitPoints.ts) pro `computeMaxHitPoints` i
`HitPointsPicker`. Úroveň 1 = maximum kostky první třídy, další úrovně = uložená hodnota, jinak pevný průměr kostky té
úrovně; poznámka D43 „nelze hodit“ se porovnává s kostkou té úrovně. Víc tříd bez platné historie = nevyřešeno s textem
„Cannot tell which class each level came from (no level history). Set a manual maximum.“; `maxHpOverride` vyhrává dál.
Krok Hit points při level-upu už neukazuje řádek Level 1, jen novou úroveň (rozhodl Daniel); creation a Edit ho
ukazují dál. Brána `hitDieKey` a průběžné max HP wizardu zůstávají jednotřídní do M7. Task M4, 6. 10. 2026.

## D324 — Neznámá maxima slotů ukazují důvod, pact úroveň v maximech (F-9, schéma zůstává 59)

Když `characterSpellSlotMaxima` vrátí nevyřešeno (chybí řádek Wizard XPHB pro společnou úroveň, nebo třída v datech slotů),
karta Spells i drawer Spell Slots ukážou důvod komponentou `UnresolvedValue` (jako max HP) místo tichých nulových slotů.
`CharacterSpellSlotMaxima` nově nese `pactSlotLevel` (0 bez Pact Magic); sheet ho čte odtud, ne z `spellSlotsEntries`.
Chování při známých datech beze změny. Task F-9, 6. 10. 2026.

## D325 — Vybrané kouzlo patří třídě, která ho vybrala (M5a, schéma zůstává 59)

Podle XPHB „Multiclassing > Spellcasting“: kouzlo z `spellChoices` patří třídě svého záznamu a sesílá se s jejím Hit/DC;
always-prepared kouzlo podtřídy se sesílá s třídou, které podtřída patří. Kouzlo vybrané dvěma třídami = dva řádky (Spells
i Actions), každý s čísly své třídy; granty (podtřída, feat, druh) se slévají do řádku první vybírající třídy. U víc tříd
provenance „player pick (<Třída>)“, řádek na Actions nese název třídy. Limity se počítají po třídách jako u jedné třídy:
nejvyšší úroveň z VLASTNÍ tabulky třídy (pact úroveň u Warlocka), počty cantripů a kouzel jen proti kouzlům té třídy;
neznámá data jedné třídy ukážou jen její důvod. Manage Spells filtruje po třídách už dřív. Volba poolu u CAST a upcast do
pact slotů zůstávají na M5b. Task M5a, 6. 10. 2026.

## D326 — CAST s výběrem poolu a upcast do pact sekce (M5b, schéma zůstává 59)

Podle XPHB „Multiclassing > Spellcasting > Pact Magic“: pact sloty sesílají kouzla Spellcasting tříd a běžné sloty
Warlockova kouzla. V sekci, která má běžné i pact sloty (jen úroveň pact slotu), má každý CAST řádek dvě tlačítka „Slot“
a „Pact“ („Cast X with a spell slot“ / „… with a Pact Magic slot“); každé utratí svůj pool a je disabled, když je pool
prázdný („No spell slots left“ / „No Pact Magic slots left“). Nahrazuje „při obou poolech běžný“ z D189. Upcast řádky
(D207, pravidla beze změny včetně `entriesHigherLevel`) jdou i do pact sekce pro kouzla nižší úrovně, než je pact slot,
bez ohledu na třídu, se stejným odznakem; nahrazuje „jen do běžných sekcí“ z D207 bodu 4. Sekce s jedním poolem a
single-class postavy mají jedno CAST jako dřív (pact-only Warlock dál podle D189). Vybrané kouzlo `unavailable` (D325)
nejde seslat z žádného poolu. Úložiště beze změny (`spentSpellSlots.ordinary` / `.pact`). Task M5b, 6. 10. 2026.

## D327 — Pact řádek pro kouzlo bez slotu své úrovně (M5b follow-up, schéma zůstává 59)

Doplňuje D326: kouzlo nižší úrovně, než je pact slot, jehož vlastní úroveň nemá běžné sloty ani není pact úrovní, dostane
v pact sekci řádek s odznakem a jedním CAST z pact poolu i bez `entriesHigherLevel` (Warlock 5 / Sorcerer 1: Misty Step
ve 3rd). Kouzla se slotem své úrovně dál podle D207; disabled CAST ve vlastní sekci zůstává. Rozhodl Daniel 6. 10. 2026.

## D328 — Level gains na dvou osách úrovní (M6, schéma zůstává 59)

`levelGainsFor(character, cílová třída, …)`: úroveň postavy = součet úrovní + 1, úroveň třídy = úroveň cílové třídy + 1
(nová třída 1). Vše, co data klíčují úrovní třídy (podtřída, fighting style, mastery, expertise, volby rysů, ASI/Epic
Boon, kouzla, nástroje/jazyky/dovednosti), čte úroveň cílové třídy a mění jen ji; hit points zůstávají na ose postavy.
Nová třída na úrovni 1 se počítá také, ale bez záchranných hodů, startovního vybavení, startovních dovedností a
startovních voleb nástrojů (Bard, Monk, Artificer); multiclass volba dovednosti/nástroje z `proficienciesGained` čeká na
M7. Blok Level up pro víc tříd (D316) se přesunul z `levelGainsFor` do `levelUpTarget` (stejný text). `FeatAsiChoice.level`
zůstává úrovní postavy; karty ASI/featů se na úrovně postavy mapují přes `levelOrder` (`featAsiCharacterLevels`), víc tříd
bez historie = neznámé. Remove level: jádro odebírá úroveň třídě z `levelOrder.at(-1)` na obou osách, brána D316 trvá;
level up připíše do `levelOrder` třídu, jejíž úroveň vzrostla. Zápis víc tříd s nekonzistentním `levelOrder` je chyba,
čtení a import beze změny (D317). Task M6, rozhodl Daniel 6. 10. 2026.

## D329 — Level up existující třídy multiclass postavy (M7a, schéma zůstává 59)

Zpřesňuje D316 a D328. Level up postavy se dvěma a více třídami otevře před průvodcem malé okno „Level up which class?“
s tlačítkem na každou třídu („Warlock 6 → 7“) a Cancel; třída na úrovni 20 se nenabízí. Jedna třída jde rovnou do
průvodce jako dřív (okno vždy a „+ New class…“ až M7b). Zvolená třída je v adrese
`#/character/<id>/level-up/<className>/<classSource>`, takže F5 ji drží; multiclass adresa bez třídy nebo s třídou, kterou
postava nemá, vrací na list. Multiclass bez konzistentního `levelOrder` nemůže levelovat: tlačítko je vypnuté s důvodem
„Cannot tell which class each level came from (no level history).“ Průvodce plní všechna pole po třídách (podtřída, styl
boje, kouzla, volby rysů, kouzla podtřídy, Wild Shape, vlastní optional features třídy a její podtřídy) jen z levelované
třídy; uložení zvedne jen ji o 1 (ostatní třídy a pořadí beze změny), záznamy ostatních tříd předá beze změny a připíše
třídu do `levelOrder`. Pole na ose postavy (masteries, expertise, featAsiChoices, hitPointLevels) drží své položky a přidají
novou úroveň; počet masteries/expertise = držené + přírůstek levelované třídy. Karty ASI/featů v multiclass level upu jdou
přes `featAsiCharacterLevels`. Prerekvizity featů v kroku ASI/Feat a pool weapon mastery čtou zdatnosti všech tříd
z `classProficiencyGrants` (D321), stejně jako Manage Feats. Edit (M9) a Remove level (M8) pro víc tříd zůstávají
zablokované. Task M7a, rozhodl Daniel 7. 10. 2026.

## D330 — Vstup do nové třídy přes Level up (M7b, schéma 60)

Zpřesňuje D329. Okno „Level up which class?“ se otevře pro každou postavu, i jednotřídní: tlačítko na každou drženou
třídu a „+ New class…“, které ukáže třídy z výběru tříd při tvorbě kromě držených. Multiclass vzniká jen přes Level up,
nikdy při tvorbě. Prerekvizita (XPHB „Multiclassing > Prerequisites“): 13 v primární vlastnosti nové třídy A každé
držené třídy, z top-level `primaryAbility` (pole = NEBO, klíče v jednom objektu = A). Skóre = základ + background +
druh + featy/ASI, předměty nikdy (jako D253). Nesplněná třída je v seznamu vypnutá s důvodem („Needs Charisma 13
(Sorcerer). You have 12.“, u držené „…, a class you already have“); tvrdý blok bez výjimky, platí i pro přímou adresu.
Adresa `/level-up/<className>/<classSource>` s nedrženou třídou = nová třída na úrovni třídy 1. Volba dovednosti/nástroje
z `multiclassing.proficienciesGained` (Bard: dovednost + hudební nástroj, Ranger/Rogue/Artificer: dovednost ze seznamu)
se dělá v kroku Languages a ukládá do `Character.multiclassPicks?: { className, classSource, kind: 'skill'|'tool', name }[]`
(schéma 60, migrace 59→60 nic nepřidá; špatná hodnota se při čtení zahodí, import ji odmítne), aby Remove level (M8)
věděl, co smazat. Nová třída se připíše na KONEC `classes` (úroveň 1) a do `levelOrder`; záznamy ostatních tříd projdou
beze změny (M7a). Jednotřídní postava bez `levelOrder` (starší save) ho má při vstupu do druhé třídy přestavěný jako
tu třídu `level`krát; levelování držené třídy ho dál nechává „neznámé“. Hit points nové úrovně = kostka nové třídy,
průměr nebo hod, nikdy maximum. Bez záchranných hodů, startovního vybavení, startovních dovedností a startovních voleb
nástrojů (D328). Task M7b, rozhodl Daniel 7. 10. 2026.

## D331 — Kouzlo držené přes dvě třídy = jeden řádek na třídu (F-10)

Zobecňuje D325. Kouzlo, které postava drží přes víc tříd, má řádek za každou třídu a každý řádek počítá s čísly své třídy
(DC, útok, vlastnost): vybral ho Wizard a Cleric ho má vždy připravené (třída nebo subclass), nebo ho vždy připravují subclassy
dvou různých tříd (Cleric Light Domain a Warlock Fiend Patron: Burning Hands). Vždy připravená kopie třídy B se nepočítá do
limitu třídy A, výběr třídy A se do limitu A počítá jako dřív. Stejná třída, která kouzlo vybrala i má vždy připravené, zůstává
jeden řádek. V kroku Spells ve wizardu i v Manage Spells má řádek kouzla, které jiná držená třída už má vždy připravené, krátkou
poznámku „Already prepared by <Class>“; výběr zůstává povolený. Záložní text „could belong to more than one casting class“ zůstává
jen pro případy, které opravdu nejdou přiřadit. Jednotřídní postava se chová beze změny. Task F-10, rozhodl Daniel 7. 10. 2026.

## D332 — Remove level multiclass postavy z historie úrovní (M8, schéma zůstává 60)

Zpřesňuje D316, D328 a D329. Remove level vždy odebere poslední úroveň historie, `levelOrder.at(-1)`: ta třída ztratí jednu
úroveň třídy, postava jednu úroveň postavy; volba třídy není. Multiclass bez konzistentního `levelOrder` má tlačítko vypnuté
s důvodem „Cannot tell which class each level came from (no level history).“ (jako Level up). Třída, která klesne na 0, zmizí
z `classes` i se vším, co jí patří: `spellChoices`, `subclassSpellChoices`, `classFeatureChoices`, `wildShapeForms`,
`multiclassPicks` a položka `fightingStyles` té třídy (záznamy bez úrovně), plus vše, co nese úroveň postavy nebo třídy, jako
u každého odebrání (masteries, expertise, volby optional features, jazyky a nástroje rysů, HP té úrovně). Kouzla z Pact of the
Tome odpadnou s odebranou volbou. Spotřeba zdroje, který po odebrání úplně zmizí, se smaže; utracené kostky a sloty se ořežou
jako dřív. `play.concentratingOn` se vynuluje, když kouzlo odešlo s třídou a žádná jiná uložená volba ho nedrží. Okno potvrzení
má nahoře výrazný řádek „<Class> will be removed from this character.“ nad seznamem ztrát. Zůstane-li jedna třída, je to běžná
jednotřídní postava a `levelOrder` se drží. Odebrání úrovně třídy, která zůstane na 1+, funguje pro víc tříd stejně jako pro
jednu. Čtení uložených dat zahodí jen položky `multiclassPicks` třídy, kterou postava nemá (review M5–M7 nález 4). Edit pro víc
tříd zůstává zablokovaný (M9). Task M8, rozhodl Daniel 7. 10. 2026.

## D333 — Edit Character multiclass postavy (M9, schéma zůstává 60)

Zpřesňuje D316 a D329. Edit postavy s víc třídami je povolený, má-li konzistentní `levelOrder`; jinak je tlačítko Edit vypnuté
s důvodem „Cannot tell which class each level came from (no level history).“ a adresa editu vrací na list. Jednotřídní Edit beze
změny (třídu smí změnit). V multiclass Editu jsou třídy, jejich pořadí, úrovně i `levelOrder` zamčené, třídu nelze přidat ani
odebrat. Krok Class má přepínač tříd (tlačítko na drženou třídu); aktivní třída ukazuje podtřídu, volby rysů třídy, optional
features a v kroku Spells svá kouzla. Přepnutí drží neuložené změny ostatních tříd. Podtřídu lze změnit jako v jednotřídním Editu
(staré volby podtřídy odpadnou, nové se nabídnou). Druh, background, vlastnosti, featy, jazyky, skilly, expertise a HP jako dnes;
weapon masteries, expertise, ASI/feat a krok Hit points počítají se všemi drženými třídami na ose postavy jako level up. Vlastnost
pod multiclass prerekvizitou držené třídy uložení nebrání; krok Abilities ukáže tlumenou poznámku za každou takovou třídu, např.
„Below the multiclass prerequisite of Rogue (Dexterity 13). Rules check this only when entering a class.“ (OR/AND jako D330).
Neúplná neaktivní třída: Save vypnutý a Review vypíše řádek „<Class> has unfinished choices: <fráze, …>. Switch to <Class> in step
Class to finish them.“; fráze jsou anglické krátké („choose 2 more spells“, „choose a subclass“, „requirements still loading“…).
Přepínání tříd zůstává volné. `multiclassPicks`: krok Proficiencies ukáže sloty každé ne-první třídy s volbou a lze je změnit.
Poznámka „Already prepared by <Class>“ i v Editu (ostatní držené třídy); Review ukazuje řádek tříd a kostek jako multiclass level up
(„Warlock 6 / Sorcerer 3“, „6d8 + 3d6“). Cancel porovnává i neuložené změny ostatních tříd. Potvrzuje rozhodnutí M9a: fighting
style bez třídy (pre-58) se při seedu nepřiřadí žádné třídě a uloží se beze změny; optional-feature záznam, který si žádná držená
třída nenárokuje, jede s `classes[0]`. Task M9b, rozhodl Daniel 8. 10. 2026.

## D334 — Opravy z review M8–M9b (F-11, schéma zůstává 60)

Zpřesňuje D333 (část o fighting style bez třídy je nahrazena bodem 2). (1) Tool picky podtříd drží save i krok Languages stejně
jako sheet: nástroje první třídy plus podtřídní nástroje všech ostatních držených tříd. (2) Fighting style bez třídy (pre-58) se
v multiclass Editu při seedu přiřadí první držené třídě bez vlastního stylu, jejíž úroveň dosáhla úrovně rysu Fighting Style;
save ho zapíše s tagem té třídy a netagovaný záznam nahradí. Žádná třída nevyhoví → zůstane netagovaný beze změny. (3) V Editu
(jednotřídním i multiclass) nově zvolená mastery, expertise nebo volba optional feature podtřídy převezme úroveň odebrané volby,
kterou nahrazuje (párování v pořadí); nezměněné volby si úrovně drží, takže Remove level je najde. (4) Typ optional feature, který
uvádí víc držených tříd, patří první z nich. (5) Uložený `subclassSource` záznamu kouzel podtřídy se při save nepřepisuje
vyhledáním, dokud se podtřída nezměnila. Beze změny kódu zůstává (6): sdílený název zdroje (Channel Divinity u Clerica i
Paladina) se při odebrání jedné třídy ořízne, nesmaže, a koncentrace na kouzlo, které drží i feat, s odebranou třídou končí; obojí
pokrývá test. Volnější Expertise v multiclass Editu než při level upu se nemění a přechází na M10. Task F-11, rozhodl Daniel
8. 10. 2026.

## D335 — Expertise a Weapon Mastery po třídách v multiclass Editu (M10a, schéma zůstává 60)

Nahrazuje část D333 o expertise a weapon masteries na ose postavy (sčítání počtů a uvolnění restrikce Scholar neomezenou třídou).
Multiclass Edit ukazuje zvlášť picker Expertise a zvlášť picker Weapon Mastery pro třídu aktivní v přepínači kroku Class, s jejím
vlastním počtem a seznamem (stejná způsobilost jako level up té třídy: Scholar jen ze svých dovedností, ve kterých má postava
proficienci). Volby jiných držených tříd picker nenabízí. Krok Expertise se ukáže, jen když ho aktivní třída dává. Volba patří
třídě, která vzala úroveň postavy uloženou na volbě (`levelOrder`), pokud ta třída volbu dává. Jinak (bez úrovně, nebo úroveň
třídy, která volbu nedává) připadne první držené třídě v pořadí `levelOrder`, která volbu dává, jméno povoluje a má volné místo;
žádná taková → první třídě, která volbu dává; žádná třída volbu nedává → nepatří žádné a uloží se beze změny. U masteries jména
neomezuje žádná třída (pool je u multiclass postavy společný, D329). Save drží úroveň každé volby; nová volba v pickeru třídy X
převezme úroveň odebrané volby téže třídy (párování D334 jen uvnitř třídy), jinak dostane úroveň postavy, na které třída X získala
první dosud neobsazené místo té volby. Neúplná Expertise nebo Mastery neaktivní třídy blokuje Save jako ostatní neúplné volby
(„choose 1 more Expertise skill“, „choose 2 more weapon masteries“). Jednotřídní Edit, tvorba a level up beze změny. Task M10a,
rozhodl Daniel 8. 10. 2026.

## D336 — Channel Divinity po třídách a třída u level featů v Manage Feats (M10b, schéma zůstává 60)

Nahrazuje D334 bod 6 (sdílený název zdroje). (1) Pool, který tabulky dvou a více držených tříd počítají na jejich úrovni nad nulou
(obecně, v datech dnes jen Channel Divinity), má každá taková třída vlastní: maximum z vlastní tabulky na vlastní úrovni třídy,
obnova při Short Rest podle textu vlastních rysů té třídy. Klíč v `play.resourceUses` i viditelný název je `<pool> (<třída>)`,
např. „Channel Divinity (Cleric)“. (2) Dává-li pool jen jedna třída, zůstává prostý název a klíč „Channel Divinity“; jednotřídní
postavy a jejich savy se nemění. (3) Rys nebo volba, která pool utrácí, utrácí pool třídy, která rys dává (`className` granted
feature; nenavázaná volba ve Features podle vlastníka volby). (4) Starý save s rozděleným poolem a počtem pod prostým klíčem: při
čtení se počet přidělí poolu první třídy (`firstClass`, jinak první granting třídě v pořadí `classes`), oříznutý na její maximum;
další zápis uloží nový klíč. (5) Remove level: odebraná třída si bere svůj pool i počet (D332); dává-li pool po odebrání už jen
jedna třída, její počet se vrátí pod prostý klíč. Klesne-li třída jen pod úroveň poolu (Paladin 3 → 2), její klíč „Channel Divinity
(Paladin)“ se z `play.resourceUses` smaže stejně jako u odebrané třídy (D332); znovuzískaná úroveň začíná s plným poolem. (5b) Level
up, který pool rozdělí (Cleric 3 / Paladin 2 → Paladin 3, i když je Paladin první třída): počet pod prostým klíčem „Channel Divinity“
připadne třídě, která prostý pool držela před level upem (do té doby jediná granting třída), oříznutý na její maximum; pool nové
třídy začíná plný. Děje se při uložení level upu, takže handover z bodu 4 platí jen pro staré savy. (6) Manage Feats: chip ASI řádku a featu z úrovně u multiclass postavy ukazuje totéž co Features tab (`featSource`,
„From Wizard 4“ z `levelOrder`); bez určení zůstává „From level N“, jednotřídní postava beze změny. Task M10b, rozhodl Daniel
8. 10. 2026.

## D337 — Opravy z review M10 (F-12, schéma zůstává 60)

Zpřesňuje D335. (1) Save zapíše `abilityBonus` jen neprázdný; jinak nechá uložený (chybějící zůstane chybět). Level up neprochází
krokem Background, takže postava uložená bez `abilityBonus` by jinak dostala `{}`, které validace odmítne. Stejně se kontroluje
třídní skilly a fighting style při level upu: ani jeden nezapíše hodnotu, kterou validace odmítne. (2) Ponechaná volba Expertise
nebo mastery bez razítka úrovně zabírá místo své třídy: před přidělením nejnižšího volného místa nové volbě se z volných míst
odebere tolik nejnižších, kolik má třída ponechaných voleb bez razítka. (3) Multiclass Edit: když se držené třídě nenačtou data
grantu Expertise nebo mastery, Save je zablokovaný a krok Review i místo vedle tlačítka Save ukazují „<Class> data failed to load.
Reload the page and try again.“ Uložené volby té třídy se neskrývají (volby s razítkem její úrovně jí zůstanou) a nové se od ní
nechtějí. (4) Volba přidaná a znovu odebraná v jednom běhu nenechá záznam ve vlastnících voleb, takže Cancel se neptá zbytečně.
(5) Psionic Energy Die u Psi Warrior + Soulknife zůstává jeden pool s Fighterovým maximem (sloupec Soulknife má jiné jméno);
nerozhodnuto, otázka v QUESTIONS.md. Task F-12, rozhodl Daniel 8. 10. 2026.

## D338 — První výběr podtřídy při level upu nemaže dřívější volby (F-13, schéma zůstává 60)

První výběr podtřídy při level upu (podtřída null → zvolená) zachová vybraná kouzla, invokace a Wild Shape formy. Mazání zůstává jen
při změně už existující podtřídy (Edit, M9b). Nález 1 z M11a. Task F-13, rozhodl Daniel 8. 10. 2026.

## D339 — Kouzlo, které podtřída dává jako always prepared, wizard z výběru téže třídy odebere (F-14)

Když podtřída dává kouzlo jako always prepared a hráč ho už má mezi vybranými kouzly téže třídy, wizard ho z výběru sám odebere
a ukáže poznámku nad počítadlem. Vybrané kouzlo jiné třídy zůstává. Uložené postavy se nemigrují. Nález z F-13. Task F-14,
rozhodl Daniel 9. 10. 2026.

## D340 — Nálezy M11b: Savant kouzla, subclass skills jiné třídy, always prepared od třídy (F-15)

(1) Výběr dvou Savant kouzel (Abjurer, Diviner, Evoker, Illusionist) je na kroku Spells nad seznamem kouzel třídy, ne pod ním;
Next na ně dál čeká. (2) Výběr podtřídy jedné třídy maže jen subclass skills a jazyky podtříd té třídy; skills a jazyky jiné
držené třídy zůstávají v level upu i v Editu. (3) Kouzlo, které dává sama třída jako always prepared od pozdější úrovně (Divine
Smite u Paladina 2, stejně Find Familiar Druid 2, Find Steed Paladin 5, Contact Other Plane Warlock 9, Power Word Heal/Kill
Bard 20), wizard z výběru téže třídy odebere stejně jako D339 a poznámka jmenuje třídu: „Divine Smite is always prepared by
Paladin and was removed from your picks.“ Uložené postavy se nemigrují. Nálezy M11b. Task F-15, rozhodl Daniel 9. 10. 2026.

## D341 — Změna podtřídy v level upu, Remove level pod grant, poznámka u uložených duplikátů (F-16)

(1) Kouzla třídy a Wild Shape formy se při změně podtřídy mažou jen tehdy, když načtená postava už podtřídu této třídy měla (Edit);
přepnutí A → B v jednom běhu level upu nebo tvorby je nemaže (upřesňuje D338). Volby patřící podtřídě samé se mažou při každé změně.
(2) Remove level pod úroveň, od které třída nebo podtřída dává kouzlo jako always prepared, odebraný pick (D339, D340) nevrací; místo
zůstane prázdné a hráč ho doplní v Manage Spells. (3) Poznámka „removed from your picks“ (D339, D340) se ukazuje i tehdy, když wizard
odebere duplikát, který už byl uložený (postavy před F-14), v Editu i level upu. Task F-16, rozhodl Daniel 10. 10. 2026.

## D342 — Třída bez vlastního kouzlení maže kouzla i u nové postavy při změně podtřídy (F-16b)

U třídy, která sama nekouzlí a kouzla dostává jen od podtřídy (Fighter s Eldritch Knight, Rogue s Arcane Trickster), změna podtřídy
ve wizardu smaže vybraná kouzla třídy i u nové postavy (výjimka z D341 bod 1). „Bez vlastního kouzlení“ se bere z načtených dat
tříd (`hasOwnSpellcasting`: žádná tabulka slotů třídy a ne pact), ne ze jmen tříd. Třídy s vlastním kouzlením zůstávají podle D341.
Task F-16b, rozhodl Daniel 11. 10. 2026.

## D343 — Prvky podtřídy se párují bez classSource (F-17)

Záznam podtřídy (má `subclassShortName`) je dosažen, když sedí `className`, úroveň a `subclassShortName` + `subclassSource`
na podtřídu postavy; `classSource` se u něj nekontroluje, protože starší podtřídy (XGE, TCE) na třídách XPHB mají záznamy
vedené pod PHB (DATA.md). Záznamy třídy (bez `subclassShortName`) zůstávají přísně na `classSource`. Postava třídy PHB
se nemění (0 záznamů navíc). Task F-17, rozhodl Daniel 11. 10. 2026.

## D344 — Kensei zbraně a Elegant Courtier: uložení a vlastnictví (F-19)

Schéma 61 přidává dvě volitelná pole na úrovni postavy. `kenseiWeapons: { name, level }[]`: `name` je jméno základní
zbraně z items.json, `level` je úroveň Monka, jejíž slot volba plní (3, 3, 6, 11, 17; na 3 jedna melee a jedna ranged).
Nabídka: obyčejné zbraně (rarity „none“) kategorie simple/martial bez Heavy a Special, plus Longbow podle textu
featury; jedna položka na jméno. Volba dává zdatnost se zbraní a zbraň se počítá jako monk weapon (DEX a Martial Arts die
přes stávající logiku). Platí jen dokud má postava Monka XPHB s Way of the Kensei na úrovni volby; Remove level Monka
z úrovně N maže volby s `level` N. `elegantCourtierSave: 'intelligence' | 'charisma'` se ukládá jen pro Fighter XPHB
Samurai 7+ a list ho čte jen tehdy, když má postava Wisdom save z jiného zdroje; jinak dává Elegant Courtier Wisdom.
Remove level Fightera ze 7 ho maže. Ve wizardu obojí na kroku Proficiencies a blokuje Next jako subclass tool/skill
volby; level up se ptá jen na sloty dané úrovně. Task F-19.

## D345 — Výměna jedné známé volby při level upu (F-20)

1. Druhy: Eldritch Invocations `EI` a Metamagic `MM` (F-20a). Runy `RN` (Rune Knight), manévry `MV:B` (Battle Master)
   a Fighting Style feat Fightera následují v F-20b.
2. Výměna je volitelná, nejvýš jedna na druh a level up, jen u třídy, která úroveň získává. Edit a nová postava ji nemají.
3. Volbu, kterou jiná držená volba vyžaduje jako prerekvizitu (Pact of the Blade → Thirsting Blade), nelze vyměnit;
   je zobrazena zakázaná s důvodem, který jmenuje závislou volbu.
4. Náhrada musí splnit prerekvizity na NOVÉ úrovni a nesmí být už držená (pokud ji data nedovolují opakovat).
   Pod-volby vyměněné volby (dnes jen kouzla Pact of the Tome) odcházejí s ní; pod-volby náhrady se volí ve stejném kroku.
5. Remove level výměnu nevrací. Náhrada přebírá level stamp vyměněné volby (i chybějící stamp volby z tvorby), takže
   Remove level dál maže podle stampu.
6. Krok, kde se druh vybírá (classOptionalFeatures), se prochází při KAŽDÉM level upu té třídy, jakmile postava drží
   aspoň jednu volbu daného druhu, i když úroveň nic nepřidává (Warlock 5 → 6). Bez přírůstku a bez výměny je Next
   hned povolené.
7. (F-20b) Battle Master smí vyměnit jeden manévr při KAŽDÉM level upu Fightera, ne jen na úrovních, které manévry
   přidávají. Vědomě volnější než text featury (house rule).

Rozhodl Daniel 11. 10. 2026, task F-20a.

## D346 — Provedení výměny runy, manévru a stylu boje (F-20b)

1. Rune a manévry nemají prerekvizity ani pod-volby, takže nic nebrání jejich výměně (bod 3 D345 se jich netýká).
2. Fighter může při jednom level upu vyměnit jednu runu NEBO manévr (podle podtřídy) a k tomu svůj Fighting Style;
   každý druh je nezávislý a má vlastní „Replace one“ na kroku třídy.
3. Vyměnit lze jen styl, který patří Fighterovi (className Fighter); styl Paladina nebo Rangera zůstává zamčený.
   Styl nemá level stamp, takže bod 5 D345 se ho netýká.

Provedeno v tasku F-20b, v rámci rozhodnutí D345 (Daniel 11. 10. 2026).

## D347 — Remove level kaskádově odebere volby bez prerekvizity (F-22)

Po odebrání voleb podle level stampu Remove level odebere i každou volbu class optional feature (invokace a další
vyměnitelné druhy), která na nové úrovni třídy nebo se zbylými volbami přestala splňovat prerekvizity (Thirsting Blade
pod Warlock 5 nebo bez Pact of the Blade); opakuje se, dokud se nic nemění. Každá takto odebraná volba je v okně
potvrzení Remove level jako ostatní ztráty. Pod-volby odebrané volby (kouzla Pact of the Tome, familiar Pact of the
Chain podle D348) odcházejí s ní. Upřesňuje D345 bod 5. Task F-22, rozhodl Daniel (review F-17–F-21, nález 1).

## D348 — Pact of the Chain se chová jako Pact of the Tome (F-22)

Když se Pact of the Chain vymění (level up) nebo odebere (Remove level), odchází s ním i uložený familiar. Ze dvou
povolených variant (smazat / nechat obyčejný Find Familiar) je provedeno smazání familiara v jakékoli formě: úložiště
drží jen jméno a zdroj formy a zda postava má Find Familiar z jiného zdroje, ví jen list, takže „žádný familiar“ je
jediný stav, který je vždy platný; hráč ho v Extras zvolí znovu. Zůstává, dokud Pact of the Chain dává předmět.
„Keep“ u výměny ho vrátí. Rozšiřuje D345 bod 4. Task F-22, rozhodl Daniel (review F-17–F-21, nález 4).

## D349 — Multiclass Edit: neúplné Kensei zbraně neaktivního Monka blokují Save (F-22)

V multiclass Editu blokují neúplné Kensei zbraně neaktivního Monka uložení stejně jako Expertise, Mastery, nástroje
a subclass skills (D335): sloty se počítají přes držené třídy jako u `wizardSubclassSkillGrants` a Review hlásí
„<Class> has unfinished choices“. Task F-22, rozhodl Daniel (review F-17–F-21, nález 2).

## D350 — Výměna voleb platí i pro třídy PHB 2014 (F-22)

Výměna invokací, metamagie, manévrů, run a stylu boje (D345, D346) zůstává dostupná i pro třídy PHB 2014. Bez změny
kódu, jen záznam rozhodnutí. Task F-22, rozhodl Daniel (review F-17–F-21, nález 5).

## D351 — Remove level bere pod-volby s každou odebranou volbou (F-23)

Každá volba class optional feature, kterou Remove level odebere, ať podle level stampu, nebo kaskádou (D347), bere
s sebou své pod-volby: kouzla Pact of the Tome a familiar Pact of the Chain (D348), i když třída zůstává. Okno potvrzení
vypíše tato kouzla jako u kaskády („Pact of the Tome spell: …“). Nahrazuje chování z D332, kdy kouzla odebrané volby
odcházela jen s odebranou třídou. Task F-23, rozhodl Daniel.

## D352 — Remove level ukončí koncentraci na odebraném kouzle (F-24)

Kdykoli Remove level odebere kouzlo postavě, ať s třídou, podle level stampu, nebo kaskádou (D347), a postava se na něj
soustředí, koncentrace skončí (`play.concentratingOn` se smaže, okno potvrzení vypíše „Concentration: <kouzlo>“) — ledaže
postava stejné kouzlo po odebrání drží z jiného uloženého zdroje (stejné pravidlo jako D332). Rozšiřuje D332 a D351.
Task F-24, rozhodl Daniel.

## D353 — Každý zápis postavy se před uložením ověří (F-25a)

Každá cesta, která postavu ukládá (create, update i všechny settery), nejdřív ověří měněnou nebo novou postavu
(`describeCharacterError`) a při chybě vyhodí `ImportValidationError` bez zápisu. Rozšiřuje D320: jedna špatná hodnota
tak nemůže znečitelnit celý seznam postav. Čtení, které toleruje už poškozenou uloženou postavu, je samostatný task F-25b.
Task F-25a, rozhodl Daniel.

## D354 — Nečitelná uložená postava je samostatná karta, ne chyba celého seznamu (F-25b)

Uložené postavy se čtou po jedné. Platné se načtou normálně; vadná položka se nezahodí, ale zobrazí se jako karta
„Damaged“ (neprošla validací, text chyby, tlačítka Export a Delete) nebo „Saved by a newer version“ (schemaVersion
vyšší než appka umí, „Reload the page to open it.“, pouze Export — aby ji zastaralá záložka nemohla smazat). Karta
nejde otevřít. Export vrací surovou uloženou položku v poli. Vadné položky zůstávají v úložišti beze změny při každém
zápisu (create, import, delete i settery jiných postav). Špatný JSON nebo úložiště, které není pole, dál končí chybou
celého seznamu. `import()` zůstává přísný: špatný soubor se odmítne celý. Rozšiřuje D353. Task F-25b, rozhodl Daniel.

## D355 — Lidský text na kartě „Damaged“ a vysvětlení přesměrování (F-26)

Karta „Damaged“ ukazuje větu „This character could not be read. Export it to keep a copy.“; technická zpráva je jen
v tooltipu (`title`) a v popisu přes `aria-describedby`. Karta „Saved by a newer version“ beze změny. Když otevřená
karta / edit / level-up patří postavě, která je teď nečitelná (shoda podle uloženého `id`), seznam nad kartami ukáže
„<jméno nebo 'This character'> could not be opened - see its card below.“; neznámé id přesměruje dál potichu. Export
nečitelné položky je obsahově shodný, ne bajtově: round-trip JSON mění velká čísla (> 2^53, `1e400` → `null`) a
z duplicitních klíčů nechá poslední. Upřesňuje D354. Task F-26, rozhodl Daniel.

## D356 — Popisky sekcí záložky Notes jsou anglicky (F-28)

Sekce záložky Notes se nově jmenují Appearance / Backstory / Notes (dříve Vzhled / Příběh / Poznámky). Mění se jen
viditelný popisek; pole `appearance`, `backstory`, `notes` a uložená data beze změny. Dokončuje D148. Task F-28.

## D357 — Přirozená zbroj druhu je kandidát na AC; zákaz zbroje jen varuje (S5)

Přirozená zbroj (Lizardfolk 13 + Dex, Tortle 17 bez Dex; ručně mapováno podle name|source, protože data
mají jen prózu) je další kandidát na AC vedle nošené zbroje a vzorců (Unarmored Defense atd.). Vyhrává
nejlepší, rozpis jmenuje vítěze a ukáže, co by dali ostatní. Štít se přičítá, jak říká text druhu (u obou
ano). Tortle smí zbroj mít vybavenou, ale rozpis ukáže varovný řádek, že ji podle pravidel nosit nesmí;
Defense (Fighting Style) se přičítá jen když vyhrává nošená zbroj. Task S5, rozhodl Daniel.

## D358 — Přirozené zbraně druhu mají vlastní řádek v Akcích (S5)

Druh s přirozenou zbraní (Aarakocra Talons, Centaur Hooves, Lizardfolk Bite, Minotaur Horns, Satyr Ram,
Tabaxi Cat's Claws, Tortle Claws, Shifter Longtooth Elongated Fangs) dostane řádek vedle prostého
Unarmed Strike: 1d6 + Str, typ škody z textu druhu, vždy zdatný. Monk bere vyšší z kostky druhu a Martial
Arts a Dex, když je vyšší (jako D77). Longtooth nese poznámku „only while shifted" (stav Shifting se
nesleduje). Lupin Feral Pounce mění typ škody prostého Unarmed Strike na slashing; Shove rider se
neimplementuje. Task S5, rozhodl Daniel.

## D359 — Defense +1 platí při nošené zbroji, i když vyhraje přirozená zbroj (F-29)

Defense (Fighting Style) přičte +1 k AC vždy, když postava nosí lehkou, střední nebo těžkou zbroj (text XPHB),
bez ohledu na to, který kandidát na AC vyhrál; samotný štít se nepočítá. Doplňuje D357: Lizardfolk s Defense
v Leather Armor má přirozenou zbroj 16 + 1 = 17. Task F-29, rozhodl Daniel.

## D360 — Stavy, které mění rychlost, se počítají do Speed (F-32b)

Grappled, Restrained, Paralyzed, Petrified a Unconscious dávají Speed 0; Exhaustion snižuje Speed o 5 ft
za úroveň, nikdy pod 0 (texty XPHB, DATA.md). Platí pro každý zobrazený pohyb (walk, fly, swim, climb),
Speed 0 vyhrává nad každým bonusem. Breakdown Speed má řádek se jménem stavu; řádek stavů na kartě se
nemění. Mění D214 jen v části rychlosti (d20 postih Exhaustion zůstává textem). Task F-32b, rozhodl Daniel.

## D361 — Modifier sesílací vlastnosti v kostkách damage a léčení kouzla (F-33)

Aplikace smí číst text hned za tagem `{@damage}`/`{@dice}`, ale jen úzký vzor „plus" / „+" následovaný
„your spellcasting ability modifier" (markup stripnutý, DATA.md); výjimka z D206 a D21. Zasahuje 16 kouzel
(DATA.md). Modifier se přičte jednou, upcast zvedá jen kostky. Zobrazení: „1d8 + 3", záporný „1d8 − 1",
při 0 jen „1d8"; neznámý modifier (nevyřešený caster, předmět s pevným DC) „1d8 + mod" a hod jen kostkami.
Placeholder `{{spellcasting_mod}}` u Green-Flame Blade se nahradí stejně. Mimo rozsah: ostatní netypická
kouzla (Healing Spirit, Arcane Vigor, Heroism, Danse Macabre a podobná), Shillelagh a True Strike.
Task F-33, rozhodl Daniel.

## D362 — Jména druhů se zobrazují s rodičem a variantou v závorce (F-34)

Jméno druhu s „; " (Elf; Drow Lineage) a podpodoba Genasi (uložená jako „Air", MPMM) se hráči ukazují
jako „Elf (Drow Lineage)" a „Genasi (Air)" — v hlavičce listu, na kartě postavy, v pickeru druhů a ve
Review. Uložené jméno se nemění (jen zobrazení, stejně jako `featDisplayName` u featů); nikdy se
nepoužívá k párování. Green-Flame Blade pod 5. úrovní skrývá řádek „0 … damage", řádek
pro sekundární cíl zůstává. Task F-34, rozhodl Daniel.

## D363 — Thirsting Blade a Devouring Blade se počítají do Attacks per Action (F-39)

Držené invokace Thirsting Blade (2 útoky) a Devouring Blade (3 útoky, jen spolu s Thirsting Blade)
vstupují do „Attacks per Action" stejně jako Extra Attack: nesčítají se, platí nejvyšší, ostatní
zůstávají jako řádky „considered" s nulou. Aplikace neví, která zbraň je pact weapon, proto číslo
invokaci ZAHRNUJE a řádek rozpisu to říká: „Thirsting Blade (pact weapon only)". Ruční tabulka
podle přesného jména (D70), data mají jen XPHB verze. Task F-39, rozhodl Daniel.

## D364 — Tlačítko Transform u forem Wild Shape dává dočasné HP (F-40)

Každý řádek formy Wild Shape na záložce Extras (ne řádek familiara) má tlačítko „Transform"
(přístupné jméno „Transform into <forma>"). Jedno kliknutí utratí jedno použití Wild Shape stejnou
cestou jako zaškrtnutí políčka (`spendResource`) a dá dočasné HP přes `grantTemporaryHitPoints`
do `play.temporaryHitPoints` (platí vyšší hodnota, nesčítají se). Množství: úroveň Druida (Wild
Shape, XPHB); s Circle Forms (Circle of the Moon, XPHB) trojnásobek. U multiclassu jen úrovně
Druida. Bez volného použití je tlačítko vypnuté. Jen pro postavu, která drží XPHB Wild Shape —
Druid PHB 2014 tlačítko nemá (jeho pravidla dočasné HP nedávají). Výjimka z D212: Extras zůstává
jen pro čtení kromě tohoto tlačítka. Task F-40, rozhodl Daniel.

## D365 — Homebrew The Griffon's Saddlebag, Book 2 (TGS2-1)

Z homebrew souboru homebrew/griffons-saddlebag-2.json se berou jen podtřídy Path of the Infernal,
College of Mercantile, Steel Hawk, Way of the Aether, Oath of the Spelldrinker, Rocborne, Grim
Surgeon a druhy Etherean a Geleton. Podtřídy dostávají classSource XPHB, ASI druhů se zahazuje,
Geleton má velikost S nebo M, tagy kouzel, stavů a předmětů bez zdroje nebo s PHB míří na XPHB.
Předměty, monstra a tabulky z knihy se neberou. Rozhodl Daniel.

## D366 — Z homebrew druhů Etherean a Geleton se odstraňují bloky pravidel 2014 (TGS2-2)

Z homebrew druhů Etherean a Geleton se při extrakci odstraňují bloky pravidel 2014 (Ability Score
Increase, Age, Alignment, Size, Speed, Languages, Creating Your…). Rychlost a velikost appka bere
z polí dat. Task TGS2-2, rozhodl Daniel.

## D367 — Počítadla použití u homebrew TGS2 (TGS2-3)

Počítadla použití u homebrew TGS2: Launch (3/4/5 na úrovni Fightera 3/7/15), Improved Launch,
Bloodbound a Hurricane (1, krátký nebo dlouhý odpočinek), Sight Beyond Sight a Arcane Conduit (1,
dlouhý odpočinek). Extrakce doplní tagy odpočinku, tabulku Launch a u Improved Launch a Sight Beyond
Sight přepíše větu o obnově na znění 2024. Zdroj GriffonsSaddlebag2 se v appce zobrazuje jako TGS2.
Task TGS2-3, rozhodl Daniel.

## D368 — Cena a váha předmětu v detailu na záložce Inventory (F-41)

Řádek „Cost: … · Weight: … lb.“ nad popisem, za jeden kus, bez řádku, když data hodnotu nemají.
Rozkliknout jde i předmět bez popisu, který má cenu nebo váhu. Nosnost se nepočítá. Rozhodl Daniel.

## D369 — Odolnosti z homebrew TGS2 v ruční tabulce (TGS2-5a)

Do ruční tabulky `FEATURE_DAMAGE_RESPONSES` přibyly dva bezpodmínečné řádky: Infernal Warrior
(Barbarian, Path of the Infernal, úroveň 6, oheň) a Windswept (Ranger, Rocborne, úroveň 7, chlad).
Arcane Conduit (odolnost vůči škodě ze kouzel, ne vůči typu škody) zůstává jen jako text. Odolnost
druhu Geleton (kyselina) přijde později přes extraktor. Rozhodl Daniel.

## D370 — Kouzla podtříd Way of the Aether a Steel Hawk v ruční tabulce (TGS2-4a)

Homebrew uvádí tato kouzla jen v textu, proto je doplní ruční tabulka `HOMEBREW_SUBCLASS_SPELLS`
v extract-data.js (tvar jako Warrior of Shadow a Path of the Wild Heart). Way of the Aether: Mage Hand
(3), Spare the Dying (6), Gentle Repose a See Invisibility za 2 Focus Pointy (6), Etherealness 1× za
dlouhý odpočinek (17) — to použití je totéž počítadlo jako Sight Beyond Sight (D190). Steel Hawk: Animal
Messenger jen jako rituál (3). Mage Hand jako bonusová akce a omezení na létající zvíře zůstávají jen
textem. Má-li podtřída v datech už `additionalSpells`, extrakce spadne. Rozhodl Daniel.

## D371 — Sesílací vlastnost podtřídy u nesesílající třídy (TGS2-4a2)

Vlastnost `ability` z `additionalSpells` podtřídy se čte u všech podtříd, ale použije se jen tehdy,
když třída, která podtřídu vlastní, sama sesílat neumí (Steel Hawk, Warrior of Shadow, Way of the
Aether). Třída se sesíláním si svou vlastnost ponechá. Steel Hawk sesílá Animal Messenger s Wisdom —
rozhodl uživatel, kniha vlastnost neuvádí. Rozhodl Daniel.

## D372 — Agonizing Blast automaticky jen na Eldritch Blast (B-1)

Má-li postava invokaci Agonizing Blast (XPHB; výběr Warlocka nebo vlastní předmět), poškození
Eldritch Blast dostane + sesílací modifikátor („1d10 + 3 Force") na záložkách Actions i Spells.
Data říkají „vyber jeden Warlock cantrip"; aplikace tu volbu neukládá a ukládat nebude. Kdo
invokaci používá na jiný cantrip, přičte modifikátor sám. Rozhodl Daniel.

## D373 — Eldritch Mind a War Caster jako řádek pod Saving throws (B-2)

Invokace Eldritch Mind (XPHB; výběr Warlocka nebo vlastní předmět) a feat War Caster (XPHB; z
jakéhokoli zdroje, který list počítá jako feat) přidají pod Saving throws řádek „Advantage on
Constitution saves to maintain Concentration (Eldritch Mind / War Caster)". Jen text, hod se nemění.
Má-li postava obojí, jsou dva řádky.

## D374 — Innate Sorcery: 2 použití na Long Rest v LEVEL_SCALED_USES (B-3)

Innate Sorcery (Sorcerer 1, XPHB) má 2 použití, obnova jen při Long Rest. Počet je jen v próze,
proto je v ruční tabulce `LEVEL_SCALED_USES` (resources.ts) vedle Action Surge a Indomitable —
stejný důvod jako D120 (D43: prózu neparsujeme). Úroveň se čte ze Sorcerera, i u multiclassu.

## D375 — Manage Feats: řádek s nevybranými volbami je rozbalený, filter-choice a Strixhaven Initiate jdou editovat (B-4a)

Řádek featu s nevybranými podvolbami se v Manage Feats otevře sám, ovládací prvky nejsou za šipkou.
Strixhaven Initiate a 8 filter-choice featů se v Manage Feats editují u každého zdroje (ruční, z předmětu,
pozadí, druh) stejnými pickery jako na ASI úrovni; D215 tím v tomto bodě neplatí. Feat vzatý na ASI úrovni
zůstává u těchto featů v Edit Character. Bez změny schématu.

## D376 — Feat z Lessons of the First Ones: grantedFeats origin 'invocation' (B-4b)

Varianta A z P-B4. `grantedFeats` má nový origin `'invocation'` s `id` (jako `'manual'`, D319), drží feat
i jeho `FeatChoiceDetails`. `featInstances` ukáže prvních k takových záznamů; k = počet Lessons of the First
Ones (XPHB), které postava právě drží: Warlock volby (`optionalFeatureChoices` featureType EI) plus invokace
z vlastních předmětů (stejná sbírka jako B-1/B-2). Dnes je k 0 nebo 1 — opakované vzetí invokace zatím není.
Záznamy nad k zůstávají uložené a spí (nezobrazí se, nepočítají se), jako záznam pozadí v D156: výměna
invokace ani odebrání úrovně nic nemaže a nepotřebuje kód; vrácení invokace vrátí feat i s volbami.
Slot s k=1 bez záznamu je čekající „Origin feat from Lessons of the First Ones“ (zobrazí B-4c). Povolené
featy jsou Origin (kategorie O) a čtou se z `featProgression` invokace, kategorie není natvrdo v kódu.
Schéma 61 → 62, migrace jen mění verzi.

## D377 — Výběr featu z Lessons of the First Ones v Manage Feats (B-4c)

Čekající slot je v My Feats otevřený řádek „Origin feat – From Lessons of the First Ones“ se selectem featů;
nabídka jako Add Feats (už držené featy chybí, nesplněné předpoklady jsou zakázané), omezená na kategorie
z `featProgression`. Vybraný feat je běžný řádek s podvolbami, stejným selectem (výměna zachová id, podvolby
se vynulují) a tlačítkem Clear; Remove nemá. Features & Traits ukazuje čekající řádek s odkazem na Manage Feats.
Schváleno uživatelem z reportu B-4b:
- Oprava D320 platí i pro origin `'invocation'`: chybějící, vadné nebo opakované id se opraví (číslováno
  zvlášť v rámci originu), postava zůstane čitelná.
- `setFeatChoiceDetails` přijímá klíč `invocation:<id>` a zapisuje do téhož záznamu.
- Clear smaže i čítače `resourceUses` s `#invocation:<id>:`, jako `removeManualFeat`.

## D378 — Review ukazuje volby class options (B-5)

Karta „Class options“ mezi Spells a Feats: jeden řádek na featureType s volbami, popisek = jméno progrese
z dat (jako titul kroku, „Eldritch Invocations“, „Metamagic“), jinak „Class options“; jména abecedně.
Nadpis vede na krok jen, když je v průchodu (D298). Bez voleb se karta neukáže. Level up: řádek „Options
added“ v What's new = volby, které nejsou v baseline. „Options replaced“ není: WizardData neukládá, která
nová volba nahradila vyměněnou (D345). Bez změny schématu.

## D379 — Opravy z review bloku B (F-B1)

Clear u featu z Lessons of the First Ones smaže všechny uložené záznamy `'invocation'`, i spící, a jejich
čítače `#invocation:<id>:`; slot je pak jasně čekající (mění D376/D377: spící záznam se po Clear nevrací).
Výměna za jiný feat smaže čítače původního záznamu. Wizard (level up, Edit) počítá probuzený feat z Lessons
jako držený a nedovolí ho vzít znovu. Agonizing Blast přidá modifikátor jen řádku Eldritch Blast, jehož sesílatel
je třída Warlock (mění D372: EB z jiné třídy, featu nebo předmětu bonus nedostane). Jedna sbírka invokací
`heldInvocations`. Bez změny schématu.

## D380 — Investment of the Chain Master na familiaru (C-1)

Invokace platí, když ji vrací `heldInvocations` (volby třídy i custom předmět, jako D372/D373).
a) Aerial/Aquatic: přepínač na kartě familiara v Extras. Přidá Fly 40 ft / Swim 40 ft; má-li forma tu rychlost
   už ≥ 40, zůstane vyšší. Nic nezvoleno = krátká výzva k volbě, rychlost se nepřidá.
b) Typ zranění: přepínač Original / Necrotic / Radiant. Necrotic/Radiant nahradí každé Bludgeoning, Piercing a
   Slashing v textu útoků familiara. Kopie Beast jako `applyFamiliarBonuses` (D220), data se nemění.
c) Save DC: každé save DC v trait/action/bonus/reaction = spell save DC Warlocka; bez třídy Warlock (invokace
   jen z předmětu) nejvyšší spell save DC postavy; žádné = DC z dat.
d) Quick Attack (Bonus Action: příkaz k akci Attack) a reakce Resistance: jen textové řádky na kartě.
e) Obě hodnoty na `CharacterFamiliar` (`chainMasterForm`, `chainMasterDamage`), schéma 62 → 63 s migrací.
   Bez invokace hodnoty spí (jako D156), nemažou se, a karta z invokace nic neukáže.

## D381 — Aktuální HP sleduje každou změnu maxima (H-1)

a) Kdykoli se spočtené maximum HP změní z jakéhokoli důvodu (feat, předmět, attunement, ability score, Edit),
   `currentHp` se posune o stejnou hodnotu nahoru i dolů (jako D&D Beyond). 50/81, sundat předmět +6: 44/75; vrátit: 50/81.
b) Zůstává D107/D110: clamp na 0, nenastavený `currentHp` zůstane nenastavený, nevyřešená změna = beze změny.
   Dočasné HP se nemění. Familiar mimo rozsah.
c) Ruční nastavení/změna `maxHpOverride` `currentHp` neposouvá (ruční úprava, D9).
d) Postava na 0 HP zůstane na 0 i při vyšším maximu.

## D382 — Opakovatelné invokace, jen počet (I-1)

a) Víckrát lze vzít jen Agonizing Blast, Eldritch Spear, Lessons of the First Ones a Repelling Blast (XPHB) — pevný
   seznam podle prózy („more than once“), data nemají `isRepeatable`. Každá jiná invokace jen jednou.
b) Jen počet: neukládá se, ke kterému cantripu se kopie Agonizing/Repelling/Spear váže (D372 platí). Agonizing přidává
   k Eldritch Blast jednou, nikdy dvakrát; Repelling a Spear nic nezdvojují.
c) Každá kopie Lessons of the First Ones = jeden další origin feat slot (model B-4b/B-4c počítá držené kopie).
d) Každá kopie zabírá jeden slot z Invocations Known.
e) V pickeru držená opakovatelná invokace nabízí vzít ji znovu, dokud jsou volné sloty; kopie se odebírá/vyměňuje po
   jedné. Zobrazení „Název (xN)“ v pickeru, na sheetu, v Review „Class options“ a v level up „Options added“.
f) Kopie z vlastního předmětu se přičítají ke kopiím z třídy (jako D372/D373).

## D383 — Vlastní background ve wizardu (CB-1)

a) Krok Background nabízí „Custom background“ vedle knižních. Jméno povinné, neprázdné, smí se shodovat s knižním. Bez popisu.
b) 2 skills volně; skills, které postava už má od třídy nebo druhu, jsou zakázané (jako D18).
c) 1 nástroj volně ze seznamu nástrojů PHB 2024: artisan's tools, hudební nástroje, gaming sets a ostatní (Thieves' Tools, Herbalism Kit…).
d) 1 Origin feat volně ze stejného seznamu jako Human Versatile (kategorie O, bez Dark Gifts, D272); sub-choices jako u feat každého backgroundu.
e) Ability: hráč vybere 3 ability, pak +2/+1 nebo +1/+1/+1 mezi nimi.
f) Startovní vybavení jen 50 GP. Žádné jazyky.
g) Uložení: `CharacterBackground` se `source: 'custom'`, jménem, skills, nástrojem, `originFeatOverride` = zvolený feat a `abilityChoices` (trojice). Schema 64.

## D384 — Úpravy vlastního backgroundu po review (F-CB1)

a) Odškrtnutí skillu vlastního backgroundu smaže Expertise na tomto skillu; ostatní Expertise zůstanou.
b) Jméno vlastního backgroundu se při uložení ořízne (trim); při psaní se nemění.
c) Jméno vlastního backgroundu nespouští přepočet max HP.

## D385 — Duplicitní neopakovatelná invokace se při čtení zahodí (F-CB2)

Uložená nebo importovaná postava s dvěma kopiemi neopakovatelné invokace (mimo čtyři z D382 a) se už neodmítá celá.
Při čtení zůstane první kopie, další se zahodí a postava se načte normálně. Opakovatelné invokace si nechají všechny
kopie. Mění kontrolu z I-1 (R-CB nález 3, rozhodl Daniel).

## D386 — Channel Divinity u Oath of the Spelldrinker jako dva řádky (TGS2-4b)

Volby Absorb Magic a Expeditious Command jsou dva samostatné záznamy subclassFeature s `consumes: {"name":
"Channel Divinity"}`, rodičovský Channel Divinity si nechá úvodní text a odkazy `refSubclassFeature` na ně — vzor
XGE/TCE (Oath of Conquest). Na záložce Actions jsou dva řádky, oba čerpají pool Channel Divinity Paladina.
Úprava v extrakci (`HOMEBREW_SPLIT_OPTIONS`). Task TGS2-4b, rozhodl Daniel 22. 10.

## D387 — Znění 2024 a značky akcí v textu TGS2 (TGS2-4c)

Homebrew text je ve znění 2014; `HOMEBREW_WORDING` v `loadHomebrew()` ho přepisuje dvojicemi starý → nový (klíč
"subclassShortName|název featury", u rasy "Etherean|Etherean"), extrakce spadne, když se dvojice nenajde. Ki → Focus
(Way of the Aether; úvodní "ki and aether" zůstává), Infernal Warrior přes volbu Grapple u Unarmed Strike a záchranný
hod, Use an Object → Utilize, Hit Dice → Hit Point Dice, Medic = Expertise, "use an action to cast" → akce Magic,
"3rd-level version" → "level 3 version" (rozhodl Daniel 21.–22. 10.). Nezačarované "bonus action" a "reaction" dostaly
značky `{@variantrule Bonus Action|XPHB}` / `{@variantrule Reaction|XPHB}`, aby `classifyActionType` zařadil řádky do
skupin (rozhodl Daniel 24. 10.). Kontrola v extrakci: žádné "ki point" ve výsledných záznamech.

## D388 — Geleton odolnost proti kyselině, Psi Warrior INT, značky akce Magic (TGS2-4d)

Geleton dostává v `loadHomebrew()` `resist: ["acid"]` (`HOMEBREW_RACE_RESIST`, stejný tvar jako oficiální druhy; rozhodl
Daniel 22. 10.). Psi Warrior|XPHB dostává do `additionalSpells` `ability: "int"` podle pravidla 2024 (Intelligence je
sesílací vlastnost těchto kouzel); jde o opravu oficiálních dat, proto vlastní tabulka `OFFICIAL_SUBCLASS_SPELL_ABILITY`
v `extractClasses()`. Magic Coin, Money Talks (2×) a Veil Shift (Etherean) mají "use an action" přepsané na akci
`{@action Magic|XPHB}` v `HOMEBREW_WORDING`, aby šly do skupiny Action (rozhodl Daniel 24. 10.). Každá oprava shodí
extrakci, když se neuplatní.

## D389 — Guardy v loadHomebrew() (F-TGS2)

Každý záznam tabulek `HOMEBREW_WORDING`, `HOMEBREW_REST_FEATURES`, `HOMEBREW_SUBCLASS_TABLES`,
`HOMEBREW_SUBCLASS_SPELLS` a `HOMEBREW_RACE_2014_BLOCKS`, který se neuplatní, shodí extrakci (chybová zpráva nese tabulku
a klíč). `HOMEBREW_WORDING` nahrazuje všechny výskyty `from` ve featuře (D387 to tak myslel), počítá je a shodí extrakci,
když po nahrazení zůstane `from` kdekoli v záznamu. Tabulka se při neshodě neupravuje bez rozhodnutí uživatele.

## D390 — Řádek „Options removed“ v Review při level upu (RV-1)

Review při level upu ukazuje řádek „Options removed“ = volby z baseline, které po průchodu chybí (po kopiích),
u všech vyměnitelných druhů včetně stylu boje. Párování „X → Y“ se nedělá, WizardData ho neukládá (D378).
Bez změny schématu. Rozhodl Daniel 24. 10. 2026.

## D391 — „Options added“ v Review při level upu počítá i runy, manévry a styl boje (RV-1b)

„Options added“ v Review při level upu počítá i runy, manévry (RN, MV:B) a styl boje Fightera, stejně jako
„Options removed“ (D390). Doplňuje D378. Rozhodl Daniel 24. 10. 2026.

## D392 — Primal Knowledge a Hellborn jako volby z ručních tabulek (RB-1)

Primal Knowledge (Barbarian XPHB 3) je řádek `SUBCLASS_SKILL_GRANTS` bez `subclass`, `grantedBy: 'primalKnowledge'`,
výběr z dovedností Barbariana na úrovni 1 minus už držené; nový výběr podtřídy ho nemaže. Hellborn (Path of the Infernal,
TGS2, 3) je řádek `CLASS_FEATURE_LANGUAGE_GRANTS` s `from: ['Abyssal', 'Infernal']`, `grantedBy: 'hellborn'`; nabízí jen
neznámé, při obou známých slot není. Místo voleb jako D172/D177 (krok Proficiencies v průvodci, level up, Edit).
Schéma 65, migrace jen značí. Rozhodl Daniel 24. 10. 2026.

## D393 — College of Lore a Fey Wanderer jako volby dovedností (RB-2)

Bonus Proficiencies (College of Lore 3) je řádek `SUBCLASS_SKILL_GRANTS` s `count: 3` ze všech 18 dovedností
(`grantedBy: 'collegeOfLore'`), Otherworldly Glamour (Fey Wanderer 3) jeden výběr z Deception/Performance/Persuasion
(`'feyWanderer'`), podle vzoru D392. Rocborne Whispers of Knowledge (TGS2) se nepřidává: dočasná volba dovednosti nebo
nástroje, žádný vzor. Schéma 66, migrace jen značí. Rozhodl Daniel 24. 10. 2026.

## D394 — Omezení poolu Weapon Mastery (RB-2)

Barbarian XPHB vybírá jen zbraně na blízko (items.json `type` M), dle „Simple or Martial Melee weapons“. Z poolu všech tříd
vypadávají Staff a Wooden Staff (fokusy `SCF`, duplikát Quarterstaff) a Psychic Blade (podle vlastní poznámky se do počtu
nepočítá). Ostatní třídy beze změny. Rozhodl Daniel 24. 10. 2026.

## D395 — Výhody na záchranné hody z povolání (RB-2)

Ruční tabulka `CLASS_SAVE_ADVANTAGES` (src/sheet/classSaveAdvantages.ts) se 7 rysy XPHB povolání a podtříd, řádky jako D314
pod Saving Throws a v draweru s názvem rysu v závorce; podmíněné s podmínkou v textu (Rage: „while raging“). Rysy, které dávají
výhodu jiným tvorům, se neuvádějí. Rozhodl Daniel 24. 10. 2026.

## D396 — Uložená mastery mimo aktuální pool (F-RB)

Hodnota v `masteries`, která už není v poolu (Longbow u Barbariana, Staff, Wooden Staff, Psychic Blade), se v MasteryPickeru
vykreslí jako vybraná s poznámkou „no longer eligible“, aby šla odznačit. Nikdy se nezahazuje automaticky; po odznačení se už
nenabízí. Rozhodl Daniel 25. 10. 2026.

## D397 — Úroveň vzatá jako ASI je řádek v sekci Feats (A-1)

Každá úroveň s `featAsiChoices` druhu `asi` má v sekci Feats na záložce Features & Traits vlastní řádek „Ability Score
Improvement“: štítek jako u level featů („From level 4“, u multiclassu třída, `levelFeatChip`), navýšení pod řádkem („STR +2“,
„STR +1, CON +1“), text feat XPHB „Ability Score Improvement“, řazení podle úrovně mezi level featy. Filtr Feats řádek ukazuje,
„No feats chosen yet.“ se při samotném ASI nezobrazí. Úložiště se nemění. Rozhodl Daniel 25. 10. 2026.

## D398 — Psionic Energy Die: pool zvlášť pro Psi Warrior a Soulknife (PSI-1)

Nahrazuje D337 bod 5. Psi Warrior (Fighter) a Soulknife (Rogue) mají každý vlastní pool Psionic Energy Die, jak říká XPHB („use
only the dice from this subclass“): u postavy s oběma „Psionic Energy Die (Fighter)“ a „(Rogue)“, každý s maximem ze své tabulky,
rysy utrácejí pool třídy, která je dává (D336). Sloupec „Soulknife Energy Die Number“ se čte jako pool Psionic Energy Die,
úzký pojmenovaný alias v `lookupInTableGroups`; jednotřídní Soulknife tak má maximum (dřív „not in the data“). Rozhodl Daniel
25. 10. 2026.

## D399 — Řádek ASI v sekci Feats nese štítek úrovně „From <třída> N“ (A-1b)

Upravuje D397: štítek řádku Ability Score Improvement používá `levelFeatChip` stejně jako level featy a u multiclassu uvádí
třídu („From Wizard 4“); jednotřídní postava má „From level N“. Task A-1b, commit db37335. Rozhodl Daniel 25. 10. 2026.

## D400 - Průchod QUESTIONS.md 25. 10. 2026: nechat

Daniel prošel QUESTIONS.md a rozhodl nechat tyto body tak, jak jsou; z QUESTIONS.md zmizely:

- Fluff/lore texty se neextrahují.
- College of Swords nabízí všech 10 stylů (FS:B).
- Armor of Vulnerability bez AC (D43 drží).
- Osm magických nástrojů bez `type: "INS"` (drží filtr rarity).
- Nevyřešený odkaz v textu: neřešit, dokud nevznikne.
- Počet pozadí EFA: neověřovat.
- Storm Herald: prostředí zůstává jen text.
- Mastery texty zůstávají ručně v `masteryData.ts`.
- Boon of Siberys zůstává skrytý.

## D401 — Pact weapon označuje hráč v inventáři (PW-1)

Hráč označí pact weapon přepínačem „Pact weapon“ u řádku zbraně v Manage Inventory; přepínač se ukazuje jen s invokací Pact of
the Blade a nejvýš jeden řádek nese příznak (`CharacterInventoryItem.pactWeapon`, schéma 67). Improved Pact Weapon (XGE) dává
+1 k útoku a damage jako vlastní řádek rozkladu, ne zbrani, která už má magický bonus; Lifedrinker (XPHB) přidává do textu
damage „+ 1d6 Necrotic, Psychic, or Radiant“ bez započtení do průměru. Obojí platí jen pro označenou zbraň; bez označené zbraně se
nic nemění. Thirsting Blade a Devouring Blade zůstávají podle D363. Rozhodl Daniel 25. 10. 2026.

## D402 — Bracers of Archery: +2 damage jen Longbow a Shortbow (BA-1)

`bonusWeaponDamage` („+2“) nese jediný předmět, Bracers of Archery (XDMG, vyžaduje attunement). Text říká „+2 bonus to damage
rolls made with such weapons“, tedy s Longbow a Shortbow; data to omezení neznají, proto je ruční pravidlo podle přesného jména
(styl D70): `BRACERS_OF_ARCHERY` a seznam dvou luků v `weaponAttacks.ts`, zbraň musí být XPHB Longbow/Shortbow (magické varianty
jsou stejný řádek s `magicBonus`, takže se řeší samy). Bonus je vlastní řádek rozkladu „Bracers of Archery“ na řádcích Actions;
ostatní zbraně nedostanou nic. Brána je stejná jako u ostatních bonusů z předmětů (`itemFlatBonusData.ts`): počítá se jen s
attunementem, nošení se nekontroluje. Proficiency s oběma luky z Bracers se NEPŘIDÁVÁ: cesta pro zbraňovou proficiency z
předmětů existuje jen pro vlastní předměty (`customProficiencies`), katalogový předmět ji nemá a stavět ji se nezadalo —
zůstává otevřené. Rozhodl Daniel 25. 10. 2026.

## D403 — Bonus předmětu k útoku kouzlem a DC jen pro jmenovanou třídu (IB-1)

Text těchto předmětů omezuje bonus na kouzla jedné třídy; data to neznají, proto ruční tabulka podle přesného jména (styl D70),
`CLASS_LIMITED_SPELL_BONUS` v `itemFlatBonusData.ts`, všechny verze +1/+2/+3:

| Předmět | Třída |
|---|---|
| All-Purpose Tool (TCE) | Artificer |
| Arcane Grimoire (TCE) | Wizard |
| Bloodwell Vial (TCE) | Sorcerer |
| Moon Sickle (TCE) | Druid, Ranger |
| Rhythm-Maker's Drum (TCE) | Bard |
| Reveler's Concertina (TCE, jen DC) | Bard |
| Rod of the Pact Keeper (XDMG) | Warlock |

Bonus se přičte jen ke spellcasting záznamu té třídy (včetně kouzel podtřídy) a její rozklad ukazuje pojmenovaný řádek předmětu;
kouzla z featů, druhu, předmětů a ostatních tříd nedostanou nic a žádný řádek (ani „not attuned“). Ostatní předměty (Amulet of
the Devout, Robe of the Archmagi, Wand of the War Mage, hole, talismany) se přičítají všem jako dosud. Brána attunementu beze
změny. Uzavírá otázku „Bonus ke kouzlům se přičítá všem kouzlům“. Rozhodl Daniel 25. 10. 2026.

## D404 — Boon of Fortitude: +40 k maximu HP jednorázově (BF-1)

Boon of Fortitude (XPHB, epic boon) je čtvrtá položka tabulky `HIT_POINT_BONUS_RULES` v `maxHitPoints.ts`: `flat: 40`,
`perLevel: 0`, tedy +40 jednou, bez růstu s úrovní; rozklad ukazuje řádek „Boon of Fortitude (+40)“. Zdroj jména je stejný
jako u ostatních tří (featy včetně featu na ASI úrovni, granted features, rasové traity). Aktuální HP sleduje nové maximum
přes D381. Léčení navíc (CON modifikátor jednou za tah) zůstává jen text. Uzavírá otázku „Boon of Fortitude“ a s ní i otázku
„Magic Initiate parent entry“ (plánovací chat 25. 10. ověřil, že seznam featů nabízí jediný „Magic Initiate“ s volbou
Cleric/Druid/Wizard). Rozhodl Daniel 25. 10. 2026.

## D405 — Dva limity použití = dva řádky boxů (TL-1)

Aberrant Dragonmark, Natural Recovery a Magic Item Tinker nesou v jednom záznamu dva nezávislé limity (D119, D120). Místo
žádného trackeru má každý limit vlastní řádek s vlastním boxem: ručně psaná tabulka `TWO_LIMIT_FEATURES` v
`calculation/resources.ts` (přesné jméno featury → dva štítky z jejího textu, každý max 1 a vlastní rest), klíč v
`play.resourceUses` je „Jméno (štítek)“. Aberrant Dragonmark (benefit) Long Rest, (spell) Short nebo Long Rest; Natural
Recovery (free spell) a (slot recovery) obojí Long Rest; Magic Item Tinker (Drain) a (Transmute) obojí Long Rest, Charge
bez limitu. Bezplatné seslání Aberrant Dragonmark spotřebovává týž klíč „Aberrant Dragonmark (spell)“ jako řádek featury
(vzor D190), ať hráč vybral jakékoli kouzlo. Řádky se ukážou na Actions i Features & Traits pod featurou; `TWO_INDEPENDENT_LIMITS`
zrušeno. Staré hodnoty pod holým jménem (a starý `spell:` klíč Dragonmarku) se zahazují: nic je nečte, nejbližší Long Rest
je smaže, bez zvýšení schemaVersion. Rozhodl Daniel 25. 10. 2026.

## D406 — Dva nerozlišitelné odkazy na kouzla mapované na XPHB (SR-1)

Jediné dva `additionalSpells` odkazy v datech, které se nenajdou: „branding smite“ (The Hexblade|XGE) a „summon
elemental|tce“ (The Fathomless). `findSpell` v `subclassPreparedSpells.ts` má malou tabulku aliasů, kterou čte jen když
běžné hledání nic nenajde: „branding smite“ (jakýkoli zdroj) → Shining Smite|XPHB (přejmenováno v PHB 2024), „summon
elemental“ se zdrojem TCE → Summon Elemental|XPHB. Vrací se XPHB kouzlo pod svým skutečným jménem a zdrojem. Platí pro
všechny volající (rasy, featy, optional features, subclassy). Uzavírá otázku „Two spells referenced but absent from the
data“. Rozhodl Daniel 25. 10. 2026.

## D407 — The Genie: uložený druh džina a jeho rozšířená kouzla (GN-1)

Nové pole `Character.genieKind`: 'Dao' | 'Djinni' | 'Efreeti' | 'Marid' (jména čtyř `additionalSpells` záznamů
The Genie|TCE). Schema 68, migrace 67 → 68 jen přeznačí; validate.ts odmítne jinou hodnotu. Volba (radio) je ve
wizardu v kroku Proficiencies vedle Elegant Courtier (vzor D344), při level upu jen na úrovni, kde podtřída přibyla,
a v Edit Character. Bez volby: žádná Genie kouzla a jedna poznámka na záložce Spells. S volbou se kouzla s1..s5
jen zvoleného záznamu přidávají stejně jako u Hexblade/Fathomless (levelForPactSlotRank). Klíč "9" (Wish) se
nepřidává. Změna podtřídy Warlocka pryč z The Genie a Remove level pod úroveň podtřídy pole maže; okno Remove level
ho vypíše. Rozhodl Daniel 27. 10. 2026.

## D408 — Opravy z review Q: pact weapon a druh džina (F-Q)

Doplňuje D401 a D407. (1) Oddělení kusu ze stohu (`splitOneOff`, D188) nechá `pactWeapon` jen na stohu; oddělený kus ho
nenese, takže příznak má vždy nejvýš jeden řádek. (2) Pact weapon smí být zbraň na blízko; střelná jen s invokací Improved
Pact Weapon (XGE) a jen Shortbow, Longbow, Light Crossbow, Heavy Crossbow (podle jména, `canBePactWeapon` v
`weaponAttacks.ts`). Přepínač v Manage Inventory se jiným střelným zbraním neukáže; řádek označený dříve nedostane na listu
žádný efekt (IPW ani Lifedrinker). (3) Uložená Genie postava bez `genieKind` dostane volbu druhu při každém level upu
(krok Proficiencies se projde a blokuje Next), nejen na úrovni podtřídy. (4) Hod damage zbraně s Lifedrinker připíše k
výsledku (toast i historie) „+ 1d6 Lifedrinker (roll separately)“; matematika útoku beze změny. (5) Každý zápis přes
`buildCharacter` (create/update: wizard, Edit, level up, Remove level) smaže `pactWeapon` ze všech řádků, když postava nemá
Pact of the Blade. Rozhodl Daniel 27. 10. 2026.

## D409 — Viditelný přepínač Pact weapon a Psionic Power po třídách (SM-3)

Doplňuje D336, D398 a D401. (1) Zapnuté tlačítko „Pact weapon“ v Manage Inventory sdílí vzhled s přepínačem koncentrace
(tučné písmo, barva akcentu, 2px rámeček); vypnuté beze změny. (2) Featura bez `consumes`, jejíž text jmenuje fond držený
rozdělený po třídách (Psionic Power jmenuje Psionic Energy Dice), se na záložce Actions vede pod fondem své třídy
(`poolKeyFromText`), takže Psi Warrior + Soulknife mají dva řádky „Psionic Power“, každý s vlastním fondem. Jedna třída, nebo
nerozdělený fond: řádek jeden, beze změny. Deduplikace ostatních featur (Extra Attack ze dvou tříd = jeden řádek) se nemění.

## D410 — Počítadlo fondu na featuře, která fond uděluje (SP-1)

Rozšiřuje D409. (1) Ruční tabulka `POOL_GRANTING_FEATURES` (featureActionRowData.ts) tři udělovatele: Font of Magic → Sorcery
Point, Monk's Focus → Focus Point, Combat Superiority → Superiority Die. Řádek takové featury bez `consumes` dostane
`resourceName` fondu přes stejný `resourceKey` (fond dělený po třídách se tedy řeší po třídách, D336/D409); Features tab se
nemění. (2) Pravidlo podle textu („text jmenuje fond“) zamítnuto: zasáhlo by Elder Champion a Flurry of Healing and Harm,
které fond jen zmiňují a neutrácí ani neuděluje. Featury, které fond utrácí jen v próze (Wild Companion, Heightened Focus,
Land's Aid a další), počítadlo nemají. (3) Počet Superiority Die Battle Mastera je ruční tabulka v `LEVEL_SCALED_USES`
(resources.ts): 4 od úrovně 3, 5 od 7, 6 od 15, jen pro Fightera s podtřídou Battle Master (XPHB), protože data XPHB nemají
tabulku podtřídy; fond vzniká i bez vybraného manévru. Velikost kostky mimo rozsah. Rozhodl Daniel (plánovací chat) 3. 11. 2026.

## D411 — Level up počítá s podtřídou zvolenou na této úrovni (LS-1)

Když krok Class v level upu zvolí podtřídu, kterou uložená třída ještě nemá, zisky úrovně (`LevelGains`) se spočítají znovu
z kopie postavy s touto podtřídou (`levelGainsFor` s parametrem `chosenSubclass`). Podle nich se řídí procházené kroky,
důvody „unknown“ kroků a karta Review „What's new“. Změna podtřídy je přepočítá (Eldritch Knight → Champion odebere krok
Spells; D342 dál maže výběry kouzel). Seed wizardu dál používá zisky bez podtřídy. Dokud přepočet neskončí, Next na kroku
Class čeká; když selže, platí zisky bez podtřídy (D43). Zadal plánovací chat (LS-1) 11. 11. 2026.

## D412 — Počet použití rovný modifikátoru vlastnosti (AU-1)

Featura, jejíž text říká „a number of times equal to your <Ability> modifier (minimum of once)“, dostane počítadlo.
Ruční tabulka `ABILITY_MODIFIER_USES` (resources.ts) featura → vlastnost, 41 řádků ze všech knih v aplikaci, ne
pravidlo podle prózy. Maximum = modifikátor KONEČNÉHO skóre (to, co ukazuje list: pozadí, ASI, featy, předměty),
minimálně 1; rozpis „Charisma modifier +4“ (pod minimem navíc řádek „minimum of once“). Řádek platí, jen když text
držené featury tu větu s tou vlastností opravdu obsahuje. Krátký odpočinek se čte z textu jako dosud (Bardic
Inspiration od Barda 5 přes Font of Inspiration). Vynechány: Spell-Storing Item, Perfected Armor, Reanimator's Skill
Set (DATA.md). Zadal plánovací chat (AU-1) 11. 11. 2026.

## D413 — Podtřída s vlastním Spellcasting splňuje předpoklad „spellcasting“ (SC-1)

Předpoklad `spellcasting2020` (War Caster, Spell Sniper, Elemental Adept, Boon of Spell Recall, Eldritch Adept,
Metamagic Adept, Boon of the Furious Storm) splní i podtřída, kterou postava drží a jejíž záznam v classes.json má
`spellcastingAbility` a zároveň `casterProgression` (Eldritch Knight, Arcane Trickster). Path of the Ancestral Guardian
má `spellcastingAbility` bez `casterProgression` a featuru Spellcasting nemá, proto se nepočítá (stejně jako D46).
Featy se nepočítají (D&D 2024: předpoklad je featura Spellcasting nebo Pact Magic). Platí ve wizardu (tvorba, level
up, Edit, multiclass) i v Manage Feats; text „(needs a spellcasting class)“ zůstává. Zadal plánovací chat (SC-1)
11. 11. 2026.

## D414 — Počet použití rovný Proficiency Bonusu (PB-1)

Featura podtřídy, volitelná featura nebo feat, jejíž text říká „a number of times equal to your Proficiency Bonus“,
dostane počítadlo. Ruční tabulka `PROFICIENCY_BONUS_USES` (resources.ts), 28 jmen (13 featur podtříd TCE, 3 Talismany
TCE, 12 featů FRHoF/RHW/EFA), ne pravidlo podle prózy. Maximum = Proficiency Bonus z celkové úrovně postavy, rozpis
„Proficiency Bonus +3“. Řádek platí, jen když text držené featury tu větu obsahuje (v XPHB značce zbude po odstranění
markupu „Proficiency“). Řádek tabulky dělá z featury zdroj i bez značky odpočinku (TCE píše „long rest“ bez značky).
Krátký odpočinek se čte z textu jako dosud; všech 28 se vrací jen na Long Rest. Featury TCE bez značky se dál
neukazují v záložce Actions (D86), počítadlo mají v záložce Features. Zadal plánovací chat (PB-1) 11. 11. 2026.

## D415 — Featury počítané tabulkou mají řádek v Actions; Review ukazuje podtřídu (PB-1b)

(1) Featura, feat nebo volitelná featura patří do záložky Actions i tehdy, když jí tabulka `PROFICIENCY_BONUS_USES` (D414)
nebo `ABILITY_MODIFIER_USES` (D412) dává počet použití pro držený text (jméno v tabulce A věta v textu; helper
`isTableCounted`, resources.ts). Vedle D86 (`consumes` nebo značka odpočinku) a D182 (R-phrase), stejně jako
`speciesTraitUses` u rysů druhu (D186). Řádek s typem 'other' patří do skupiny Other. Věta D86/D414, že featury TCE bez
značky mají počítadlo jen v záložce Features, tím přestává platit. (2) Stejný helper dělá ze záznamu zdroj bez značky
odpočinku i pro `ABILITY_MODIFIER_USES` (dosud jen D414): 9 featur XGE/TCE/GS2 (Unwavering Mark, Warding Maneuver,
Hunter's Sense, Unerring Eye, Hidden Paths, Infectious Inspiration, Embodiment of the Law, Fungal Infestation, Whispers
of Knowledge) do té doby počítadlo neměly vůbec. (3) Řádek tříd na kroku Review (level up, Edit; u jedné třídy i
tvorba) ukazuje zvolenou podtřídu: „Fighter 5 (Battle Master) / Rogue 3 (Arcane Trickster)“; třída bez podtřídy beze
změny. Karty postav (characterSummary.ts) beze změny. Zadal plánovací chat (PB-1b) 11. 11. 2026.

## D416 — Opravy z review D409–D415 (F-PB)

(A) Textové pravidlo D409 (`poolKeyFromText`) platí jen pro ruční seznam `TEXT_POOL_FEATURES`, zatím „Psionic Power“;
featura, která rozdělený fond (Channel Divinity u Cleric + Paladin) jen zmiňuje (Circle of Mortality), nedostane políčka.
(B) Maximum Superiority Die Battle Mastera (D410) má +1, když postava drží styl Superior Technique (TCE; text: „this die
is added to any superiority dice you have from another source“), rozpis „Superior Technique +1“. Styl se hledá v
`fightingStyles` i `optionalFeatureChoices` podle jména. Bez Battle Mastera nic nového. Martial Adept v datech aplikace
není. (C) Když maximum klesne pod uložený počet utracených (Charisma po sundání předmětu), list všude kreslí
min(utraceno, maximum); uložená hodnota se nemění, takže se vrátí, až maximum znovu vzroste. Zadal plánovací chat
(F-PB) 12. 11. 2026.

## D417 — Pact weapon útočí Charismou (PC-1)

Doplňuje D401 a D408. Označená pact weapon (jen ta, kterou `canBePactWeapon` připustí) dostane na řádku Actions výběr
vlastnosti „Attack with“ jako Finesse: běžné možnosti zbraně (Finesse nebo Monk weapon STR/DEX, jinak STR na blízko, DEX
střelná) plus Charisma. Výchozí je nejvyšší modifikátor (shoda: dřívější v pořadí STR, DEX, CHA). Rozklad útoku i damage
ukazuje „charisma modifier (Pact of the Blade)“. Volba se ukládá do `attackAbility`, které nově připouští 'charisma'
(schéma 69, migrace 68 → 69 jen přeznačí). Uložená Charisma na řádku bez platného označení se ignoruje (platí výchozí).
Hex Warrior (XGE) bez paktu mimo rozsah. Zadal plánovací chat (HL) 12. 11. 2026.

## D418 — Lay on Hands: fond = 5 × úroveň Paladina (LH-1)

Lay on Hands (Paladin XPHB) nemá v datech ani sloupec tabulky, ani `consumes`, jen větu „five times your Paladin level“.
Nová ruční tabulka `MULTIPLE_OF_CLASS_LEVEL` (resources.ts, vedle D412 a D414): jméno featury → třída a násobek, zatím
jen Lay on Hands, Paladin, ×5. Maximum = násobek × úroveň té jedné třídy, ne celková úroveň (Paladin 7 / Warlock 5 = 35),
rozpis „Paladin level 7 x 5“. Řádek platí, jen když text držené featury tu větu obsahuje. `isTableCounted` ji bere jako
třetí tabulku (D415), takže featura má řádek v Actions i počítadlo ve Features. Fond nad 10 kreslí stávající počítadlo
utraceno/maximum (krok 1), nový ovládací prvek není. Vrací se jen na Long Rest, Short Rest nic. Zadal plánovací chat (HL)
12. 11. 2026.

## D419 — Blessed Warrior a Druidic Warrior ve volbě Fighting Style (FS-1, schéma 70)

Doplňuje D12 a D318. Třídní Fighting Style nabízí kategorie featů z řádku „Fighting Style“ v `featProgression` třídy
(classes.json): Paladin XPHB FS + FS:P (Blessed Warrior), Ranger XPHB FS + FS:R (Druidic Warrior), Fighter jen FS;
třída bez toho řádku jen FS. College of Swords (FS:B) a Fighting Style feat z ASI dál jen FS. Dvě cantripy stylu se
ukládají na položku `fightingStyles` jako `filterChoiceSpells` (stejný tvar jako u featu, schéma 70, migrace 69 → 70 jen
přeznačí); průvodce, level up i Edit je vybírají stávajícím pickerem filter-choice featu pod seznamem stylů a krok Class
čeká na přesný počet (2). Změna stylu cantripy zahodí. Na Spells tabu se ukazují „from feat“ s vlastností featu (CHA
Blessed, WIS Druidic). Uložené jméno stylu se k řádku featu i nadále váže podle D318 (všechny FS* kategorie, jména jsou
unikátní). Manage Feats je jen ukazuje, upravit je tam nejde. Zadal plánovací chat (HL) 12. 11. 2026.

## D420 — Hexblade's Curse jedno použití, Devil's Sight v Senses (WM-1, část C a D)

(1) Hexblade's Curse (Warlock Hexblade XGE) má 1 použití, vrací se na Short i Long Rest. Text je bez značky a malými
písmeny („until you finish a short or long rest“), proto nová ruční tabulka `UNTAGGED_SINGLE_USE` (resources.ts) jméno →
věta a návrat na Short Rest; řádek platí, jen když text držené featury větu obsahuje. `isTableCounted` ji bere jako další
tabulku (D415), takže featura má řádek v Actions i boxy ve Features. (2) Invokace Devil's Sight (XPHB) nemá v datech pole
`senses`; ruční tabulka `OPTIONAL_FEATURE_TEXT_SENSES` (grantedSenses.ts) jí dává vlastní smysl „Devil's Sight“ 120 ft.,
který se ukáže v Granted senses jako „Devil's Sight: 120 ft. — from invocation (Devil's Sight)“; není to darkvision a s
ní se nesčítá. Spell Mastery a Signature Spells (části A a B úkolu WM-1) zatím jen text, samostatný úkol. Zadal plánovací
chat (HL) 12. 11. 2026.

## D421 — Pact weapon je vždy se zdatností, Bonus Action pro Hexblade's Curse a Giant's Might, rámeček cantripů stylu boje (F-HL)

(1) XPHB Pact of the Blade: „You have proficiency with it while you wield it.“ Řádek zbraně s `pactWeapon` (D401, platný
podle `canBePactWeapon`, D408) se počítá jako zdatný, i když třída zdatnost se zbraní nedává; rozpis útoku v řádku
„proficiency bonus“ jmenuje Pact of the Blade jako zdroj. Zbraň, ke které zdatnost už je, se nemění. Čistý Warlock se
zbraní Longsword tak má +7 místo +4. (2) Hexblade's Curse (XGE) a Giant's Might (TCE) nemají značku akce a `classifyActionType`
je vedl jako 'other' (D182). Malá ruční tabulka `UNTAGGED_BONUS_ACTION` (actionTableFeatureData.ts) jméno → věta „as a bonus
action“ (malými písmeny) je řadí do 'bonus', jen když text featury větu obsahuje; žádné obecné pravidlo pro prózu a žádná
další jména. Test D415 pro Giant's Might teď čeká 'bonus'. (3) Výběr cantripů Blessed / Druidic Warrior pod seznamem
stylů boje je v rámečku `.fighting-style-picker__cantrips` (ohraničení, zaoblení a pozadí jako `.option-list`) s nadpisem
„<styl> cantrips“; `FilterChoiceSpellSubPicker` se nezměnil (používá ho i Magic Initiate). Zadal plánovací chat (F-HL) 13. 11. 2026.

## D422 — Kniha kouzel Wizarda: úložiště, doplnění na kartě, Manage Spells (SB-1)

(1) PHB 2024: Wizard připravuje levelovaná kouzla jen ze své knihy; triky v knize nejsou, počet připravených se nemění,
appka nekontroluje, kdy se seznam smí měnit. (2) `Character.spellbooks?: { className, classSource, spells: { name, source,
origin } }[]`, origin `level` (s úrovní; zapíše až pozdější úkol) | `copied` | `migrated`; knihu smí mít jen Wizard|XPHB.
Schema 71, migrace 70→71 jen přepíše verzi (úroveň kouzla se synchronně nezjistí). (3) Knihu plní karta: po načtení
spells.json se každá levelovaná Wizard pick ze `spellChoices`, která v knize chybí, přidá s origin `migrated` a uloží jedním
zápisem, jen při změně. Pick s neznámou úrovní se nepřidá. Pokrývá staré postavy i postavy z nezměněného průvodce, Edit a
level up. (4) Manage Spells, jen Wizard: sekce „Spellbook (N)“ s Prepare/Unprepare, u `copied` a `migrated` i „Remove from
spellbook“ (zároveň odpřipraví). V Add Spells má levelované kouzlo mimo knihu „Add to spellbook“ (origin `copied`) místo
Prepare, bez ceny ve zlatě a čase. Unprepare kouzlo v knize nechá. Edit, level up a Remove level knihu přenášejí beze změny.
Savant picky, krok Spells průvodce, level up, Remove level a Spell Mastery řeší pozdější úkoly. Zadal plánovací chat (SB-1) 19. 11. 2026.

## D423 — Kniha Wizarda v průvodci, level up, Edit a Remove level (SB-2)

(1) PHB 2024: nový Wizard zapíše 6 kouzel 1. úrovně, každá další úroveň Wizarda 2 kouzla úrovní, na které má sloty
(max úroveň kouzla = min(9, ⌈úroveň Wizarda / 2⌉)); triky v knize nejsou; připravuje se jen z knihy. Jen Wizard|XPHB, bez
změny schématu. (2) Průvodce drží pracovní kopii knihy (`WizardData.spellbook`, ze seedu postavy) a krok Spells předává
ClassSpellsManageru `spellbook`, takže Prepare jde jen u kouzel v knize. Tvorba na úrovni L: přesně 6 + 2 × (L − 1)
zápisů, počítadlo „Spellbook: x/N“, hráč smí odebrat, co přidal; při uložení dostane každý zápis origin `level`: šest 1,
po dvou 2..L, nejvyšší úrovně kouzel nejvyšším úrovním Wizarda (greedy); když přiřazení neexistuje, Next zůstane zakázaný
s důvodem. Level up na úroveň k: přesně 2 nové zápisy s origin `level` k (6 s origin 1, když k = 1), jen do max úrovně
kouzla při k; starší zápisy zůstávají a nejdou odebrat. Edit: počet se nekontroluje, Add to spellbook dává `copied`.
„Add to spellbook“ je při plném počítadle nebo nad max úrovní zakázané. Krok Spells se při level upu Wizarda ukáže vždy
(část „Spellbook spells“ v levelGains). (3) Remove level úrovně Wizarda k odebere z knihy zápisy s origin `level` k a
odpřipraví je; `copied` a `migrated` zůstávají; dialog je jmenuje. (4) Prepare/Unprepare mají pevnou šířku 9em
(`.manage-spells__button--pick`) a „Remove from spellbook“ stojí před nimi, aby řádky v Prepared Spells a Spellbook
lícovaly. Savant picky, Spell Mastery a doplnění na kartě (D422) beze změny. Zadal plánovací chat (SB-2) 19. 11. 2026.

## D424 — Savant kouzla Wizarda jsou v knize, ne vždy připravená (SB-3)

PHB 2024: Abjuration/Divination/Evocation/Illusion Savant kouzla (Abjurer, Diviner, Evoker, Illusionist XPHB) se jen
zdarma zapíšou do knihy; připravit je musí Wizard sám a pak se počítají do limitu. Mění dosavadní chování těchto 4
podtříd (slice d6b: „always prepared“); College of Lore beze změny. (1) Savant picky nejsou vždy připravené nikde (Spells tab,
Actions, Prepared v Manage Spells). (2) Jsou součástí knihy, odvozené z `subclassSpellChoices`, nikdy se nekopírují do
`Character.spellbooks`; v sekci Spellbook se štítkem „Savant“, bez Remove, Prepare/Unprepare normálně. (3) Nepočítají se do
„Spellbook: x/N“. (4) Doplnění na kartě (D422) i kontroly knihy je berou jako už zapsané (nikdy `migrated`). (5) Když
Savant pick zmizí (Remove level, změna podtřídy, Edit Savant pickeru) a kouzlo nemá jinou cestu do knihy, odpřipraví se;
dialog Remove level ho jmenuje. (6) Existující postavy: Savant kouzla prostě přestanou být připravená. Bez změny schématu.
Zadal plánovací chat (SB-3) 19. 11. 2026.

## D425 — Spell Mastery a Signature Spells se volí v Manage Spells (WM-1b)

Nahrazuje plán výběru v level upu z D420. Jen Wizard|XPHB. (1) Uloženo na záznamu knihy: `spellbooks[].mastery` a
`.signature` ({name, source}[], max 2), schema 72, migrace jen tag. (2) Volí se jen v Manage Spells, sekce Spellbook:
od Wizard 18 přepínač „Mastery“ u kouzel 1. a 2. úrovně s casting time 1 action (jedno na úroveň), od Wizard 20
„Signature“ u kouzel 3. úrovně (dvě); nad seznamem „Spell Mastery: x/2 chosen“, „Signature Spells: x/2 chosen“. Kdy je
lze měnit, aplikace nehlídá. Kniha zahrnuje Savant kouzla (D424). (3) Vybraná kouzla jsou vždy připravená jako class
grant Wizarda (nepočítají se do limitu): Mastery „at will“, Signature 1 použití bez slotu, obnova Short i Long Rest
(stávající vzor free cast, D190/D193). (4) Pick zmizí, když kouzlo opustí knihu (Remove from spellbook, Edit, Remove
level, ztráta Savant) nebo Wizard klesne pod 18 / 20; dialog Remove level ho jmenuje. Karta navíc zobrazuje jen picky
platné teď. (5) Review level upu u těchto rysů ukazuje „Choose in Manage Spells“, bez pickeru.
Zadal plánovací chat (WM-1b) 19. 11. 2026.

## D426 — Upozornění na nepřipravená Savant kouzla (F-HLSB G)

Doplňuje D424(6): Savant kouzla zůstávají nepřipravená, ale hráč se to dozví. Spells tab Wizarda XPHB s Savant podtřídou
(Abjurer, Diviner, Evoker, Illusionist), který má v knize aspoň jedno Savant kouzlo nepřipravené (ani pick, ani Mastery /
Signature / class grant), ukazuje nad seznamem rámeček „Savant spells are not prepared: <jména>. Since the 2024 rules they
are only written into your spellbook. Prepare them in Manage Spells.“ s tlačítky „Manage Spells“ (otevře drawer) a
„Dismiss“. Dismiss ho pro tu postavu skryje natrvalo: id postavy v `familliar:settings.dismissedSavantNotices`, bez změny
schématu. Zmizí sám, jakmile jsou všechna Savant kouzla připravená. Zadal uživatel přes plánovací chat (F-HLSB) 20. 11. 2026.

## D427 — Pole pro množství u poolů nad 10 (LH-2)

Pool s maximem nad 10 (Lay on Hands, Sorcery Points, Focus Points…) má mezi tlačítky pole pro množství:
[−] [množství] [+] spent / max, pak obnova jako dosud. „+“ utratí množství, „−“ ho vrátí, ořezáno na 0..max (utratit 5
při zbývajících 2 skončí na max). Zobrazení zůstává „spent / max“ (rozhodnutí uživatele). Pole je jen stav UI, neukládá
se: výchozí 1, po kliknutí si hodnotu drží, po reloadu je zpět 1; prázdné, neceločíselné nebo < 1 platí jako 1. Na sheetu
jen pro čtení je zakázané. Pooly do 10 mají dál políčka. Beze změny schématu. Zadal plánovací chat (LH-2) 20. 11. 2026.

## D428 — Mobilní sheet (M-1)

Šířka okna ≤ 760 px je mobil (`@media (max-width: 760px)`, hook `useMobileLayout` tam, kde se liší struktura). Nahoře
pevná hlavička: portrét, jméno, řádek species · classes, tlačítko „More actions“ (Edit, Level up, Remove level); karty HP
(polovina šířky), AC, Speed; řádek Damage / Amount / Heal a ikony Short rest / Long rest. Stránka scrolluje celá, vnitřní
scroll D153 platí jen pro desktop. Dole pevná navigace Stats / Actions / Spells / Inventory / More; Stats nese přepínač
výhody, schopnosti, Prof / Initiative / Heroic Inspiration, status karty a pod nimi saves, senses, proficiencies a skills
v jednom sloupci; More má pilulky Features & Traits / Notes / Extras. Drawery na celou šířku. Desktop beze změny.
Daniel zvolil variantu B mockupu 22. 11. 2026.

## D429 — Dvouřádkové řádky tabulek na mobilu (M-2)

Na mobilu (≤ 760 px) je každý řádek tabulky akcí, seznamu kouzel a tabulky Extras dvouřádkový blok bez vodorovného
scrollu. Řádek 1: tlačítko řádku (CAST / USE / štítek), jméno (s rozbalením u kouzel), vpravo hit/DC a damage/effect
(stejná tlačítka). Řádek 2, 12 px tlumeně, odděleno „ · “: ostatní krátké sloupce (čas, dosah, podtitul se zdroji a
Concentration/Ritual, „Attack with“, počítadlo USE). Notes kouzel jen v rozbaleném řádku. Extras: řádek 1 jméno + AC +
HP, řádek 2 typ, rychlost, poznámky. Karta Armour Class má na mobilu popisek „AC“. Daniel zvolil tuto variantu místo
vodorovného scrollu 22. 11. 2026.

## D430 — Průvodce na mobilu (M-3)

Na mobilu (≤ 760 px) má průvodce (nová postava, Edit, Level up) nahoře jeden kompaktní sticky řádek „3 / 9 · Background“
s šipkou a tenkým pruhem postupu; klepnutí otevře seznam kroků jako rozbalovací panel (stejná pravidla skoků, zamčené
kroky zůstávají zamčené) a v něm je i Cancel. Back a Next (resp. uložení na posledním kroku) jsou pevně dole přes celou
šířku. Daniel zvolil tuto variantu místo vodorovně scrollujících kroků 22. 11. 2026.

## D431 — Bestiář monster a tabulky XP pro střetnutí, jen pravidla 2024 (MON-1)

Monstra se berou jen ze zdrojů XMM, XPHB, XDMG, EFA, SCC a RHW — knihy pravidel 2024 a knihy, které aplikace už používá;
starší bestiáře (MM 2014 a dobrodružství) ne, protože by kombinovaly dvě verze pravidel. Výstupy: `data/monsters.json`,
`data/legendary-groups.json` (jen skupiny, na které kept monstrum odkazuje) a `data/encounter-rules.json`
(`xpBudgetPerCharacter` z XDMG, `xpByCr` z XMM). `data/beasts.json` zůstává samostatný beze změny.
Záznamy bez CR (57 summonů z kouzel a featur, např. Steel Defender) se vyřazují — nejsou to monstra pro střetnutí.
`cr` je zobrazovací řetězec („1/4“) jako v beasts.json, vedle něj `crNumber`, `xp` a `xpLair`, má-li ho stat block.
CR 0 je v tabulce „0 or 10“: uloženo `xp: 10`, `xpAlt: 0`; monstrum s vlastním `cr.xp` (Giant Fly, Seahorse,
Shrieker Fungus = 0) dostane tuto hodnotu. Daniel schválil 27. 11. 2026.

## D432 — DM oblast a bestiář jen ke čtení (MON-2)

V hlavičce je tlačítko „DM“, které otevře `#/dm/bestiary`. DM oblast má dvě záložky: ENCOUNTERS (`#/dm`, zatím jen
řádek „Encounters come in the next update.“) a BESTIARY (`#/dm/bestiary`). Bestiář: hledání v názvu (obsahuje, bez
ohledu na velikost písmen), filtry CR od/do, typ, prostředí a kniha, počet „N monsters“, seznam řazený podle jména
(NAME, CR, TYPE). Klik na řádek ukáže stat block; na desktopu vedle seznamu, na mobilu (≤ 760 px) místo seznamu
s tlačítkem zpět. Vybrané monstrum se do URL neukládá. Stat block ukazuje u každé vlastnosti modifikátor a „save +X“;
záchrana ze dat (`save`) je zdatná a zvýrazněná, jinak je to modifikátor. Initiative = DEX mod + PB × `initiative.proficiency`,
PB podle CR. Kouzlení se řadí do sekce podle `displayAs` (výchozí Actions). Legendary Action Uses = `legendaryActions`
nebo 3, plus „(N in Lair)“ z `legendaryActionsLair`. Sekce Lair bere `lairActions` a `regionalEffects` z legendární
skupiny. Chyba načtení dat = chybová karta (D43). Karty Wild Shape a familiárů zůstávají beze změny. Zadání MON-2, 27. 11. 2026.

## D433 — Uložená střetnutí a obrazovka přípravy (MON-3)

Střetnutí se ukládají v localStorage pod klíčem `familliar:encounters` jako `{schemaVersion: 1, encounters: [...]}`,
odděleně od postav. Encounter `{id, name, createdAt, updatedAt, party: {size, level} | null, players: string[], groups}`,
skupina `{id, monster: {name, source}, oneInitiative, members: [{id, name}]}`; id členů jsou stabilní (MON-4 na ně
pověsí HP a stavy). Vadný záznam se přeskočí, nahlásí a při zápisu zachová; nečitelný klíč (ne JSON, jiný tvar, novější
schéma) ukáže hlášku, zápisy se odmítnou a jde jen smazat přes „Clear encounter data“ s potvrzením (D43). Routy
`#/dm` (seznam), `#/dm/encounter/new` a `#/dm/encounter/<id>` (příprava). Obtížnost: součet `xp` všech členů (ne
`xpLair`, neznámé monstrum 0) proti XDMG rozpočtu na postavu × počet hráčů; štítek podle prahu, který součet dosáhl
(≥ Low = Low, ≥ Moderate = Moderate, = High = High, > High = Above High, jinak Below Low); bez úplné party (počet i
úroveň 1–20) se lišta skryje a party se uloží jako null. Výchozí jména členů „Wolf“ / „Wolf 1..N“; změna počtu
přečísluje jen jména, která jsou stále výchozí, a z 1 na víc zapne „One initiative roll“. Přidání monstra, které už ve
střetnutí je, zvýší počet. Save uloží a vrátí na seznam; prázdné jméno = „Untitled encounter“. Zadání MON-3, 27. 11. 2026.

## D434 — Vedení střetnutí: iniciativa, tahy, HP, záchrany a stavy (MON-4)

Mění štítek obtížnosti z D433: DMG 2024 bere rozpočet jako strop, takže součet ≤ Low = Low, ≤ Moderate = Moderate,
≤ High = High, jinak Above High („Below Low“ zaniká; 500 XP proti 400/600/800 = Moderate). Úložiště má
`schemaVersion: 2`; záznam v1 se načte s `combat: null` a při zápisu uloží jako v2. `combat: {round, turn, order, hp,
conditions, adv, saveResults}`: `order` jsou položky iniciativy (skupina s „One initiative roll“ jedna položka, jinak
jedna na člena, hráč jedna), `turn` je index do `order`, `hp`/`conditions`/`adv`/`saveResults` podle id člena. Ukládá
se při každé změně; uložení přípravy boj zachová. Route `#/dm/encounter/<id>/run`; „Start“ v přípravě (nejdřív uloží)
a „Run“ v seznamu. Krok iniciativy: monstrum d20 + iniciativa monstra (`monsterInitiative`), hodnoty upravitelné,
hráč číslo, prázdné = poslední; shoda: vyšší bonus, pak hráč před monstrem. Max HP = `hp.average` (neznámé monstrum 1).
Next turn přeskočí položku, jejíž všichni členové mají 0 HP; přechod přes konec = kolo +1. Záchrana: vybraní živí
členové d20 (ADV dvě, vyšší) + záchrana monstra proti DC, klik na štítek výsledek otočí. Damage: neúspěch plně, úspěch
polovina dolů nebo 0, bez zvolené záchrany plně všem; potom se výsledky smažou. Heal po max. Stavy 2024 včetně
Exhaustion jako štítek bez úrovně; hráči nemají HP ani stavy. End encounter (potvrzení) smaže `combat`, střetnutí
zůstane. Mobil ≤ 760 px: horní lišta, kompaktní řádky, pevná spodní lišta s panelem záchrany, stat block přes celou
obrazovku. Denní použití, recharge a legendární políčka až MON-5. Zadání MON-4, 27. 11. 2026.

## D435 — Sledovaná použití v boji, připomínka recharge, dvě karty a mobilní úpravy (MON-5)

Každý člen má vlastní použití, uložená v `combat.uses` (`{idČlena: {klíč: počet použitých}}`) a `combat.lair`
(`{idČlena: true}`); chybějící pole = nic nepoužito, `schemaVersion` zůstává 2. Zdroje: „(N/Day)“ ve jménu traitu,
akce, bonusu, reakce nebo legendární akce = N políček; „(N/Day, or M/Day in Lair)“ a stejně „in Domain“ = M při
zapnutém „In lair“ (přepínač jen u monster, která takový záznam nebo `legendaryActionsLair` mají); legendární akce
`legendaryActions` nebo 3, v doupěti `legendaryActionsLair`, doplní se na začátku tahu monstra; kouzla `daily` a
`restLong`: klíč „Ne“ = řádek na každé kouzlo, „N“ = jeden společný řádek, at-will bez políček; `{@recharge N}` (bez
čísla 6) = USE → „SPENT · Recharge N-6“, jinak „READY“. Seznam `recharge` u kouzlení se nesleduje. Po Next turn
pro každého člena položky na tahu s vyčerpaným recharge pruh nad seznamem s ROLL d6 a výsledkem, úspěch nastaví
READY; pruh lze zavřít a neukládá se. Nový boj vše vynuluje. Políčka 22×22, rádius 4, okraj accent, vyplněná
accent; klik na vyplněné vyprázdní je i další, na prázdné vyplní až po něj. Karta stat blocku patří členovi
(nahoře sekce „Tracked uses“), v řádku zkratky „LR 2/3 · LA 0/3 · PB spent“ (bez kouzel). Desktop: až dvě karty
vedle sebe, nejnovější první. Mobil ≤ 760 px: spodní lišta ve dvou řádcích (počet, SAVE, + Condition / Amount 70 px,
DAMAGE a HEAL po 44 px), řádky bez prázdného místa vpravo, podtitul „Dire Wolf · CR 1“. Zadání MON-5, 27. 11. 2026.

## D436 — Hody ze stat blocku monstra v DM části (MON-6)

Ve stat blocku (Bestiář i karta v boji) je hodnota sama tlačítkem (`roll-value`): `{@hit N}` = d20 + N, modifikátor
vlastnosti = ověření, „save +N“ = záchrana, bonus každé dovednosti = ověření dovednosti; tyto respektují režim
Normal/Advantage/Disadvantage, který se po hodu d20 vrací na Normal. `{@damage}` a `{@dice}` sčítají kostky a režim
ignorují; nerozpoznaný tvar („1d4 × 10“) zůstává textem. Ne iniciativa, `{@dc}` ani recharge. Popisky „<tvor> ·
<blok> to hit/damage“, „<tvor> · DEX save“, „<tvor> · STR check“, „<tvor> · Stealth“; tvor = jméno člena v boji, jinak
jméno monstra; mimo pojmenovaný blok „<tvor> · Lair“. Tlačítka vznikají jen přes kontext, který dává DM stránka; jinde
(list, kouzla, předměty, Wild Shape) se markup nemění. Výsledek: toast a historie (nejnovější první, neukládá se,
sdílená Bestiářem a střetnutími, dokud je DM stránka otevřená), přepínač a „Rolls“ v řádku záložek DM. Mobil ≤ 760 px:
toast nahoře, aby ho nezakryla spodní lišta. Zadání MON-6, 27. 11. 2026.

## D437 — NPC jako plnohodnotné postavy v DM části (NPC-1)

NPC je běžná postava s plným listem a příznakem `npc: true` (schema 73; starší záznam bez příznaku = hráčská postava,
migrace jen označí verzi). Domovský seznam ukazuje jen hráčské postavy; NPC jsou jen ve třetí DM záložce „NPCs“
(`#/dm/npcs`): New NPC (`#/dm/npcs/new`, stejný průvodce, uložení přidá příznak a otevře list), otevření, Rename, Export,
Duplicate a Delete s potvrzením. Edit a level up NPC jdou stejnými cestami jako u hráčské postavy a příznak zachovávají.
Duplicate se ptá na jméno (předvyplněno „<jméno> copy“, prázdné nejde) a uloží úplnou nezávislou kopii s novým id
a příznakem NPC, včetně aktuálních HP, použitých zdrojů a inventáře. Export příznak nese, import takového souboru
uloží NPC. Zadání NPC-1, 27. 11. 2026.

## D438 — NPC ve střetnutí se sdílenými HP a stavy (NPC-2)

Střetnutí schema 3: `npcs: {id, characterId, name, cr}[]`, každé NPC nejvýš jednou; schema 2 (i 1) se migruje
s `npcs: []`. Setup: „Add NPC“ nabízí NPC, která ve střetnutí ještě nejsou, volitelné CR ze stejných hodnot jako
monstra; NPC s CR se počítá XP toho CR (CR 0 = 10 XP), bez CR se nepočítá a lišta obtížnosti řekne kolik. V boji
má NPC vlastní položku iniciativy (d20 + iniciativa z listu) a řádek jako monstrum: AC, záchrany, iniciativa a max HP
jsou čísla listu ze stejných výpočtů (skládání seznamu kouzel kvůli Mage Armor přesunuto z CharacterSheet do
`sheet/combinedSpells.ts`, list ho volá také). HP a stavy nejsou v boji, ale na uložené postavě: damage/heal jdou
přes zápis HP listu (dočasné HP první, nikdy nad max, death saves jako na listu), NPC bez current HP začíná na max;
+ Condition / odebrání píše `play.conditions`, Exhaustion z boje = úroveň 1 (je-li 0), odebrání = 0. NPC na 0 HP
Next turn přeskočí a neháže záchrany. Tlačítko listu otevře plný list přes celou obrazovku s „← Back to encounter“;
boj zůstává pod ním beze změny. Smazané NPC se ukáže jako „<jméno> (NPC deleted)“ s Remove (v boji odebere i položku
pořadí). Zadání NPC-2, 27. 11. 2026.

## D439 — Odhad CR pro NPC metodou DMG 2014 (NPC-3)

Knihy 2024 pravidlo pro CR postavy nemají; použita tabulka DMG 2014 „Monster Statistics by Challenge Rating“
(`data/cr-statistics.json` z `msbcr.json`, 34 řádků, CR shodné s `encounter-rules` xpByCr). Obranné CR: řádek, kam
spadá max HP, pak o krok za každé celé 2 body AC nad/pod AC řádku. Útočné CR: DPR nejsilnější možnosti = max(průměr
nejlepšího zbraňového útoku × útoky za akci Attack, průměr nejlepšího damage cantripu), řádek podle DPR, pak o krok za
celé 2 body útočného bonusu (u záchranného cantripu DC) proti řádku. Výsledek = průměr obou, zaokrouhlený na nejbližší
CR (při shodě nahoru); mimo tabulku se ořízne na krajní řádky; necelé DPR padá do nižšího řádku. Nepočítají se kouzla
1+, rysy (Sneak Attack, Rage), odolnosti ani léčení. Čísla ze stejných volání jako list. Karta NPC ukazuje „≈ CR x“
s tooltipem; Add NPC v setupu CR předvyplní (jen CR, které výběr nabízí), DM ho může změnit či smazat; uložená NPC si
nechávají uložené CR včetně prázdného. Zadání NPC-3, 27. 11. 2026.

## D440 — NPC s neznámým max HP, plná nabídka CR, varování při mazání NPC (F-MON)

Rozhodnutí uživatele k review R-MON. (A) NPC, kterému list nespočítá max HP, má v boji HP „—“ a hlášku „Max HP unknown -
set HP on the sheet“; Damage a Heal ho vynechají a nic nezapisuje HP s náhradním maximem. (B) Nabídka CR pro NPC jsou
všech 34 řádků `xpByCr` z `encounter-rules.json` (CR 0–30), ne CR z bestiáře; odhad CR 26–29 se předvyplní a započítá.
(C) Dialog Delete NPC říká, ve kolika střetnutích NPC je; střetnutí se nemění (smazané NPC v nich zůstává jako
„(NPC deleted)“, D438). Zadání F-MON, 28. 11. 2026.

## D441 — Odhad délky a nebezpečnosti boje v nastavení střetnutí (GEN-1)

Rozhodnutí uživatele: boje neplánuje podle XP, ale podle délky a nebezpečnosti. XP lišta zůstává, pod ní je odhad
„~3 rounds (Medium) · Someone might drop“ a řádek s party DPR, HP nepřátel a jejich poškozením.
Pravidla: šance zásahu p = clamp((21 + bonus − AC) / 20, 0,05, 0,95), útok na záchranu p = 0,65. Monstrum: průměr HP
a AC ze stat bloku, DPR = střed dprMin–dprMax a attackBonus z řádku `cr-statistics.json` pro jeho CR. Nepřátelské NPC
a člen party s listem: max HP a AC z `loadNpcStats`, DPR a bonus z `loadNpcOffence`; neznámé hodnoty = vynechán
s poznámkou. Člen bez listu úrovně L: HP 8 × L, AC 13 + PB, DPR = polovina středu řádku CR = L, bonus z téhož řádku.
Party = listy + (party.size − počet listů) odhadnutých členů, je-li party zadána; bez listů i party odhad není
(„Add party size and level or party sheets“). Kola = HP nepřátel / očekávané DPR party proti průměrné AC nepřátel,
zaokrouhleno, min. 1; 1–2 Short, 3–4 Medium, 5+ Long. Poškození nepřátel D = jejich očekávané DPR proti průměrné AC
party × (kola + 1) / 2. Nebezpečí: D ≥ 0,75 × HP party „Party could die“, jinak D ≥ 1,5 × HP nejslabšího „Someone will
likely drop“, jinak D ≥ 0,75 × HP nejslabšího „Someone might drop“, jinak „Nobody should drop“. Neznámá monstra se
vynechají s poznámkou. Střetnutí má nové volitelné pole `partySheets` (id postav mimo NPC), schéma 3 → 4, chybějící =
[]; smazaný list se ignoruje s poznámkou. Zadání GEN-1, 28. 11. 2026.

## D442 — Generátor střetnutí podle délky, nebezpečnosti a tvaru (GEN-2)

Rozhodnutí uživatele: všechny čtyři tvary (Boss + minions, Horde, Solo boss, Mixed group); nejdřív návrh, uložení až
tlačítkem „Use this“; filtr podle typu a prostředí; textová „vibe“ později s AI klíčem (zatím vypnuté pole).
Pravidla: pool = monstra odpovídající typu a prostředí, která mají řádek v `cr-statistics.json` a combatanta
z `monsterCombatant`. Solo boss = 1 monstrum; Boss + minions = 1 boss + 2–8 jednoho jiného druhu s nižším CR; Horde =
4–12 jednoho druhu; Mixed group = 2–3 druhy po 1–4, CR nejvýš 2 kroky od sebe v seznamu CR. Vzorkuje se ~400 náhodných
kandidátů tvaru, každý se hodnotí `estimateFight` proti party: 0 při shodě délky i nebezpečí, jinak rozdíl kroků délky
+ 2 × rozdíl kroků nebezpečí; vyhrává nejnižší skóre, shoda náhodně. Bez přesné shody se ukáže nejbližší s poznámkou
„Closest match found“. „Try another“ hledá znovu a přeskakuje kombinace už ukázané na této obrazovce. Bez poolu nebo
party se místo návrhu ukáže zpráva. „Use this“ uloží běžné střetnutí (schéma 4) a otevře jeho nastavení. Zadání GEN-2,
28. 11. 2026.

## D443 — Generátor vybírá nejbližší střed, ne libovolnou shodu (F-GEN)

Mezi kandidáty se stejným skóre z D442 rozhoduje druhé skóre: |kola − střed délky| / 2 + |r − střed nebezpečí|.
Středy délky: Short 1,5, Medium 3,5, Long 5,5. r = poškození nepřátel / HP nejslabšího člena se středy Nobody should drop
0,4, Someone might drop 1,1, Someone will likely drop 1,8; pro Party could die r = poškození / HP celé party, střed 0,9.
Náhodně se vybírá z 5 kandidátů s nejnižším druhým skóre, takže „Try another“ dál nabízí různé návrhy. Důvod: dřív
vyhrála jakákoli shoda obou štítků, takže „Long · Party could die“ pro party 2. úrovně vybralo boj na 17 kol a 4700 XP;
štítky jsou intervaly a nejbližší střed dává rozumnou velikost. Zadání F-GEN, 28. 11. 2026.

## D444 — Přidání do iniciativy, malé party a varování u záchran (F-BUGS)

Rozhodnutí uživatele k BUGS-dm:
- A: tvor přidaný v přípravě během boje (člen, skupina, NPC) se na obrazovce boje ukáže v pruhu „Not in initiative“
  s tlačítkem Add. Iniciativa je předvyplněná hodem d20 + bonus; člen skupiny s jedním hodem se připojí k záznamu své
  skupiny. Vloží se podle iniciativy, tah ani kolo se nemění.
- B: „Party could die“ platí od poškození ≥ max(0,75 × HP party, 2 × HP nejslabšího). Ostatní pásma beze změny, party 3+
  podobných členů má stejné štítky jako dřív; party 1–2 členů dosáhne všech čtyř. Generátor pro Party could die
  počítá r = poškození / tato hranice se středem 1,2 (mění D441 a D443).
- C: po hodu záchran ukáže cíl s Paralyzed, Petrified, Stunned nebo Unconscious u STR/DEX záchrany „auto-fail (stav)“,
  s Restrained u DEX „disadvantage (Restrained)“. Výsledek se nemění, DM ho přepne sám (doplňuje D434).
Zadání F-BUGS, 29. 11. 2026.

## D445 — Škálování skupiny monster na zvolené CR (SCL-1)

Každá skupina v přípravě má výběr CR ze všech řádků `data/cr-statistics.json`, výchozí je vlastní CR monstra. Uloženo
jako `group.cr` (chybí = neškálováno), schéma střetnutí 5. Jedna čistá funkce `scaleMonster(monster, cílové CR, řádky)`
vrací běžné Monster a použije se tam, kde se monstrum skupiny dohledává; všechno ostatní čte škálovaná čísla.
d = řádek cílového CR minus řádek vlastního CR.
1. HP: cíl = round(hp.average × střed(hpMin, hpMax) cíle / střed vlastního), min 1. Vzorec „NdS + K“: zachovat S a CON
   na kostku c = K/N, nové N = max(1, round(cíl / (S/2 + 0,5 + c))), průměr a vzorec přepočítat. Bez vzorce jen průměr.
2. AC + d.ac. Každé {@hit N} + d.attackBonus, každé {@dc N} + d.saveDc. Vypsané záchrany a dovednosti + změna PB.
   Iniciativa jde za novým CR přes stávající PB. cr, XP a PB z cíle.
3. Počet útoků: cíl 1 pro CR pod 2, 2 pro CR 2–7, 3 od CR 8. Zvyšuje se jen při škálování nahoru a nižším počtu, snižuje
   jen dolů a vyšším. Současný počet = číslo v Multiattack, bez něj 1. Bez Multiattack a s potřebou zvýšit se na začátek
   akcí přidá „The <name> makes N <attack> attacks.“, kde attack je první akce s {@hit}. Existující Multiattack: počet se
   mění jen když text jmenuje jeden typ útoku číslovkou, jinak zůstane a škáluje se jen poškození.
4. Poškození: f = střed(dprMin, dprMax) cíle / střed vlastního; útokům z Multiattack se f násobí starým / novým počtem.
   Každé {@damage XdY + Z}: a = X(Y+1)/2 + Z, nové a = a × f, nové X = max(1, round((nové a − Z) / ((Y+1)/2))). Je-li
   nové X 1 a průměr stále nad novým a, sníží se Z, průměr aspoň 1. Upraví se i průměr psaný před tagem.
5. Vlastnosti (traits), recharge, použití za den, kouzla a atributy beze změny. Zpět na vlastní CR = původní monstrum.
Zadání SCL-1, 30. 11. 2026.
Pozn.: traits and spellcasting scaled too (D446).

## D446 — Osobní knihovna monster a škálování vlastností a sesílání (SCL-2)

Knihovna v `familliar:monsters`, schéma 1, validace při čtení i zápisu jako u střetnutí. Záznam je recept, ne kopie:
`{ id, name, base: { name, source }, cr, createdAt }`; stat block je vždy `scaleMonster(base, cr)` pod daným jménem.
Ukládá se z karty skupiny v přípravě („Save to my monsters“, jméno předvyplněné, vlastní CR povoleno). V Bestiáři filtr
„My monsters“: řádky se jménem, CR a štítkem „Mine“, řazené podle jména, karta s daným jménem a podtitulkem
„<base>, scaled to CR <cr>“ (bez „scaled to“ u vlastního CR), Rename, Delete, Export a Import. Skupina přidaná
z knihovny nese vlastní kopii receptu (`group.name`, `group.libraryId`, CR v `group.cr`), schéma střetnutí 6 (migrace
z 5 beze změny); střetnutí tak funguje i po smazání či přejmenování záznamu. Mazání použitého záznamu je povolené,
dialog jmenuje střetnutí. Import přidá záznamy souboru; přeskočí neplatné, se známým id a se shodným receptem.
Oprava D445 kroku 5: {@hit}, {@dc} a {@damage} se škálují i ve vlastnostech (traits) a v hlavičce sesílání (DC
a útok kouzlem); seznamy kouzel zůstávají. Zadání SCL-2, 30. 11. 2026.

## D447 — Generátor škáluje monstra a používá vlastní monstra (SCL-3)

Generátor běží nejdřív jako dosud. Jen když má nejlepší kandidát primární skóre (rozdíl délky + 2 × rozdíl
nebezpečnosti) nad 0, proběhne druhý průchod: 20 nejlepších kandidátů, u každého posun CR všech skupin o stejný počet
s kroků v řádcích `data/cr-statistics.json`, s od −4 do +4 kromě 0, oříznuto na tabulku. U Boss + minions musí CR
přisluhovačů zůstat pod CR bosse, jinak se s přeskočí. Škálovaný kandidát se hodnotí stávajícím odhadem na škálovaných
monstrech (`groupMonster`). Výběr podle primárního skóre, pak sekundárního, pak menšího |s|. Škálovaný kandidát se
použije jen při nižším primárním skóre než neškálovaný nejlepší. Návrh ukazuje „Wolf × 2 · CR 3 (scaled from 1/4)“;
Use this ukládá `group.cr`. Do poolu patří i záznamy knihovny (D446), jejichž základní monstrum projde filtry typu
a prostředí; počítají se v CR receptu, zobrazují se pod svým jménem se štítkem „Mine“, škálovat se dají dál a Use this
ukládá `group.name`, `group.libraryId` a `group.cr` jako přidání z knihovny. Zadání SCL-3, 30. 11. 2026.

## D448 — Generátor vyplněný z věty přes Google Gemini (AI-1)

AI nikdy nevymýšlí čísla: jen vyplní formulář generátoru, návrh dál staví generátor (D441–D443) a škálování
(D445–D447). Poskytovatel je malé rozhraní (prompt + JSON schéma → JSON nebo typovaná chyba), implementace Gemini
přes fetch bez SDK (`generateContent`, hlavička `x-goog-api-key`, `responseMimeType` JSON + schéma). Odpověď se vždy
validuje v aplikaci, neznámá a neplatná pole se zahodí. Chyby: bez klíče, neplatný klíč (400/403), model nedostupný
(404), vyčerpaný free limit (429, reset o půlnoci pacifického času), síť, nečitelná odpověď; pod hláškou vlastní text
API. Klíč a model v `familliar:ai` (výchozí model `gemini-3.5-flash-lite`), nikdy v `familliar:settings` ani v exportu.
AI vyplní velikost a úroveň družiny, délku, nebezpečnost, tvar, typ, prostředí (výčty generátoru), preferovaná monstra
(jen ze zaslaného seznamu bestiáře a knihovny), jméno hlavní skupiny, jméno střetnutí a případnou otázku. Vybrané
deníky družiny mají přednost před čísly od AI. Prázdná pole, která generátor potřebuje, nesou „Needs you“, otázka se
ukáže nad formulářem jako „AI asks: …“. Preferovaná monstra nahradí filtry typu a prostředí; neznámá jména se zahodí,
když nezbude žádné, platí filtry a obrazovka to řekne. Jméno hlavní skupiny jde při Use this do `group.name` bosse
nebo první skupiny. Zadání AI-1, 30. 11. 2026.

## D449 — Opravy z lovu chyb sheet-calc a storage (F-SC)

Uživatel rozhodl otevřené otázky z REPORT-BUGS-sheet-calc a REPORT-BUGS-storage podle doporučení.
(a) Pool, který v multiclassu uděluje jediná třída, bere maximum jen z tabulky té třídy (Paladin 2 / Cleric 3 → 2
Channel Divinity). (b) Bonus featu k vlastnosti se ve výpočtu ořízne na strop featu (20, Epic Boon `max` 30) jako u
itemů (D221), řádek rozpisu nese poznámku; Manage Feats nenabízí vlastnost, která už strop má. (c) XPHB Primal
Champion (Barbarian 20: STR a CON) a Body and Mind (Monk 20: DEX a WIS) přičítají +4 až do 25 automaticky, po featech
a před itemy, jako vlastní řádek rozpisu. (d) Gloom Stalker (XPHB) 3+: Dread Ambusher přidává WIS modifikátor
k iniciativě jako řádek „Dread Ambusher“ (jako Alert, D289). (e) Stormborn má podmínku „while your Wrath of the Sea is
active“. (f) Každá úroveň dává aspoň 1 HP, max(1, kostka + CON mod), pevné i házené; rozdíl je řádek „minimum 1 hit
point per level“. (g) Nasazené vlastní brnění nebo štít bez AC či kategorie se počítá jako nasazené pro Unarmored
Defense a Defense; hláška armourNotSet zůstává. (h) Když zápis sondy úložiště při startu selže na kvótě, úložiště se
použije dál (čtení, export, mazání fungují), chyba přijde až s neúspěšným uložením (StorageFullError). Zadání F-SC,
30. 11. 2026.

## D450 — Spolehlivé AI vyplnění generátoru a „Change it“ (AI-2a)

Upravuje D448. (a) Výchozí model je `gemini-3.5-flash`. Když na něm přijde 429, požadavek se jednou zopakuje na
`gemini-3.5-flash-lite` a obrazovka to řekne; jiný napsaný model se nemění. (b) Prompt nese aktuální hodnoty formuláře
(hráči, úroveň, počet vybraných deníků, délka, nebezpečnost, tvar, typ, prostředí, jméno hlavní skupiny); AI je drží,
dokud popis neřekne jinak, a ptá se jen na to, co opravdu chybí. (c) „Needs you“ nesou jen pole, která generátor
potřebuje a po vyplnění jsou prázdná (hráči a úroveň bez vybraného deníku). (d) AI nevrací seznam jmen, ale bytosti
`{description, role, bestiaryName}`; jméno dohledá aplikace: přesné `bestiaryName`, jinak všechna slova popisu v názvu,
jinak název obsažený v popisu, nejkratší vyhrává, jednotné a množné číslo stejně; nejvýš 6, nedohledané se vypíšou.
Boss jde první a vede „Boss + minions“. Seznam monster v promptu je jen „název | CR“. (e) „Show AI answer“ ukáže
surový JSON poslední odpovědi. (f) „Describe the fight“ a poznámky AI jsou nahoře formuláře. (g) „Change it“ pod
návrhem pošle popis, poslední odpověď, formulář a požadovanou změnu, odpověď vyplní formulář jako Fill a jednou
vygeneruje. Zadání AI-2a, 30. 11. 2026.

## D451 — Poznámky pro DM a terénní vlastnosti od Gemini (AI-2b)

Navazuje na D448 a D450. AI nikdy nemění čísla. (a) Encounter má schéma 7: `notes` (text, smí být prázdný) a u skupiny
`aiTraits` (`{name, text}`, nejvýš 2); schéma 6 dostane prázdné poznámky. (b) Po „Use this“ s uloženým klíčem se
encounter vytvoří a otevře jako dřív a jde druhé volání (stejný poskytovatel i záložní model): anglicky, jak boj vést
(taktika s terénem, osobnost a cíl nepřátel, seznam schopností a omezených použití), a ke každé skupině 0–2 terénní
vlastnosti. Posílá se jen popis, prostředí, družina a u skupiny jméno, základní monstrum, CR, AC, HP, rychlosti a názvy
vlastností a akcí. Odpověď se uloží, i když DM obrazovku opustí; chyba ukáže text API a encounter funguje dál.
(c) Vlastnost smí dát jen výhodu/nevýhodu, pohyb, skrývání, kryt nebo terénní efekt; aplikace zahodí vlastnost
s kostkami, „DC“, bonusem k útoku, životy, jiným číslem než vzdáleností ve `ft`/`feet`, se jménem nad 40 nebo textem nad
300 znaků a počet zahozených ukáže. (d) V přípravě jsou „DM notes“ k ruční editaci i bez klíče, „Write with AI“ (jen
s klíčem) pro libovolný encounter a vlastnosti se štítkem „AI“ k odebrání; stat blok je řadí na konec Traits; boj má
sbalené „DM notes“, prázdné se neukazují. Zadání AI-2b, 30. 11. 2026.

## D452 — Zpět do generátoru z uloženého encounteru (GB-1)

Navazuje na D444, D450 a D451. (a) Encounter má schéma 8: volitelný `generator` se vstupy, pro které vznikl návrh
(popis, hráči, úroveň, deníky, délka, nebezpečnost, tvar, typ, prostředí, preferovaná monstra, boss, jméno hlavní
skupiny, poslední odpověď AI); schéma 7 ho nemá a zůstává beze změny. (b) „Use this“ snímek uloží. (c) V „Edit encounter“
je vedle „Write with AI“ tlačítko „Back to generator“, jen když snímek existuje; během běžícího boje je vypnuté s „End the
fight first“. Otevře generátor pro tento encounter s vyplněným formulářem a obnovenou poslední odpovědí, takže „Change it“
funguje po Generate bez nového Fill. (d) „Use this“ v takovém generátoru se zeptá „Replace the monsters of <jméno>?“;
potvrzení nahradí skupiny, družinu, deníky a snímek téhož encounteru (id i jméno zůstávají, NPC zůstávají) a s klíčem
poznámky smaže a nechá AI napsat znovu jako běžné „Use this“; Cancel nic nemění; Back vede do encounteru. (e) „Write
with AI“ posílá uložený popis a prostředí. Zadání GB-1, 5. 12. 2026.

## D453 — Opravy z bug huntu sheet-actions (F-SA)

Mění část D401 a D182. (a) Střelná zbraň (typeCode R) bez Finesse útočí jen Obratností i jako Monk/Kensei zbraň
a v pact větvi (Dex + Cha); Martial Arts nahrazuje Sílu Obratností, nikdy opačně. (b) Kouzlo z invokace
(optional feature nebo invokace z předmětu) sesílá s čísly Warlocka, kdykoli postava Warlocka má, i v multiclassu;
volba jiné třídy (chosenBy) a třídní grant mají přednost. (c) Hod Hit Die pod 1 hlásí v toastu i historii součet
zvednutý na 1: „1 − 4 = -3 → 1 (minimum 1)“. (d) Držené zbraně mají klíč útoku `řádek#index v inventáři`, takže dvě
stejné zbraně z rozděleného stacku (D188) mají vlastní „Attack with“; volba se dál ukládá na řádek inventáře
(`attackAbility`). (e) Reverzuje D401 g: pact weapon, jejíž vlastní bonus se neuplatní (chybí attunement), dostane +1
z Improved Pact Weapon jako zbraň bez bonusu. (f) Reverzuje část D182: filtry Action, Bonus Action a Reaction ukazují
v tabulce útoků jen řádky kouzel s tímto časem seslání (`time[0].unit`); zbraně jen pod All, Attack a Action; bez
řádku se tabulka skryje. All, Attack a Other beze změny. Zadání F-SA, 6. 12. 2026.

## D454 — Opravy z bug huntu sheet-spells (F-SS)

Rozšiřuje D193, D218, D280, D331 a D425. (a) ALSO_CASTABLE_WITH_SLOT má řádek „Wizard“: Spell Mastery a Signature
Spells, které nejsou běžným pickem, mají CAST řádek s upcastem; Signature jde po volném seslání seslat ze slotu.
(b) Varování o překročení limitu na záložce Spells nepočítá pick, který stejná třída nebo její subclass zároveň
vždy připravuje (totéž pravidlo jako alsoGranted v Manage Spells, F-7b). (c) Invokace zvolená i daná předmětem dává
kouzlo jednou: grant z předmětu se zahodí, jeden USE řádek a jeden čítač (jako itemOnlyInvocations, D218).
(d) Záznam knihy bez uložených kouzel zůstává, dokud má Mastery nebo Signature (Savant kouzla, D424); přepínač
záznam založí, když chybí, a zahodí, když nezbude nic. (e) Wizard hledá „Already prepared by …“ (D331) se stejnými
vstupy jako list: pact tabulka a Genie entry. (f) Pevná kouzla druhu (Tiefling Fire Bolt, Drow Dancing Lights …) jsou
v collectKnownSpells: ve wizardu i v Manage Spells vidět, ale zamčená s „already have it from <druh>“ (D280).
(g) Trvání `permanent` s `ends` obsahujícím `trigger` (Glyph of Warding, Symbol) se ukazuje „Until dispelled or
triggered“; `range.type` special v datech není, beze změny. Zadání F-SS, 6. 12. 2026.

## D455 — Krajina Circle of the Land na sheetu (LAND-1)

Rozšiřuje D83 a D407. Circle of the Land|XPHB má v `additionalSpells` čtyři pojmenované entries (Arid / Polar /
Temperate / Tropical Land) a dosud dostával Circle Spells všech čtyř. Krajina se mění po každém Long Restu, takže je
to play state: `Character.play.circleLand` (jméno entry), schéma 74. Vybírá se selectem „Land“ na záložce Spells,
uloží se hned, bez kontroly odpočinku. Grant čte jen entry zvolené krajiny; bez krajiny žádná Circle Spells a
poznámka „Choose your land to get Circle Spells“ (D76). Změna subclass jinam nebo odebrání úrovně pod Druid 3
krajinu smaže. Divine Soul a The Genie beze změny. Nature's Ward (odolnost podle krajiny) sheet dál neukazuje.
Zadání LAND-1, 6. 12. 2026.

## D456 — Opravy z bug huntu sheet-inventory (F-SI)

Rozšiřuje D78, D188, D216, D219, D221, D280, D362 a D408. (a) Pole sp/cp se po uložení vrátí na uloženou hodnotu.
(b) Klíč custom definice řadí klíče i ve vnořených objektech. (c) Otevřený edit custom itemu se zavře, když se řádky
až po editovaný posunou nebo změní. (d) Odštěpený řádek nedědí `attuned` ani `spellUses`; granty custom itemu platí
jednou na identickou definici (spellUses prvního takového řádku); při vrácení do stacku vyhrává vyšší utracený počet.
(e) Volba uživatele: druhá kopie stejného předmětu (jméno + zdroj, nebo stejná custom definice) se attunovat nedá,
hláška jako u limitu 3; u starých uložení se flat bonusy dvou attuned kopií počítají jednou. (f) Volba uživatele:
záporné „add“ u custom itemu vlastnost snižuje, nejvýš na 1, v rozpisu „<předmět>: -2“; 0 se dál odmítá. (g) Copy item
přenáší `bonusWeapon` do `magicBonus` (1–3, jinak bonusy weaponAttack a weaponDamage). (h) Otevřený balík munice drží
`magicBonus` a neslučuje se s obyčejnou municí. (i) Uložení definice bez attunementu attunement ukončí. (j) Zbroj
sundaná obléknutím jiné se vrací do stacku. (k) Generátor otevřený z encounteru ukazuje „For encounter: <jméno>“;
v Manage Spells je poznámka u kouzla druhu „Already have it from <druh>“; zdroj kouzla druhu na záložce Spells je
přes formatSpeciesName. Volba uživatele: Copy item lektvaru nebo svitku dál kopíruje odolnosti (D216 beze změny).
Zadání F-SI, 8. 12. 2026.

## D457 — Kopie téhož předmětu se nesčítají

Rozšiřuje D456 (e). Volba uživatele: flat bonusy, přičítání k vlastnostem a bonusy familiára z několika řádků téhož
předmětu (jméno + zdroj, nebo stejná custom definice) se počítají jednou i bez attunementu — jinak předmět rozdělený
ze stacku (jeden v ruce, zbytek v batohu) dával bonus dvakrát. Navazuje na F-SI, 8. 12. 2026.

## D458 — Počítadla featur, kterým chybí značka odpočinku

Rozšiřuje D420 a D421. Ruční tabulka `UNTAGGED_SINGLE_USE` se jmenuje `UNTAGGED_USES` a má 38 řádků: Arcane Shot 2 použití
(Short Rest), Fighting Spirit 3 (Long Rest), šest run Rune Knighta 1, od Fightera 15 s podtřídou Rune Knight 2 (Master of
Runes, Short Rest), a 30 schopností s jedním použitím z XGE, TCE, RHW a XPHB. Řádek platí, jen když text držené featury
větu o obnově obsahuje. Osm z nich má v textu „as a bonus action“, a jsou proto v Actions ve skupině Bonus Action.
Bez počítadla dál zůstává Portent (ukládá hozená čísla, ne použití), featury obnovitelné i spell slotem a seslání zdarma
(DATA.md). Rozhodl Daniel 23. 12. 2026 (volba „Doplnit všechna“).

## D459 — Portent ukládá hozená čísla

Doplňuje D458. Řádek Portent (Wizard Diviner od 3. úrovně, Actions i Features) má dvě číselná pole pro k20, od
14. úrovně (Greater Portent) tři; ke každému patří políčko „použito“. Čísla hráč zapíše, nebo je hodí tlačítkem Roll,
které vyplní jen prázdná pole. Long Rest všechna čísla smaže, Short Rest je nechá. Appka je sama do hodů nedosazuje
a „jednou za tah“ nehlídá. Rozhodl Daniel 25. 12. 2026 (volba „Políčka s hozenými čísly“).

## D460 — Divine Soul: uložená spřízněnost a její jedno kouzlo

Naplňuje D83, vzor D407 a D408. Nové pole `Character.divineSoulAffinity`: 'Good' | 'Evil' | 'Law' | 'Chaos' | 'Neutrality'
(jména pěti `additionalSpells` záznamů Divine Soul|XGE). Schéma 76, migrace 75 → 76 jen přeznačí. Volba (radio s názvem
kouzla) je ve wizardu v kroku Proficiencies, při level upu na úrovni, kde podtřída přibyla, a v Edit Character. Postava
uložená bez volby nemá žádné z pěti kouzel, na záložce Spells má poznámku a volbu dostane při každém dalším level upu.
Změna podtřídy Sorcerera pryč a Remove level pod úroveň podtřídy pole maže; okno Remove level ho vypíše. Rozšíření
nabídky o kouzla Clerica se nemění. Rozhodl Daniel 25. 12. 2026 (volba „Vybrat jednu“).

## D461 — Opravy wizardu podle REPORT-BUGS-wizard.md

Rozhodl Daniel 25. 12. 2026 (volba „Opravit všech 22“, čtyři otázky reportu podle doporučení agenta).
(a) Snížení úrovně nové postavy odebere i Expertise, kouzla podtřídy z vyšší úrovně, nezapsaná kouzla a zápisy v knize
nad nejvyšší slot a runy nad úroveň; rozšiřuje D251 a D256. Edit dál nemaže a jen označuje (D106).
(b) Nepovolená forma Wild Shape (úroveň nebo podtřída) zůstává v seznamu jako „no longer allowed“ a drží Next; D341 platí.
(c) Options podtřídy s podmínkou úrovně (Hill Rune, Storm Rune: Fighter 7) jsou do té doby nedostupné s důvodem.
(d) Stampy v Editu: nová class option dědí úroveň té, kterou nahradila, po kopiích (rozšiřuje D334, D382). Po změně třídy,
nebo když podtřída přinese nový druh options, dostanou volby úrovně, na kterých je nová třída dává, v pořadí výběru;
co spadá do `createdAtLevel`, je bez úrovně (D97), a `createdAtLevel` se nemění (D104). Neúspěšné načtení = bez úrovně.
(e) Remove level, které odebere celou třídu nebo podtřídu, vezme všechny jejich options bez ohledu na úroveň.
(f) Review multiclassu ukazuje kouzla všech tříd. Edit multiclassu se na druh Genie, spřízněnost Divine Soul a save
Elegant Courtier ptá, ať je aktivní kterákoli třída.
(g) Hody a rozdělané vlastnosti přežijí přepnutí metody i odchod z kroku; neukládají se.

## D462 — Opravy level upu podle REPORT-BUGS-levelup.md

Rozhodl Daniel 25. 12. 2026 (volba „Opravit všech 11“). Čísla v závorce jsou z reportu.
(a) Zamčená karta featu z dřívější úrovně nedrží Next; když feat něco dluží (Ritual Caster po růstu proficiency bonusu),
karta pošle do Edit Character (2). Rozšiřuje D110 a D254.
(b) Expertise, kterou krok žádá vyměnit (D284), smí level up vyměnit i při uložení; náhrada dědí úroveň původní volby (7).
(c) Kouzla po podtřídě, která jako jediná dávala kouzlení (Eldritch Knight, Arcane Trickster), po Remove level zůstávají
(D104), sheet o nich napíše. Volba podtřídy bez kouzlení je smaže, tatáž podtřída je vrátí (12). Upřesňuje D338 a D342.
(d) Fighting Style, který postava má z jiné třídy nebo z featu, je nedostupný s důvodem (13). Dovednosti z featů se
v multiclass a podtřídních volbách nenabízejí (14).
(e) Level up druhé třídy se neptá na startovní dovednosti; starému uložení bez nich je doplní Edit (18). Naplňuje D321.
(f) Remove level bere invokace s podmínkou „Warlock cantrip“ podle jejich úrovně (8) a končí koncentraci i na kouzle
z featu, stylu nebo podtřídy (16). Rozšiřuje D347 a D352.
(g) Artificer 3 se na náhradní nástroj ptá i po zvolení podtřídy (15). Přechod adresou na jinou postavu otevře nový průvodce
(9). Poškozená adresa otevře seznam (17).

## D463 — Tři chybějící volby: Mystic Arcanum, druhý styl Championa, Blessed Strikes

Rozhodl Daniel 25. 12. 2026 (volba „Dodělat všechny tři“).
(a) Blessed Strikes (Cleric 7) je volba jedné ze dvou možností jako Elemental Fury. Data u ní nemají `count`, proto ruční
tabulka `UNMARKED_CHOICES`. Doplňuje D21 a D87: sheet už neukazuje obě možnosti jako získané.
(b) Mystic Arcanum (Warlock 11 / 13 / 15 / 17): jedno warlockovské kouzlo 6. / 7. / 8. / 9. úrovně, volí se v kroku Class,
nepočítá se do připravených. Na sheetu má jedno použití na Long Rest a nejde seslat za slot. Každý level up Warlocka smí
vyměnit jedno arcanum za jiné téže úrovně. Uloženo v `classFeatureChoices` s `optionSource`, schema 77, migrace jen tag.
(c) Champion 7 volí druhý Fighting Style (kategorie FS), jiný, než už má. Uložen mezi volbami podtřídy pod kódem `FS:C`;
při dalších levelech se nemění, výměna D345 platí jen pro styl z Fighter 1.
(d) Starší postava, která volbu ještě nemá, vidí ve Features „Not chosen yet“ (a, b); doplní ji další level up nebo Edit Character.
(e) Podmínka „Fighting Style feature“ je u stylů z podtřídy splněná; od D461 blokovala i College of Swords.

## D464 — Změna CR za boje, hráči po nahrazení souboje, poškození monster CR 0 (BUGS-dm2)

Body (a) a (b) rozhodl Daniel 26. 12. 2026 na kartách, bod (c) zvolil Claude bez něj a Daniel ho může vrátit.
(a) Když DM změní CR skupiny během běžícího boje, každý člen si nechá utržené zranění: zdravý má plné nové maximum,
zraněnému chybí stejně HP jako předtím. Kdo má 0 HP, zůstane na 0; kdo utržil aspoň nové maximum, klesne na 0.
Doplňuje D434 a D445.
(b) „Replace“ z generátoru odebere z Players postavy, jejichž deník v novém návrhu není; ručně napsaná jména zůstanou.
Upřesňuje D452 d.
(c) Monstru CR 0 se poškození škáluje poměrem poškození cílového CR k tomu, co samo vypisuje, ne ke středu řádku CR 0
(0,5), a nikdy neklesne při zvětšení. Škáluje se i pevné číslo bez kostek („1 Piercing damage“). Mění D445 krok 4 jen pro CR 0.

## D465 — Divine Soul: výměna kouzla ze spřízněnosti za klerické

Doplňuje D460. Rozhodl Daniel 26. 12. 2026 (volba „Doplnit výměnu“). XGE: kouzlo ze spřízněnosti jde při získání úrovně
Sorcerera vyměnit, náhrada musí být z klerického seznamu. Appka nabízí select „Affinity spell“ v Manage Spells a v kroku
Spells průvodce od Sorcerera 4 (kouzlo přijde na 3). Nabízí klerická kouzla od 1. úrovně, na která má Sorcerer sloty, a
původní kouzlo pro návrat. Kdy a kolikrát se mění, se nehlídá, stejně jako u ostatních připravených kouzel (D208).
Náhrada se nepočítá do limitu. Uložena je v `Character.divineSoulSpell` s úrovní Sorcerera, na které vznikla; Remove level
té úrovně ji vypíše, smaže a vrátí původní kouzlo. Změna spřízněnosti nebo podtřídy ji maže. Schéma 78, migrace jen tag.

## D466 — NPC z jedné věty

Rozhodl Daniel 26. 12. 2026 (volby „NPC z jedné věty“, „AI ji zvolí a řekne to“, „Anglicky“). Navazuje na D437, D448, D450.
(a) DM → NPCs má pole „Describe the NPC“. Z věty v jakémkoli jazyce vznikne hotové NPC s celým sheetem, vždy s jednou třídou.
(b) AI jen vybírá: povolání, podtřídu, druh, zázemí, pořadí vlastností a pak ze seznamů, které jí pošle appka, dovednosti,
featy, kouzla, volby třídy a výbavu. Sheet skládají vlastní kroky wizardu, takže každá volba je platná a čísla počítá
appka. Co pravidla nedovolí, nahradí appka platnou volbou a vypíše to.
(c) Když věta úroveň neřekne, AI ji zvolí a obrazovka píše „guessed“. Úroveň družiny není úroveň NPC.
(d) Texty jsou anglicky: vzhled do Appearance; osobnost, taktika a „Remember“ do Notes na sheetu, ručně upravitelné. Čísla
v nich být nemají. Totéž platí pro ostatní AI texty (rozhoduje otevřenou otázku z QUESTIONS).
(e) „Change it“ změní jen to, o co DM požádá: zbytek voleb, jméno, portrét, Backstory, peníze, ručně přidané předměty a featy
zůstanou. HP a použití se vrátí na plno. „Undo change“ vrátí NPC před poslední změnou. Funguje i z menu karty („Change
with AI“) pro hotové NPC s jednou třídou.
(f) Jedno NPC nebo změna = dvě volání AI, třetí jen když texty jmenují něco, co NPC dostat nemohlo.
(g) Zvolil Claude: vlastnosti ze Standard Array, HP průměrem, bez zlata navíc z tabulky pro vyšší úrovně.

## D467 — Magické předměty NPC z věty

Rozhodl Daniel 26. 12. 2026 (volba „Vždy pár podle úrovně“). Počty jsou z tabulky „Starting Equipment at Higher Levels“
(PHB 2024): úroveň 5–10 jeden Common a jeden Uncommon; 11–16 dva Common, tři Uncommon, jeden Rare; 17–20 dva Common, čtyři
Uncommon, tři Rare, jeden Very Rare. Úrovně 1–4 mají jeden Common, i když kniha na 1. úrovni nedává nic. Attunement
nejvýš tři. AI smí vybrat i „+1 Weapon“, „+1 Armor“ nebo „+1 Shield“ (a vyšší podle vzácnosti); bonus jde na věc, kterou NPC drží.

## D468 — AI přidá monstru vyvolání tvorů z bestiáře

Rozhodl Daniel 26. 12. 2026 (volby „Jen vyvolání tvorů“, „Appka je rovnou přidá do boje“, „Sama, když to k monstru sedí“).
Navazuje na D451. Jiné tematické akce (poškození, kletby) AI nepřidává.
(a) Spolu s DM poznámkami smí AI dát nejvýš jednomu monstru v souboji akci, která 1/Day vyvolá tvory z bestiáře. Jen
monstru, které je ve své skupině samo. Akce má štítek „AI“ a v přípravě jde odebrat. Nové psaní poznámek ji určí znovu.
(b) AI dodá jméno, jednu větu popisu, tvora a počet. Pravidlový text píše appka podle vzoru vyvolávacích akcí z knih 2024
(do 60 stop, spojenci, tah hned po vyvolávači, 10 minut nebo do smrti či propuštění).
(c) V boji tlačítko SUMMON na kartě přidá tvory do pořadí hned za vyvolávače, s vlastními HP a kartou, a odškrtne použití.
„Dismiss“ je pošle pryč. Smrt vyvolávače je sama neodstraní, řádek jen ukáže „(down)“. S koncem boje zmizí a do přípravy
se nikdy nezapíšou (`combat.summoned`, schéma soubojů 9).
(d) Zvolil Claude: vyvolaný tvor má nejvýš polovinu CR vyvolávače, všichni dohromady nejvýš čtvrtinu jeho XP a nejvýš 6 kusů.
Vyšší počet appka sníží, příliš silného nebo neznámého tvora zahodí a napíše to. Do obtížnosti a odhadu boje se možní
vyvolaní tvorové počítají už v přípravě.

## D469 — Pád na 0 HP ukončí koncentraci a pozná okamžitou smrt

Rozhodl Daniel 26. 12. 2026 (volba „Obojí automaticky“). Navazuje na D110, D111, D169.
(a) Každý zápis životů, po kterém má postava 0 HP, ukončí koncentraci (bezvědomí = Incapacitated). Platí i pro NPC.
(b) Když poškození zbylé po dočasných a současných životech dosáhne maxima HP, postava je rovnou mrtvá. Platí i pro
poškození na 0 HP. Uloží se jako tři neúspěšné záchrany; léčení nebo ručně zapsané HP smrt zruší. Bez známého maxima se
smrt nevyhodnotí (D43).

## D470 — Pomoc s neúspěšným savem v boji, sloty NPC v řádku

Zvolil Claude 26. 12. 2026 bez Daniela (chtěl, aby se pokračovalo i bez něj), může je vrátit. Doplňuje D434, D435 a D438.
(a) Monstru, které save nedalo a má ještě Legendary Resistance, ukáže řádek tlačítko „Legendary Resistance (N left)“. Klik
změní save na úspěch a odškrtne jedno použití. Appka ji nikdy nepoužije sama.
(b) Magic Resistance platí jen proti kouzlům a magii, což appka z hodu nepozná. Proto výhodu nedává sama: po neúspěchu
nabídne „Magic Resistance: roll 2nd d20“ a počítá se vyšší hod, stejně jako u výhody. Nabídka není, když byl zapnutý
ADV nebo když save selhává sám kvůli stavu (Paralyzed, Petrified, Stunned, Unconscious u STR a DEX).
(c) Ostatní traity s výhodou na save (aury spojenců, podmínky jako Bloodied) zůstávají na ručním ADV.
(d) Řádek NPC ukazuje utracené sloty („Slots used: 1st 3/4 · Pact 3rd 1/2“), jen ke čtení; utrácejí se na jeho sheetu.
Ostatní schopnosti NPC v řádku nejsou, jejich počty umí jen sheet.

## D471 — Hráčská postava z jedné věty

Body (c) a (d) rozhodl Daniel 26. 12. 2026 (volby „Podle tabulky v knize“, „Ano, krátký“), bod (b) mění D483, ostatní
zvolil Claude podle bodu 9 v AI-GEN-PLAN. Navazuje na D466 a D467, platí z nich vše, co tu není jinak.
(a) Úvodní obrazovka má tlačítko „Create with AI“ s polem „Describe your character“. Vznikne hotová hráčská postava s jednou
třídou, ne NPC.
(b) Když věta úroveň neřekne, postava má úroveň 1 a obrazovka to napíše. AI úroveň hráčské postavy neodhaduje, určuje ji družina.
(c) Výbava přesně podle tabulky „Starting Equipment at Higher Levels“ (PHB 2024): úroveň 1 nic navíc, 2–4 jeden Common, dál
počty z D467 a zlato (5–10: 500 + 1d10 × 25, 11–16: 5 000 + 1d10 × 250, 17–20: 20 000 + 1d10 × 250 GP). Místo hodu 1d10 se bere průměr 5,5.
(d) AI napíše vzhled, krátkou Backstory a do Notes osobnost, „How to play“ a „Remember“.
(e) „Change it“ je jen v panelu u právě vytvořené postavy, ne v menu karty: změna skládá postavu znovu a vrací životy a
použití na plno, což by rozehrané postavě uškodilo. Změna úrovně připočte nebo odečte zlato z tabulky, utracené zůstane utracené.
(f) Podtřída vybraná pod úrovní 3 se zapamatuje, dokud se stránka nenačte znovu, a použije se při změně na vyšší úroveň.

## D472 — Online uložení ve Firebase

Rozhodl Daniel 25. 12. 2026: (a) Firebase, bezplatný tarif Spark, ne Google Drive (přihlášení brzy vyprší) ani Supabase
(po týdnu bez hraní se uspí). (b) Když se stejná postava změní na dvou zařízeních, zůstanou obě verze: novější platí, starší se
uloží vedle jako „<jméno> (older copy)“.

Navrhl Claude, Daniel může změnit. Mění D1 (postavy jen v jednom prohlížeči), localStorage ale zůstává jediným zdrojem dat appky:
(c) Přihlášení je dobrovolné, bez něj appka funguje jako dřív. Odhlášení nechá data v prohlížeči.
(d) Ukládají se postavy, NPC, souboje, vlastní monstra a nastavení. Klíč k AI prohlížeč nikdy neopustí (D448).
(e) První přihlášení přidá do účtu vše z prohlížeče a nic nesmaže. Data jiného účtu se přidají až po potvrzení.
(f) Úprava vyhrává nad smazáním. Nastavení kopie nemá, platí novější; při prvním přihlášení platí to z účtu.
(g) Prázdný prohlížeč nikdy neznamená „smaž vše“: chybějící klíč v localStorage se obnoví z účtu.
(h) Otevřený souboj, průvodce a level up drží vlastní kopii, takže změna odjinud počká, až se zavřou.
(i) „Novější“ se měří hodinami zařízení ve chvíli, kdy si appka změny všimla.
(j) Dokud je `firebaseConfig` null, není v appce nic vidět a knihovna Firebase se nestahuje.

## D473 — Volba typu poškození u odolností

Zvolil Claude 26. 12. 2026 bez Daniela, může ji vrátit. Vzor D455, navazuje na D70 a D76.
(a) Elemental Affinity (Draconic 6), Fiendish Resilience (Fiend 10), Aura of Elemental Shielding (Noble Genies 7), Dread
Allegiance (Scion of the Three 3) a Elemental Epitome (Elements 17) mají výběr v draweru Defenses. Uloží se hned do
`play.damageTypeChoices`, schéma 79. Appka jen napíše, kdy pravidla změnu dovolují, a nehlídá to (jako krajina).
(b) Bez volby karta Defenses píše „Choose a type: …“ a odolnost se nepočítá. Staré postavy začínají bez volby.
(c) Aura a Elemental Epitome platí jen za podmínky, takže jsou jen v draweru, ne na kartě (D76).
(d) Bonus Elemental Affinity (+CHA k jednomu hodu na poškození) je poznámka u kouzel zvoleného typu, do kostek se
nepřičítá: platí pro jeden hod, ne pro každý paprsek nebo další tah.
(e) Bůh u Dread Allegiance dává i svůj cantrip (Bane Minor Illusion, Bhaal Blade Ward, Myrkul Chill Touch).
(f) NPC a postava z jedné věty si typ, boha i krajinu Circle of the Land vyberou při vytvoření.

## D474 — Dva typy pro Boon of Energy Resistance

Zvolil Claude 26. 12. 2026 bez Daniela, může ji vrátit. Navazuje na D473, platí z ní (a) až (b).
(a) V draweru Defenses jsou dva výběry, stejný typ dvakrát vybrat nejde. Ukládá se `play.energyResistances`, schéma 80.
(b) S jedním zvoleným typem platí ten jeden a karta dál píše „Choose a type“.
(c) Když postava feat ztratí, volba se nemaže, jen se neukazuje. Vrátí se s featem.
(d) NPC a postava z jedné věty si vyberou dva typy, které už nemají z volby podle D473.

## D475 — Úroveň NPC podle party a obtížnosti, CR podle úrovně

Rozhodl Daniel 26. 12. 2026: úroveň NPC má appka volit podle obtížnosti a zapsaných úrovní hráčů, s ekvivalentem CR.
Uzavírá SCL-4. Mění D439 a D466 c. Podrobnosti zvolil Claude.
(a) Panel „Describe the NPC“ má obtížnost (Low / Moderate / High / No fight), počet hráčů, jejich úroveň a počet stejně
silných nepřátel. Party se předvyplní z naposledy uloženého souboje, který ji má. Napsaná úroveň NPC platí vždy; party
napsaná ve větě vyhrává nad formulářem. Bez party nebo s „No fight“ volí úroveň dál AI.
(b) Výpočet: rozpočet XP party (D434) děleno počtem nepřátel → nejvyšší CR, které se vejde → nejnižší úroveň s tím CR.
Když nestačí ani 20, nebo je moc i 1, obrazovka to řekne.
(c) CR podle úrovně (1–20): 1/4, 1/2, 1, 2, 3, 4, 4, 5, 6, 7, 7, 8, 9, 9, 10, 11, 11, 12, 13, 13. Oficiální převod není,
tabulka vychází z NPC ve starších knihách (DATA.md).
(d) Odhad CR z D439 nepočítá kouzla 1+, takže kouzelníky podhodnocoval. NPC má teď vyšší z obou čísel: podle sheetu a podle
úrovně. Už uložené souboje si nechávají své CR.
(e) Karta NPC v přípravě souboje píše, jaká úroveň NPC udělá z celého souboje Low, Moderate a High; ostatní nepřátelé
se odečtou. Úroveň sama nemění.

## D476 — Odhad souboje počítá silnější kouzla NPC

Zvolil Claude 26. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D441, odhad CR (D439, D475) nemění.
(a) Nepřátelské NPC utratí v souboji své sloty: každé kolo sešle nejsilnější kouzlo, které mu zbývá, a když je slabší než
jeho útok nebo cantrip, použije ten. Slot nese nejsilnější připravené kouzlo na jednu akci, i seslané na vyšší úrovni.
(b) Plošné kouzlo zasáhne dva cíle (metoda DMG 2014), proti jednomu hráči jeden. Poloviční poškození po úspěšném savu
se nepočítá, je jen v textu.
(c) Když má kouzlo víc hodů na poškození, počítá se jen největší: ostatní bývají jiná možnost nebo pozdější kolo. Kouzla bez
hodu na útok a savu (Magic Missile), bonusové akce a reakce se nepočítají. Odhad proto zůstává spíš mírnější.
(d) Hráčským postavám se sheetem se sloty nepočítají, šetří si je i na další souboje.

## D477 — Stálé efekty, které jsou jen v textu pravidel

Zvolil Claude 26. 12. 2026 bez Daniela, může ji vrátit.
(a) Sheet nově počítá 22 schopností, jejichž číslo je jen v textu (seznam v DATA.md, „Standing effects, second scan“).
(b) Výhoda na hod se nepočítá, píše se jako řádek v rozpisu iniciativy nebo dovednosti. Rozsah kritického zásahu Championa
a delší dosah Bugbeara jsou v poznámkách útoku.
(c) Proficiency Bonus se k iniciativě přičte jednou (Alert a Harengon se nesčítají); Aura of the Sentinel je samostatný bonus
a sčítá se.
(d) Unarmed Strike ukazuje nejlepší z možností (Martial Arts, Unarmed Fighting, Tavern Brawler, Dragon Hide, Bardic Damage),
ostatní jsou v rozpisu. Bardic Damage neplatí ve zbroji a se štítem.
(e) Pohyb „rovný tvé rychlosti“ se řídí výslednou rychlostí chůze. Roving zůstává, jak ho Daniel nechal (KNOWN-ACCEPTED).
(f) Kouzla z Potent Dragonmark se sesílají vlastností zvolenou u značky; jeho slot navíc je počítadlo na řádku featu, ne
v tabulce slotů.

## D478 — Chyby ze zkoušky appky na hotových postavách

Zvolil Claude 26. 12. 2026 bez Daniela, může ji vrátit.
(a) Bracers of Defense nepřičtou +2 k AC, když má postava na sobě zbroj nebo v ruce štít; rozpis AC důvod napíše. NPC
v brnění je z výchozích předmětů nedostane.
(b) Kouzlo, které jedním zásahem dává dvakrát stejné kostky (Meteor Swarm 20d6 a 20d6, Flame Strike, Destructive Wave,
Jallarzi's Storm of Radiance), má dva hody. D207 dál platí pro kostky, které text jen zopakuje.
(c) Dosah Spare the Dying roste s úrovní postavy: 15, 30, 60 a 120 stop.
(d) Abyssal Tiefling má Darkvision 60 stop: 120 v datech je chyba, jejich vlastní text i kniha říkají 60. Oprava je při extrakci.
(e) Formy Moon Druida ukazují AC z Circle Forms (13 + WIS), když je vyšší než AC zvířete, a řádek to napíše.
(f) Varování při Remove level píše název skupiny voleb („Eldritch Invocations“), ne kód z dat.

## D479 — Poznámky podtříd u kouzel a Battle Smith s magickou zbraní

Zvolil Claude 26. 12. 2026 bez Daniela, může ji vrátit. Navazuje na D473 a D478.
(a) U kouzla, kterého se týkají, stojí v poznámkách Disciple of Life (+2 + úroveň slotu, jen při seslání ze slotu), Supreme
Healing, Empowered Evocation, Alchemical Savant, Arcane Firearm a Guided Precision. Do kostek se nepřičítají, hod vybírá
hráč. Která kouzla léčí hned při seslání, drží ruční seznam v `spellRiders.ts`.
(b) Wizard vytvořený přes AI dostane od úrovně 18 Spell Mastery a od 20 Signature Spells. Ty jsou připravené vždy, takže
neberou místo mezi připravenými.
(c) Odhad souboje počítá dva stejné hody jednoho zásahu (Meteor Swarm) dohromady. Doplňuje D476 c.
(d) Battle Smith od úrovně 3 útočí magickou zbraní přes Intelligence, když je vyšší. Výběr vlastnosti u ní pak není. Magická
je zbraň, kterou tak vedou data, nebo ta, které hráč dal bonus.
(e) Savant (Abjurer, Diviner, Evoker, Illusionist) nenabízí cantripy, i když je data dovolují: kouzlo se zapisuje do
spellbooku a tam cantripy nepatří.

## D480 — Roving ukazuje šplhání a plavání

Mění D477 e. Ranger od úrovně 6 má na sheetu Climb a Swim Speed rovné výsledné rychlosti chůze, i v těžké zbroji (ta ruší
jen +10 stop). Rozhodl Daniel 26. 12. 2026.

## D481 — Knihovna portrétů a obrázky monster

Rozhodl Daniel 26. 12. 2026: knihovna 260 portrétů ze hry The Battle for Wesnoth a obrázky u monster jen tam, kde sedí.
Podrobnosti zvolil Claude. Doplňuje D264–D267.
(a) Obrázky jsou v `public/portraits/`, licence GPL v2+ nebo CC BY-SA 4.0. Každý má v `CREDITS.txt` autora a licenci a okno
knihovny na něj odkazuje. Obrázek bez známého autora se nepřidává.
(b) Vybraný obrázek jde do okna ořezu a uloží se stejně jako nahraný portrét.
(c) NPC i postava z jedné věty dostanou obrázek podle AI, jen z obrázků své rasy. Rasa, kterou knihovna nemá (Tiefling,
Halfling, Gnome, Drow…), zůstane s písmenem. Změna přes AI portrét nemění.
(d) Obrázek monstra je v kartě a v souboji, ne v seznamu bestiáře. Přejmenované monstrum ho nemá, může vypadat jinak.
NPC v souboji ukazuje svůj portrét.

## D482 — Magické předměty podle svého textu

Zvolil Claude 26. 12. 2026 bez Daniela, může ji vrátit. Brána se nemění (D216): předmět s naladěním platí jen naladěný.
(a) Bonus, který podle textu platí jen někdy, se nepřičítá a rozpis řekne kdy: Arrow-Catching Shield, Quarterstaff of the Acrobat,
Rod of Alertness, Teeth of Dahlver-Nar.
(b) Nově se počítají stálé účinky, které data neměla jako číslo: základ AC (Robe of the Archmagi, Barrier Tattoo), rychlosti, smysly,
odolnosti a imunity, jazyky a nástroje, Wraps of Unarmed Power a Eldritch Claw Tattoo u Unarmed Strike, Gloves of Thievery.
Účinek, který se musí zapnout (Winged Boots, Boots of Speed), se dál nepočítá (D76).
(c) Výhoda na hod se jen píše: u iniciativy a dovednosti v rozpisu, u záchran pod Saving Throws.
(d) Bonus ke všem ability checks platí i pro iniciativu, je to Dexterity check. Platí i pro custom předmět.
(e) Rychlost ze dvou řádků téhož předmětu se počítá jednou, jako ostatní bonusy (D457).
(f) Staff, Wooden Staff a Wand of Orcus jdou držet a útočit s nimi.

## D483 — Úroveň hráčské postavy z věty

Mění D471 b. Rozhodl Daniel 26. 12. 2026 slovy: když úroveň neřekne, má mu appka napsat, že chybí a musí ji zadat, nebo může
popsat, co od postavy čeká a jak má být silná, a AI podle toho postavu navrhne.
(a) Věta s úrovní: platí ta úroveň.
(b) Věta bez úrovně, která popisuje sílu, zkušenost, co má postava zvládnout, nebo jak silná je družina: AI úroveň navrhne a
panel ji ukáže i s důvodem.
(c) Věta bez obojího („ohnivý mág“): nic nevznikne, panel napíše, co doplnit, a popis zůstane v poli. Stojí to jedno volání AI.
(d) Totéž čte „Change it“: „ať je silnější“ smí úroveň změnit, změna bez zmínky o síle ji nechá.
(e) NPC zůstává podle D466 c a D475.

## D484 — Death save počítá bonusy ke všem savům

Mění D117. Daniel 26. 12. 2026: ať rozhodnou pravidla. PHB 2024: „Unlike other saving throws, this one isn't tied to an ability
score.“ Je to tedy saving throw bez modifikátoru vlastnosti a přičte se jen bonus ke všem savům z předmětů (Cloak of Protection,
Ring of Protection, Stone of Good Luck, custom předmět). Nepočítá se předmět držený v ruce, postava v bezvědomí ho upustí, ani
vlastní Aura of Protection, ta je při Incapacitated neaktivní. Přirozená 1 a 20 se čtou z kostky. Bless a auru jiného Paladina
appka nesleduje, hráč je dopočítá a použije tlačítka Success a Failure.

## D485 — Stavy s počtem kol jen připomínají, boss na dvě sezení zůstává

Rozhodl Daniel 26. 12. 2026.
(a) Stav v souboji může dostat počet kol. Odečítá se na konci tahu tvora, který stav má. Na nule stav nezmizí, jen se
zvýrazní („time's up“) a DM ho odebere sám. Bez čísla funguje všechno jako dřív.
(b) Nové číslo u stavu, který tvor už má, odpočet přepíše. Stavy přidané na sheetu NPC počet nemají. Zvolil Claude.
(c) Generátor na větu typu „boss na dvě sezení“ dál vytvoří jeden souboj.

## D486 — Model zbroje u Armorera a dva hody jednoho zásahu v odhadu souboje

Zvolil Claude 26. 12. 2026 bez Daniela, může ji vrátit. Navazuje na D83 a D455.
(a) Model zbroje (Dreadnaught, Guardian, Infiltrator) je play state: `Character.play.armorModel`, schéma 81. Vybírá se selectem
„Armor model“ na záložce Actions, uloží se hned, bez kontroly odpočinku. Starší postavy model nemají a sheet vyzve k výběru.
(b) S modelem a oblečenou zbrojí má Actions řádek zbraně modelu (Force Demolisher, Thunder Pulse, Lightning Launcher):
Intelligence, když je vyšší než obvyklá vlastnost, +1 od úrovně 9, větší kostka od úrovně 15.
(c) Oblečená zbroj se po výběru modelu bere jako Arcane Armor: požadavek na Strength nezpomaluje. Infiltrator přidá 5 stop
rychlosti a ruší nevýhodu na Stealth. Změna subclass nebo odebrání úrovně pod 3 model smaže.
(d) Odhad souboje sčítá všechny hody jednoho zásahu u kouzel z ručního seznamu v `npcCr.ts` (Ice Storm, Flame Strike,
Destructive Wave, Jallarzi's Storm of Radiance, Meteor Swarm). U ostatních dál platí nejsilnější řádek. Mění D479 c.

## D487 — Připomenutí hodu na Concentration

Rozhodl Daniel 26. 12. 2026: po zapsání zranění přes Damage se u soustředící se postavy ukáže Constitution save a jeho DC (10,
nebo polovina zranění dolů, nejvýš 30). Počítá se i zranění, které pohltí Temporary Hit Points. Hod a zrušení kouzla
zůstávají na hráči, připomínka na ně má tlačítka. Neukládá se a další zranění ji přepíše. Ruční přepis HP ji nevyvolá.

## D488 — Kouzla podle svého textu: vyšší slot, dosah, hod na útok

Zvolil Claude 26. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D206, D207 a D479.
(a) Řádek kouzla z vyššího slotu ukazuje trvání a Concentration pro ten slot (Bestow Curse od 5, Major Image od 4 bez
Concentration; Hex, Hunter's Mark, Dominate a další trvají déle). Cast bez Concentration nechá běžet tu dosavadní.
(b) Shadow Blade a Elemental Weapon mají kostky podle slotu, Vortex Warp dosah. U Magic Missile, Scorching Ray a Spellfire Flare
stojí počet střel; kostky zůstávají za jednu.
(c) Booming Blade a Green-Flame Blade se házejí útokem zbraně. Místo bonusu kouzla je u nich poznámka „uses your weapon's attack
roll“.
(d) Dosah počítá Spell Sniper, Telekinetic, Improved Illusions, Improved Elemental Fury, Guidance od College of Spirits a Eldritch
Spear (jen u Eldritch Blast, jako D372). Poznámka píše, odkud je.
(e) Nové poznámky k hodu: Radiant Soul a Enhanced Bond. Hunter's Mark má s Foe Slayer (Ranger 20) d10.
(f) Conjure Fey má hod na útok, Banishing Smite save na Charisma, Earthquake a Symbol jen savy ze svého textu. Oprava při extrakci.
(g) Alter Self seslané zdarma přes Second Skin nepotřebuje Concentration.

## D489 — Monstra podle svého textu

Zvolil Claude 26. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D434, D435, D444 a D445.
(a) Mezi sledovaná použití patří i kouzla s Recharge (12 monster, třeba Charm upíra) a schopnosti „Recharge after a Short or
Long Rest“ (Cloaker, Witherbloom Professor of Growth). Mění D435, kde se Recharge u kouzlení nesledoval.
(b) Evasion (jen Dexterity save) a Avoidance (každý save) se do zranění počítají samy: úspěch nic, neúspěch polovina. Platí jen
s volbou „On success: half“, ne při Incapacitated a stavech, které ho obsahují. Řádek to píše u výsledku savu.
(c) Stav, proti kterému je monstrum imunní, jde přidat, ale štítek píše „immune“. Imunita s podmínkou se nehlásí.
(d) Monstrum s výhodou na iniciativu (First-Year Student) hází dvěma kostkami.
(e) Změna CR škáluje pevná čísla zranění u všech monster, ne jen u CR 0 (mění D464 c), a nemění čísla, která jsou stejná pro každé
CR: DC 5 u Undead Fortitude, zranění za konec tahu v předmětu a Water Susceptibility.
(f) Karta monstra píše Gear a „Typically“ u přesvědčení.

## D490 — Počítadla použití podle modelu zbroje

Zvolil Claude 26. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D486, mění výjimku v D412. Počítadlo má jen feature zvoleného
modelu: Dreadnaught (Giant Stature) od úrovně 3, Perfected Armor od úrovně 15 u Guardian (přitažení) a Infiltrator (let), každé
modifikátor Intelligence, nejméně 1, zpět po Long Restu. Bez modelu není žádné. Utracená použití zůstanou při změně modelu
uložená. Klíče „Perfected Armor (Guardian)“ a „Perfected Armor (Infiltrator)“, schéma beze změny.

## D491 — Připomínka Undead Fortitude a Regeneration v souboji

Zvolil Claude 26. 12. 2026 bez Daniela, může ji vrátit. Stejný princip jako D487: appka připomene a spočítá, hod i zápis
potvrzuje DM.
(a) Když zranění srazí monstrum s Undead Fortitude nebo Fungal Fortitude na 0 HP, jeho řádek ukáže CON save s DC 5 + zranění (po
případném snížení savem) a výjimku Radiant / Critical Hit. Tlačítka: hod, „Set to 1 HP“, zavřít. Hod sám HP nemění.
(b) Na začátku tahu zraněného monstra s Regeneration se ukáže pruh s počtem HP a výjimkou z textu, tlačítko „Heal N“ a zavřít.
(c) Troll, Troll Limb, Revenant a Relentless Juggernaut regenerují i z 0 HP a umírají, až když v tahu neregenerují. Jejich tah
se proto na 0 HP nepřeskočí, dokud DM neklikne „Dies“. Mění D434 jen pro ně. Uloženo v `combat.uses`, schéma se nemění.
(d) Typ zranění appka nezná, výjimky posoudí DM. Připomínky se po obnovení stránky neukážou znovu, jako u Recharge.

## D492 — Death save podle schopností postavy a kola stavu u tvora na 0 HP

Zvolil Claude 26. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D484 (ať rozhodnou pravidla) a D485.
(a) Monk od úrovně 14 přičte k death savu Proficiency Bonus: Disciplined Survivor dává zdatnost ve všech saving throws.
(b) Champion od úrovně 18 (Survivor) se na 18 až 20 vrátí na 1 HP, jako při hozené 20.
(c) Když má postava výhodu na death save vždy (Durable, Champion 18, Reborn), appka hodí dvě kostky a platí vyšší. Touch of Death
dává stejně nevýhodu a obojí se vyruší. Mění D117. Výhoda jen za podmínky (Phantom 9 s trinketem) se nepočítá.
(d) Tvorovi na 0 HP, kterého Next turn přeskočí, kola stavu ubývají také. Počet kol se zahodí, když stav zmizel ze sheetu NPC.

## D493 — Appka otevřená ve dvou záložkách a odmítnuté uložení

Zvolil Claude 26. 12. 2026 bez Daniela, může ji vrátit. Opravy z lovu chyb v ukládání.
(a) Obrazovky, které jen ukazují uložená data (sheet, seznamy, boj, knihovna monster), je po zápisu z jiné záložky načtou znovu.
Dřív další klik zapsal starou hodnotu a změnu z druhé záložky vrátil (HP, inventář, poznámky, kolo boje).
(b) Edit, level up a příprava souboje si drží svůj koncept. Když se mezitím totéž změnilo jinde, první Save to jen oznámí, druhý
změnu nahradí. HP, inventář, peníze, poznámky a stav hry wizard neupravuje, bere je vždy aktuální.
(c) Když se zranění, léčení nebo stav nepodaří zapsat na sheet NPC, boj zůstane beze změny. Dřív uložený boj hlášku o chybě smazal.
(d) Souboje uložené novější verzí appky nejdou smazat tlačítkem „Clear encounter data“, stačí obnovit stránku (jako postavy, D354).
(e) Na mobilu je hláška o neuloženém kroku u sheetu připnutá nad spodní lištou, předtím zůstala nahoře mimo obraz.

## D494 — Zbroje, štíty a zbraně podle svých pravidel

Zvolil Claude 26. 12. 2026 bez Daniela, může ji vrátit. Opravy z lovu chyb u nemagického vybavení.
(a) Martial Arts (kostka i Dexterity) neplatí ve zbroji, se štítem, ani když postava drží zbraň, která není Monk weapon. Řádek
útoku napíše proč. Doplňuje D77. Nedokončená custom zbroj se počítá jako nasazená (D449), i pro Unarmored Movement.
(b) Štít bez Armor Training nedá žádné AC, ani svůj magický bonus. Zbroj bez Armor Training AC dá, karta AC píše „no training“ a
rozpis postih: Disadvantage na D20 Testy se Strength nebo Dexterity a žádné sesílání. Kouzla appka neblokuje. Platí i pro NPC.
(c) Heavy zbraň při Strength (na blízko) nebo Dexterity (střelná) pod 13 má v poznámkách Disadvantage. Hod sám se nemění.
(d) Great Weapon Fighting a Great Weapon Master jsou v rozpisu jako nezapočítané (D76); hod na zranění styl připomene.
(e) Aarakocra a Fairy ve střední a těžké zbroji nelétají. Steel Hawk od úrovně 7 nemá ve zbroji nevýhodu na Stealth.
(f) Zbraň s pevným zraněním (Blowgun) ukazuje součet („4 piercing“), ne „1 + 3“, a odhad CR ho počítá.

## D495 — Feat Weapon Master: výběr zbraně (schéma 82)

Zvolil Claude 26. 12. 2026 bez Daniela, může ji vrátit. XPHB: mastery jedné Simple nebo Martial zbraně, se kterou má postava zdatnost.
(a) Volba je u featu samotného (`FeatChoiceDetails.masteryWeapon`, jméno zbraně jako v `masteries`), ne mezi mastery třídy, takže
odejde s featem a nepočítá se do počtu třídy. Uložené postavy s featem ji mají prázdnou a sheet ukáže, že chybí.
(b) Vybírá se v průvodci i v Manage Feats. Průvodce nečeká (D179). Změna po Long Restu je kdykoli v Manage Feats, appka ji nehlídá.
(c) Nabídka jsou obyčejné zbraně, se kterými má postava zdatnost ze třídy, featů i předmětů. Zbraň, jejíž mastery už má, je zakázaná.
(d) Když postava zdatnost ztratí, volba zůstane s popiskem „not proficient“ a útok mastery neukáže.
(e) NPC a postava z AI dostanou zbraň, kterou jejich třída ještě nemá, přednostně tu, kterou nesou.

## D496 — Forma Wild Shape s čísly druida, familiar podle textu kouzla, počty vyvolaných tvorů

Zvolil Claude 26. 12. 2026 bez Daniela, může ji vrátit. Opravy z lovu chyb u společníků a proměn. Doplňuje D212, D364, D478 a D488.
(a) Statblok otevřený z formy Wild Shape v Extras má vlastní Intelligence, Wisdom a Charisma postavy, její zdatnosti v záchranách
a dovednostech na vlastnostech zvířete a „HP your own“. Zdatnosti zvířete se přidají a platí vyšší číslo, jak píše Wild Shape
(XPHB). Dřív ukazoval čistě zvíře. Vypisuje všech šest záchran a dovednosti, ve kterých je zdatná postava nebo zvíře.
(b) Moon Druid od úrovně 6 má v záchraně na Constitution přičtenou Wisdom. Nad statblokem je, co ve formě smí sesílat a co přidává
Lunar Radiance. Výběr forem ve wizardu a v Manage Extras dál ukazuje čisté zvíře.
(c) Familiar, který je v datech Beast, se píše jako „Celestial, Fey, or Fiend“ a jeho statblok připomíná, že neútočí; s Pact of
the Chain, kdy útočit smí.
(d) Kouzla, jejichž vyšší slot vyvolá víc nebo silnější tvory (Animate Dead, Create Undead, Danse Macabre, Tiny Servant, Summon Lesser
Demons, Summon Greater Demon, Infernal Calling, Animate Objects), to na řádku pro daný slot napíší. Schéma beze změny.

## D497 — Kód obrazovek se stahuje zvlášť a data zůstávají v prohlížeči

Zvolil Claude 26. 12. 2026 bez Daniela, může ji vrátit. Měřeno na zpomaleném mobilu (1,6 Mb/s, odezva 150 ms, 4x pomalejší procesor).
(a) Úvod dřív čekal na kód celé appky. Teď se stáhne jen on (2,6 s, nově 1,6 s) a zbytek hned potom na pozadí, takže appka po načtení
dál funguje bez připojení (D149). Na sheetu a v souboji se se zbytkem čeká 10 s, data mají přednost. Herní data se dopředu nestahují (D39).
(b) Když se kód obrazovky nestáhne, obrazovka to napíše a nabídne Reload. Appka sama stránku neobnovuje, mohl by se ztratit koncept.
(c) Soubory v `/assets` a data s `?v=<hash obsahu>` si prohlížeč nechá a neptá se na ně serveru (`vercel.json`): data 30 dní, `/assets` rok.
Změněný obsah má jinou adresu, stará verze se tedy po nasazení neukáže.
(d) První otevření sheetu (5,8 s) se nezměnilo, rozhoduje objem dat. Dělit datové soubory podle tříd se kvůli tomu nevyplatí.

## D498 — Opravy generátoru soubojů a hlášek AI

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Mění část D442, D448 a D450.
(a) Boss pojmenovaný v popisu je i v „Solo boss“ ten jediný nepřítel a v „Mixed group“ jde první a sám. Dřív se vybíralo náhodně
a jméno od AI mohlo dostat jiné monstrum, třeba celá skupina goblinů.
(b) „Mixed group“ z monster, která jmenuje popis, nehlídá rozdíl CR (goblini a ogre dřív skončili chybou). Bez jmenovaných monster
platí dál nejvýš 2 kroky.
(c) Nové „Fill from description“ začíná bez jména, které AI dala minulému souboji. Ručně napsané jméno zůstává.
(d) Odpověď na „Change it“, ve které seznam tvorů chybí, vybraná monstra nesmaže. Prázdný seznam je smaže.
(e) `bestiaryName` opsané i s CR („Mage | 6“) nebo v množném čísle se dohledá.
(f) Chyby: 400 viní klíč, jen když ho Google v textu jmenuje, jinak „refused“ s důvodem. Limit za minutu má vlastní hlášku („Wait
a minute“). Když po limitu selže i záložní model z jiného důvodu, ukáže se limit. Volání bez odpovědi končí po 2 minutách.

## D499 — Short Rest vrací i to, co říká jiný rys

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Opravy z porovnání textů odpočinků s appkou. Doplňuje D214, D405, D412, D420 a D458.
(a) Ranger od úrovně 10 (Tireless) má po Short Restu o 1 nižší Exhaustion. U ostatních Short Rest Exhaustion dál nemění.
(b) Flash of Genius se od Artificera 14 vrací po Short Restu o jedno použití, od 20 celé, když je postava naladěná aspoň na jeden
předmět. Dřív jen po Long Restu.
(c) Aberrant Fortitude (Aberrant Dragonmark) se s featem Greater Aberrant Mark vrací i po Short Restu.
(d) Phantom 9 sesílá Speak with Dead jednou bez slotu, zpět po Short nebo Long Restu, ne za slot. Ancestral Guardian 10 má Augury
a Clairvoyance bez slotu s jedním společným použitím (Consult the Spirits), taky po Short Restu.
(e) Walker in Dreams (Long Rest) a Boon of Fate (Short Rest) mají políčko použití. Obnovu Boon of Fate při hodu na iniciativu odklikne
hráč, jako u Second Chance (D458). Schéma beze změny.

## D500 — Kouzla druhů podle textu

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Opravuje tabulku z D190.
(a) Aarakocra (Gust of Wind), Firbolg (Detect Magic, Disguise Self) a Earth Genasi (Pass without Trace) mají jedno seslání zdarma za
Long Rest. Yuan-Ti sesílá Animal Friendship bez omezení (jen na hady).
(b) Kouzla od Deep Gnome, Fairy, Githyanki, Githzerai, Firbolg, Aarakocra a všech čtyř Genasi jdou seslat i za slot. Text to říká,
appka to dřív u většiny z nich nedovolila.
(c) Merge with Stone má políčka na Blade Ward jako Bonus Action (Proficiency Bonus za Long Rest).

## D501 — Podmínky featů a volba vlastnosti

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D321, D254 a D160.
(a) Podmínka „umíš zbroj / zbraně“ počítá i to, co dal feat z nižší úrovně (Lightly Armored otevře Moderately Armored) a rys třídy
nebo podtřídy (Protector, Warden, College of Valor, Hexblade…). Bard College of Swords má rys Fighting Style.
(b) Keen Mind a Observant smí zvolit dovednost, kterou postava už umí, a dají v ní Expertise. Zdatnost z předmětu se nepočítá.
(c) Resilient nenabídne záchranu, kterou dává první třída. Potent Dragonmark zvedne jen vlastnost, kterou používá postavin Dragonmark.
Dřív uložená neplatná volba se na sheetu nemění, wizard ji při úpravě ohlásí a chce jinou.

## D502 — Chybějící volby čtyř featů

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Schéma postav 83. Volby jsou ve wizardu i v Manage Feats, můžou počkat (D179)
a dělají je i vygenerované postavy.
(a) Elemental Adept: typ zranění, při dalším vzetí featu jiný. Efekt na kostky a odolnosti appka jen píše v textu.
(b) Fighting Initiate: jeden Fighting Style z těch, které jsou společné třídám. Počítá se stejně jako styl z třídy.
(c) Metamagic Adept: dvě Metamagic a vlastní počítadlo dvou sorcery pointů za Long Rest. Se Sorcererovými se nesčítají, jdou jen na
Metamagic.
(d) Eldritch Adept: jedna invokace a vlastnost pro její kouzla. Invokaci s podmínkou nabídne jen Warlockovi, který ji splňuje. Pact of
the Tome z featu nemá výběr kouzel, stejně jako z předmětu.

## D503 — Kouzla zdarma a počítadla podtříd, která chyběla

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D190, D418, D458 a D477.
(a) Seslání zdarma s počítadlem: Summon Fey (Fey Wanderer 11), Misty Step (Fey Wanderer 15), Summon Dragon (Draconic Sorcery 18),
Summon Beast a Summon Fey (Illusionist 6), Guiding Bolt (Circle of the Stars), Faerie Fire a Find the Path (Cartographer 3 a 15),
Raise Dead (Reanimator 15), Dream / Scrying / Teleportation Circle (Circle of Dreams 14, jedno společné použití).
(b) See Invisibility od Divinera 10 je bez slotu.
(c) Pooly kostek Warrior of the Gods, Healing Light a Balm of the Summer Court podle úrovně v dané třídě.
(d) Políčko na Tides of Chaos, Arcane Ward, Universal Speech, Animating Performance, Performance of Creation, Eyes of Night
a Mortal Bulwark. Obnovu za kouzelný slot odklikne hráč.

## D504 — Útoky, které dává podtřída

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Vzor je D486. V tabulce útoků je Psychic Blade (Soulknife), Bite / Claws / Tail
(Path of the Beast), Radiant Sun Bolt, Astral Arms, Spirit Strike, Magic Coin, Archer (Circle of the Stars) a Tentacle of the Deeps.
Jsou tam pořád, podmínka (Rage, Starry Form) stojí v poznámce, protože zapnutý stav appka nesleduje. Psychic Blade bere vyšší
ze Strength a Dexterity bez výběru. Odhad CR postavy počítá i Psychic Blade a zbraně Path of the Beast.

## D505 — Kostky a bonusy rostoucí s úrovní

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D76 a D477. Rys, jehož kostka nebo číslo roste (Sneak Attack, Rage,
Bardic Inspiration, Superiority Die, Second Wind…), ukazuje aktuální hodnotu na svém řádku v Actions i Features & Traits a kostky jdou
hodit. Každý takový rys má řádek v Actions. U útoků, na které může padnout, je jen v poznámce a do čísla se nepočítá.

## D506 — Koncentrace NPC v souboji, konec koncentrace při Incapacitated

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D469 a D487.
(a) Stav Incapacitated a stavy, které ho obsahují (Paralyzed, Petrified, Stunned, Unconscious), ukončí koncentraci, na sheetu
i u NPC v souboji. Text pravidla: „Your Concentration is broken.“
(b) Řádek NPC v souboji píše, na co se soustředí. Po zranění ukáže Constitution save s DC jako D487, hod a tlačítko na ukončení
kouzla. War Caster a Eldritch Mind hází dvěma d20, protože tenhle save je vždycky na koncentraci. Kouzlo ukončuje DM.
(c) Seznam soubojů jmenuje i NPC. Záložka Spells u postavy bez kouzel píše, že žádná nemá.

## D507 — Obnova použití za kouzelný slot

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Mění konec D503 (d), doplňuje D405 a D458.
(a) 25 schopností, kterým text dovoluje vrátit použití za slot, má po utracení na svém řádku v Actions i Features & Traits tlačítko
„Regain: 1st slot“. Utratí slot a vrátí jedno použití. Nabízí nejnižší volný slot, který text připouští (Mantle of Majesty 3. a vyšší,
paladinské schopnosti 20. úrovně přesně 5.). Vyšší slot si hráč může odkliknout ručně.
(b) Pact Magic má vlastní tlačítko „Regain: Pact slot“. Hurl Through Hell, Beguiling Defenses a Clairvoyant Combatant berou jen ten.
(c) Bardic Inspiration to má od Font of Inspiration, Wild Shape od Wild Resurgence a jen s nulou použití. Tlačítko je jen na řádku
s políčky té schopnosti, ne u každé, která stejná použití utrácí. „Jednou za tah“ appka nehlídá.
(d) Bez volného slotu je tlačítko šedé.
(e) Manifest Mind má dvě počítadla: vyvolání (1) a kouzla z jeho místa (Proficiency Bonus). Reanimated Companion má políčko.

## D508 — Drobná zdržení u stolu

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D165, D469, D487, D505 a D507.
(a) Po pádu na 0 HP nabídne sheet pod hlavičkou schopnost, která postavu nechá stát: Relentless Endurance (1 HP), Undying Sentinel
(1 + trojnásobek úrovně Paladina), Boon of Recovery (1 + půlka maxima), Gift of the Protectors (1 HP). Klik nastaví HP, utratí použití a
vrátí koncentraci, kterou ten zásah ukončil, i s připomínkou záchrany. Po prvním death save nebo při okamžité smrti se nenabízí.
(b) Relentless Rage, Strength of the Grave, Soul of Artifice a Ancient Might se nenabízejí: chtějí záchranu, předmět nebo stav, který
appka nesleduje. V souboji DM se nenabízí nic, NPC to má na svém sheetu.
(c) Magical Cunning má tlačítko „Regain 2 Pact slots“: vrátí půlku maxima nahoru (od Eldritch Master všechny) a odškrtne použití.
(d) Great Weapon Master stojí v poznámce u Heavy zbraní jako Rage. Do čísla se nepočítá (D76).
(e) Bublina s hodem má na mobilu dva řádky místo tří a zavře ji klepnutí kamkoli na ni.

## D509 — Vlastní zbraně a Griffon's Saddlebag

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D77, D216, D456, D487 a D505.
(a) Vlastní zbraň má ve formuláři zbylé vlastnosti (Finesse, Light, Heavy, Reach, Thrown, Loading, Ammunition, Reload, Burst Fire),
dosah ve stopách a druh munice. Kopie zbraně je přebírá. Schéma 84 jen přidává pole; starším kopiím se vlastnosti nedoplní, protože
uložená kopie neví, z čeho vznikla. Mastery vlastní zbraň dál nemá.
(b) Předmět, který stojí zlomek měďáku (jen Sling Bullet), se kopíruje bez ceny. Armour Class a Strength requirement nejdou zadat záporné.
(c) Vlastní předmět změněný na druh, který se nedá vzít do ruky ani obléct, ztratí +1 až +3 z řádku.
(d) Hellfire Claw, Field Surgeon, Transfusion, Hurricane a Absorb Magic ukazují svá čísla podle D505.
(e) Nimble Lancer (Steel Hawk 3): Lance je Versatile, 1d8 v jedné a 1d12 ve dvou rukou. Jízdu appka nesleduje, píše ji v poznámce.
(f) Armored Focus (Spelldrinker 15): připomínka koncentrace píše, že u paladinského kouzla se nehází. Neskrývá se, protože appka
u kouzla neví, za kterou třídu bylo sesláno.

## D510 — „Change it“ mění opravdu jen to, o co se požádá

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Opravuje provedení D466 e, D471 a D483, pravidla nemění.
(a) Každá volba (dovednosti, nástroje, jazyky, featy podle úrovně, kouzla, připravená kouzla) si při změně drží to, co měla. Dřív se
mohla přeházet a feat, který jde vzít víckrát (Skilled), zabral i úrovně jiných featů. Jeden vyžádaný feat zabere jednu úroveň.
(b) Nový feat jde na novou úroveň, pak místo featu, který AI vynechala, pak místo zvýšení vlastností.
(c) Inventář zůstává, jak je na sheetu: počty, prodané věci, co je nasazené, pact zbraň. Hýbe se jen to, co změna přidala nebo vzala.
(d) Co se na sheetu upraví, zatímco AI pracuje, zůstane. Změna úrovně, třídy nebo podtřídy mezitím změnu zruší s hláškou.
(e) Když AI vynechá část poznámek, zůstanou celé staré.
(f) Úroveň mimo 1–20: hráčská postava nevznikne a hláška řekne proč, NPC dostane nejbližší povolenou a panel to napíše.
(g) Klíč s mezerou nebo diakritikou hlásí špatný klíč, ne výpadek internetu.

## D511 — Změna sestavy během boje platí i pro pořadí

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D434, D444, D485 a D491.
(a) Hráč přidaný v přípravě během boje se ukáže v pruhu „Not in initiative“ jako tvor. Bez čísla jde na konec.
(b) Kdo je v přípravě odebrán (hráč, NPC, tvor, skupina), zmizí i z pořadí. Byl-li zrovna na tahu, tah přejde na dalšího. Dřív odebraný
hráč dostával tahy dál a po odebrání tvora na tahu nebyl označený nikdo. Vyvolaní tvorové v přípravě nejsou, zůstávají.
(c) Když jsou na 0 HP všichni, Next turn posune tah o jednoho, a proto ubere kolo jen jemu. Když tah přejde kvůli odebrání tvora
přes někoho na 0 HP, jeho kolo uplyne také.
(d) Připomínka Regeneration a Recharge zmizí, když tvor během svého tahu umře nebo ji už nepotřebuje.
(e) Na mobilu je výsledek savu pod jménem, ne vedle HP. S varováním se jméno lámalo po písmenech a tlačítko karty bylo mimo obrazovku.

## D512 — NPC v souboji: Evasion, výhoda na iniciativu, dočasné HP

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D438, D482 a D489.
(a) Evasion z Monka 7 a Rogue 7 se NPC počítá do zranění stejně jako monstru (D489 b), včetně popisku u savu.
(b) NPC s výhodou na iniciativu (Feral Instinct, Remarkable Athlete, Assassinate…, i z předmětů) hází dvěma d20, i když přijde během boje.
(c) Řádek NPC píše dočasné HP („+5 temp“). Dřív zranění, které pohltily, vypadalo, jako by se nic nestalo.
(d) Okno End encounter u souboje s NPC říká, že jim HP a stavy zůstávají. Mazání celého boje se jich netýká (D438).
(e) Smazané NPC se v poznámce o XP jmenuje „deleted“, ne „without CR“, a jeho tlačítko Remove není šedé.

## D513 — Level up a Edit NPC otevřené ze souboje se vracejí do souboje

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D438.
Level up a Edit spuštěné z listu NPC, který DM otevřel v běžícím boji, po uložení i po Cancel vedou zpět do toho boje (kolo, tah, HP
a stavy zůstávají). Dřív skončily na samostatném listu NPC bez cesty zpět, na mobilu tam není ani tlačítko DM. Boj je v adrese
(`?fight=<id>`), takže návrat přežije obnovení stránky. Odjinud otevřený level up a Edit končí na listu jako dřív.

## D514 — Sheet se po jedné změně překreslí nejvýš dvakrát

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Řeší hlavní část problému odloženého při psaní do textových polí (memoizace, 13 efektů).
Měřeno na 4x zpomaleném procesoru, mobil 390 px, Wizard 20 a Cleric 20, 12 uložených postav.
(a) Každá změna spustila 13 výpočtů nad daty a každý z nich zvlášť překreslil celý sheet. Teď se jejich výsledky zapíší najednou, a když se
změní jen herní pole (HP, sloty, použití, stavy, peníze, poznámky, portrét), výpočty se nespouštějí vůbec (`src/sheet/useSheetLoads.ts`).
(b) Ubrání HP 0,8 s → 0,1 s, přidání kouzla 0,9–1,1 s → 0,2–0,3 s, přidání předmětu a změna počtu 1,2–1,5 s → 0,3 s.
(c) Manage Spells ukáže nejdřív prvních 25 kouzel a zbytek seznamu hned potom, hledání nečeká na překreslení seznamu.
(d) Výpočet, který selhal kvůli síti, se zkusí znovu až při změně postavy nebo po novém otevření sheetu, ne po každém ubrání HP.

## D515 — Obnova použití za Sorcery Points, Bardic Inspiration a další zdroje

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D507, upřesňuje D410.
(a) 16 schopností podtříd, kterým text dovoluje vrátit použití za jiný zdroj, má po utracení na svém řádku v Actions i Features & Traits
tlačítko „Regain: 3 Sorcery Points“. Utratí zdroj a vrátí použití. Platí se Sorcery Points (6 schopností), Psionic Energy Dice (6),
Rage (2), Superiority Die (Know Your Enemy) a Bardic Inspiration (Beguiling Magic). Když zdroj nestačí, je tlačítko šedé.
(b) Jedenáct z nich (třeba Dragon Wings) ukazovalo na svém řádku počítadlo zdroje místo svého jednoho použití, takže první použití
zdarma nebylo kde odškrtnout. Teď řádek ukazuje vlastní políčko, zdroj zůstává na řádku rysu, který ho dává (Font of Magic, Psionic Power).
(c) Telekinetic Master má políčko společné s kouzlem Telekinesis na záložce Spells. Použití utracené před změnou zůstává utracené.
(d) Kdo má Psionic Energy Dice ze dvou tříd, platí kostkami té třídy, která schopnost dává.
(e) Ghost Walk (Phantom 13) se obnovuje za soul trinket. Ty appka nepočítá, takže tlačítko nemá.

## D516 — Soul trinkety Phantoma

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Naplňuje D515 (e), mění poslední větu D492 (c).
(a) Řádek Tokens of the Departed (Phantom 9, Actions i Features & Traits) má jedno políčko za každý soul trinket, který postava může mít:
2, od úrovně 13 tři, od 17 čtyři. Vyplněné políčko = zničený trinket, jako u ostatních použití. Klik trinket zničí, klik na vyplněné ho přidá.
(b) Ukládá se počet držených trinketů (`play.soulTrinkets`, chybějící = 2), ne utracených: vyšší maximum samo trinket nepřidá.
Long Rest doplní jen do dvou a víc než dva nechá, Short Rest nic. Schéma 85, migrace 84 → 85 jen přeznačí.
(c) Ghost Walk má po utracení tlačítko „Regain: 1 soul trinket“, bez trinketu šedé.
(d) Life Essence: s aspoň jedním trinketem ukazuje sheet výhodu na Constitution a death savy a death save hází se dvěma kostkami.
(e) Trinket za smrt tvora, za hod na iniciativu (Death's Friend, 17) a zničení pro Death's Knell nebo Spirit Query si hráč odklikne sám.

## D517 — Souboj bere výhody na savy, imunity a death savy ze sheetu NPC

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D438, D470, D489, D506, D512 a D516. Mění D482 (c) jen pro souboj.
(a) Sheet i souboj čtou výhody na savy z jednoho místa (`src/sheet/saveAdvantages.ts`), takže se nemůžou rozejít.
(b) Výhoda, která platí vždy (Life Essence s trinketem, Gnomish Cunning, Dual Mind, Danger Sense mimo Incapacitated), hází NPC v „Roll saves“
dvěma d20 a řádek napíše proč. Restrained a Danger Sense se u Dexterity vyruší, hází se jednou.
(c) Výhoda jen za podmínky (proti kouzlům, proti Charmed, při Rage) se po neúspěchu nabídne tlačítkem „It applies: roll 2nd d20“, jako
Magic Resistance u monster. Rozhodne DM.
(d) Připomínka Concentration má stejné řádky jako sheet: přibyla Life Essence a Armored Focus. Druhou kostku dává jen výhoda.
(e) Stav, proti kterému je NPC imunní, má štítek „immune“. Imunita s podmínkou (Aura of Courage) se nehlásí, jako u monster.
(f) Řádek NPC na 0 HP píše death savy, Stable nebo Dead. Házejí se dál na sheetu.
(g) Připomínka Concentration na sheetu už neukazuje výhodu na death savy z featu Durable, na tenhle hod nemá vliv.

## D518 — Předměty s výhodou na savy: zbytek knih

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D482 a D517.
(a) Přibylo deset Dragon Scale Mail (výhoda proti dechu draků). Ostatní stálé předměty už v tabulce byly.
(b) Žádný předmět v datech nedává výhodu na každý hod, všechny platí jen proti něčemu. V souboji se proto druhá d20 nabízí, nehází se sama.
(c) Zbroj dává výhodu jen oblečená a štít jen v ruce (Spellguard Shield), jako jejich AC. Ostatní předměty dál jen podle naladění (D216).
(d) Bez řádku zůstává, co se musí zapnout, vypít nebo utratit: Antitoxin, Blanket, Candle of Invocation, Cuddly Strixhaven Mascot,
Deck of Many Things, Luba's Tarokka of Souls, Murgaxor's Elixir of Life.

## D519 — NPC z věty a odhad CR dohnaly sheet

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D439, D476, D486, D488, D494, D501 a D504.
(a) Monk z věty dostane do ruky jen Monk weapon (u Kensei i zvolenou zbraň). Dřív často držel Shortbow a tím si vypnul Martial Arts.
(b) Armorer z věty si vezme těžkou zbroj i bez potřebné Strength, Arcane Armor ji nevyžaduje.
(c) Observant a Keen Mind u postavy z věty: když už umí všechny nabízené dovednosti, dostane v jedné Expertise. Dřív volba zůstala prázdná.
(d) Odhad CR a odhad souboje počítají útoky podtříd podle ceny: Radiant Sun Bolt a Spirit Strike za útok, Magic Coin za akci, ty za Bonus
Action (Archer, Tentacle of the Deeps) ne. Claws (Path of the Beast) mají o útok víc.
(e) Booming Blade a Green-Flame Blade se počítají jako jeden zásah nejlepší zbraní na blízko v ruce a kostky navíc podle úrovně.
(f) Odhad souboje počítá všechny paprsky Scorching Ray a výboje Spellfire Flare, dřív jen jeden.
(g) Rysy jako Sneak Attack a Rage se dál nepočítají (D439), CR hlídá spodní hranice podle úrovně (D475).

## D520 — True Strike má vlastní řádek útoku

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D361, D488 a D519.
(a) Na záložce Actions je za zbraněmi řádek „True Strike (zbraň)“ pro každou zbraň v ruce, kterou postava umí používat. Útok i zranění
počítá se sesílací vlastností, k tomu Radiant kostky podle úrovně (stojí vedle hodu, jako Lifedrinker). Střelná zbraň dál ubírá munici.
(b) Zbraně z rysů (Psychic Blade, drápy, zbraň Armorera) a Unarmed Strike řádek nemají: kouzlo chce zbraň s cenou aspoň 1 CP.
(c) Bez vhodné zbraně v ruce zůstane řádek kouzla s poznámkou, co potřebuje.
(d) Když kouzlo dává víc zdrojů, platí ten s nejvyšší vlastností. Great Weapon Master se nepřipomíná, platí jen pro Attack action.
(e) Odhad CR a souboje ho počítá jako jeden zásah i s kostkami navíc.

## D521 — Předměty s výhodou na dovednosti a iniciativu, nevýhoda z předmětů

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D482 a D518. Čísla se nemění, výhoda se dál jen píše (D482 c).
(a) Nově píše výhodu v rozpisu dovednosti devět předmětů: Belt of Dwarvenkind, Book of Exalted Deeds, Book of Vile Darkness, Demonomicon of
Iggwilv, Eyes of Minute Seeing, Garb of Light and Shadow, Genie Robe, Talisman of the Sphere a Winter Camouflage.
Řádek vždy říká, kdy platí. U iniciativy nechybělo nic.
(b) Když text dovednost nejmenuje, řádek je u všech, které podle pravidel připadají v úvahu: „ovlivnit“ = Deception, Intimidation,
Performance, Persuasion (akce Influence), „vybavit si“ = Arcana, History, Nature, Religion (akce Study).
(c) Bez řádku zůstává, co se musí použít, vypít nebo nanést (Crowbar, Perfume, Potion of Climbing…), Costume (nejmenuje, jaký hod)
a Baba Yaga's Mortar and Pestle (hod na nástroj, ten sheet nemá).
(d) Žádný předmět v datech nedává svému nositeli stálou nevýhodu na jeho hody. Jediná je Stealth ve zbroji: dřív stála jen u AC,
teď i v rozpisu Stealth.

## D522 — Shillelagh má vlastní řádek útoku

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D361 a D520, drží se D76.
(a) Na záložce Actions je pod holí nebo kyjem v ruce řádek „Shillelagh (zbraň)“ s čísly, která platí, dokud kouzlo trvá: kostka podle
úrovně postavy a sesílací vlastnost, je-li vyšší než ta obvyklá. Obyčejný řádek zbraně zůstává, appka neví, jestli kouzlo zrovna běží.
(b) Platí i pro magické hole a hole sloužící jako focus. Kostka je stejná v jedné i ve dvou rukou, Force damage je v poznámce.
(c) Kouzlo mění jen útoky nablízko, řádek proto nemá dosah hodu.
(d) Odhad CR a souboje s ním počítá jako s trvale seslaným, i s Extra Attack a s Booming Blade.

## D523 — Předměty s výhodou na útoky

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D482, D518 a D521. Čísla ani hod se nemění, výhoda se jen píše.
(a) Stálou výhodu na útoky dávají v datech jen čtyři Ring of Elemental Command, a to proti elementálům.
(b) S naladěným prstenem má poznámku „Advantage against Elementals (Ring of Elemental Command)“ každý útok: zbraně, Unarmed Strike, útoky
podtříd i kouzla s hodem na útok, na záložce Actions i Spells. Dva prsteny ji píšou jednou. Kouzla se savem ji nemají.
(c) Bez poznámky zůstává, co stojí charge nebo reakci nebo platí jen chvíli: Blood Fury Tattoo, Sword of Answering, Planecaller's Codex,
Candle of Invocation, Deck of Many Things, Luba's Tarokka of Souls.

## D524 — Útok připomíná připravená kouzla, která ho posilují

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D505 a D522, drží se D76.
(a) Útoky zbraní a Unarmed Strike na záložce Actions píšou „If cast (not included)“ a za tím každé kouzlo, které postava umí nebo má
připravené a které by ten útok změnilo. Čísla útoku se nemění, appka neví, jestli kouzlo běží.
(b) Kouzla: Divine Favor, Magic Weapon, Elemental Weapon, Holy Weapon, Flame Arrows, Hex, Hunter's Mark, Bestow Curse, Bless, Crusader's
Mantle, Enlarge/Reduce, Spirit Shroud, Conjure Minor Elementals, Fount of Moonlight, Absorb Elements, Zephyr Strike, Tenser's
Transformation, Guardian of Nature, Tasha's Otherworldly Guise a Alter Self.
(c) Každé stojí jen tam, kde platí: Magic Weapon a Elemental Weapon ne u magické zbraně, Flame Arrows jen u luků a kuší.
(d) Smity se nepíšou, sesílají se až po zásahu a mají svůj řádek v Bonus Action. Kouzla, která dávají jen Advantage (Foresight), taky ne.
(e) Odhad CR je nepočítá, stejně jako Rage a Sneak Attack (D439).

## D525 — Připravená kouzla připomíná i útok kouzlem

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Rozšiřuje D524, čísla se pořád nemění (D76).
(a) „If cast (not included)“ stojí na záložce Actions i u kouzel s útokem (Eldritch Blast, Fire Bolt), u kouzel vlastních předmětů a
u útoků podtříd (Radiant Sun Bolt, Spirit Strike, Magic Coin, Archer, Tentacle of the Deeps).
(b) Podle textu platí na každý útok Hex, Hunter's Mark, Bestow Curse, Bless, Spirit Shroud a Conjure Minor Elementals, jen na útok zblízka
Fount of Moonlight a Absorb Elements, Guardian of Nature (Great Tree) na útok přes Wisdom nebo Dexterity. Ostatní chtějí zbraň nebo
Unarmed Strike.
(c) Útok kouzla, které samo potřebuje Concentration (Witch Bolt, Spiritual Weapon), nepíše kouzla, která ji potřebují taky, protože
naráz běžet nemůžou. Zůstává Absorb Elements a Bestow Curse seslaná ze slotu 5.
(d) Řádky jen se záchranou a záložka Spells připomínku nemají.

## D526 — Předměty, kvůli kterým mají útočníci nevýhodu

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D482, D517, D518, D521 a D523. Čísla ani hody se nemění, nevýhoda se jen píše.
(a) Stálou nevýhodu útočníků dává v datech sedm předmětů: Cloak of Displacement (ne při Speed 0 a ne po zranění do začátku dalšího tahu),
čtyři Ring of Elemental Command (jen elementálové), Book of Exalted Deeds (Fiends a Undead do 10 stop, dokud svítí halo) a Spellguard
Shield (jen útoky kouzlem).
(b) Sheet to píše v rozpisu Armour Class, i s podmínkou. Platí jen s naladěním a štít jen v ruce. Dva prsteny se píšou jednou.
Na kartičce AC nic nepřibylo, většina předmětů platí jen proti něčemu.
(c) V souboji má stejnou větu řádek NPC, protože útoky hráčů na NPC hlídá DM (D517).
(d) Bez řádku zůstává, co se musí zapnout nebo stojí charge (Boots of Speed, Robe of Scintillating Colors), a Saddle of the Cavalier,
který chrání jen zvíře pod jezdcem.

## D527 — Odhad CR počítá cantrip místo jednoho útoku

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D439, D519, D520 a D522.
(a) Eldritch Knight od úrovně 7, Bladesinger od 6 a College of Valor od 6 smí v Attack action vyměnit jeden útok za cantrip. Odhad CR
a souboje jim proto počítá i tah „ostatní útoky + jeden cantrip“ a bere nejsilnější možnost. Platí i pro Booming Blade, Green-Flame
Blade a True Strike.
(b) Eldritch Knight a Bladesinger smí jen cantripy ze seznamu Wizarda (i když je mají z featu nebo druhu), College of Valor jakýkoli svůj.
Kouzlo z předmětu se nepočítá a cantrip musí trvat akci.
(c) Tah má v odhadu jeden útočný bonus nebo DC: platí ten od části, která dává víc zranění.
(d) Improved War Magic (Eldritch Knight 18, kouzlo úrovně 1 nebo 2 místo dvou útoků) se nepočítá.

## D528 — Otevřená forma Wild Shape připomíná, co posiluje její útoky

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D496, D505, D523, D524 a D525, čísla útoků se nemění (D76).
(a) Wild Shape (XPHB): ve formě se nesesílá, ale už seslané kouzlo a Concentration běží dál. Vybavení druid nechá spadnout, splynout
s formou, nebo ho forma nosí; splynulé nemá žádný účinek, o nošení rozhoduje DM.
(b) Nad statblokem formy proto stojí „If already cast (not included)“ s kouzly, která druid umí a která platí na každý útok nebo na
útok zblízka: Hex, Hunter's Mark, Bestow Curse, Bless, Spirit Shroud, Conjure Minor Elementals, Fount of Moonlight, Absorb Elements a
Guardian of Nature (jen Advantage, podle vlastnosti, kterou útok používá).
(c) Útok formy není útok zbraní ani Unarmed Strike, Primal Strike je jmenuje zvlášť. Divine Favor, Magic Weapon, Crusader's Mantle,
Enlarge/Reduce, Alter Self a další kouzla pro zbraně tam proto nejsou.
(d) Primal Strike a Gathered Swarm na útok formy platí a jsou tam taky. Ostatní rysy (Rage, Sneak Attack, Divine Fury) chtějí zbraň nebo
Unarmed Strike.
(e) Ring of Elemental Command má dovětek, že platí, jen když ho forma nosí. Forma bez útoku (Seahorse) nepíše nic.

## D529 — Čísla otevřené formy Wild Shape nepočítají předměty

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Opravuje D496 a D478, navazuje na D528.
(a) Záchrany, dovednosti, pasivní Perception, iniciativa a Intelligence, Wisdom a Charisma otevřené formy se počítají bez předmětů. Dřív
v nich byl třeba Cloak of Protection nebo Headband of Intellect, zatímco AC a útoky formy předměty nepočítaly.
(b) Wild Shape (XPHB): předmět splynulý s formou nemá žádný účinek, nošený funguje normálně a o nošení rozhoduje DM. Nad statblokem proto
stojí „Not included“ se jmény předmětů, které na postavě právě platí, a s tím, co by formě přidaly.
(c) AC z Circle Forms (13 + Wisdom) bere Wisdom také bez předmětů.
(d) Hit Pointy zůstávají „your own“; předmět, který zvedá Constitution nebo maximum HP, se u formy neodečítá.

## D530 — Poznámky na záložce Actions mají místo a jmenují jen dosažitelné sloty

Zvolil Claude 27. 12. 2026 bez Daniela, může ji vrátit. Doplňuje D523, D524, D525 a D528.
(a) Na počítači dostane sloupec Notes nejvíc místa a dlouhé zranění se zalomí. Dřív ho zranění pakt zbraně stlačilo na 68 px a jeden útok
byl vysoký přes 600 px.
(b) Na tabletu a malém notebooku (761 až 950 px a 1101 až 1250 px) jdou poznámky pod řádek přes celou šířku, jako na mobilu.
Tabulka se tam už neposouvá do strany.
(c) „If cast“ píše jen to, co postava svými sloty dosáhne: Magic Weapon „+3 from slot 6“ až se slotem 6. Bestow Curse
u kouzla s Concentration jen se slotem 5.
(d) Stálá výhoda z předmětu stojí vždy před připomínkou kouzel.
