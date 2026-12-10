/* Tests for the Mason Carter study apps. Run: node test_apps.js
   Validates data counts, required fields, duplicates, credit blocks,
   dash rules and the pure search helpers exported by each app.js. */
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; }
  else { failed++; console.log("FAIL: " + name); }
}
function loadJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));
}
function nonEmpty(v) {
  return typeof v === "string" && v.trim().length > 0;
}
function arr(v, min) {
  return Array.isArray(v) && v.length >= min;
}

/* ---------- Theory ---------- */
const theory = loadJson("theory/data.json");
check("theory _meta credit", theory._meta && /Mason Carter \| Author \(authormasoncarter\.com\)/.test(theory._meta.credit || ""));
check("theory _meta licence", theory._meta && nonEmpty(theory._meta.license));
check("theory count >= 24", arr(theory.theories, 24));
check("theory families listed", arr(theory.families, 5));
const theoryNames = new Set();
let theoryFields = true, theoryDupes = false;
for (const t of theory.theories || []) {
  if (theoryNames.has(t.name.toLowerCase())) theoryDupes = true;
  theoryNames.add(String(t.name || "").toLowerCase());
  if (!(nonEmpty(t.name) && nonEmpty(t.family) && nonEmpty(t.dates) &&
        nonEmpty(t.overview) && arr(t.coreQuestions, 3) &&
        arr(t.keyThinkers, 3) && arr(t.keyTerms, 3) &&
        arr(t.strengths, 2) && arr(t.limitations, 2) &&
        arr(t.howToApply, 4) && t.workedExample &&
        nonEmpty(t.workedExample.work) && nonEmpty(t.workedExample.reading) &&
        nonEmpty(t.examTip))) theoryFields = false;
  for (const k of t.keyThinkers || []) {
    if (!(nonEmpty(k.name) && nonEmpty(k.work) && k.year)) theoryFields = false;
  }
  if ((theory.families || []).indexOf(t.family) === -1) theoryFields = false;
}
check("theory required fields", theoryFields);
check("theory no duplicates", !theoryDupes);

/* ---------- Movements ---------- */
const movements = loadJson("movements/data.json");
check("movements _meta credit", movements._meta && /Mason Carter \| Author \(authormasoncarter\.com\)/.test(movements._meta.credit || ""));
check("movements _meta licence", movements._meta && nonEmpty(movements._meta.license));
check("movements count >= 36", arr(movements.movements, 36));
check("movements periods listed", arr(movements.periods, 4));
const moveNames = new Set();
let moveFields = true, moveDupes = false, chronological = true, lastYear = -Infinity;
for (const m of movements.movements || []) {
  if (moveNames.has(m.name.toLowerCase())) moveDupes = true;
  moveNames.add(String(m.name || "").toLowerCase());
  if (typeof m.startYear === "number") {
    if (m.startYear < lastYear) chronological = false;
    lastYear = m.startYear;
  }
  if (!(nonEmpty(m.name) && nonEmpty(m.period) && nonEmpty(m.dates) &&
        nonEmpty(m.region) && nonEmpty(m.overview) && nonEmpty(m.philosophy) &&
        arr(m.characteristics, 4) && arr(m.keyAuthors, 3) &&
        arr(m.majorWorks, 3) && arr(m.themes, 3) &&
        nonEmpty(m.legacy) && nonEmpty(m.memoryHook))) moveFields = false;
  for (const w of m.majorWorks || []) {
    if (!(nonEmpty(w.title) && nonEmpty(w.author) && w.year)) moveFields = false;
  }
  if ((movements.periods || []).indexOf(m.period) === -1) moveFields = false;
}
check("movements required fields", moveFields);
check("movements no duplicates", !moveDupes);
check("movements chronological", chronological);

