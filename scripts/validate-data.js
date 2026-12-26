/*
 * validate-data.js
 * ================
 *
 * WHAT THIS SCRIPT DOES
 * ---------------------
 * `extract-data.js` writes cleaned-up JSON files into `data/`. This script
 * reads those files back and checks that they are actually correct — that
 * nothing was left half-processed, that nothing snuck in from a book we did
 * not want, that there are no duplicates, and so on.
 *
 * HOW TO RUN IT
 * -------------
 * From the project root, type:
 *
 *     node scripts/validate-data.js
 *
 * If everything is fine it prints a summary and exits normally.
 * If anything is wrong it prints details and exits with a non-zero code,
 * which is the standard way a program signals "something went wrong".
 *
 * ADDING MORE CATEGORIES LATER
 * ----------------------------
 * Write a `validateSpells()` style function modelled on `validateFeats()`,
 * add its expected counts to EXPECTED_COUNTS below, then call it from
 * `main()` at the bottom.
 */

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { isAdditiveAbility } = require("./extract-data.js");

/* ============================================================================
 * SECTION 1 — CONFIGURATION
 * ==========================================================================*/

// The folder holding the files we generated. Must match extract-data.js.
const OUTPUT_DIR = path.join(__dirname, "..", "data");

// Must match ALLOWED_SOURCES in extract-data.js.
const ALLOWED_SOURCES = ["XPHB", "XGE", "TCE", "EFA", "XDMG", "MPMM", "RHW", "SCC", "FRHoF", "GriffonsSaddlebag2"];

// D199/D200: Mascot must stay in HIDDEN_FEAT_KEYS (src/featAsi/featAsiData.ts, exact name); Initiate is offered and named in NAMED_BLOCK_FEAT_KEYS.
const SCC_HIDDEN_FEATS = ["Strixhaven Initiate", "Strixhaven Mascot"];

/*
 * Valid values for a feat's `category` field.
 *
 * The first four are the official 2024 categories:
 *   "O"  = Origin feat
 *   "G"  = General feat
 *   "FS" = Fighting Style feat
 *   "EB" = Epic Boon
 *
 * The remaining three also genuinely occur in the source data and are NOT
 * mistakes, so they are listed here to stop the check failing on good data:
 *   "D"     = Dragonmark feat. Used by 13 feats from EFA (Eberron).
 *   "FS:P"  = A Fighting Style restricted to Paladins (1 feat in XPHB).
 *   "FS:R"  = A Fighting Style restricted to Rangers  (1 feat in XPHB).
 *   "DG"    = Dark Gift feat. 9 feats from RHW, taken in place of an Origin feat (D194).
 *
 * If you would rather treat those as errors, delete them from this list
 * and the check will start reporting them.
 */
const VALID_FEAT_CATEGORIES = ["O", "G", "FS", "EB", "D", "FS:P", "FS:R", "DG"];

/*
 * How many entries we EXPECT from each book, per category.
 * Update these numbers as you add categories or change ALLOWED_SOURCES.
 * A mismatch usually means the extraction script changed behaviour.
 */
const EXPECTED_COUNTS = {
	feats: {
		// 77 base feats + 3 extra entries created by expanding the `_versions`
		// on "Magic Initiate" (the parent stays selectable, and it spawns
		// "; Cleric", "; Druid" and "; Wizard").
		// TCE dropped from 15 to 5: ten TCE feats were superseded by their
		// XPHB reprint (see removeSuperseded in extract-data.js).
		XPHB: 80,
		XGE: 15,
		TCE: 5,
		EFA: 28, // not in the original spec, but this is what the data contains
		RHW: 11, // 9 Dark Gifts (category DG) + 2 others
		SCC: 2, // Strixhaven Initiate + Strixhaven Mascot, hidden from the picker (D199)
		FRHoF: 18, // 13 EB + 5 G (Cold Caster hidden); 8 O feats and 8 O-prerequisite G feats excluded (D201)
	},
	// Taken from the first successful extraction run. XDMG and MPMM ship no
	// spell files at all, so they are absent rather than zero.
	// TCE (21->12) and XGE (95->85) both dropped: spells superseded by a
	// newer reprint we also keep are now removed (removeSuperseded).
	spells: {
		XPHB: 391,
		XGE: 85,
		TCE: 11, // 12 -> 11: Blade of Disaster reprinted in FRHoF (D201)
		EFA: 1,
		SCC: 5, // Borrowed Knowledge, Kinetic Jaunt, Silvery Barbs, Vortex Warp, Wither and Bloom (D199)
		FRHoF: 19, // Blade of Disaster|TCE drops as reprinted (D201)
	},
	/*
	 * Species counts include entries created by expansion:
	 *   49 kept before expansion (45 race + 4 MPMM Genasi subraces)
	 * + 28 from plain `_versions`
	 * + 10 from the Dragonborn `_abstract` template
	 * = 87, minus 9 MPMM entries superseded by their EFA/XPHB reprint
	 * (Shifter x4 variants, Aasimar, Goliath, Changeling, Orc) = 78.
	 * RHW adds 3 (Hexblood, Lupin, Reborn); Dhampir|RHW has no `edition` and
	 * stays out (D194).
	 */
	species: {
		XPHB: 34,
		MPMM: 35,
		EFA: 9,
		RHW: 3,
		SCC: 0, // Owlin|SCC has no `edition`, dropped by the same filter as Dhampir (D199)
		GriffonsSaddlebag2: 2, // homebrew Etherean + Geleton (D365)
	},
	backgrounds: {
		XPHB: 16,
		EFA: 17,
		RHW: 4,
		SCC: 0, // EXCLUDED_BACKGROUND_SOURCES in extract-data.js (D199)
		FRHoF: 0, // same (D201)
	},
	// classes.json holds classes AND subclasses, so these are the combined
	// per-book totals: 13 classes + 102 subclasses = 115 entries.
	// D194: 19 XGE/TCE subclasses reprinted into XPHB/EFA/RHW are dropped
	// now that removeSuperseded matches the 4-part subclass uid.
	classes: {
		XPHB: 60, // 12 classes + 48 subclasses
		XGE: 25,
		TCE: 16,
		EFA: 6, // 1 class (Artificer) + 5 subclasses
		RHW: 7,
		FRHoF: 8, // subclasses only; Bladesinging|TCE (17 -> 16) drops as reprinted (D201)
		GriffonsSaddlebag2: 7, // homebrew subclasses only (D365)
	},
	// TCE dropped from 47 to 38: nine TCE optional features were superseded
	// by their XPHB reprint (removeSuperseded).
	"optional-features": {
		XPHB: 58,
		TCE: 38,
		XGE: 20,
		EFA: 4,
	},
	// `item` + `baseitem` only — `itemGroup` is deliberately not output.
	// TCE (84->80) and XGE (43->3) both dropped: items superseded by a newer
	// reprint we also keep (mostly XGE -> XDMG) are now removed.
	// PHB is one entry only: the Spellbook the Wizard's starting equipment names
	// (NAMED_STARTING_EQUIPMENT_ITEMS), not the 2014 book joining the allowlist.
	items: {
		XDMG: 593,
		XPHB: 217,
		TCE: 80,
		XGE: 3,
		EFA: 6,
		RHW: 2,
		SCC: 18,
		FRHoF: 27, // 24 items + 3 baseitems (instruments); faction trinkets kept (D201)
		PHB: 1,
	},
	// Languages ship in a single book today, so this is just the total.
	languages: {
		XPHB: 19,
		FRHoF: 0, // EXCLUDED_LANGUAGE_SOURCES in extract-data.js (D201)
	},
	// The {#itemEntry} description templates from items-base.json, filtered to
	// ALLOWED_SOURCES (DMG 2014 and WBtW dropped). 7 XDMG + 1 TCE.
	"item-entries": {
		XDMG: 7,
		TCE: 1,
	},
	// D67: XMM beasts up to CR 6, plus the 8 forms Pact of the Chain names
	// (7 of which are not Beasts), and nothing else — so this is the total.
	beasts: {
		XMM: 96,
	},
};

/*
 * Beasts come from XMM only (D67), which is deliberately NOT in
 * ALLOWED_SOURCES — the rest of that book stays out of every category.
 */
const BEAST_SOURCE = "XMM";
const BEAST_MAX_CR = 6;

// Must match BEAST_KEPT_FIELDS' mandatory half in extract-data.js: the fields
// no beast stat block can be played without.
const REQUIRED_BEAST_FIELDS = [
	"name",
	"source",
	"size",
	"type",
	"cr",
	"crNumber",
	"ac",
	"hp",
	"speed",
	"str",
	"dex",
	"con",
	"int",
	"wis",
	"cha",
	"action",
];

/*
 * The beasts Find Familiar names in its own spell text. If a filter change
 * ever drops one of these the spell becomes uncastable as written, so they
 * are asserted by name rather than by count.
 */
const FIND_FAMILIAR_BEASTS = [
	"Bat",
	"Cat",
	"Frog",
	"Hawk",
	"Lizard",
	"Octopus",
	"Owl",
	"Rat",
	"Raven",
	"Spider",
	"Weasel",
];

/*
 * The special familiar forms Pact of the Chain names in its own text. Seven of
 * the eight are not Beasts, so they are in the file only because the extractor
 * names them — a type-filter change would drop them silently, and the
 * invocation would be hollow. Kept in step with PACT_OF_THE_CHAIN_FORMS in
 * scripts/extract-data.js.
 */
/*
 * The items a class's or background's starting equipment NAMES that the source
 * filter would otherwise drop — extraction's second, name-based intake for
 * items (the same shape D72 gave creatures). Kept in step with
 * NAMED_STARTING_EQUIPMENT_ITEMS in scripts/extract-data.js. Without the
 * Spellbook every Wizard carries an item reference that cannot resolve.
 */
const NAMED_STARTING_EQUIPMENT_ITEMS = [{ name: "Spellbook", source: "PHB" }];

