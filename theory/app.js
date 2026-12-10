/* Critical Literary Theory: engine and interface.
   Theories live in theory/data.json in the mason-carter-apps repo and load
   lazily from jsDelivr, so the Blogger page stays a light shell. The app
   opens as an overlay full screen within the browser window; it never uses
   the Fullscreen API. Scoped under #theory-app with shared mcapp classes.
   Critical Literary Theory by Mason Carter | Author (authormasoncarter.com). */
(function () {
  "use strict";

  var VERSION = (typeof window !== "undefined" && window.THEORY_VERSION) || "main";
  var BASE = "https://cdn.jsdelivr.net/gh/Mushahid7734/mason-carter-apps@" + VERSION + "/";
  var FAV_KEY = "theory-favourites";
  var FALLBACK_CREDIT = "Critical Literary Theory by Mason Carter | Author (authormasoncarter.com)";

  /* ---------- pure helpers (also used by the Node tests) ---------- */

  function normalise(s) {
    return String(s || "")
      .toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/['’]/g, "")
      .trim();
  }

  function editDistance(a, b) {
    var m = a.length, n = b.length;
    if (Math.abs(m - n) > 2) return 99;
    var prev = [], cur = [], i, j;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur[0] = i;
      for (j = 1; j <= n; j++) {
        cur[j] = Math.min(
          prev[j] + 1,
          cur[j - 1] + 1,
          prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
        );
      }
      prev = cur.slice();
    }
    return prev[n];
  }

  function allTerms(entry) {
    var out = [];
    (entry.thinkers || []).forEach(function (thinker) {
      (thinker.terms || []).forEach(function (term) { out.push(term); });
    });
    (entry.sharedTerms || []).forEach(function (term) { out.push(term); });
    (entry.keyTerms || []).forEach(function (term) { out.push(term); });
    return out;
  }

  /* Score a theory against a query. Higher is better; 0 means no match.
     Name matches outrank thinker and key term matches, which outrank
     overview, family and worked example matches. A small fuzzy allowance
     forgives spelling slips in the name. */
  function scoreTheory(entry, query) {
    var q = normalise(query);
    if (!q) return 1;
    var name = normalise(entry.name);
    if (name === q) return 100;
    if (name.indexOf(q) === 0) return 90;
    var words = name.split(/[\s-]+/);
    var i;
    for (i = 0; i < words.length; i++) {
      if (words[i].indexOf(q) === 0) return 80;
    }
    if (name.indexOf(q) !== -1) return 70;
    var thinkers = entry.thinkers || entry.keyThinkers || [];
    for (i = 0; i < thinkers.length; i++) {
      if (normalise(thinkers[i].name).indexOf(q) !== -1) return 65;
      if (normalise(thinkers[i].works || thinkers[i].work).indexOf(q) !== -1) return 60;
      if (thinkers[i].contribution && normalise(thinkers[i].contribution).indexOf(q) !== -1) return 47;
      if (thinkers[i].application && normalise(thinkers[i].application).indexOf(q) !== -1) return 43;
    }
    var terms = allTerms(entry);
    for (i = 0; i < terms.length; i++) {
      if (normalise(terms[i].term).indexOf(q) !== -1) return 58;
      if (normalise(terms[i].definition).indexOf(q) !== -1) return 50;
    }
    for (i = 0; i < terms.length; i++) {
      if (terms[i].group && normalise(terms[i].group).indexOf(q) !== -1) return 52;
    }
    var dives = entry.deepDives || [];
    for (i = 0; i < dives.length; i++) {
      if (normalise(dives[i].title).indexOf(q) !== -1) return 49;
      if (dives[i].note && normalise(dives[i].note).indexOf(q) !== -1) return 44;
    }
    var concepts = entry.keyConcepts || [];
    for (i = 0; i < concepts.length; i++) {
      if (normalise(concepts[i].concept).indexOf(q) !== -1) return 57;
      if (normalise(concepts[i].explanation).indexOf(q) !== -1) return 48;
    }
    if (q.length >= 4) {
      for (i = 0; i < words.length; i++) {
        if (editDistance(words[i], q) <= (q.length >= 7 ? 2 : 1)) return 55;
      }
    }
    if (normalise(entry.family).indexOf(q) !== -1) return 45;
    if (normalise(entry.overview).indexOf(q) !== -1) return 40;
    if (entry.workedExample &&
        (normalise(entry.workedExample.work).indexOf(q) !== -1 ||
         normalise(entry.workedExample.author).indexOf(q) !== -1)) return 35;
    var questions = entry.coreQuestions || [];
    for (i = 0; i < questions.length; i++) {
      if (normalise(questions[i]).indexOf(q) !== -1) return 30;
    }
    return 0;
  }

  function searchTheories(theories, query, family, favouritesOnly, favourites) {
    var out = [];
    favourites = favourites || [];
    for (var i = 0; i < theories.length; i++) {
      var t = theories[i];
      if (family && family !== "All" && t.family !== family) continue;
      if (favouritesOnly && favourites.indexOf(t.name) === -1) continue;
      var score = scoreTheory(t, query);
      if (score > 0) out.push({ entry: t, score: score });
    }
    out.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return a.entry.name.localeCompare(b.entry.name);
    });
    return out.map(function (r) { return r.entry; });
  }

  /* Which theory the detail pane shows after the result list changes.
     keepSelection preserves the current theory when it is still in the
     list; otherwise the first result is shown. */
  function pickSelection(results, selected, keepSelection) {
    if (keepSelection && selected && results.indexOf(selected) !== -1) {
      return selected;
    }
    return results.length ? results[0] : null;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { normalise: normalise, scoreTheory: scoreTheory,
      searchTheories: searchTheories, pickSelection: pickSelection, allTerms: allTerms };
  }
  if (typeof document === "undefined") return;

  /* ---------- state ---------- */

  var app = document.getElementById("theory-app");
  if (!app) return;

  function loadFavourites() {
    try {
      var raw = window.localStorage.getItem(FAV_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function saveFavourites() {
    try {
      window.localStorage.setItem(FAV_KEY, JSON.stringify(state.favourites));
    } catch (e) { /* storage unavailable; favourites last for the session */ }
  }

  var state = {
    ready: false,
    loadError: false,
    meta: {},
    families: [],
    theories: [],
    query: "",
    family: "All",
    favouritesOnly: false,
    favourites: loadFavourites(),
    results: [],
    selected: null,
    readerList: [],
    view: "home",
    open: false,
    savedHomeScroll: 0,
    originName: null
  };

  /* Muted flat tones for the card visuals, chosen by family index. */
  var TONES = ["#7a8b6f", "#8a6d5c", "#5f7a8a", "#7d6b8a",
    "#a08a5a", "#6b8a7d", "#96685e", "#5c6b8a"];

  /* ---------- DOM skeleton ---------- */

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function safeFocus(node) {
    if (!node) return;
    try {
      node.focus({ preventScroll: true });
    } catch (e) {
      node.focus();
    }
  }

  app.classList.add("mcapp-scope", "mcapp-overlay");
  app.setAttribute("role", "dialog");
  app.setAttribute("aria-modal", "true");
  app.setAttribute("aria-label", "Critical Literary Theory");
  app.innerHTML = "";

  var head = el("div", "mcapp-head");
  var brand = el("div", "mcapp-brand");
  brand.appendChild(el("span", "mcapp-brand-mark", "M"));
  var brandText = el("span");
  brandText.appendChild(el("strong", null, "Critical Literary Theory"));
  brandText.appendChild(el("small", null, "Class with Mason"));
  brand.appendChild(brandText);
  var headActions = el("div", "mcapp-head-actions");
  var search = el("input", "mcapp-search");
  search.type = "search";
  search.placeholder = "Search theories, thinkers, key terms...";
  search.setAttribute("aria-label", "Search theories, thinkers and key terms");
  var closeBtn = el("button", "mcapp-round-btn mcapp-close", "×");
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Close the app");
  closeBtn.title = "Close the app";
  headActions.appendChild(search);
  headActions.appendChild(closeBtn);
  head.appendChild(brand);
  head.appendChild(headActions);

  var main = el("main", "mcapp-main");
  main.id = "theory-main";

  var home = el("section", "mcapp-home");
  var tabs = el("div", "mcapp-tabs");
  var banner = el("div", "mcapp-banner");
  var bannerTitle = el("h3", null, "All approaches");
  var bannerSub = el("p", null,
    "Approaches, thinkers, key terms and worked examples for students of literature");
  var status = el("p", "mcapp-status");
  status.setAttribute("role", "status");
  banner.appendChild(bannerTitle);
  banner.appendChild(bannerSub);
  banner.appendChild(status);
  var grid = el("div", "mcapp-grid");
  var credit = el("p", "mcapp-credit", FALLBACK_CREDIT);
  home.appendChild(tabs);
  home.appendChild(banner);
  home.appendChild(grid);
  home.appendChild(credit);

  var reader = el("section", "mcapp-reader");
  reader.hidden = true;
  var readerHead = el("div", "mcapp-reader-head");
  readerHead.appendChild(el("span", "mcapp-reader-brand", "Critical Literary Theory"));
  var readerActions = el("div", "mcapp-reader-actions");
  var backBtn = el("button", "mcapp-round-btn", "←");
  backBtn.type = "button";
  backBtn.setAttribute("aria-label", "Back to cards");
  backBtn.title = "Back to cards";
  var favBtn = el("button", "mcapp-round-btn", "☆");
  favBtn.type = "button";
  favBtn.setAttribute("aria-label", "Save to favourites");
  favBtn.title = "Save to favourites";
  var copyBtn = el("button", "mcapp-round-btn", "⧉");
  copyBtn.type = "button";
  copyBtn.setAttribute("aria-label", "Copy summary");
  copyBtn.title = "Copy summary";
  var readerCloseBtn = el("button", "mcapp-round-btn mcapp-close", "×");
  readerCloseBtn.type = "button";
  readerCloseBtn.setAttribute("aria-label", "Back to cards");
  readerCloseBtn.title = "Back to cards";
  readerActions.appendChild(backBtn);
  readerActions.appendChild(favBtn);
  readerActions.appendChild(copyBtn);
  readerActions.appendChild(readerCloseBtn);
  readerHead.appendChild(readerActions);

  var readerBody = el("article", "mcapp-card mcapp-reader-body");

  var pager = el("footer", "mcapp-pager");
  var prevBtn = el("button", "mcapp-pager-btn", "Previous");
  prevBtn.type = "button";
  var pagerCount = el("span", "mcapp-pager-count", "0 of 0");
  var nextBtn = el("button", "mcapp-pager-btn", "Next");
  nextBtn.type = "button";
  pager.appendChild(prevBtn);
  pager.appendChild(pagerCount);
  pager.appendChild(nextBtn);

  reader.appendChild(readerHead);
  reader.appendChild(readerBody);
  reader.appendChild(pager);

  main.appendChild(home);
  main.appendChild(reader);
  app.appendChild(head);
  app.appendChild(main);

  /* ---------- rendering ---------- */

  function isFavourite(name) {
    return state.favourites.indexOf(name) !== -1;
  }

  function toneFor(theory) {
    var idx = state.families.indexOf(theory.family);
    if (idx === -1) {
      idx = 0;
      var family = String(theory.family || "");
      for (var i = 0; i < family.length; i++) idx += family.charCodeAt(i);
    }
    return TONES[idx % TONES.length];
  }

  function computeResults() {
    state.results = searchTheories(state.theories, state.query, state.family,
      state.favouritesOnly, state.favourites);
  }

  function syncView() {
    home.hidden = state.view !== "home";
    reader.hidden = state.view !== "reader";
  }

  function renderTabs() {
    tabs.innerHTML = "";
    var labels = ["All"].concat(state.families);
    labels.forEach(function (label) {
      var active = !state.favouritesOnly && state.family === label;
      var tab = el("button", "mcapp-tab" + (active ? " mcapp-on" : ""), label);
      tab.type = "button";
      tab.setAttribute("data-tab", label);
      tab.setAttribute("aria-pressed", active ? "true" : "false");
      tab.addEventListener("click", function () {
        state.family = label;
        state.favouritesOnly = false;
        applyFilter();
        focusTab(label);
      });
      tabs.appendChild(tab);
    });
    var favTab = el("button", "mcapp-tab" + (state.favouritesOnly ? " mcapp-on" : ""),
      "Favourites (" + state.favourites.length + ")");
    favTab.type = "button";
    favTab.setAttribute("data-tab", "Favourites");
    favTab.setAttribute("aria-pressed", state.favouritesOnly ? "true" : "false");
    favTab.addEventListener("click", function () {
      state.family = "All";
      state.favouritesOnly = true;
      applyFilter();
      focusTab("Favourites");
    });
    tabs.appendChild(favTab);
  }

  function focusTab(label) {
    var nodes = tabs.querySelectorAll(".mcapp-tab");
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].getAttribute("data-tab") === label) {
        safeFocus(nodes[i]);
        main.scrollTop = 0;
        return;
      }
    }
  }

  function renderBanner() {
    var total = state.theories.length;
    var query = state.query.trim();
    if (!state.ready) {
      bannerTitle.textContent = "All approaches";
      bannerSub.textContent =
        "Approaches, thinkers, key terms and worked examples for students of literature";
      return;
    }
    if (query) {
      bannerTitle.textContent = "Search results";
      bannerSub.textContent = "Approaches matching \"" + query + "\".";
    } else if (state.favouritesOnly) {
      bannerTitle.textContent = "Favourites";
      bannerSub.textContent = state.favourites.length
        ? "Approaches you have saved for quick return."
        : "Approaches you save will wait for you here.";
    } else if (state.family !== "All") {
      bannerTitle.textContent = state.family;
      bannerSub.textContent = "Thinkers, key terms and worked examples in this family.";
    } else {
      bannerTitle.textContent = "All approaches";
      bannerSub.textContent =
        "Approaches, thinkers, key terms and worked examples for students of literature";
    }
    status.textContent = state.results.length === total
      ? total + (total === 1 ? " approach" : " approaches")
      : state.results.length + " of " + total + " approaches";
  }

  function renderGrid() {
    grid.innerHTML = "";
    if (!state.results.length) {
      var empty = el("div", "mcapp-empty");
      if (state.loadError) {
        empty.textContent =
          "The approaches could not be loaded. Check your connection and try again.";
      } else if (!state.ready) {
        empty.textContent = "Loading approaches...";
      } else if (state.favouritesOnly && !state.favourites.length && !state.query.trim()) {
        empty.textContent =
          "No favourites yet. Open an approach and choose the star, and it will wait for you here.";
      } else {
        empty.textContent =
          "No approaches match that search. Try a thinker such as Derrida, a key term such as hegemony, or clear the filters.";
      }
      grid.appendChild(empty);
      return;
    }
    state.results.forEach(function (theory) {
      var favourite = isFavourite(theory.name);
      var tile = el("button", "mcapp-tile");
      tile.type = "button";
      tile.setAttribute("data-name", theory.name);
      tile.setAttribute("aria-label",
        theory.name + (favourite ? ", favourite" : ""));

      var visual = el("span", "mcapp-tile-visual");
      visual.style.backgroundColor = toneFor(theory);
      visual.setAttribute("aria-hidden", "true");
      visual.appendChild(el("span", "mcapp-tile-initial",
        String(theory.name || "?").charAt(0).toUpperCase()));
      if (favourite) visual.appendChild(el("span", "mcapp-tile-fav", "★"));
      tile.appendChild(visual);

      var body = el("span", "mcapp-tile-body");
      body.appendChild(el("strong", null, theory.name));
      body.appendChild(el("span", "mcapp-tile-rule"));
      var badges = el("span", "mcapp-badges");
      badges.appendChild(el("span", "mcapp-badge", theory.family));
      var thinkerCount = (theory.thinkers || []).length;
      badges.appendChild(el("span", "mcapp-badge",
        thinkerCount + (thinkerCount === 1 ? " thinker" : " thinkers")));
      body.appendChild(badges);
      body.appendChild(el("span", "mcapp-tile-foot", "CLASS WITH MASON"));
      tile.appendChild(body);

      tile.addEventListener("click", function () {
        openReader(theory);
      });
      grid.appendChild(tile);
    });
  }

  function renderHome() {
    renderTabs();
    renderBanner();
    renderGrid();
  }

  function section(card, heading) {
    card.appendChild(el("h4", null, heading));
  }

  function bulletList(card, items) {
    var ul = el("ul");
    (items || []).forEach(function (text) {
      ul.appendChild(el("li", null, text));
    });
    card.appendChild(ul);
  }

  var copyTimer = null;

  function resetCopyBtn() {
    if (copyTimer) {
      window.clearTimeout(copyTimer);
      copyTimer = null;
    }
    copyBtn.textContent = "⧉";
    copyBtn.setAttribute("aria-label", "Copy summary");
    copyBtn.title = "Copy summary";
  }

  function updateReaderHead() {
    var theory = state.selected;
    var favourite = theory && isFavourite(theory.name);
    favBtn.textContent = favourite ? "★" : "☆";
    favBtn.setAttribute("aria-label",
      favourite ? "Remove from favourites" : "Save to favourites");
    favBtn.title = favourite ? "Remove from favourites" : "Save to favourites";
    favBtn.setAttribute("aria-pressed", favourite ? "true" : "false");
    favBtn.disabled = !theory;
    copyBtn.disabled = !theory;
  }

  function renderPager() {
    var idx = state.selected ? state.readerList.indexOf(state.selected) : -1;
    var total = state.readerList.length;
    pagerCount.textContent = (idx >= 0 ? idx + 1 : 0) + " of " + total;
    prevBtn.disabled = idx <= 0;
    nextBtn.disabled = idx === -1 || idx >= total - 1;
  }

  function renderReader() {
    updateReaderHead();
    renderPager();
    readerBody.innerHTML = "";
    var theory = state.selected;
    if (!theory) return;

    var badges = el("div", "mcapp-badges");
    badges.appendChild(el("span", "mcapp-badge", theory.family));
    if (theory.dates) badges.appendChild(el("span", "mcapp-badge", theory.dates));
    readerBody.appendChild(badges);
    readerBody.appendChild(el("h3", null, theory.name));
    readerBody.appendChild(el("span", "mcapp-reader-rule"));
    readerBody.appendChild(el("p", null, theory.overview));

    var hook = el("div", "mcapp-hook mcapp-callout");
    hook.appendChild(el("strong", null, "Exam tip: "));
    hook.appendChild(document.createTextNode(theory.examTip || ""));
    readerBody.appendChild(hook);

    section(readerBody, "Core questions");
    bulletList(readerBody, theory.coreQuestions);

    section(readerBody, "Key thinkers and their terms");
    (theory.thinkers || []).forEach(function (thinker) {
      var thinkerBox = el("details", "mcapp-def mcapp-thinker");
      thinkerBox.appendChild(el("summary", null,
        thinker.name + " (" + (thinker.terms || []).length + " terms)"));
      if (thinker.works) {
        var works = el("p");
        works.appendChild(el("strong", null, "Key works: "));
        works.appendChild(document.createTextNode(thinker.works));
        thinkerBox.appendChild(works);
      }
      if (thinker.contribution) thinkerBox.appendChild(el("p", null, thinker.contribution));
      var groups = [];
      var groupIndex = {};
      (thinker.terms || []).forEach(function (term) {
        var g = term.group || "Key terms";
        if (!groupIndex[g]) { groupIndex[g] = []; groups.push(g); }
        groupIndex[g].push(term);
      });
      groups.forEach(function (g) {
        if (groups.length > 1) {
          thinkerBox.appendChild(el("h5", "mcapp-term-group",
            g + " (" + groupIndex[g].length + ")"));
        }
        var list = el("div", "mcapp-defs");
        groupIndex[g].forEach(function (term) {
          var row = el("details", "mcapp-def");
          row.appendChild(el("summary", null, term.term));
          row.appendChild(el("p", null, term.definition));
          list.appendChild(row);
        });
        thinkerBox.appendChild(list);
      });
      if (thinker.application) {
        var appP = el("p", "mcapp-application");
        appP.appendChild(el("strong", null, "Applying " + thinker.name + ": "));
        appP.appendChild(document.createTextNode(thinker.application));
        thinkerBox.appendChild(appP);
      }
      readerBody.appendChild(thinkerBox);
    });

    if (theory.sharedTerms && theory.sharedTerms.length) {
      section(readerBody, "Shared key terms (" + theory.sharedTerms.length + ")");
      var sharedGroups = [];
      var sharedIndex = {};
      theory.sharedTerms.forEach(function (term) {
        var g = term.group || "Shared terms";
        if (!sharedIndex[g]) { sharedIndex[g] = []; sharedGroups.push(g); }
        sharedIndex[g].push(term);
      });
      sharedGroups.forEach(function (g) {
        if (sharedGroups.length > 1) {
          readerBody.appendChild(el("h5", "mcapp-term-group",
            g + " (" + sharedIndex[g].length + ")"));
        }
        var list = el("div", "mcapp-defs");
        sharedIndex[g].forEach(function (term) {
          var row = el("details", "mcapp-def");
          row.appendChild(el("summary", null, term.term));
          row.appendChild(el("p", null, term.definition));
          list.appendChild(row);
        });
        readerBody.appendChild(list);
      });
    }

    section(readerBody, "Key concepts");
    var conceptList = el("div", "mcapp-defs");
    (theory.keyConcepts || []).forEach(function (concept) {
      var row = el("details", "mcapp-def");
      row.appendChild(el("summary", null, concept.concept));
      row.appendChild(el("p", null, concept.explanation));
      conceptList.appendChild(row);
    });
    readerBody.appendChild(conceptList);

    section(readerBody, "Strengths");
    bulletList(readerBody, theory.strengths);

    section(readerBody, "Limitations");
    bulletList(readerBody, theory.limitations);

    section(readerBody, "How to apply it");
    var steps = el("ol");
    (theory.howToApply || []).forEach(function (step) {
      steps.appendChild(el("li", null, step));
    });
    readerBody.appendChild(steps);

    if (theory.workedExample) {
      section(readerBody, "Worked example");
      var ex = el("p");
      ex.appendChild(el("strong", null,
        theory.workedExample.work + " by " + theory.workedExample.author + ". "));
      ex.appendChild(document.createTextNode(theory.workedExample.reading));
      readerBody.appendChild(ex);
    }

    if (theory.suggestedReadings && theory.suggestedReadings.length) {
      section(readerBody, "Suggested readings on this site");
      var readList = el("ul", "mcapp-readings");
      theory.suggestedReadings.forEach(function (reading) {
        var li = el("li");
        var link = el("a", null, reading.title);
        link.href = reading.url;
        li.appendChild(link);
        readList.appendChild(li);
      });
      readerBody.appendChild(readList);
    }

    if (theory.deepDives && theory.deepDives.length) {
      section(readerBody, "More articles coming to this site");
      readerBody.appendChild(el("p", "mcapp-planned-note",
        "Planned full articles expanding this entry. They will be linked here as each one is published."));
      var diveList = el("ul", "mcapp-planned-articles");
      theory.deepDives.forEach(function (dive) {
        var li = el("li");
        li.appendChild(el("strong", null, dive.title));
        if (dive.note) {
          li.appendChild(document.createTextNode(": " + dive.note));
        }
        diveList.appendChild(li);
      });
      readerBody.appendChild(diveList);
    }
  }

  /* ---------- navigation ---------- */

  function openReader(theory) {
    liftOverlay();
    app.classList.add("mcapp-open");
    if (!theory) return;
    if (state.view === "home") state.savedHomeScroll = main.scrollTop;
    state.originName = theory.name;
    state.readerList = state.results.indexOf(theory) !== -1
      ? state.results.slice()
      : [theory];
    state.selected = theory;
    state.view = "reader";
    resetCopyBtn();
    syncView();
    renderReader();
    main.scrollTop = 0;
    safeFocus(backBtn);
    main.scrollTop = 0;
  }

  function returnHome(focusCard) {
    computeResults();
    renderHome();
    state.view = "home";
    syncView();
    main.scrollTop = state.savedHomeScroll;
    if (focusCard) {
      var tiles = grid.querySelectorAll(".mcapp-tile");
      var target = null;
      var fallback = null;
      for (var i = 0; i < tiles.length; i++) {
        var name = tiles[i].getAttribute("data-name");
        if (name === state.originName) target = tiles[i];
        if (state.selected && name === state.selected.name) fallback = tiles[i];
      }
      safeFocus(target || fallback || search);
      main.scrollTop = state.savedHomeScroll;
    }
  }

  /* A filter change always lands on the card grid, at the top. */
  function applyFilter() {
    state.view = "home";
    state.selected = null;
    state.readerList = [];
    state.originName = null;
    state.savedHomeScroll = 0;
    computeResults();
    renderHome();
    syncView();
    main.scrollTop = 0;
  }

  function moveReader(delta) {
    var idx = state.readerList.indexOf(state.selected);
    var next = idx + delta;
    if (idx === -1 || next < 0 || next >= state.readerList.length) return;
    var active = document.activeElement;
    state.selected = state.readerList[next];
    resetCopyBtn();
    renderReader();
    main.scrollTop = 0;
    if (active === prevBtn && prevBtn.disabled) safeFocus(nextBtn);
    if (active === nextBtn && nextBtn.disabled) safeFocus(prevBtn);
    main.scrollTop = 0;
  }

  function toggleFavourite(name) {
    var idx = state.favourites.indexOf(name);
    if (idx === -1) {
      state.favourites.push(name);
    } else {
      state.favourites.splice(idx, 1);
    }
    saveFavourites();
    /* The grid, tabs and banner catch up at once, but the reader and its
       pager snapshot stay put, even when the open approach has just left
       the favourites filter. */
    computeResults();
    renderHome();
    updateReaderHead();
  }

  function summaryText(theory) {
    var lines = [theory.name + " (" + theory.family + ", " + theory.dates + ")", "",
      theory.overview, "", "Core questions:"];
    (theory.coreQuestions || []).forEach(function (q) {
      lines.push("- " + q);
    });
    lines.push("", state.meta.credit || FALLBACK_CREDIT);
    return lines.join("\n");
  }

  function copySummary(theory, btn) {
    var text = summaryText(theory);
    function done() {
      resetCopyBtn();
      btn.textContent = "✓";
      btn.setAttribute("aria-label", "Copied");
      btn.title = "Copied";
      copyTimer = window.setTimeout(resetCopyBtn, 1600);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () {
        fallbackCopy(text);
        done();
      });
    } else {
      fallbackCopy(text);
      done();
    }
  }

  function fallbackCopy(text) {
    var area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    try { document.execCommand("copy"); } catch (e) { /* clipboard unavailable */ }
    document.body.removeChild(area);
  }

  /* ---------- open and close ---------- */

  /* Lift the overlay to <body> while open so no Blogger theme
     ancestor (header, icon rail, post wrapper) can trap it in a
     stacking context below the site top bar. Restored on close. */
  var appPlaceholder = null;
  function liftOverlay() {
    app.style.position = "fixed";
    app.style.inset = "0";
    app.style.zIndex = "2147483000";
    if (app.parentNode !== document.body) {
      if (!appPlaceholder) {
        appPlaceholder = document.createComment("mcapp-overlay-home");
      }
      if (app.parentNode) app.parentNode.insertBefore(appPlaceholder, app);
      document.body.appendChild(app);
    }
  }
  function restoreOverlay() {
    if (appPlaceholder && appPlaceholder.parentNode) {
      appPlaceholder.parentNode.insertBefore(app, appPlaceholder);
      appPlaceholder.parentNode.removeChild(appPlaceholder);
    }
  }

  function launch() {
    if (!state.ready) {
      window.__theoryLaunchQueued = true;
      if (typeof window.__theorySetLaunchLoading === "function") {
        window.__theorySetLaunchLoading(true);
      }
      return;
    }
    state.open = true;
    liftOverlay();
    app.classList.add("mcapp-open");
    document.body.classList.add("mcapp-locked");
    if (typeof window.__theorySetLaunchLoading === "function") {
      window.__theorySetLaunchLoading(false);
    }
    /* Session preserved: query, filters, view and favourites are
       left exactly as they were when the app was last closed. */
    search.focus();
  }

  function close() {
    state.open = false;
    app.classList.remove("mcapp-open");
    document.body.classList.remove("mcapp-locked");
    restoreOverlay();
  }

  closeBtn.addEventListener("click", close);
  backBtn.addEventListener("click", function () { returnHome(true); });
  readerCloseBtn.addEventListener("click", function () { returnHome(true); });
  favBtn.addEventListener("click", function () {
    if (state.selected) toggleFavourite(state.selected.name);
  });
  copyBtn.addEventListener("click", function () {
    if (state.selected) copySummary(state.selected, copyBtn);
  });
  prevBtn.addEventListener("click", function () { moveReader(-1); });
  nextBtn.addEventListener("click", function () { moveReader(1); });

  search.addEventListener("input", function () {
    state.query = search.value;
    applyFilter();
  });

  document.addEventListener("keydown", function (event) {
    if (!state.open) return;
    var target = event.target;
    var typing = target && (target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" || target.isContentEditable);

    if (event.key === "Escape") {
      event.preventDefault();
      if (state.view === "reader") {
        returnHome(true);
      } else {
        close();
      }
      return;
    }

    if (event.key === "Enter" && target === search) {
      if (state.results.length) {
        event.preventDefault();
        openReader(state.results[0]);
      }
      return;
    }

    if (event.key === "/" && !typing) {
      event.preventDefault();
      if (state.view === "reader") returnHome(false);
      search.focus();
      search.select();
      return;
    }

    if (state.view === "reader" && !typing &&
        (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      moveReader(event.key === "ArrowLeft" ? -1 : 1);
    }
  });

  /* ---------- data loading ---------- */

  window.TheoryApp = {
    launch: launch,
    close: close,
    isReady: function () { return state.ready; }
  };

  status.textContent = "Loading approaches...";
  computeResults();
  renderHome();
  syncView();

  fetch(BASE + "theory/data.json")
    .then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.json();
    })
    .then(function (data) {
      state.meta = data._meta || {};
      state.families = data.families || [];
      state.theories = data.theories || [];
      state.ready = true;
      credit.textContent = state.meta.credit || FALLBACK_CREDIT;
      computeResults();
      renderHome();
      syncView();
      if (typeof window.__theorySetLaunchLoading === "function") {
        window.__theorySetLaunchLoading(false);
      }
      if (window.__theoryLaunchQueued) {
        window.__theoryLaunchQueued = false;
        launch();
      }
    })
    .catch(function () {
      state.loadError = true;
      status.textContent =
        "The approaches could not be loaded. Check your connection and try again.";
      renderHome();
      if (typeof window.__theorySetLaunchLoading === "function") {
        window.__theorySetLaunchLoading(false);
      }
      window.__theoryLaunchQueued = false;
      var statusEl = document.getElementById("theory-launch-status");
      if (statusEl) {
        statusEl.textContent =
          "Critical Literary Theory could not be loaded. Check your connection and try again.";
      }
    });
})();
