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
check("theory count >= 36", arr(theory.theories, 36));
check("theory families listed", arr(theory.families, 5));
const theoryNames = new Set();
let theoryFields = true, theoryDupes = false;
for (const t of theory.theories || []) {
  if (theoryNames.has(t.name.toLowerCase())) theoryDupes = true;
  theoryNames.add(String(t.name || "").toLowerCase());
  if (!(nonEmpty(t.name) && nonEmpty(t.family) && nonEmpty(t.dates) &&
        nonEmpty(t.overview) && arr(t.coreQuestions, 3) &&
        arr(t.thinkers, 3) &&
        arr(t.strengths, 2) && arr(t.limitations, 2) &&
        arr(t.howToApply, 4) && t.workedExample &&
        nonEmpty(t.workedExample.work) && nonEmpty(t.workedExample.reading) &&
        nonEmpty(t.examTip))) theoryFields = false;
  const allT = [];
  for (const th of t.thinkers || []) {
    if (!(nonEmpty(th.name) && nonEmpty(th.works) && nonEmpty(th.contribution) &&
          nonEmpty(th.application) && arr(th.terms, 3))) theoryFields = false;
    for (const k of th.terms || []) allT.push(k);
  }
  for (const k of t.sharedTerms || []) allT.push(k);
  if (allT.length < 10 || !arr(t.keyConcepts, 4) || !arr(t.suggestedReadings, 3) || !arr(t.deepDives, 2)) theoryFields = false;
  const termNames = new Set();
  for (const k of allT) {
    if (!(nonEmpty(k.term) && nonEmpty(k.definition))) theoryFields = false;
    const tn = String(k.term || "").toLowerCase();
    if (termNames.has(tn)) theoryFields = false;
    termNames.add(tn);
  }
  for (const d of t.deepDives || []) {
    if (!(nonEmpty(d.title) && nonEmpty(d.note))) theoryFields = false;
    if (d.url) theoryFields = false;
  }
  for (const c of t.keyConcepts || []) {
    if (!(nonEmpty(c.concept) && nonEmpty(c.explanation))) theoryFields = false;
  }
  for (const r of t.suggestedReadings || []) {
    if (!(nonEmpty(r.title) && /^https:\/\/www\.authormasoncarter\.com\//.test(r.url || ""))) theoryFields = false;
  }
  if ((theory.families || []).indexOf(t.family) === -1) theoryFields = false;
}
check("theory required fields", theoryFields);
check("theory no duplicates", !theoryDupes);
const psycho = (theory.theories || []).find(t => t.name === "Psychoanalytic Criticism");
const psychoTerms = psycho ? [...(psycho.thinkers||[]).flatMap(th=>th.terms||[]), ...(psycho.sharedTerms||[])] : [];
const defence12 = ["repression","denial","projection","displacement","rationalisation","regression","sublimation","reaction formation","intellectualisation","identification","introjection","undoing"];
check("psychoanalytic has all 12 defence mechanisms", !!psycho && defence12.every(name =>
  psychoTerms.some(k => String(k.term).toLowerCase() === name &&
    /defence mechanisms/i.test(k.group || ""))));
check("psychoanalytic dream terms", !!psycho && ["manifest content","latent content","dream-work","condensation","symbolisation","secondary revision","wish fulfilment","day residue"].every(name =>
  psychoTerms.some(k => String(k.term).toLowerCase() === name)));
check("psychoanalytic published articles linked", !!psycho &&
  (psycho.suggestedReadings || []).some(r => r.title === "The 12 Defence Mechanisms Explained" &&
    r.url === "https://www.authormasoncarter.com/2026/12/the-12-defence-mechanisms-explained.html") &&
  (psycho.suggestedReadings || []).some(r => r.title === "Freud's Dream Interpretation: Key Terms Explained" &&
    r.url === "https://www.authormasoncarter.com/2026/12/freuds-dream-interpretation-key-terms.html") &&
  !(psycho.deepDives || []).some(d => /12 Defence Mechanisms|Dream Interpretation/.test(d.title)));
const totalTerms = (theory.theories || []).reduce((n,t) => n + (t.thinkers||[]).reduce((m,th)=>m+(th.terms||[]).length,0) + (t.sharedTerms||[]).length, 0);
const totalDives = (theory.theories || []).reduce((n,t) => n + (t.deepDives || []).length, 0);
check("theory key terms total >= 600", totalTerms >= 600);
check("theory planned articles total >= 80", totalDives >= 80);
const majors = ["Freud","Lacan","Derrida","Foucault","Gramsci","Bookchin","Butler","Said","Kristeva","Bakhtin","Genette","Eagleton","Spivak","Fanon","Haraway","Sedgwick","Berlant","Morton","Bennett"];
let majorsOk = true;
for (const t of theory.theories || []) for (const th of t.thinkers || []) {
  if (majors.some(m => th.name.indexOf(m) !== -1) && (th.terms || []).length < 8) majorsOk = false;
}
check("major thinkers have 8+ terms", majorsOk);
const lacan = psycho && (psycho.thinkers || []).find(th => /Lacan/.test(th.name));
check("lacan comprehensive", !!lacan && lacan.terms.length >= 20 &&
  ["mirror stage","objet petit a","jouissance","sexuation","borromean knot","sinthome","anamorphosis"].every(n =>
    lacan.terms.some(k => k.term.toLowerCase().indexOf(n) !== -1)));
check("lacan published and planned articles", !!psycho &&
  psycho.suggestedReadings.some(r => r.title === "Lacan's Mirror Stage Explained" &&
    r.url === "https://www.authormasoncarter.com/2026/12/lacans-mirror-stage-explained.html") &&
  !psycho.deepDives.some(d => d.title === "Lacan's Mirror Stage Explained") &&
  psycho.deepDives.some(d => d.title === "Objet Petit a and the Desire of the Mother"));

try {
  const sitemap = fs.readFileSync("/home/hatch/workspace/vocab-grammar/SITEMAP_INDEX.md", "utf8");
  const allowedPages = [
    "https://www.authormasoncarter.com/2026/08/the-essential-dictionary-of-literary_01306304483.html",
    "https://www.authormasoncarter.com/p/literary-movements.html",
    "https://www.authormasoncarter.com/p/history-of-english-literature.html",
    "https://www.authormasoncarter.com/p/class-with-mason-school-of-literary.html"
  ];
  let slugsOk = true;
  for (const t of theory.theories || []) {
    for (const r of t.suggestedReadings || []) {
      if (allowedPages.indexOf(r.url) !== -1) continue;
      const slug = r.url.replace("https://www.authormasoncarter.com/", "").replace(/\.html$/, "");
      if (sitemap.indexOf("- " + slug) === -1) slugsOk = false;
    }
  }
  check("theory suggested readings in sitemap index", slugsOk);
} catch (e) { check("theory suggested readings sitemap read (" + e.message + ")", false); }
check("theory app has no dictionary term links",
  fs.readFileSync(path.join(ROOT, "theory/app.js"), "utf8").indexOf("essential-dictionary") === -1);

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

/* Movements suggested readings link to articles already on the
   site, plus planned articles named per movement for
   later publication. Every reading slug must exist in the sitemap
   index (or be an allowed resource page); planned items carry
   no URL. */
let moveReadingTotal = 0, moveDiveTotal = 0;
let moveReadingsOk = true, moveDivesOk = true;
for (const m of movements.movements || []) {
  if (!arr(m.suggestedReadings, 3) || m.suggestedReadings.length > 6) moveReadingsOk = false;
  const urls = new Set();
  for (const r of m.suggestedReadings || []) {
    moveReadingTotal++;
    if (!(nonEmpty(r.title) &&
          /^https:\/\/www\.authormasoncarter\.com\//.test(r.url || ""))) moveReadingsOk = false;
    if (urls.has(r.url)) moveReadingsOk = false;
    urls.add(r.url);
  }
  if (!arr(m.deepDives, 2) || m.deepDives.length > 4) moveDivesOk = false;
  for (const d of m.deepDives || []) {
    moveDiveTotal++;
    if (!(nonEmpty(d.title) && nonEmpty(d.note)) || d.url) moveDivesOk = false;
  }
}
check("movements suggested readings 3 to 6, well-formed, no duplicates per movement", moveReadingsOk);
check("movements reading total >= 117", moveReadingTotal >= 117);
check("movements planned articles 2 to 4 per movement, no URLs", moveDivesOk);
check("movements planned articles total >= 78", moveDiveTotal >= 78);
try {
  const sitemapMove = fs.readFileSync("/home/hatch/workspace/vocab-grammar/SITEMAP_INDEX.md", "utf8");
  const allowedMovePages = [
    "https://www.authormasoncarter.com/2026/08/the-essential-dictionary-of-literary_01306304483.html",
    "https://www.authormasoncarter.com/p/critical-literary-theory.html",
    "https://www.authormasoncarter.com/p/history-of-english-literature.html",
    "https://www.authormasoncarter.com/p/class-with-mason-school-of-literary.html"
  ];
  let moveSlugsOk = true;
  for (const m of movements.movements || []) {
    for (const r of m.suggestedReadings || []) {
      if (allowedMovePages.indexOf(r.url) !== -1) continue;
      const slug = r.url.replace("https://www.authormasoncarter.com/", "").replace(/\.html$/, "");
      if (sitemapMove.indexOf("- " + slug) === -1) moveSlugsOk = false;
    }
  }
  check("movements suggested readings in sitemap index", moveSlugsOk);
} catch (e) { check("movements sitemap read (" + e.message + ")", false); }
check("movements app renders suggested readings and planned articles sections",
  /Suggested readings on this site/.test(fs.readFileSync(path.join(ROOT, "movements/app.js"), "utf8")) &&
  /More articles coming to this site/.test(fs.readFileSync(path.join(ROOT, "movements/app.js"), "utf8")));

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

/* History links to articles already on the site, plus planned
   articles named per age for later publication. Every link slug
   must exist in the sitemap index; planned items carry no URL. */
let histLinkTotal = 0, histPlannedTotal = 0, histLinksOk = true, histPlannedOk = true;
const histLinkUrls = new Set();
for (const age of history.ages || []) {
  if (!arr(age.plannedArticles, 1) || age.plannedArticles.length > 3) histPlannedOk = false;
  for (const a of age.plannedArticles || []) {
    histPlannedTotal++;
    if (!(nonEmpty(a.title) && nonEmpty(a.note)) || a.url) histPlannedOk = false;
  }
  for (const sp of age.subPeriods || []) {
    if (!Array.isArray(sp.links)) { histLinksOk = false; continue; }
    for (const l of sp.links) {
      histLinkTotal++;
      if (!(nonEmpty(l.title) &&
            /^https:\/\/www\.authormasoncarter\.com\/\d{4}\/\d{2}\/[a-z0-9_\-]+\.html$/.test(l.url || ""))) histLinksOk = false;
      if (histLinkUrls.has(l.url)) histLinksOk = false;
      histLinkUrls.add(l.url);
    }
  }
}
check("history links well-formed, no duplicates", histLinksOk);
check("history link total >= 70", histLinkTotal >= 70);
check("history planned articles per age", histPlannedOk);
check("history planned total >= 18", histPlannedTotal >= 18);
try {
  const sitemapHist = fs.readFileSync("/home/hatch/workspace/vocab-grammar/SITEMAP_INDEX.md", "utf8");
  let histSlugsOk = true;
  for (const age of history.ages || []) {
    for (const sp of age.subPeriods || []) {
      for (const l of sp.links || []) {
        const slug = l.url.replace("https://www.authormasoncarter.com/", "").replace(/\.html$/, "");
        if (sitemapHist.indexOf("- " + slug) === -1) histSlugsOk = false;
      }
    }
  }
  check("history link slugs in sitemap index", histSlugsOk);
} catch (e) { check("history sitemap read (" + e.message + ")", false); }
check("history app renders read-on-site and planned articles sections",
  /Read on this site/.test(fs.readFileSync(path.join(ROOT, "history/app.js"), "utf8")) &&
  /More articles coming to this site/.test(fs.readFileSync(path.join(ROOT, "history/app.js"), "utf8")));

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

/* Owner banned phrase: planned articles sections must use plain
   wording. Scan every app script and widget shell. */
for (const rel of ["theory/app.js", "theory/widget.html",
                   "movements/app.js", "movements/widget.html",
                   "history/app.js", "history/widget.html"]) {
  const text = fs.readFileSync(path.join(ROOT, rel), "utf8");
  check("no banned phrase in " + rel, !/deep[\s-]dive/i.test(text));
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
  const byReading = m.searchMovements(movements.movements, "goblin market", "All", false, []);
  check("movements search by planned article title", byReading.length > 0 && /Pre-Raphaelites/.test(byReading[0].name));
  const byDive = m.searchMovements(movements.movements, "neuromancer", "All", false, []);
  check("movements search finds cyberpunk planned article", byDive.length > 0 && /Cyberpunk/.test(byDive[0].name));
} catch (e) { check("movements helpers load (" + e.message + ")", false); }

try {
  const h = require(path.join(ROOT, "history/app.js"));
  check("history helpers exported", typeof h.searchPeriods === "function" && typeof h.flattenPeriods === "function");
  const flat = h.flattenPeriods(history.ages);
  check("history flatten count", flat.length === subTotal);
  const hits = h.searchPeriods(flat, "shakespeare", "All", false, []);
  check("history search by writer", hits.length > 0);
} catch (e) { check("history helpers load (" + e.message + ")", false); }

/* ---------- Card grid and reader layout ---------- */
try {
  const css = fs.readFileSync(path.join(ROOT, "shared/apps.css"), "utf8");
  const mobile = css.slice(css.indexOf("@media (max-width:760px)"));
  check("css no gradients", !/linear-gradient|radial-gradient/.test(css));
  check("css cream ground", /--mc-ground:#fbf7e8/.test(css));
  check("css base font at least 17px", /\.mcapp-scope\{[^}]*font-size:17px/.test(css));
  check("css card grid auto-fill", /\.mcapp-grid\{display:grid;[^}]*repeat\(auto-fill,minmax\(210px,1fr\)\)/.test(css));
  check("css mobile grid two columns",
    /\.mcapp-grid\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/.test(mobile));
  check("css tile visual band and initial",
    /\.mcapp-tile-visual\{/.test(css) && /\.mcapp-tile-initial\{/.test(css));
  check("css tile footer quiet label", /\.mcapp-tile-foot\{/.test(css));
  check("css badges pill style", /\.mcapp-badge\{[^}]*border-radius:999px/.test(css));
  check("css tabs white warm border, active pale amber",
    /\.mcapp-tab\{[^}]*background:#fff;[^}]*border-radius:12px/.test(css) &&
    /\.mcapp-tab\.mcapp-on\{background:var\(--mc-sel\)/.test(css));
  check("css banner white card", /\.mcapp-banner\{background:#fff/.test(css));
  check("css brand pill and round buttons",
    /\.mcapp-brand\{/.test(css) && /\.mcapp-round-btn\{[^}]*border-radius:50%/.test(css));
  check("css reader column 710px", /\.mcapp-card\{max-width:710px/.test(css));
  check("css reader body 17.5px and 1.68 line height",
    /\.mcapp-card\{max-width:710px;[^}]*font-size:17\.5px; line-height:1\.68/.test(css));
  check("css mobile reader full width 20px padding",
    /\.mcapp-card\{max-width:none; padding:26px 20px 14px/.test(mobile));
  check("css reader head sticky", /\.mcapp-reader-head\{position:sticky/.test(css));
  check("css reader open hides app header and search",
    /\.mcapp-scope\.mcapp-reading \.mcapp-head,\s*\.mcapp-scope\.mcapp-reading \.mcapp-home\{display:none\}/.test(css));
  check("css reader fixed full width above everything",
    /\.mcapp-reader:not\(\[hidden\]\)\{position:fixed; inset:0; width:100%;\s*height:100%; height:100dvh; z-index:2147483000; overflow-y:auto/.test(css));
  check("css mobile reader fixed full width",
    /\.mcapp-reader:not\(\[hidden\]\)\{inset:0; width:100%; height:100dvh\}/.test(mobile));
  check("css embedded grid in page flow, not an overlay",
    /\.mcapp-embedded\{position:relative; display:block;/.test(css) &&
    !/\.mcapp-overlay/.test(css));
  check("css only reader state goes fixed above site top bar",
    /\.mcapp-scope\.mcapp-open\{position:fixed; inset:0; z-index:2147483000/.test(css));
  check("css loading line for embedded grid", /\.mcapp-loading\{/.test(css));
  check("css callout dashed border",
    /\.mcapp-hook,\.mcapp-callout\{border:1\.5px dashed/.test(css));
  check("css pager pills and counter",
    /\.mcapp-pager\{/.test(css) && /\.mcapp-pager-btn\{/.test(css) &&
    /\.mcapp-pager-count\{/.test(css));
  check("css term rows are dividers not cards",
    /\.mcapp-def\{border:none; border-top:1px solid/.test(css));
} catch (e) { check("css assertions load (" + e.message + ")", false); }

/* Each app renders the card grid, reader, badges and pager, and no
   longer uses the old two pane list layout. */
for (const rel of ["theory/app.js", "movements/app.js", "history/app.js"]) {
  const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
  check(rel + " renders card grid", /mcapp-grid/.test(src) && /mcapp-tile/.test(src));
  check(rel + " tile visual, badges and footer",
    /mcapp-tile-visual/.test(src) && /mcapp-badge/.test(src) &&
    /CLASS WITH MASON/.test(src));
  check(rel + " renders reader with sticky head actions",
    /mcapp-reader/.test(src) && /mcapp-reader-head/.test(src) &&
    /mcapp-round-btn/.test(src));
  check(rel + " pager previous next counter",
    /mcapp-pager/.test(src) && /Previous/.test(src) && /Next/.test(src) &&
    /of /.test(src));
  check(rel + " tabs and banner", /mcapp-tabs/.test(src) && /mcapp-banner/.test(src));
  check(rel + " brand pill header", /mcapp-brand/.test(src));
  check(rel + " no old panes layout", !/mcapp-panes|mcapp-list|mcapp-detail/.test(src));
  check(rel + " escape and arrow keys",
    /Escape/.test(src) && /ArrowLeft/.test(src) && /ArrowRight/.test(src));
  check(rel + " embedded, no app close X, reader X back to cards",
    /mcapp-embedded/.test(src) && !/Close the app/.test(src) &&
    /Back to cards/.test(src) &&
    !/aria-label="Close"/.test(src) && !/aria-label", "Close"/.test(src));
  check(rel + " launch scrolls to grid, close only closes reader",
    /function launch\(\) \{[\s\S]{0,220}scrollIntoView/.test(src) &&
    /function close\(\) \{\s*if \(state\.view === "reader"\)/.test(src));
  check(rel + " page scroll saved and restored around reader",
    /window\.pageYOffset/.test(src) && /window\.scrollTo\(0, state\.(savedHomeScroll|homeScroll)\)/.test(src));
  check(rel + " keys only handled inside app or reader",
    /state\.view !== "reader" && !app\.contains\(/.test(src));
  check(rel + " reader open covers app header and search",
    /mcapp-reading/.test(src) &&
    /state\.view === "reader"/.test(src));
  check(rel + " search shortcut does not reveal search in reader",
    !/state\.view === "reader"\) (returnHome|showHome)\([^)]*\);\s*(search|els\.q|els\.search)\.focus/.test(src));
  check(rel + " reader lifted to body above theme chrome, grid restored",
    /function liftForReader/.test(src) &&
    /document\.body\.appendChild\(app\)/.test(src) &&
    /function restoreEmbedded/.test(src) &&
    /app\.style\.position = ""/.test(src));
}
/* Reader X handlers return to the embedded grid in each app;
   Escape only acts in the reader, returning to the grid. */
{
  const theorySrc = fs.readFileSync(path.join(ROOT, "theory/app.js"), "utf8");
  const movementsSrc = fs.readFileSync(path.join(ROOT, "movements/app.js"), "utf8");
  const historySrc = fs.readFileSync(path.join(ROOT, "history/app.js"), "utf8");
  check("theory reader X returns home",
    /readerCloseBtn\.addEventListener\("click", function \(\) \{ returnHome\(true\); \}\)/.test(theorySrc));
  check("movements reader X returns home",
    /els\.readerClose\.addEventListener\("click", function \(\) \{ showHome\(true\); \}\)/.test(movementsSrc) &&
    !/els\.readerClose\.addEventListener\("click", close\)/.test(movementsSrc));
  check("history reader X returns home",
    /els\.readerClose\.addEventListener\("click", goBack\)/.test(historySrc));
  check("history reader X never closes app",
    !/els\.readerClose\.addEventListener\("click", close\)/.test(historySrc) &&
    !/els\.readerClose\.addEventListener\("click", function \(\) \{ close/.test(historySrc));
  check("history has no grid close button",
    !/history-close/.test(historySrc) && !/els\.close/.test(historySrc));
  check("history reader lifted with inline fixed top layer",
    /function liftForReader\(\) \{[\s\S]{0,300}app\.style\.position = "fixed"/.test(historySrc) &&
    /app\.style\.zIndex = "2147483000"/.test(historySrc) &&
    /document\.body\.appendChild\(app\)/.test(historySrc));
  check("history reader lifts, launch only scrolls to grid",
    /function openReader\(entry, list\) \{[\s\S]{0,500}liftForReader\(\);/.test(historySrc) &&
    !/function launch\(\) \{[\s\S]{0,200}liftForReader/.test(historySrc));
  check("history embedded classes match theory",
    /app\.classList\.add\("mcapp-scope", "mcapp-embedded"\)/.test(historySrc) &&
    /app\.classList\.add\("mcapp-scope", "mcapp-embedded"\)/.test(theorySrc));
  for (const [name, src] of [["theory", theorySrc], ["movements", movementsSrc], ["history", historySrc]]) {
    check(name + " escape only in reader, returns to grid",
      /Escape" && state\.view === "reader"/.test(src));
  }
  /* Widget shells: embedded grid first, then introduction, FAQ,
     credit, lazy loader with version placeholder, no launch card. */
  for (const [slug, version] of [["theory", "THEORY_VERSION"],
      ["movements", "MOVEMENTS_VERSION"], ["history", "HISTORY_VERSION"]]) {
    const w = fs.readFileSync(path.join(ROOT, slug + "/widget.html"), "utf8");
    check(slug + " widget embedded grid with loading line",
      new RegExp('id="' + slug + '-app" class="mcapp-scope mcapp-embedded"').test(w) &&
      new RegExp('id="' + slug + '-loading"').test(w) &&
      /Loading/.test(w));
    check(slug + " widget has no launch card or button",
      !/launch/i.test(w));
    check(slug + " widget grid first, intro heading FAQ and credit below",
      w.indexOf('id="' + slug + '-app"') < w.indexOf('id="' + slug + '-intro"') &&
      w.indexOf('id="' + slug + '-app"') < w.indexOf("<h2>") &&
      w.indexOf('id="' + slug + '-intro"') < w.indexOf('<details class="ac">') &&
      w.indexOf('<details class="ac">') < w.indexOf('id="' + slug + '-credit"'));
    check(slug + " widget lazy loader with version placeholder",
      new RegExp("var " + version + ' = "main"').test(w) &&
      /IntersectionObserver/.test(w) &&
      new RegExp("observe\\(box\\)").test(w) &&
      new RegExp(slug + "/app\\.js").test(w));
  }
}

console.log(passed + " passed, " + failed + " failed");
console.log("Counts: theory " + (theory.theories || []).length +
  ", movements " + (movements.movements || []).length +
  ", history ages " + (history.ages || []).length +
  ", sub-periods " + subTotal);
process.exit(failed ? 1 : 0);