/*
 * The ten rings whose attunement the extraction restores (D80/D68) — the XDMG
 * data omits it and the 2024 book requires it. Kept in step with
 * ATTUNEMENT_RESTORED_ITEMS in scripts/extract-data.js. Without this check an
 * extraction change could drop the correction and every ring would silently
 * start granting its resistance unattuned.
 */
const ATTUNEMENT_RESTORED_ITEMS = [
	{ name: "Ring of Acid Resistance", source: "XDMG" },
	{ name: "Ring of Cold Resistance", source: "XDMG" },
	{ name: "Ring of Fire Resistance", source: "XDMG" },
	{ name: "Ring of Force Resistance", source: "XDMG" },
	{ name: "Ring of Lightning Resistance", source: "XDMG" },
	{ name: "Ring of Necrotic Resistance", source: "XDMG" },
	{ name: "Ring of Poison Resistance", source: "XDMG" },
	{ name: "Ring of Psychic Resistance", source: "XDMG" },
	{ name: "Ring of Radiant Resistance", source: "XDMG" },
	{ name: "Ring of Thunder Resistance", source: "XDMG" },
];

const PACT_OF_THE_CHAIN_FORMS = [
	"Imp",
	"Pseudodragon",
	"Quasit",
	"Skeleton",
	"Slaad Tadpole",
	"Sphinx of Wonder",
	"Sprite",
	"Venomous Snake",
];

/*
 * D93/D95 — the hand-written per-level hit-point bonus table in
 * src/calculation/maxHitPoints.ts (HIT_POINT_BONUS_RULES). Kept here as a
 * plain name list, not imported, so this script stays independent of the
 * TypeScript build; if a name changes there without changing here, the
 * "resolves to exactly one entry" check below catches it.
 */
const HIT_POINT_BONUS_TABLE_NAMES = ["Tough", "Dwarven Toughness", "Draconic Resilience", "Boon of Fortitude"];

/*
 * The full set of entries a phrase scan for "hit point maximum" (in any of its
 * three phrasings) finds across feats.json, species.json, class-features.json,
 * subclass-features.json and optional-features.json (scripts/investigate-hp-bonus-guard.js,
 * consumed — see docs/REPORT.md for the session that ran it). Nine total: the
 * three real per-level bonuses above, plus six that use the phrase without
 * raising the maximum by a fixed or per-level amount —
 *
 *   Arcane Ward          the maximum belongs to the ward, not the character
 *   Preserve Life        a healing cap expressed as a share of the maximum
 *   Boon of Recovery     healing computed from the maximum
 *   Unearthly Recovery   healing computed from the maximum
 *   Searing Vengeance     healing computed from the maximum (the XGE copy left
 *                         with its superseded subclass, D194)
 *   Boon of Fortitude    a real but ONE-OFF +40, now the table's fourth row (D404)
 *
 * A candidate outside this set is a hit point source nobody has classified
 * yet; a known one that vanishes means a name or a book changed underneath
 * the table. Either way the bonus table in maxHitPoints.ts needs a human look,
 * not a silent update here.
 */
const KNOWN_HIT_POINT_MAXIMUM_CANDIDATES = [
	"feats.json: Tough|XPHB",
	"feats.json: Boon of Fortitude|XPHB",
	"feats.json: Boon of Recovery|XPHB",
	"subclass-features.json: Unearthly Recovery|XGE",
	"subclass-features.json: Searing Vengeance|XPHB",
	"subclass-features.json: Preserve Life|XPHB",
	"subclass-features.json: Draconic Resilience|XPHB",
	"subclass-features.json: Arcane Ward|XPHB",
	"species.json (trait): Dwarven Toughness (Dwarf|XPHB)",
];

// The three phrasings a hit-point-maximum rule is written in, tried case-insensitively.
const HIT_POINT_MAXIMUM_PHRASES = [/hit points? maximum/i, /maximum hit points?/i, /hp max/i];

// Valid values for a language's `type` field.
const VALID_LANGUAGE_TYPES = ["standard", "rare"];

// Feature files are checked on total size rather than per-book, because a
// feature's own source is not what decides whether it is kept.
// 279 -> 302 and 465 -> 786: extraction now also collects features reached
// only via a ref* node inside another feature's text, not just the
// classFeatureIds/subclassFeatureIds lists (see docs/DATA.md, "Traps").
// 786 -> 685 (D194): +44 RHW, -145 of the 19 superseded subclasses.
const EXPECTED_FEATURE_TOTALS = {
	"class-features": 302,
	"subclass-features": 782, // D201: +56 FRHoF, -7 Bladesinging|TCE; D365: +46 GriffonsSaddlebag2; D386: +2 split Channel Divinity options
};

// Fields every class / subclass must carry for character building to work.
const REQUIRED_CLASS_FIELDS = ["name", "source", "hd", "proficiency", "startingProficiencies", "classFeatures"];
const REQUIRED_SUBCLASS_FIELDS = ["className", "classSource", "shortName", "subclassFeatures"];

/*
 * The fields a 2024 background must carry, because they are where a
 * character's ability increases and origin feat come from.
 */
const REQUIRED_BACKGROUND_FIELDS = ["ability", "feats"];

// Never print more than this many examples of the same kind of failure.
const MAX_EXAMPLES_PER_CHECK = 10;

/* ============================================================================
 * SECTION 2 — THE CHECK RECORDER
 * ----------------------------------------------------------------------------
 * A tiny helper object that remembers every check we ran and whether it
 * passed, so we can print a tidy summary at the end.
 * ==========================================================================*/

const results = {
	passed: 0,
	failed: 0,
};

/*
 * Records a check that either fully passed or produced a list of failures.
 *
 * checkName  — a short description shown to you
 * failures   — an array of { label, detail } describing what went wrong.
 *              An empty array means the check passed.
 */
function recordCheck(checkName, failures) {
	if (failures.length === 0) {
		results.passed++;
		console.log(`  PASS  ${checkName}`);
		return;
	}

	results.failed++;
	console.log(`  FAIL  ${checkName} — ${failures.length} problem(s)`);

	// Show at most MAX_EXAMPLES_PER_CHECK of them, then say how many remain.
	const shown = failures.slice(0, MAX_EXAMPLES_PER_CHECK);
	for (const failure of shown) {
		console.log(`          - ${failure.label}: ${failure.detail}`);
	}
	const remaining = failures.length - shown.length;
	if (remaining > 0) console.log(`          ...and ${remaining} more.`);
}

/*
 * Records a simple yes/no check (used for the expected-count assertions).
 */
function recordSimpleCheck(checkName, isPass, actualVsExpected) {
	if (isPass) {
		results.passed++;
		console.log(`  PASS  ${checkName} (${actualVsExpected})`);
	} else {
		results.failed++;
		console.log(`  FAIL  ${checkName} (${actualVsExpected})`);
	}
}

/* ============================================================================
 * SECTION 3 — SMALL HELPERS
 * ==========================================================================*/