/* ---------- History ---------- */
const history = loadJson("history/data.json");
check("history _meta credit", history._meta && /Mason Carter \| Author \(authormasoncarter\.com\)/.test(history._meta.credit || ""));
check("history _meta licence", history._meta && nonEmpty(history._meta.license));
check("history ages = 9", Array.isArray(history.ages) && history.ages.length === 9);
let subTotal = 0, histFields = true;
const subNames = new Set();
let histDupes = false;
for (const age of history.ages || []) {
  if (!(nonEmpty(age.name) && nonEmpty(age.dates) && nonEmpty(age.summary) &&
        arr(age.subPeriods, 3))) histFields = false;
  for (const sp of age.subPeriods || []) {
    subTotal++;
    if (subNames.has(sp.name.toLowerCase())) histDupes = true;
    subNames.add(String(sp.name || "").toLowerCase());
    if (!(nonEmpty(sp.name) && nonEmpty(sp.dates) && nonEmpty(sp.summary) &&
          arr(sp.keyWriters, 3) && nonEmpty(sp.context) &&
          nonEmpty(sp.mnemonic) && nonEmpty(sp.didYouKnow))) histFields = false;
    for (const w of sp.keyWriters || []) {
      if (!(nonEmpty(w.name) && nonEmpty(w.work) && w.year)) histFields = false;
    }
  }
}
check("history sub-periods >= 36", subTotal >= 36);
check("history required fields", histFields);
check("history no duplicate sub-periods", !histDupes);

/* ---------- Dash scan across all app files ---------- */
const files = [
  "README.md", "shared/apps.css",
  "theory/data.json", "theory/app.js", "theory/widget.html",
  "movements/data.json", "movements/app.js", "movements/widget.html",
  "history/data.json", "history/app.js", "history/widget.html"
];
for (const rel of files) {
  const text = fs.readFileSync(path.join(ROOT, rel), "utf8");
  check("no em/en dash in " + rel, !/[\u2014\u2013]/.test(text));
  check("no Fullscreen API in " + rel, !/requestFullscreen|exitFullscreen|fullscreenElement/.test(text));
}

/* ---------- Search helper sanity ---------- */
try {
  const t = require(path.join(ROOT, "theory/app.js"));
  check("theory helpers exported", typeof t.searchTheories === "function");
  const hits = t.searchTheories(theory.theories, "deconstruction", "All", false, []);
  check("theory search finds deconstruction", hits.length > 0 && /deconstruction/i.test(hits[0].name));
  const byThinker = t.searchTheories(theory.theories, "derrida", "All", false, []);
  check("theory search by thinker", byThinker.length > 0);
} catch (e) { check("theory helpers load (" + e.message + ")", false); }

try {
  const m = require(path.join(ROOT, "movements/app.js"));
  check("movements helpers exported", typeof m.searchMovements === "function");
  const hits = m.searchMovements(movements.movements, "romanticism", "All", false, []);
  check("movements search finds romanticism", hits.length > 0 && /romantic/i.test(hits[0].name));
  const byAuthor = m.searchMovements(movements.movements, "woolf", "All", false, []);
  check("movements search by author", byAuthor.length > 0);
} catch (e) { check("movements helpers load (" + e.message + ")", false); }

try {
  const h = require(path.join(ROOT, "history/app.js"));
  check("history helpers exported", typeof h.searchPeriods === "function" && typeof h.flattenPeriods === "function");
  const flat = h.flattenPeriods(history.ages);
  check("history flatten count", flat.length === subTotal);
  const hits = h.searchPeriods(flat, "shakespeare", "All", false, []);
  check("history search by writer", hits.length > 0);
} catch (e) { check("history helpers load (" + e.message + ")", false); }

console.log(passed + " passed, " + failed + " failed");
console.log("Counts: theory " + (theory.theories || []).length +
  ", movements " + (movements.movements || []).length +
  ", history ages " + (history.ages || []).length +
  ", sub-periods " + subTotal);
process.exit(failed ? 1 : 0);
