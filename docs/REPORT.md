# Report: random characters from level 1 to 20 (27. 12. 2026)

A temporary robot (outside the repo, fixed seeds) clicked random characters through the built app: every class, random subclasses, species,
backgrounds and feats with homebrew, multiclass, creation at level 1 or higher, level ups to 20, changed minds between steps, reload, Edit and
Remove level. A second script compared each sheet with the 2024 rules: HP, proficiency bonus, saves, skills, initiative, spell slots, counts of
cantrips, prepared spells, invocations, metamagic, masteries, Expertise and feats, duplicates and lost choices. Several hundred characters went
through, and 360 more came from `buildNpc`. No crash, console error, NaN or negative number; data and sheet were the same after a reload.

Fixed (all in the wizard, saved data keep their shape):
- A species with a fixed skill (Bugbear, Harengon) changed to one without skills kept the old skill and Next stayed disabled for good; with a
  species that offers a choice the old skill was pre-picked. `SpeciesSkillPicker` now ties what it loaded to its species.
- Wizard Savant spells could be picked twice, or be a spell already in the spellbook. Such options are disabled with a reason; when a school has
  nothing new left, all stay open. In a level up the Savant picks of earlier levels are locked, as D102 has it for other lists.
- A level up was stuck when a subclass teaches only skills the character has (Order Domain with Intimidation and Persuasion). The step now says
  there is nothing to choose and owes no pick (`owedSubclassSkillCount`). Expertise picks (Knowledge Domain) are still owed.
- A level up let the languages of an earlier level (Deft Explorer) be traded; a finished pick is no longer offered, a missing one still is (D102).
- Save on Review was disabled without a word when a later choice reopened an earlier step (Samurai 7 takes Resilient Wisdom, Elegant Courtier
  owes another save). A note names the unfinished steps.

Looked at and left alone: changes of mind that break a later pick (a feat prerequisite, a second dragonmark, one cantrip too many) always show
a reason or a counter over its limit; prepared spells stay after Remove level.

Verified: typecheck, validate-data, unit tests (4452 passed), full e2e 1221 of 1221 in two halves. After the fixes the robot took about 110 more
characters, with changed minds, Edit, Remove level and reload; the languages fix came after it and has its own e2e test.
New tests: `SpeciesSkillPicker.test.tsx`, `SkillChoiceSlots.test.tsx`, `SubclassSpellChoicePicker.test.tsx`, `e2e/wizardDeadEnds.spec.ts`
(notes at 1366 and 390 px), `e2e/spellbookSB3.spec.ts` c. One old Savant test allowed the duplicate and was narrowed.

Rozhodnutí v kódu:
- A subclass skill nobody can use is skipped, not replaced by a free one: the subclass texts name the list and offer no substitute.
- Wording of the notes in the Savant options, the skill step and on Review.

For the user to decide: nothing new. Open from earlier tasks: search words in any order (D432), game evening proposals (fight toolbar, potions,
Cast in Actions), Wish as a Mystic Arcanum option for the Genie (D407), Human (Resourceful) and Heroic Inspiration on every Long Rest (D167).

Manual browser check for the user: none.