// Reads one of our generated JSON files.
function readJson(filePath) {
	return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

/*
 * A short human-readable label for an entry, used in failure messages so you
 * can tell which record is the problem.
 */
function describeEntry(entry, index) {
	const name = entry && entry.name ? entry.name : "(no name)";
	const source = entry && entry.source ? entry.source : "(no source)";
	return `#${index} "${name}" (${source})`;
}

/*
 * Searches a value and everything nested inside it for a given key name.
 * Returns true as soon as it finds one.
 *
 * We need this because a leftover `_copy` might be buried deep inside an
 * entry, not just sitting at the top level.
 */
function containsKeyDeep(value, keyName) {
	if (Array.isArray(value)) {
		return value.some((item) => containsKeyDeep(item, keyName));
	}
	if (value !== null && typeof value === "object") {
		if (Object.prototype.hasOwnProperty.call(value, keyName)) return true;
		return Object.values(value).some((inner) => containsKeyDeep(inner, keyName));
	}
	// Strings, numbers, booleans and null cannot contain keys.
	return false;
}

/* ============================================================================
 * SECTION 4 — CHECKS THAT APPLY TO EVERY CATEGORY
 * ----------------------------------------------------------------------------
 * These four are reused by every category validator you add later.
 * ==========================================================================*/

// CHECK 1 — no leftover templating keys anywhere in the output.
// `keyNames` lets a category ask for extra keys to be checked (spells also
// check `_versions`).
function checkNoLeftoverCopyKeys(entries, categoryName, keyNames = ["_copy", "_mod"]) {
	for (const keyName of keyNames) {
		const failures = [];
		entries.forEach((entry, index) => {
			if (containsKeyDeep(entry, keyName)) {
				failures.push({
					label: describeEntry(entry, index),
					detail: `still contains a "${keyName}" key somewhere inside it`,
				});
			}
		});
		recordCheck(`${categoryName}: no leftover "${keyName}" keys`, failures);
	}
}

// CHECK 2 — every entry's source is one we allow.
// `exceptions` holds "name|source" keys that are in the file for a reason
// other than their book — today, items a feature names (see
// NAMED_STARTING_EQUIPMENT_ITEMS).
function checkSourcesAllowed(entries, categoryName, exceptions = new Set()) {
	const failures = [];
	entries.forEach((entry, index) => {
		if (exceptions.has(`${entry.name}|${entry.source}`)) return;
		if (!ALLOWED_SOURCES.includes(entry.source)) {
			failures.push({
				label: describeEntry(entry, index),
				detail: `source "${entry.source}" is not in the allowed list`,
			});
		}
	});
	recordCheck(`${categoryName}: all sources allowed`, failures);
}

// CHECK 3 — no two entries share the same name AND source.
function checkNoDuplicates(entries, categoryName) {
	const failures = [];
	const seen = new Map(); // "name|source" -> index we first saw it at

	entries.forEach((entry, index) => {
		const key = `${entry.name}|${entry.source}`;
		if (seen.has(key)) {
			failures.push({
				label: describeEntry(entry, index),
				detail: `duplicate of entry #${seen.get(key)} (same name + source)`,
			});
		} else {
			seen.set(key, index);
		}
	});

	recordCheck(`${categoryName}: no duplicate name+source`, failures);
}

// CHECK 4 — every entry has a real name and a non-empty `entries` array.
function checkNameAndEntries(entries, categoryName) {
	const failures = [];

	entries.forEach((entry, index) => {
		if (typeof entry.name !== "string" || entry.name.trim() === "") {
			failures.push({
				label: describeEntry(entry, index),
				detail: `name is missing or empty (got ${JSON.stringify(entry.name)})`,
			});
		}
		if (!Array.isArray(entry.entries) || entry.entries.length === 0) {
			failures.push({
				label: describeEntry(entry, index),
				detail: `"entries" is missing or empty (got ${JSON.stringify(entry.entries)})`,
			});
		}
	});

	recordCheck(`${categoryName}: name and entries present`, failures);
}

/*
 * Splits a "Name|Source" reprintedAs target the same way extract-data.js
 * does, for the same reason: no default source is implied.
 */
function splitReprintTarget(target) {
	const separatorIndex = target.lastIndexOf("|");
	if (separatorIndex === -1) return { name: target, source: "" };
	return { name: target.slice(0, separatorIndex), source: target.slice(separatorIndex + 1) };
}

/*
 * CHECK 5 (shared) — no entry should still be superseded by a kept reprint.
 *
 * extract-data.js's removeSuperseded() is supposed to drop an entry whose
 * OWN `reprintedAs` points at another entry we also kept. If one slipped
 * through, this catches it.
 *
 * A `reprintedAs` target's name matching the entry's OWN name is what marks
 * it as describing THIS entry's reprint. A `_versions` variant (e.g. MPMM
 * Aasimar's "Necrotic Shroud" sub-entries) can carry a `reprintedAs`
 * inherited from its PARENT, whose target names the parent instead — that
 * is a different entry's business, not a leftover duplicate of this one, so
 * it is correctly not flagged here. See extract-data.js's long comment on
 * removeSuperseded for the full story (NOTES.md, "Nine species names occur
 * twice").
 */
function checkNoSupersededDuplicates(entries, categoryName) {
	const keptKeys = new Set(entries.map((entry) => `${entry.name}|${entry.source}`));
	// A subclass's reprintedAs is its 4-part uid, never "name|source" (D194).
	const subclassKey = (entry) => `${entry.shortName}|${entry.className}|${entry.classSource}|${entry.source}`.toLowerCase();
	const keptSubclassKeys = new Set(entries.filter((entry) => entry.entryType === "subclass").map(subclassKey));
	const failures = [];

	entries.forEach((entry, index) => {
		const targets = []
			.concat(entry.reprintedAs || [])
			.map((target) => (typeof target === "string" ? target : target && target.uid))
			.filter(Boolean);

		for (const target of targets) {
			if (entry.entryType === "subclass") {
				if (keptSubclassKeys.has(target.toLowerCase())) {
					failures.push({
						label: describeEntry(entry, index),
						detail: `still present alongside its reprint "${target}" — removeSuperseded should have dropped it`,
					});
				}
				continue;
			}
			const { name, source } = splitReprintTarget(target);
			if (name !== entry.name) continue; // describes a parent, not this entry
			if (keptKeys.has(`${name}|${source}`)) {
				failures.push({
					label: describeEntry(entry, index),
					detail: `still present alongside its reprint "${target}" — removeSuperseded should have dropped it`,
				});
			}
		}
	});

	recordCheck(`${categoryName}: no leftover superseded duplicates`, failures);
}

// CHECK 6 — the number of entries from each book matches what we expect.
function checkExpectedCounts(entries, categoryName) {
	const expected = EXPECTED_COUNTS[categoryName];
	if (!expected) return; // no expectations configured for this category

	// Count how many entries we actually got from each book.
	const actual = {};
	for (const entry of entries) {
		actual[entry.source] = (actual[entry.source] || 0) + 1;
	}

	for (const source of Object.keys(expected)) {
		const expectedCount = expected[source];
		const actualCount = actual[source] || 0;
		recordSimpleCheck(
			`${categoryName}: ${source} count`,
			actualCount === expectedCount,
			`actual ${actualCount}, expected ${expectedCount}`,
		);
	}
}

/* ============================================================================
 * SECTION 5 — CATEGORY VALIDATORS
 * ==========================================================================*/

function validateFeats() {
	const filePath = path.join(OUTPUT_DIR, "feats.json");
	console.log("\n--- feats.json ---");

	if (!fs.existsSync(filePath)) {
		results.failed++;
		console.log(`  FAIL  file not found: ${filePath}`);
		console.log("        Run `node scripts/extract-data.js` first.");
		return;
	}

	const entries = readJson(filePath);

	if (!Array.isArray(entries)) {
		results.failed++;
		console.log("  FAIL  file does not contain a JSON array at the top level");
		return;
	}

	console.log(`  (${entries.length} entries loaded)`);

	// The four checks every category gets.
	checkNoLeftoverCopyKeys(entries, "feats");
	checkSourcesAllowed(entries, "feats");
	checkNoDuplicates(entries, "feats");
	checkNameAndEntries(entries, "feats");
	checkNoSupersededDuplicates(entries, "feats");

	// CHECK 5 — feats specifically must have a valid `category`.
	const categoryFailures = [];
	entries.forEach((entry, index) => {
		if (entry.category === undefined || entry.category === null) {
			categoryFailures.push({
				label: describeEntry(entry, index),
				detail: "has no \"category\" field at all",
			});
		} else if (!VALID_FEAT_CATEGORIES.includes(entry.category)) {
			categoryFailures.push({
				label: describeEntry(entry, index),
				detail: `category "${entry.category}" is not one of ${VALID_FEAT_CATEGORIES.join(", ")}`,
			});
		}
	});
	recordCheck("feats: every feat has a valid category", categoryFailures);

	const sccFeatNames = entries.filter((entry) => entry.source === "SCC").map((entry) => entry.name).sort();
	recordSimpleCheck(
		"feats: SCC feats are exactly Strixhaven Initiate and Mascot (D199, D200)",
		JSON.stringify(sccFeatNames) === JSON.stringify(SCC_HIDDEN_FEATS),
		`actual ${sccFeatNames.join(", ")}, expected ${SCC_HIDDEN_FEATS.join(", ")}`,
	);

	const frhofCategories = new Set(entries.filter((entry) => entry.source === "FRHoF").map((entry) => entry.category));
	recordSimpleCheck(
		"feats: FRHoF feats are only Epic Boons and General (no category O — D201)",
		[...frhofCategories].every((category) => category === "EB" || category === "G"),
		`actual categories ${[...frhofCategories].join(", ")}`,
	);

	// The expected per-book counts.
	checkExpectedCounts(entries, "feats");
}

function validateSpells() {
	const filePath = path.join(OUTPUT_DIR, "spells.json");
	console.log("\n--- spells.json ---");

	if (!fs.existsSync(filePath)) {
		results.failed++;
		console.log(`  FAIL  file not found: ${filePath}`);
		console.log("        Run `node scripts/extract-data.js` first.");
		return;
	}

	const entries = readJson(filePath);

	if (!Array.isArray(entries)) {
		results.failed++;
		console.log("  FAIL  file does not contain a JSON array at the top level");
		return;
	}

	console.log(`  (${entries.length} entries loaded)`);

	// Shared checks. Spells also get `_versions` checked.
	checkNoLeftoverCopyKeys(entries, "spells", ["_copy", "_mod", "_versions"]);
	checkSourcesAllowed(entries, "spells");
	checkNoDuplicates(entries, "spells");
	checkNoSupersededDuplicates(entries, "spells");

	/*
	 * Every spell needs the fields a character sheet actually reads.
	 * `level` gets an extra check because it must be a whole number from 0
	 * (a cantrip) to 9.
	 */
	const fieldFailures = [];
	entries.forEach((entry, index) => {
		const label = describeEntry(entry, index);

		if (typeof entry.name !== "string" || entry.name.trim() === "") {
			fieldFailures.push({ label, detail: `name is missing or empty (got ${JSON.stringify(entry.name)})` });
		}

		if (typeof entry.level !== "number" || !Number.isInteger(entry.level) || entry.level < 0 || entry.level > 9) {
			fieldFailures.push({ label, detail: `level must be a whole number 0-9 (got ${JSON.stringify(entry.level)})` });
		}

		if (typeof entry.school !== "string" || entry.school.trim() === "") {
			fieldFailures.push({ label, detail: `school is missing or empty (got ${JSON.stringify(entry.school)})` });
		}

		// These two must be non-empty arrays.
		for (const prop of ["time", "duration", "entries"]) {
			if (!Array.isArray(entry[prop]) || entry[prop].length === 0) {
				fieldFailures.push({ label, detail: `"${prop}" is missing or empty` });
			}
		}

		// These two must be objects.
		for (const prop of ["range", "components"]) {
			if (entry[prop] === null || typeof entry[prop] !== "object" || Array.isArray(entry[prop])) {
				fieldFailures.push({ label, detail: `"${prop}" is missing or is not an object` });
			}
		}
	});
	recordCheck("spells: required fields present and well-formed", fieldFailures);

	/*
	 * `availableTo` is the class-availability information we attached during
	 * extraction. Every spell must have it, with all five lists present.
	 */
	const availabilityFailures = [];
	const AVAILABILITY_LISTS = ["classes", "classVariants", "subclasses", "feats", "optionalFeatures"];
	entries.forEach((entry, index) => {
		const label = describeEntry(entry, index);

		if (entry.availableTo === null || typeof entry.availableTo !== "object" || Array.isArray(entry.availableTo)) {
			availabilityFailures.push({ label, detail: `"availableTo" is missing or is not an object` });
			return;
		}
		for (const listName of AVAILABILITY_LISTS) {
			if (!Array.isArray(entry.availableTo[listName])) {
				availabilityFailures.push({ label, detail: `availableTo.${listName} is missing or not an array` });
			}
		}
	});
	recordCheck("spells: availableTo present on every spell", availabilityFailures);

	// Kept in step with SPELL_SCALE_CORRECTIONS in extract-data.js (D206/D68).
	const scaleFailures = [{ name: "Ice Storm", source: "XPHB", tag: "{@scaledamage 2d10|4-9|1d10}" }]
		.filter((c) => !JSON.stringify(entries.find((e) => e.name === c.name && e.source === c.source)?.entriesHigherLevel ?? null).includes(c.tag))
		.map((c) => ({ label: `"${c.name}|${c.source}"`, detail: `entriesHigherLevel lacks the corrected ${c.tag} (D206)` }));
	recordCheck("spells: corrected scale tags present", scaleFailures);

	// Kept in step with SPELL_ROLL_CORRECTIONS in extract-data.js (D488).
	const rollFailures = [
		{ name: "Conjure Fey", field: "spellAttack", expected: ["M"] },
		{ name: "Banishing Smite", field: "savingThrow", expected: ["charisma"] },
		{ name: "Earthquake", field: "savingThrow", expected: ["dexterity"] },
		{ name: "Symbol", field: "savingThrow", expected: ["constitution", "wisdom"] },
	]
		.map((c) => ({ ...c, found: entries.find((e) => e.name === c.name && e.source === "XPHB")?.[c.field] ?? null }))
		.filter((c) => JSON.stringify(c.found) !== JSON.stringify(c.expected))
		.map((c) => ({ label: `"${c.name}|XPHB"`, detail: `${c.field} is ${JSON.stringify(c.found)}, its text says ${JSON.stringify(c.expected)} (D488)` }));
	recordCheck("spells: corrected attack and save fields", rollFailures);

	checkExpectedCounts(entries, "spells");
}

function validateSpecies() {
	const filePath = path.join(OUTPUT_DIR, "species.json");
	console.log("\n--- species.json ---");

	if (!fs.existsSync(filePath)) {
		results.failed++;
		console.log(`  FAIL  file not found: ${filePath}`);
		console.log("        Run `node scripts/extract-data.js` first.");
		return;
	}

	const entries = readJson(filePath);

	if (!Array.isArray(entries)) {
		results.failed++;
		console.log("  FAIL  file does not contain a JSON array at the top level");
		return;
	}

	console.log(`  (${entries.length} entries loaded)`);

	// Species use every templating mechanism we support, so check for all of
	// them — including the template form.
	checkNoLeftoverCopyKeys(entries, "species", [
		"_copy",
		"_mod",
		"_versions",
		"_abstract",
		"_implementations",
	]);

	// MPMM is already part of ALLOWED_SOURCES, so this covers the
	// "allowed list plus MPMM" requirement.
	checkSourcesAllowed(entries, "species");
	checkNoDuplicates(entries, "species");
	checkNameAndEntries(entries, "species");
	checkNoSupersededDuplicates(entries, "species");

	// Every entry must name its book.
	const sourceFailures = [];
	entries.forEach((entry, index) => {
		if (typeof entry.source !== "string" || entry.source.trim() === "") {
			sourceFailures.push({
				label: describeEntry(entry, index),
				detail: `source is missing or empty (got ${JSON.stringify(entry.source)})`,
			});
		}
	});
	recordCheck("species: source present", sourceFailures);

	/*
	 * Under 2024 rules a species never grants ability score increases —
	 * those come from the background. Any surviving `ability` field would
	 * risk being applied twice.
	 */
	const abilityFailures = [];
	entries.forEach((entry, index) => {
		if (entry.ability !== undefined) {
			abilityFailures.push({
				label: describeEntry(entry, index),
				detail: `still has an "ability" field: ${JSON.stringify(entry.ability)}`,
			});
		}
	});
	recordCheck("species: no ability field", abilityFailures);

	// D478: races.json writes the Abyssal Tiefling's Darkvision as 120, its own text (and the book) says 60.
	const abyssal = entries.find((entry) => entry.name === "Tiefling; Abyssal Legacy" && entry.source === "XPHB");
	recordCheck(
		"species: Abyssal Tiefling Darkvision is 60",
		abyssal?.darkvision === 60 ? [] : [{ label: "Tiefling; Abyssal Legacy", detail: `expected 60, found ${abyssal?.darkvision}` }],
	);

	checkExpectedCounts(entries, "species");
}

function validateBackgrounds() {
	const filePath = path.join(OUTPUT_DIR, "backgrounds.json");
	console.log("\n--- backgrounds.json ---");

	if (!fs.existsSync(filePath)) {
		results.failed++;
		console.log(`  FAIL  file not found: ${filePath}`);
		console.log("        Run `node scripts/extract-data.js` first.");
		return;
	}

	const entries = readJson(filePath);

	if (!Array.isArray(entries)) {
		results.failed++;
		console.log("  FAIL  file does not contain a JSON array at the top level");
		return;
	}

	console.log(`  (${entries.length} entries loaded)`);

	checkNoLeftoverCopyKeys(entries, "backgrounds", [
		"_copy",
		"_mod",
		"_versions",
		"_abstract",
		"_implementations",
	]);
	checkSourcesAllowed(entries, "backgrounds");
	checkNoDuplicates(entries, "backgrounds");
	checkNameAndEntries(entries, "backgrounds");
	checkNoSupersededDuplicates(entries, "backgrounds");

	/*
	 * A 2024 background is where the character's ability score increases and
	 * origin feat come from. If either field were missing, character creation
	 * would silently produce a weaker character, so this gets its own check.
	 *
	 * Only XPHB entries are required to have them — other books may print
	 * backgrounds that work differently.
	 */
	const originFailures = [];
	const xphbEntries = entries.filter((entry) => entry.source === "XPHB");
	for (const field of REQUIRED_BACKGROUND_FIELDS) {
		xphbEntries.forEach((entry) => {
			const value = entry[field];
			const isMissing = value === undefined || value === null || (Array.isArray(value) && value.length === 0);
			if (isMissing) {
				originFailures.push({
					label: `"${entry.name}" (${entry.source})`,
					detail: `missing or empty "${field}" — a 2024 background must have it`,
				});
			}
		});
	}
	recordCheck(
		`backgrounds: all ${xphbEntries.length} XPHB entries have ${REQUIRED_BACKGROUND_FIELDS.map((f) => `"${f}"`).join(" and ")}`,
		originFailures,
	);

	checkExpectedCounts(entries, "backgrounds");
}

function validateLanguages() {
	console.log("\n--- languages.json ---");

	const entries = loadOutputFile("languages.json");
	if (!entries) return;

	console.log(`  (${entries.length} entries loaded)`);

	// Languages carry no `entries` array (see extract-data.js), so the shared
	// checkNameAndEntries check does not apply here.
	checkNoLeftoverCopyKeys(entries, "languages");
	checkSourcesAllowed(entries, "languages");
	checkNoDuplicates(entries, "languages");
	checkNoSupersededDuplicates(entries, "languages");

	const nameFailures = [];
	entries.forEach((entry, index) => {
		if (typeof entry.name !== "string" || entry.name.trim() === "") {
			nameFailures.push({
				label: describeEntry(entry, index),
				detail: `name is missing or empty (got ${JSON.stringify(entry.name)})`,
			});
		}
	});
	recordCheck("languages: name present", nameFailures);

	// CHECK — every language's `type` must be one of the values 5etools uses.
	const typeFailures = [];
	entries.forEach((entry, index) => {
		if (!VALID_LANGUAGE_TYPES.includes(entry.type)) {
			typeFailures.push({
				label: describeEntry(entry, index),
				detail: `type "${entry.type}" is not one of ${VALID_LANGUAGE_TYPES.join(", ")}`,
			});
		}
	});
	recordCheck("languages: every language has a valid type", typeFailures);

	checkExpectedCounts(entries, "languages");
}

function validateBeasts() {
	console.log("\n--- beasts.json ---");

	const entries = loadOutputFile("beasts.json");
	if (!entries) return;

	console.log(`  (${entries.length} entries loaded)`);

	recordSimpleCheck("beasts: file is not empty", entries.length > 0, `${entries.length} entries`);

	// Beasts carry no `entries` array — their text lives in trait/action — so
	// the shared checkNameAndEntries does not apply.
	checkNoLeftoverCopyKeys(entries, "beasts");
	checkNoDuplicates(entries, "beasts");

	const fieldFailures = [];
	entries.forEach((entry, index) => {
		for (const field of REQUIRED_BEAST_FIELDS) {
			const value = entry[field];
			const isMissing = value === undefined || value === null || (Array.isArray(value) && value.length === 0);
			if (isMissing) {
				fieldFailures.push({
					label: describeEntry(entry, index),
					detail: `missing or empty "${field}" — a playable stat block must have it`,
				});
			}
		}
	});
	recordCheck(`beasts: every entry has all ${REQUIRED_BEAST_FIELDS.length} stat-block fields`, fieldFailures);

	// CHECK — the CR cap from D67. `crNumber` is the sortable form; a fraction
	// CR arrives as a display string ("1/4") and must not be compared raw.
	const crFailures = [];
	entries.forEach((entry, index) => {
		if (typeof entry.crNumber !== "number" || Number.isNaN(entry.crNumber)) {
			crFailures.push({ label: describeEntry(entry, index), detail: `crNumber is not a number (got ${JSON.stringify(entry.crNumber)})` });
			return;
		}
		if (entry.crNumber > BEAST_MAX_CR) {
			crFailures.push({ label: describeEntry(entry, index), detail: `CR ${entry.cr} exceeds the cap of ${BEAST_MAX_CR}` });
		}
	});
	recordCheck(`beasts: no entry above CR ${BEAST_MAX_CR}`, crFailures);

	const sourceFailures = [];
	entries.forEach((entry, index) => {
		if (entry.source !== BEAST_SOURCE) {
			sourceFailures.push({ label: describeEntry(entry, index), detail: `source "${entry.source}" is not ${BEAST_SOURCE}` });
		}
	});
	recordCheck(`beasts: every entry comes from ${BEAST_SOURCE}`, sourceFailures);

	// Every entry is a Beast EXCEPT the forms a feature names — nothing else
	// gets in on type alone (D67).
	const typeFailures = [];
	entries.forEach((entry, index) => {
		const types = [].concat(entry.type);
		const isBeast = types.some((value) => (typeof value === "string" ? value === "beast" : Boolean(value) && value.type === "beast"));
		if (!isBeast && !entry.pactOfTheChain) {
			typeFailures.push({ label: describeEntry(entry, index), detail: `type ${JSON.stringify(entry.type)} is not beast, and no feature names it` });
		}
	});
	recordCheck("beasts: every entry is of type beast or a named familiar form", typeFailures);

	const names = new Set(entries.map((entry) => entry.name));
	const familiarFailures = FIND_FAMILIAR_BEASTS.filter((name) => !names.has(name)).map((name) => ({
		label: `"${name}"`,
		detail: "named in the Find Familiar spell text but absent from the beast pool",
	}));
	recordCheck(`beasts: all ${FIND_FAMILIAR_BEASTS.length} Find Familiar beasts are present`, familiarFailures);

	const chainFailures = PACT_OF_THE_CHAIN_FORMS.filter((name) => !names.has(name)).map((name) => ({
		label: `"${name}"`,
		detail: "named in the Pact of the Chain invocation text but absent from the beast pool",
	}));
	recordCheck(`beasts: all ${PACT_OF_THE_CHAIN_FORMS.length} Pact of the Chain forms are present`, chainFailures);

	// The flag is what the app filters on, so it has to mark exactly the named
	// forms — no more (a stray flag would offer a form the invocation does not
	// grant) and no fewer (an unflagged one is invisible to the picker).
	const flagFailures = [];
	entries.forEach((entry, index) => {
		const named = PACT_OF_THE_CHAIN_FORMS.includes(entry.name);
		if (named && entry.pactOfTheChain !== true) {
			flagFailures.push({ label: describeEntry(entry, index), detail: "named by Pact of the Chain but not flagged pactOfTheChain" });
		}
		if (!named && entry.pactOfTheChain !== undefined) {
			flagFailures.push({ label: describeEntry(entry, index), detail: "flagged pactOfTheChain but the invocation does not name it" });
		}
	});
	recordCheck("beasts: the pactOfTheChain flag marks exactly the named forms", flagFailures);

	checkExpectedCounts(entries, "beasts");
}

const REQUIRED_MONSTER_FIELDS = ["name", "source", "size", "type", "ac", "hp", "str", "dex", "con", "int", "wis", "cha", "cr", "crNumber", "xp"];

// MON-1: monsters.json, legendary-groups.json and encounter-rules.json are checked together
// because each one's references point into another.
function validateMonsters() {
	console.log("\n--- monsters.json, legendary-groups.json, encounter-rules.json ---");

	const monsters = loadOutputFile("monsters.json");
	const groups = loadOutputFile("legendary-groups.json");
	const rulesPath = path.join(OUTPUT_DIR, "encounter-rules.json");
	const rules = fs.existsSync(rulesPath) ? readJson(rulesPath) : null;
	recordSimpleCheck("encounter-rules: file exists", rules !== null, rulesPath);
	if (!monsters || !groups || !rules) return;

	console.log(`  (${monsters.length} monsters, ${groups.length} legendary groups loaded)`);

	recordSimpleCheck("monsters: file is not empty", monsters.length > 0, `${monsters.length} entries`);
	recordSimpleCheck("legendary-groups: file is not empty", groups.length > 0, `${groups.length} entries`);
	checkNoLeftoverCopyKeys(monsters, "monsters");
	checkNoDuplicates(monsters, "monsters");
	checkNoLeftoverCopyKeys(groups, "legendary-groups");
	checkNoDuplicates(groups, "legendary-groups");

	const fieldFailures = [];
	monsters.forEach((entry, index) => {
		for (const field of REQUIRED_MONSTER_FIELDS) {
			const value = entry[field];
			if (value === undefined || value === null || (Array.isArray(value) && value.length === 0)) {
				fieldFailures.push({ label: describeEntry(entry, index), detail: `missing or empty "${field}"` });
			}
		}
	});
	recordCheck(`monsters: every entry has all ${REQUIRED_MONSTER_FIELDS.length} required fields`, fieldFailures);

	const attackFailures = [];
	monsters.forEach((entry, index) => {
		if (/\{@atkr? [^}]*\} [+-]?\d/.test(JSON.stringify(entry))) attackFailures.push({ label: describeEntry(entry, index), detail: "attack bonus outside {@hit}" });
	});
	recordCheck("monsters: every attack bonus is a {@hit} tag (D489)", attackFailures);

	const groupKeys = new Set(groups.map((group) => `${group.name}|${group.source}`));
	const groupFailures = [];
	monsters.forEach((entry, index) => {
		if (!entry.legendaryGroup) return;
		const key = `${entry.legendaryGroup.name}|${entry.legendaryGroup.source}`;
		if (!groupKeys.has(key)) groupFailures.push({ label: describeEntry(entry, index), detail: `legendaryGroup ${key} not in legendary-groups.json` });
	});
	recordCheck("monsters: every legendaryGroup reference resolves", groupFailures);

	const xpByCr = Array.isArray(rules.xpByCr) ? rules.xpByCr : [];
	const budget = Array.isArray(rules.xpBudgetPerCharacter) ? rules.xpBudgetPerCharacter : [];
	recordSimpleCheck("encounter-rules: xpByCr is not empty", xpByCr.length > 0, `${xpByCr.length} rows`);

	const crNumbers = new Set(xpByCr.map((row) => row.crNumber));
	const missingCr = [...new Set(monsters.map((entry) => entry.crNumber))].filter((crNumber) => !crNumbers.has(crNumber));
	recordCheck(
		"encounter-rules: xpByCr covers every crNumber in monsters.json",
		missingCr.map((crNumber) => ({ label: `crNumber ${crNumber}`, detail: "no row in xpByCr" })),
	);

	const levels = budget.map((row) => row.level).join(",");
	const expectedLevels = Array.from({ length: 20 }, (_, i) => i + 1).join(",");
	recordSimpleCheck("encounter-rules: budget has levels 1-20", levels === expectedLevels, `levels ${levels}`);

	// D439: the DMG 2014 table the NPC CR estimate reads must cover the same CR list the app counts XP by.
	const statsPath = path.join(OUTPUT_DIR, "cr-statistics.json");
	const stats = fs.existsSync(statsPath) ? readJson(statsPath) : null;
	recordSimpleCheck("cr-statistics: file exists", stats !== null, statsPath);
	if (!stats) return;
	recordSimpleCheck("cr-statistics: 34 rows", stats.length === 34, `${stats.length} rows`);
	const statCrs = stats.map((row) => row.cr).join(" ");
	const ruleCrs = xpByCr.map((row) => row.cr).join(" ");
	recordSimpleCheck("cr-statistics: CRs match encounter-rules xpByCr in order", statCrs === ruleCrs, statCrs === ruleCrs ? `${stats.length} CRs` : `${statCrs} vs ${ruleCrs}`);
	const fields = ["crNumber", "ac", "hpMin", "hpMax", "attackBonus", "dprMin", "dprMax", "saveDc"];
	const badRows = stats.filter((row) => fields.some((field) => typeof row[field] !== "number"));
	recordCheck("cr-statistics: every row has numeric fields", badRows.map((row) => ({ label: `CR ${row.cr}`, detail: "missing number" })));
}

