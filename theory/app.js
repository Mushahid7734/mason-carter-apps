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
    meta: {},
    families: [],
    theories: [],
    query: "",
    family: "All",
    favouritesOnly: false,
    favourites: loadFavourites(),
    results: [],
    selected: null,
    open: false,
    showDetail: false
  };

  /* ---------- DOM skeleton ---------- */

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  app.classList.add("mcapp-scope", "mcapp-overlay");
  app.setAttribute("role", "dialog");
  app.setAttribute("aria-modal", "true");
  app.setAttribute("aria-label", "Critical Literary Theory");
  app.innerHTML = "";

  var head = el("div", "mcapp-head");
  var headText = el("div");
  headText.appendChild(el("h2", null, "Critical Literary Theory"));
  headText.appendChild(el("p", "mcapp-sub",
    "Approaches, thinkers, key terms and worked examples for students of literature"));
  var closeBtn = el("button", "mcapp-close", "Close");
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Close Critical Literary Theory");
  head.appendChild(headText);
  head.appendChild(closeBtn);

  var tools = el("div", "mcapp-tools");
  var search = el("input", "mcapp-search");
  search.type = "search";
  search.placeholder = "Search theories, thinkers, key terms...";
  search.setAttribute("aria-label", "Search theories, thinkers and key terms");
  var chips = el("div", "mcapp-chips");
  var status = el("div", "mcapp-status");
  status.setAttribute("role", "status");
  var kbdHint = el("div", "mcapp-kbd-hint",
    "Press / to search, arrow keys to move through the list, Esc to step back.");
  tools.appendChild(search);
  tools.appendChild(chips);
  tools.appendChild(status);
  tools.appendChild(kbdHint);

  var panes = el("div", "mcapp-panes");
  var listPane = el("div", "mcapp-list");
  var count = el("p", "mcapp-count");
  var listBox = el("div");
  listPane.appendChild(count);
  listPane.appendChild(listBox);
  var detailPane = el("div", "mcapp-detail");
  panes.appendChild(listPane);
  panes.appendChild(detailPane);

  var credit = el("p", "mcapp-credit", FALLBACK_CREDIT);

  app.appendChild(head);
  app.appendChild(tools);
  app.appendChild(panes);
  app.appendChild(credit);

  /* ---------- rendering ---------- */

  function isFavourite(name) {
    return state.favourites.indexOf(name) !== -1;
  }

  function renderChips() {
    chips.innerHTML = "";
    var labels = ["All"].concat(state.families);
    labels.forEach(function (label) {
      var chip = el("button", "mcapp-chip" +
        (!state.favouritesOnly && state.family === label ? " mcapp-on" : ""), label);
      chip.type = "button";
      chip.addEventListener("click", function () {
        state.family = label;
        state.favouritesOnly = false;
        refresh(false);
      });
      chips.appendChild(chip);
    });
    var favChip = el("button", "mcapp-chip" + (state.favouritesOnly ? " mcapp-on" : ""),
      "Favourites" + (state.favourites.length ? " (" + state.favourites.length + ")" : ""));
    favChip.type = "button";
    favChip.addEventListener("click", function () {
      state.favouritesOnly = !state.favouritesOnly;
      refresh(false);
    });
    chips.appendChild(favChip);
  }

  function renderList() {
    listBox.innerHTML = "";
    var total = state.theories.length;
    count.textContent = state.results.length === total
      ? total + " approaches"
      : state.results.length + " of " + total + " approaches";
    if (!state.results.length) {
      var empty = el("div", "mcapp-empty");
      empty.textContent = state.favouritesOnly && !state.favourites.length
        ? "No favourites yet. Open an approach and choose Save to favourites, and it will wait for you here."
        : "No approaches match that search. Try a thinker such as Derrida, a key term such as hegemony, or clear the filters.";
      listBox.appendChild(empty);
      return;
    }
    state.results.forEach(function (theory) {
      var item = el("button", "mcapp-item" + (theory === state.selected ? " mcapp-sel" : ""));
      item.type = "button";
      item.appendChild(el("strong", null,
        (isFavourite(theory.name) ? "★ " : "") + theory.name));
      item.appendChild(el("span", "mcapp-item-meta",
        theory.family + " · " + theory.dates));
      item.addEventListener("click", function () {
        select(theory, true);
      });
      listBox.appendChild(item);
    });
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

  function renderDetail() {
    detailPane.innerHTML = "";
    var theory = state.selected;
    if (!theory) {
      var empty = el("div", "mcapp-empty",
        "Choose an approach from the list to see its overview, key thinkers, strengths, limitations and a worked example.");
      detailPane.appendChild(empty);
      return;
    }

    var back = el("button", "mcapp-back", "← All approaches");
    back.type = "button";
    back.addEventListener("click", function () {
      state.showDetail = false;
      syncPanes();
    });
    detailPane.appendChild(back);

    var card = el("div", "mcapp-card");
    card.appendChild(el("div", "mcapp-kicker", theory.family));
    card.appendChild(el("h3", null, theory.name));
    card.appendChild(el("p", "mcapp-dates", theory.dates));
    card.appendChild(el("p", null, theory.overview));

    var hook = el("div", "mcapp-hook");
    var hookStrong = el("strong", null, "Exam tip: ");
    hook.appendChild(hookStrong);
    hook.appendChild(document.createTextNode(theory.examTip || ""));
    card.appendChild(hook);

    section(card, "Core questions");
    bulletList(card, theory.coreQuestions);

    section(card, "Key thinkers and their terms");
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
      card.appendChild(thinkerBox);
    });

    if (theory.sharedTerms && theory.sharedTerms.length) {
      section(card, "Shared key terms (" + theory.sharedTerms.length + ")");
      var sharedGroups = [];
      var sharedIndex = {};
      theory.sharedTerms.forEach(function (term) {
        var g = term.group || "Shared terms";
        if (!sharedIndex[g]) { sharedIndex[g] = []; sharedGroups.push(g); }
        sharedIndex[g].push(term);
      });
      sharedGroups.forEach(function (g) {
        if (sharedGroups.length > 1) {
          card.appendChild(el("h5", "mcapp-term-group",
            g + " (" + sharedIndex[g].length + ")"));
        }
        var list = el("div", "mcapp-defs");
        sharedIndex[g].forEach(function (term) {
          var row = el("details", "mcapp-def");
          row.appendChild(el("summary", null, term.term));
          row.appendChild(el("p", null, term.definition));
          list.appendChild(row);
        });
        card.appendChild(list);
      });
    }

    section(card, "Key concepts");
    var conceptList = el("div", "mcapp-defs");
    (theory.keyConcepts || []).forEach(function (concept) {
      var row = el("details", "mcapp-def");
      row.appendChild(el("summary", null, concept.concept));
      row.appendChild(el("p", null, concept.explanation));
      conceptList.appendChild(row);
    });
    card.appendChild(conceptList);

    section(card, "Strengths");
    bulletList(card, theory.strengths);

    section(card, "Limitations");
    bulletList(card, theory.limitations);

    section(card, "How to apply it");
    var steps = el("ol");
    (theory.howToApply || []).forEach(function (step) {
      steps.appendChild(el("li", null, step));
    });
    card.appendChild(steps);

    if (theory.workedExample) {
      section(card, "Worked example");
      var ex = el("p");
      var exTitle = el("strong", null,
        theory.workedExample.work + " by " + theory.workedExample.author + ". ");
      ex.appendChild(exTitle);
      ex.appendChild(document.createTextNode(theory.workedExample.reading));
      card.appendChild(ex);
    }

    if (theory.suggestedReadings && theory.suggestedReadings.length) {
      section(card, "Suggested readings on this site");
      var readList = el("ul", "mcapp-readings");
      theory.suggestedReadings.forEach(function (reading) {
        var li = el("li");
        var link = el("a", null, reading.title);
        link.href = reading.url;
        li.appendChild(link);
        readList.appendChild(li);
      });
      card.appendChild(readList);
    }

    if (theory.deepDives && theory.deepDives.length) {
      section(card, "More articles coming to this site");
      card.appendChild(el("p", "mcapp-planned-note",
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
      card.appendChild(diveList);
    }

    var actions = el("div", "mcapp-actions");
    var favBtn = el("button", "mcapp-btn" + (isFavourite(theory.name) ? " mcapp-on" : ""),
      isFavourite(theory.name) ? "★ Saved to favourites" : "☆ Save to favourites");
    favBtn.type = "button";
    favBtn.addEventListener("click", function () {
      toggleFavourite(theory.name);
    });
    var copyBtn = el("button", "mcapp-btn", "Copy summary");
    copyBtn.type = "button";
    copyBtn.addEventListener("click", function () {
      copySummary(theory, copyBtn);
    });
    actions.appendChild(favBtn);
    actions.appendChild(copyBtn);
    card.appendChild(actions);

    detailPane.appendChild(card);
  }

  function syncPanes() {
    panes.classList.toggle("mcapp-show-detail", !!state.showDetail);
  }

  function refresh(keepSelection) {
    state.results = searchTheories(state.theories, state.query, state.family,
      state.favouritesOnly, state.favourites);
    state.selected = pickSelection(state.results, state.selected, keepSelection);
    renderChips();
    renderList();
    renderDetail();
    syncPanes();
  }

  function select(theory, showOnMobile) {
    state.selected = theory;
    if (showOnMobile) state.showDetail = true;
    renderList();
    renderDetail();
    syncPanes();
    detailPane.scrollTop = 0;
    scrollSelectedIntoView();
  }

  function scrollSelectedIntoView() {
    var sel = listBox.querySelector(".mcapp-item.mcapp-sel");
    if (sel && sel.scrollIntoView) {
      sel.scrollIntoView({ block: "nearest" });
    }
  }

  function toggleFavourite(name) {
    var idx = state.favourites.indexOf(name);
    if (idx === -1) {
      state.favourites.push(name);
    } else {
      state.favourites.splice(idx, 1);
    }
    saveFavourites();
    refresh(true);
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
      var original = "Copy summary";
      btn.textContent = "Copied";
      window.setTimeout(function () { btn.textContent = original; }, 1600);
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

  function launch() {
    if (!state.ready) {
      window.__theoryLaunchQueued = true;
      if (typeof window.__theorySetLaunchLoading === "function") {
        window.__theorySetLaunchLoading(true);
      }
      return;
    }
    state.open = true;
    app.classList.add("mcapp-open");
    document.body.classList.add("mcapp-locked");
    if (typeof window.__theorySetLaunchLoading === "function") {
      window.__theorySetLaunchLoading(false);
    }
    /* Session preserved: query, filters, selection and favourites are
       left exactly as they were when the app was last closed. */
    search.focus();
  }

  function close() {
    state.open = false;
    app.classList.remove("mcapp-open");
    document.body.classList.remove("mcapp-locked");
  }

  closeBtn.addEventListener("click", close);

  search.addEventListener("input", function () {
    state.query = search.value;
    state.showDetail = false;
    refresh(false);
  });

  document.addEventListener("keydown", function (event) {
    if (!state.open) return;
    var target = event.target;
    var typing = target && (target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" || target.isContentEditable);

    if (event.key === "Escape") {
      if (state.showDetail && window.innerWidth <= 760) {
        state.showDetail = false;
        syncPanes();
      } else if (state.query) {
        state.query = "";
        search.value = "";
        refresh(false);
      } else {
        close();
      }
      event.preventDefault();
      return;
    }

    if (event.key === "/" && !typing) {
      event.preventDefault();
      search.focus();
      search.select();
      return;
    }

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!state.results.length) return;
      var idx = state.results.indexOf(state.selected);
      if (event.key === "ArrowDown") {
        idx = idx < 0 ? 0 : Math.min(idx + 1, state.results.length - 1);
      } else {
        idx = idx < 0 ? state.results.length - 1 : Math.max(idx - 1, 0);
      }
      event.preventDefault();
      select(state.results[idx], false);
    }
  });

  /* ---------- data loading ---------- */

  window.TheoryApp = {
    launch: launch,
    close: close,
    isReady: function () { return state.ready; }
  };

  status.textContent = "Loading approaches...";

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
      status.textContent = "";
      refresh(false);
      if (typeof window.__theorySetLaunchLoading === "function") {
        window.__theorySetLaunchLoading(false);
      }
      if (window.__theoryLaunchQueued) {
        window.__theoryLaunchQueued = false;
        launch();
      }
    })
    .catch(function () {
      status.textContent =
        "The approaches could not be loaded. Check your connection and try again.";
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