/*
 * D187: XPHB only, via extract-data.js's own ACTIONS_SOURCE — not exported
 * from there, so the literal is repeated here.
 */
const ACTIONS_SOURCE = "XPHB";
const ACTIONS_EXPECTED_COUNT = 18;

function validateActions() {
	console.log("\n--- actions.json ---");

	const entries = loadOutputFile("actions.json");
	if (!entries) return;

	recordSimpleCheck(
		`actions: exactly ${ACTIONS_EXPECTED_COUNT} records`,
		entries.length === ACTIONS_EXPECTED_COUNT,
		`${entries.length} records, expected ${ACTIONS_EXPECTED_COUNT}`,
	);

	const sourceFailures = [];
	entries.forEach((entry, index) => {
		if (entry.source !== ACTIONS_SOURCE) {
			sourceFailures.push({ label: describeEntry(entry, index), detail: `source "${entry.source}" is not ${ACTIONS_SOURCE}` });
		}
	});
	recordCheck(`actions: every record comes from ${ACTIONS_SOURCE}`, sourceFailures);
}

const CONDITION_NAMES = [
	"Blinded", "Charmed", "Deafened", "Exhaustion", "Frightened", "Grappled", "Incapacitated", "Invisible",
	"Paralyzed", "Petrified", "Poisoned", "Prone", "Restrained", "Stunned", "Unconscious",
];

// R12, D214: XPHB only, the 15 rule texts the Conditions drawer shows.
function validateConditions() {
	console.log("\n--- conditions.json ---");

	const entries = loadOutputFile("conditions.json");
	if (!entries) return;

	recordSimpleCheck(
		`conditions: exactly ${CONDITION_NAMES.length} records`,
		entries.length === CONDITION_NAMES.length,
		`${entries.length} records, expected ${CONDITION_NAMES.length}`,
	);

	const names = entries.map((entry) => entry.name).sort();
	recordSimpleCheck(
		"conditions: the 15 known names, each once",
		JSON.stringify(names) === JSON.stringify([...CONDITION_NAMES].sort()),
		`got ${names.join(", ")}`,
	);

	const failures = [];
	entries.forEach((entry, index) => {
		if (entry.source !== "XPHB") failures.push({ label: describeEntry(entry, index), detail: `source "${entry.source}" is not XPHB` });
		if (!Array.isArray(entry.entries) || entry.entries.length === 0) failures.push({ label: describeEntry(entry, index), detail: "entries missing or empty" });
	});
	recordCheck("conditions: every record is XPHB with non-empty entries", failures);
}

const RULE_TEXT_NAMES = {
	variantrule: ["Armor Training", "Expertise", "Passive Perception", "Proficiency", "Saving Throw", "Skill", "Weapon"],
	sense: ["Blindsight", "Darkvision", "Tremorsense", "Truesight"],
	skill: [
		"Acrobatics", "Animal Handling", "Arcana", "Athletics", "Deception", "History", "Insight", "Intimidation",
		"Investigation", "Medicine", "Nature", "Perception", "Performance", "Persuasion", "Religion",
		"Sleight of Hand", "Stealth", "Survival",
	],
};

// R15, D223: the rule texts the Saves, Skills, Proficiencies and Senses drawers show.
function validateRuleTexts() {
	console.log("\n--- rules.json ---");

	// An object keyed by 5etools category, not an array, so loadOutputFile does not apply.
	const filePath = path.join(OUTPUT_DIR, "rules.json");
	if (!fs.existsSync(filePath)) {
		recordSimpleCheck("rules: rules.json exists", false, `not found: ${filePath}`);
		return;
	}
	const rules = readJson(filePath);

	for (const [key, expected] of Object.entries(RULE_TEXT_NAMES)) {
		const records = Array.isArray(rules[key]) ? rules[key] : [];
		const names = records.map((record) => record.name).sort();
		recordSimpleCheck(
			`rules: ${key} has the ${expected.length} expected names, each once`,
			JSON.stringify(names) === JSON.stringify(expected),
			`got ${names.join(", ")}`,
		);
		const failures = [];
		records.forEach((record, index) => {
			if (record.source !== "XPHB") failures.push({ label: describeEntry(record, index), detail: `source "${record.source}" is not XPHB` });
			if (!Array.isArray(record.entries) || record.entries.length === 0) failures.push({ label: describeEntry(record, index), detail: "entries missing or empty" });
		});
		recordCheck(`rules: every ${key} record is XPHB with non-empty entries`, failures);
	}
}

/* ============================================================================
 * SECTION 5b — CLASS VALIDATORS
 * ==========================================================================*/

// Loads one of our generated files, or records a failure and returns null.
function loadOutputFile(fileName) {
	const filePath = path.join(OUTPUT_DIR, fileName);
	if (!fs.existsSync(filePath)) {
		results.failed++;
		console.log(`  FAIL  file not found: ${filePath}`);
		console.log("        Run `node scripts/extract-data.js` first.");
		return null;
	}
	const entries = readJson(filePath);
	if (!Array.isArray(entries)) {
		results.failed++;
		console.log(`  FAIL  ${fileName} does not contain a JSON array at the top level`);
		return null;
	}
	return entries;
}

// Every feature must have a unique `id`, since the app builds a lookup from it.
function checkNoDuplicateIds(entries, categoryName) {
	const failures = [];
	const seen = new Map();
	entries.forEach((entry, index) => {
		if (typeof entry.id !== "string" || entry.id.trim() === "") {
			failures.push({ label: describeEntry(entry, index), detail: `missing or empty "id"` });
			return;
		}
		if (seen.has(entry.id)) {
			failures.push({ label: describeEntry(entry, index), detail: `duplicate id "${entry.id}" (first seen at #${seen.get(entry.id)})` });
		} else {
			seen.set(entry.id, index);
		}
	});
	recordCheck(`${categoryName}: every entry has a unique id`, failures);
}

function validateClasses() {
	console.log("\n--- classes.json + feature files ---");

	const classEntries = loadOutputFile("classes.json");
	const classFeatures = loadOutputFile("class-features.json");
	const subclassFeatures = loadOutputFile("subclass-features.json");
	if (!classEntries || !classFeatures || !subclassFeatures) return;

	const classes = classEntries.filter((entry) => entry.entryType === "class");
	const subclasses = classEntries.filter((entry) => entry.entryType === "subclass");
	console.log(`  (${classes.length} classes, ${subclasses.length} subclasses, ${classFeatures.length} class features, ${subclassFeatures.length} subclass features)`);

	// --- shared structural checks -------------------------------------------
	for (const [entries, name] of [
		[classEntries, "classes"],
		[classFeatures, "class-features"],
		[subclassFeatures, "subclass-features"],
	]) {
		checkNoLeftoverCopyKeys(entries, name, ["_copy", "_mod", "_versions", "_abstract", "_implementations"]);
		checkSourcesAllowed(entries, name);
	}

	checkNoDuplicateIds(classFeatures, "class-features");
	checkNoDuplicateIds(subclassFeatures, "subclass-features");

	/*
	 * Duplicate check for classes.json uses more than name+source: two
	 * different classes can each have a subclass of the same name, and the
	 * same subclass exists once per class edition.
	 */
	const dupFailures = [];
	const seenKeys = new Map();
	classEntries.forEach((entry, index) => {
		const key = [entry.entryType, entry.name, entry.source, entry.className || "", entry.classSource || ""].join("|").toLowerCase();
		if (seenKeys.has(key)) {
			dupFailures.push({ label: describeEntry(entry, index), detail: `duplicate of entry #${seenKeys.get(key)} (same type, name, source, class and class edition)` });
		} else {
			seenKeys.set(key, index);
		}
	});
	recordCheck("classes: no duplicate class/subclass entries", dupFailures);
	checkNoSupersededDuplicates(classEntries, "classes");

	// --- THE IMPORTANT ONE: reference integrity -----------------------------
	/*
	 * Every reference a class or subclass makes must resolve to a real entry
	 * in the feature files. If this fails, the app will render a class with
	 * missing features and no error, so it is checked explicitly.
	 */
	const knownFeatureIds = new Set([...classFeatures, ...subclassFeatures].map((entry) => entry.id));
	const danglingFailures = [];

	for (const entry of classEntries) {
		const ids = entry.entryType === "class" ? entry.classFeatureIds : entry.subclassFeatureIds;
		const originals = entry.entryType === "class" ? entry.classFeatures : entry.subclassFeatures;

		if (!Array.isArray(ids)) {
			danglingFailures.push({
				label: `"${entry.name}" (${entry.source})`,
				detail: `has no ${entry.entryType === "class" ? "classFeatureIds" : "subclassFeatureIds"} list`,
			});
			continue;
		}

		ids.forEach((id, position) => {
			if (knownFeatureIds.has(id)) return;
			const original = originals && originals[position];
			const originalText = typeof original === "string" ? original : JSON.stringify(original);
			danglingFailures.push({
				label: `"${entry.name}" (${entry.source})`,
				detail: `reference ${originalText} -> id "${id}" matches no feature entry`,
			});
		});
	}

	const totalReferences = classEntries.reduce(
		(sum, entry) => sum + ((entry.entryType === "class" ? entry.classFeatureIds : entry.subclassFeatureIds) || []).length,
		0,
	);
	recordCheck(`classes: all ${totalReferences} feature references resolve`, danglingFailures);

	// --- required fields ----------------------------------------------------
	const classFieldFailures = [];
	classes.forEach((entry, index) => {
		for (const field of REQUIRED_CLASS_FIELDS) {
			if (entry[field] === undefined || entry[field] === null) {
				classFieldFailures.push({ label: describeEntry(entry, index), detail: `missing required class field "${field}"` });
			}
		}
	});
	recordCheck(`classes: all ${classes.length} classes have ${REQUIRED_CLASS_FIELDS.join(", ")}`, classFieldFailures);

	const subclassFieldFailures = [];
	subclasses.forEach((entry, index) => {
		for (const field of REQUIRED_SUBCLASS_FIELDS) {
			if (entry[field] === undefined || entry[field] === null) {
				subclassFieldFailures.push({ label: describeEntry(entry, index), detail: `missing required subclass field "${field}"` });
			}
		}
	});
	recordCheck(`classes: all ${subclasses.length} subclasses have ${REQUIRED_SUBCLASS_FIELDS.join(", ")}`, subclassFieldFailures);

	/*
	 * D322 (M3): the app uses Wizard XPHB's own slot table as the multiclass
	 * table (DATA.md). The PHB multiclass table rows below are what that claim
	 * rests on, so a data update that changes them must fail here.
	 */
	const MULTICLASS_TABLE_ROWS = {
		1: [2, 0, 0, 0, 0, 0, 0, 0, 0],
		5: [4, 3, 2, 0, 0, 0, 0, 0, 0],
		19: [4, 3, 3, 3, 3, 2, 1, 1, 1],
		20: [4, 3, 3, 3, 3, 2, 2, 1, 1],
	};
	const wizard = classes.find((entry) => entry.name === "Wizard" && entry.source === "XPHB");
	const wizardRows = wizard && wizard.classTableGroups && wizard.classTableGroups.find((group) => group.rowsSpellProgression);
	const multiclassFailures = [];
	if (!wizardRows) {
		multiclassFailures.push({ label: "Wizard (XPHB)", detail: "has no rowsSpellProgression table" });
	} else {
		for (const [level, expected] of Object.entries(MULTICLASS_TABLE_ROWS)) {
			const row = wizardRows.rowsSpellProgression[Number(level) - 1] || [];
			const padded = Array.from({ length: 9 }, (_, i) => row[i] || 0);
			if (padded.join(",") !== expected.join(",")) {
				multiclassFailures.push({ label: `Wizard (XPHB) row ${level}`, detail: `actual ${padded.join("/")}, multiclass table ${expected.join("/")}` });
			}
		}
	}
	recordCheck("classes: Wizard XPHB slot rows 1, 5, 19, 20 equal the multiclass spellcaster table", multiclassFailures);

	// --- counts -------------------------------------------------------------
	checkExpectedCounts(classEntries, "classes");

	for (const [name, entries] of [["class-features", classFeatures], ["subclass-features", subclassFeatures]]) {
		const expected = EXPECTED_FEATURE_TOTALS[name];
		recordSimpleCheck(`${name}: total count`, entries.length === expected, `actual ${entries.length}, expected ${expected}`);
	}
}

function validateOptionalFeatures() {
	console.log("\n--- optional-features.json ---");

	const entries = loadOutputFile("optional-features.json");
	if (!entries) return;

	console.log(`  (${entries.length} entries loaded)`);

	checkNoLeftoverCopyKeys(entries, "optional-features", ["_copy", "_mod", "_versions", "_abstract", "_implementations"]);
	checkSourcesAllowed(entries, "optional-features");
	checkNoDuplicates(entries, "optional-features");
	checkNameAndEntries(entries, "optional-features");
	checkNoSupersededDuplicates(entries, "optional-features");

	// Each entry must have its featureType translated into readable text.
	const typeFailures = [];
	entries.forEach((entry, index) => {
		if (!Array.isArray(entry.featureTypeFull) || entry.featureTypeFull.length === 0) {
			typeFailures.push({ label: describeEntry(entry, index), detail: `missing or empty "featureTypeFull"` });
			return;
		}
		if (entry.featureTypeFull.length !== (entry.featureType || []).length) {
			typeFailures.push({
				label: describeEntry(entry, index),
				detail: `featureTypeFull has ${entry.featureTypeFull.length} item(s) but featureType has ${(entry.featureType || []).length}`,
			});
		}
	});
	recordCheck("optional-features: featureTypeFull present for every featureType", typeFailures);

	checkExpectedCounts(entries, "optional-features");
}

function validateItems() {
	console.log("\n--- items.json ---");

	const entries = loadOutputFile("items.json");
	if (!entries) return;

	console.log(`  (${entries.length} entries loaded)`);

	checkNoLeftoverCopyKeys(entries, "items", ["_copy", "_mod", "_versions", "_abstract", "_implementations"]);
	checkSourcesAllowed(entries, "items", new Set(NAMED_STARTING_EQUIPMENT_ITEMS.map((item) => `${item.name}|${item.source}`)));
	checkNoDuplicates(entries, "items");
	checkNoSupersededDuplicates(entries, "items");

	// The name-based intake is the only thing keeping these in the file; an
	// extraction change that drops one takes a class's own equipment with it.
	const namedFailures = NAMED_STARTING_EQUIPMENT_ITEMS.filter(
		(item) => !entries.some((entry) => entry.name === item.name && entry.source === item.source),
	).map((item) => ({
		label: `"${item.name}|${item.source}"`,
		detail: "named by a class's or background's starting equipment but absent from items.json",
	}));
	recordCheck(`items: all ${NAMED_STARTING_EQUIPMENT_ITEMS.length} items named by starting equipment are present`, namedFailures);

	// Each ring must be present AND carry the flag: an extraction that keeps the
	// item but loses the correction is the failure this guards against (D80).
	const attunementFailures = ATTUNEMENT_RESTORED_ITEMS.map((item) => {
		const entry = entries.find((candidate) => candidate.name === item.name && candidate.source === item.source);
		const label = `"${item.name}|${item.source}"`;
		if (!entry) return { label, detail: "absent from items.json" };
		if (entry.reqAttune !== true) return { label, detail: `reqAttune is ${JSON.stringify(entry.reqAttune)}, expected true (D80)` };
		return null;
	}).filter(Boolean);
	recordCheck(`items: all ${ATTUNEMENT_RESTORED_ITEMS.length} rings with restored attunement carry reqAttune`, attunementFailures);

	// D221: without abilityMax the app would have no cap for an additive ability item.
	const additive = entries.filter((entry) => isAdditiveAbility(entry.ability));
	const abilityMaxFailures = additive
		.filter((entry) => !Number.isInteger(entry.abilityMax))
		.map((entry) => ({ label: `"${entry.name}|${entry.source}"`, detail: "additive `ability` without `abilityMax` (no \"maximum of N\" in its text)" }));
	recordCheck(`items: all ${additive.length} items with an additive \`ability\` carry abilityMax`, abilityMaxFailures);

	// Every item needs a name and a source. Items deliberately do NOT need an
	// `entries` array — plenty of mundane gear has no descriptive text.
	const basicFailures = [];
	entries.forEach((entry, index) => {
		if (typeof entry.name !== "string" || entry.name.trim() === "") {
			basicFailures.push({ label: describeEntry(entry, index), detail: `name is missing or empty (got ${JSON.stringify(entry.name)})` });
		}
		if (typeof entry.source !== "string" || entry.source.trim() === "") {
			basicFailures.push({ label: describeEntry(entry, index), detail: `source is missing or empty (got ${JSON.stringify(entry.source)})` });
		}
	});
	recordCheck("items: name and source present", basicFailures);

	/*
	 * Wherever the source data carried a code, the readable version must have
	 * been worked out. `rarity` is checked for presence only, since it is
	 * already stored as plain words and needs no lookup.
	 */
	const resolvedFailures = [];
	entries.forEach((entry, index) => {
		const label = describeEntry(entry, index);

		if (entry.type !== undefined && entry.typeFull === undefined) {
			resolvedFailures.push({ label, detail: `has type "${entry.type}" but no resolved "typeFull"` });
		}
		if (entry.dmgType !== undefined && entry.dmgTypeFull === undefined) {
			resolvedFailures.push({ label, detail: `has dmgType "${entry.dmgType}" but no resolved "dmgTypeFull"` });
		}
		if (Array.isArray(entry.property) && !Array.isArray(entry.propertyFull)) {
			resolvedFailures.push({ label, detail: `has property ${JSON.stringify(entry.property)} but no resolved "propertyFull"` });
		}
		if (Array.isArray(entry.mastery) && !Array.isArray(entry.masteryFull)) {
			resolvedFailures.push({ label, detail: `has mastery ${JSON.stringify(entry.mastery)} but no resolved "masteryFull"` });
		}
		if (entry.rarity === undefined && entry.type !== undefined) {
			resolvedFailures.push({ label, detail: `has a type but no "rarity"` });
		}
	});
	recordCheck("items: type/rarity resolved wherever the source had one", resolvedFailures);

	/*
	 * A code that could not be looked up is passed through unchanged, so a
	 * resolved value identical to its raw code means the legend was missing
	 * an entry. This catches that.
	 */
	const unresolvedFailures = [];
	entries.forEach((entry, index) => {
		const label = describeEntry(entry, index);

		(entry.property || []).forEach((raw, position) => {
			const uid = typeof raw === "string" ? raw : raw && raw.uid;
			const resolved = (entry.propertyFull || [])[position];
			if (uid !== undefined && resolved === uid) {
				unresolvedFailures.push({ label, detail: `property code "${uid}" was not translated (no legend entry)` });
			}
		});

		(entry.mastery || []).forEach((raw, position) => {
			const uid = typeof raw === "string" ? raw : raw && raw.uid;
			const resolved = (entry.masteryFull || [])[position];
			if (uid !== undefined && resolved === uid) {
				unresolvedFailures.push({ label, detail: `mastery code "${uid}" was not translated (no legend entry)` });
			}
		});
	});
	recordCheck("items: no unknown codes left unresolved", unresolvedFailures);

	// The sheet pairs a weapon with its ammunition only through these two links
	// (src/inventory/ammunition.ts, DATA.md "Ammunition"). One that names no item
	// would show 0 ammunition forever with nothing to say why.
	const itemKeys = new Set(entries.map((entry) => `${entry.name}|${entry.source}`.toLowerCase()));
	const ammoLinkFailures = [];
	entries.forEach((entry, index) => {
		const label = describeEntry(entry, index);
		if (entry.ammoType !== undefined && !itemKeys.has(String(entry.ammoType).toLowerCase())) {
			ammoLinkFailures.push({ label, detail: `ammoType "${entry.ammoType}" names no item` });
		}
		const typeCode = typeof entry.type === "string" ? entry.type.split("|")[0] : undefined;
		if ((typeCode === "A" || typeCode === "AF") && Array.isArray(entry.packContents)) {
			for (const part of entry.packContents) {
				if (!part || typeof part.item !== "string" || !itemKeys.has(part.item.toLowerCase())) {
					ammoLinkFailures.push({ label, detail: `packContents entry ${JSON.stringify(part)} names no item` });
				}
			}
		}
	});
	recordCheck("items: every ammoType and ammunition packContents entry names an existing item", ammoLinkFailures);

	checkExpectedCounts(entries, "items");
}

/*
 * item-entries.json holds the shared `{#itemEntry}` description templates. The
 * guard that matters: every `{#itemEntry Name|Source}` reference in items.json
 * must resolve to one here, or the sheet prints the reference verbatim — the
 * bug this file exists to fix (slice g's {@-only markup survey missed it).
 */
function validateItemEntries() {
	console.log("\n--- item-entries.json ---");

	const entries = loadOutputFile("item-entries.json");
	if (!entries) return;

	console.log(`  (${entries.length} entries loaded)`);

	checkSourcesAllowed(entries, "item-entries");
	checkNoDuplicates(entries, "item-entries");

	const shapeFailures = [];
	entries.forEach((entry, index) => {
		const label = describeEntry(entry, index);
		if (typeof entry.name !== "string" || entry.name.trim() === "") {
			shapeFailures.push({ label, detail: `name is missing or empty (got ${JSON.stringify(entry.name)})` });
		}
		if (typeof entry.source !== "string" || entry.source.trim() === "") {
			shapeFailures.push({ label, detail: `source is missing or empty (got ${JSON.stringify(entry.source)})` });
		}
		if (!Array.isArray(entry.entriesTemplate) || entry.entriesTemplate.length === 0) {
			shapeFailures.push({ label, detail: `entriesTemplate is missing or empty (got ${JSON.stringify(entry.entriesTemplate)})` });
		}
	});
	recordCheck("item-entries: name, source and non-empty entriesTemplate present", shapeFailures);

	const items = loadOutputFile("items.json") || [];
	const templateKeys = new Set(entries.map((e) => `${String(e.name).toLowerCase()}|${String(e.source).toLowerCase()}`));
	const danglingFailures = [];
	const seen = new Set();
	for (const item of items) {
		const text = JSON.stringify(item.entries || []);
		for (const match of text.matchAll(/\{#itemEntry\s+([^}"]+)\}/g)) {
			const raw = match[1];
			if (seen.has(raw)) continue;
			seen.add(raw);
			const [name, src] = raw.split("|").map((part) => part.trim());
			const key = `${String(name).toLowerCase()}|${(src || "XDMG").toLowerCase()}`;
			if (!templateKeys.has(key)) {
				danglingFailures.push({ label: `"{#itemEntry ${raw}}"`, detail: `e.g. on ${item.name}|${item.source} — no matching template` });
			}
		}
	}
	recordCheck(`item-entries: every {#itemEntry} reference in items.json resolves (${seen.size} distinct)`, danglingFailures);

	checkExpectedCounts(entries, "item-entries");
}

/* ============================================================================
 * SECTION 5c — HIT POINT BONUS TABLE GUARD (D93/D95)
 * ----------------------------------------------------------------------------
 * Guards the hand-written HIT_POINT_BONUS_RULES table in
 * src/calculation/maxHitPoints.ts, per docs/DECISIONS.md D93: the table's
 * NAMES are checked against the data, and the phrase scan that originally
 * found them is re-run and pinned against a known set, so a future book
 * cannot add a fourth hit-point source without this failing.
 * ==========================================================================*/

// Collects every string found anywhere inside a value, however deeply nested.
function collectStringsDeep(value, out) {
	if (typeof value === "string") {
		out.push(value);
	} else if (Array.isArray(value)) {
		for (const item of value) collectStringsDeep(item, out);
	} else if (value !== null && typeof value === "object") {
		for (const v of Object.values(value)) collectStringsDeep(v, out);
	}
}

/*
 * 5etools markup splits a phrase apart — e.g. `{@variantrule Hit Points|XPHB}
 * maximum` reads as "Hit Points maximum" only once the tag is stripped to its
 * display text. Searching the raw text finds 2 of the 10 real hits
 * (scripts/investigate-hp-bonus-guard.js; also recorded in docs/DATA.md) —
 * stripping first is not optional polish, it is the difference between a
 * check that works and one that silently misses 80% of its targets.
 */
// D277: src/markup/tags.ts REFERENCE_TAGS — the segment holding the display override; other tags show the first.
const TAG_DISPLAY_INDEX = Object.assign(
	Object.fromEntries(["action", "class", "condition", "creature", "deck", "feat", "hazard", "item", "itemMastery", "itemProperty", "language", "object", "optfeature", "race", "sense", "skill", "spell", "status", "table", "variantrule"].map((tag) => [tag, 2])),
	{ deity: 3, subclass: 4, quickref: 4, classFeature: 5, subclassFeature: 7 },
);

function stripEtoolsTags(text) {
	return text.replace(/\{@(\w+)\s+([^}]*)\}/g, (_, tag, body) => {
		const args = body.split("|");
		return args[TAG_DISPLAY_INDEX[tag] ?? 0] || args[0];
	});
}

function plainTextOfEntry(entry) {
	const strings = [];
	collectStringsDeep(entry.entries, strings);
	return stripEtoolsTags(strings.join(" \n "));
}

function mentionsHitPointMaximum(text) {
	return HIT_POINT_MAXIMUM_PHRASES.some((phrase) => phrase.test(text));
}

/*
 * A species trait's name lives on a child of the species entry's own
 * top-level `entries`, not on the species entry itself — mirrors
 * src/sheet/speciesTraitNames.ts exactly, so the two stay in step.
 */
function collectSpeciesTraits(speciesEntries) {
	const traits = [];
	for (const species of speciesEntries) {
		if (!Array.isArray(species.entries)) continue;
		for (const child of species.entries) {
			if (child && typeof child === "object" && !Array.isArray(child) && typeof child.name === "string") {
				traits.push({ name: child.name, parentName: species.name, parentSource: species.source, entry: child });
			}
		}
	}
	return traits;
}

function validateHitPointBonusTable() {
	console.log("\n--- hit point bonus table guard (D93/D95) ---");

	const feats = loadOutputFile("feats.json");
	const species = loadOutputFile("species.json");
	const classFeatures = loadOutputFile("class-features.json");
	const subclassFeatures = loadOutputFile("subclass-features.json");
	const optionalFeatures = loadOutputFile("optional-features.json");
	if (!feats || !species || !classFeatures || !subclassFeatures || !optionalFeatures) return;

	const speciesTraits = collectSpeciesTraits(species);

	// --- CHECK 1: every table name resolves to exactly one entry ------------
	// The bonus table only ever reads feature names from these four pools —
	// granted class/subclass features, taken feats, species traits — never from
	// optional-features.json (see maxHitPoints.ts's own doc comment).
	const resolveFailures = [];
	for (const name of HIT_POINT_BONUS_TABLE_NAMES) {
		const matches = [
			...feats.filter((e) => e.name === name).map((e) => `feats.json: ${e.name}|${e.source}`),
			...speciesTraits.filter((t) => t.name === name).map((t) => `species.json (trait): ${t.name} (on ${t.parentName}|${t.parentSource})`),
			...classFeatures.filter((e) => e.name === name).map((e) => `class-features.json: ${e.name}|${e.source} (id ${e.id})`),
			...subclassFeatures.filter((e) => e.name === name).map((e) => `subclass-features.json: ${e.name}|${e.source} (id ${e.id})`),
		];
		if (matches.length === 0) {
			resolveFailures.push({
				label: `"${name}"`,
				detail: "matches no feat, species trait, class feature or subclass feature — HIT_POINT_BONUS_RULES in src/calculation/maxHitPoints.ts is now silently losing this bonus and needs a human look",
			});
		} else if (matches.length > 1) {
			resolveFailures.push({
				label: `"${name}"`,
				detail: `matches ${matches.length} entries, expected exactly 1 — HIT_POINT_BONUS_RULES in src/calculation/maxHitPoints.ts cannot tell which one it means: ${matches.join("; ")}`,
			});
		}
	}
	recordCheck(`hit point bonus table: all ${HIT_POINT_BONUS_TABLE_NAMES.length} names resolve to exactly one entry`, resolveFailures);

	// --- CHECK 2: the phrase-scan candidate set is still the known ten ------
	const candidates = new Set();
	for (const entry of feats) {
		if (mentionsHitPointMaximum(plainTextOfEntry(entry))) candidates.add(`feats.json: ${entry.name}|${entry.source}`);
	}
	for (const entry of classFeatures) {
		if (mentionsHitPointMaximum(plainTextOfEntry(entry))) candidates.add(`class-features.json: ${entry.name}|${entry.source}`);
	}
	for (const entry of subclassFeatures) {
		if (mentionsHitPointMaximum(plainTextOfEntry(entry))) candidates.add(`subclass-features.json: ${entry.name}|${entry.source}`);
	}
	for (const entry of optionalFeatures) {
		if (mentionsHitPointMaximum(plainTextOfEntry(entry))) candidates.add(`optional-features.json: ${entry.name}|${entry.source}`);
	}
	for (const trait of speciesTraits) {
		if (mentionsHitPointMaximum(plainTextOfEntry(trait.entry))) candidates.add(`species.json (trait): ${trait.name} (${trait.parentName}|${trait.parentSource})`);
	}

	const known = new Set(KNOWN_HIT_POINT_MAXIMUM_CANDIDATES);
	const candidateFailures = [];
	for (const candidate of candidates) {
		if (!known.has(candidate)) {
			candidateFailures.push({
				label: candidate,
				detail: "mentions a hit point maximum but is not one of the 10 known candidates — a new hit point source may have appeared; HIT_POINT_BONUS_RULES in src/calculation/maxHitPoints.ts needs a human decision on whether it belongs in the table",
			});
		}
	}
	for (const expected of known) {
		if (!candidates.has(expected)) {
			candidateFailures.push({
				label: expected,
				detail: "was a known hit-point-maximum candidate and no longer matches the phrase scan — its name, source or text may have changed; re-check HIT_POINT_BONUS_RULES in src/calculation/maxHitPoints.ts and the known set in scripts/validate-data.js",
			});
		}
	}
	recordCheck(`hit point bonus table: phrase-scan candidates still match the known ${known.size}`, candidateFailures);
}

/*
 * Runs check-dangling-refs.js (cross-file reference integrity — prerequisites,
 * granted features, class progressions, etc.) and folds its result into this
 * script's pass/fail totals.
 */
function validateDanglingRefs() {
	console.log("\n--- check-dangling-refs.js ---");
	const scriptPath = path.join(__dirname, "check-dangling-refs.js");
	try {
		const output = execFileSync(process.execPath, [scriptPath], { encoding: "utf8" });
		console.log(output.trimEnd());
		results.passed++;
	} catch (error) {
		if (error.stdout) console.log(error.stdout.trimEnd());
		if (error.stderr) console.log(error.stderr.trimEnd());
		results.failed++;
	}
}

/* ============================================================================
 * SECTION 6 — MAIN
 * ==========================================================================*/

function main() {
	console.log("=".repeat(64));
	console.log("Validating generated data");
	console.log("=".repeat(64));
	console.log(`Reading from: ${OUTPUT_DIR}`);

	// ---- Add one line per category here as you build them out. ----
	validateFeats();
	validateSpells();
	validateSpecies();
	validateBackgrounds();
	validateClasses();
	validateOptionalFeatures();
	validateItems();
	validateItemEntries();
	validateLanguages();
	validateBeasts();
	validateMonsters();
	validateActions();
	validateConditions();
	validateRuleTexts();
	validateHitPointBonusTable();
	validateDanglingRefs();
	// ---------------------------------------------------------------

	const total = results.passed + results.failed;
	console.log(`\n${"=".repeat(64)}`);
	console.log(`Checks run:    ${total}`);
	console.log(`Passed:        ${results.passed}`);
	console.log(`Failed:        ${results.failed}`);
	console.log("=".repeat(64));

	if (results.failed > 0) {
		console.log("\nVALIDATION FAILED");
		// A non-zero exit code is how a program says "I finished badly".
		process.exit(1);
	}
	console.log("\nVALIDATION PASSED");
}

main();
