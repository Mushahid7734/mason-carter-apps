/* History of English Literature: engine and interface.
   Data lives in data.json in the mason-carter-apps repo and loads lazily
   from jsDelivr, so the Blogger page stays a light shell. Scoped under
   #history-app, using the shared mcapp design system. The home view is a
   card grid of periods with age tabs; opening a card replaces the grid
   with a full-screen reader.
   History of English Literature by Mason Carter | Author (authormasoncarter.com). */
(function () {
  "use strict";

  var VERSION = (typeof window !== "undefined" && window.HISTORY_VERSION) || "main";
  var BASE = "https://cdn.jsdelivr.net/gh/Mushahid7734/mason-carter-apps@" + VERSION + "/";
  var FAV_KEY = "history-favourites";

  var RELATED = [
    { label: "Literary Dictionary", url: "https://www.authormasoncarter.com/2026/08/the-essential-dictionary-of-literary_01306304483.html" },
    { label: "Critical Literary Theory", url: "https://www.authormasoncarter.com/p/critical-literary-theory.html" },
    { label: "Literary Movements", url: "https://www.authormasoncarter.com/p/literary-movements.html" },
    { label: "Class with Mason", url: "https://www.authormasoncarter.com/p/class-with-mason-school-of-literary.html" }
  ];

  /* Flat muted colours, one per age, in chronological order. */
  var AGE_COLOURS = [
    "#6b6350", "#5f705f", "#8a6d3f", "#52687c", "#7d5a6b",
    "#52706a", "#66597d", "#8a5a4a", "#4f6d5a"
  ];

  /* ---------- pure helpers (also used by the Node tests) ---------- */

  function normalise(s) {
    return String(s || "")
      .toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/['’]/g, "")
      .trim();
  }

  /* Flatten ages into one chronological list of sub-period entries. */
  function flattenPeriods(ages) {
    var out = [];
    (ages || []).forEach(function (age, ageIndex) {
      (age.subPeriods || []).forEach(function (period) {
        out.push({
          age: age,
          ageIndex: ageIndex,
          ageName: age.name,
          period: period,
          name: period.name
        });
      });
    });
    return out;
  }

  function entryHaystack(entry) {
    var p = entry.period;
    var writers = (p.keyWriters || []).map(function (w) {
      return w.name + " " + w.work + " " + w.year;
    }).join(" ");
    var reading = (p.links || []).map(function (l) { return l.title; })
      .concat((entry.age.plannedArticles || []).map(function (a) {
        return a.title + " " + a.note;
      })).join(" ");
    return normalise([
      entry.ageName, entry.age.dates, p.name, p.dates,
      p.summary, p.context, p.mnemonic, p.didYouKnow, writers, reading
    ].join(" "));
  }

  /* Filter flattened entries by query, age name and favourites.
     Every word of the query must appear somewhere in the entry, so
     searching a writer, a work, a period or an age all work. */
  function searchPeriods(flat, query, ageName, favouritesOnly, favourites) {
    var words = normalise(query).split(/\s+/).filter(Boolean);
    return (flat || []).filter(function (entry) {
      if (ageName && ageName !== "All" && entry.ageName !== ageName) return false;
      if (favouritesOnly && (favourites || []).indexOf(entry.name) === -1) return false;
      if (!words.length) return true;
      var hay = entryHaystack(entry);
      return words.every(function (w) { return hay.indexOf(w) !== -1; });
    });
  }

  /* Which entry the detail pane shows after the list changes.
     keepSelection preserves the current entry when it is still in
     the list; otherwise the first result is shown. */
  function pickSelection(results, selected, keepSelection) {
    if (keepSelection && selected && results.indexOf(selected) !== -1) {
      return selected;
    }
    return results.length ? results[0] : null;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      normalise: normalise,
      flattenPeriods: flattenPeriods,
      searchPeriods: searchPeriods,
      pickSelection: pickSelection
    };
  }
  if (typeof document === "undefined") return;

  /* ---------- state ---------- */

  var app = document.getElementById("history-app");
  if (!app) return;

  function loadFavourites() {
    try {
      var raw = window.localStorage.getItem(FAV_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) { return []; }
  }

  var state = {
    ready: false,
    meta: null,
    ages: [],
    flat: [],
    byName: {},
    query: "",
    ageFilter: "All",
    favouritesOnly: false,
    favourites: loadFavourites(),
    results: [],
    selected: null,
    readerList: [],
    view: "home",
    homeScroll: 0,
    launched: false
  };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function creditText() {
    return (state.meta && state.meta.credit) ||
      "History of English Literature by Mason Carter | Author (authormasoncarter.com)";
  }

  function periodWord(n) {
    return n + (n === 1 ? " period" : " periods");
  }

  /* First sentence of an age summary, for the banner subtitle. */
  function firstSentence(text) {
    var s = String(text || "").trim();
    var i = s.indexOf(". ");
    return i === -1 ? s : s.slice(0, i + 1);
  }

  /* ---------- skeleton ---------- */

  app.classList.add("mcapp-scope", "mcapp-overlay");
  app.innerHTML =
    '<div class="mcapp-head">' +
      '<div class="mcapp-brand">' +
        '<span class="mcapp-brand-mark" aria-hidden="true">M</span>' +
        "<span><strong>History of English Literature</strong>" +
        "<small>Class with Mason</small></span>" +
      "</div>" +
      '<div class="mcapp-head-actions">' +
        '<input type="search" class="mcapp-search" id="history-search" ' +
          'placeholder="Search writers, works, periods or ages" aria-label="Search the history">' +
        '<button type="button" class="mcapp-round-btn mcapp-close" id="history-close" ' +
          'aria-label="Close the app" title="Close the app">×</button>' +
      "</div>" +
    "</div>" +
    '<div class="mcapp-main" id="history-main">' +
      '<section class="mcapp-home" id="history-home">' +
        '<div class="mcapp-tabs" id="history-tabs" aria-label="Filter periods by age"></div>' +
        '<div class="mcapp-banner">' +
          '<h3 id="history-banner-title">All ages</h3>' +
          '<p class="mcapp-banner-sub" id="history-banner-sub"></p>' +
          '<p class="mcapp-status" id="history-status" role="status"></p>' +
        "</div>" +
        '<div class="mcapp-grid" id="history-grid"></div>' +
        '<div class="mcapp-empty" id="history-empty" hidden></div>' +
        '<p class="mcapp-credit" id="history-credit-footer"></p>' +
      "</section>" +
      '<section class="mcapp-reader" id="history-reader" hidden>' +
        '<div class="mcapp-reader-head">' +
          '<span class="mcapp-reader-brand">History of English Literature</span>' +
          '<div class="mcapp-reader-actions">' +
            '<button type="button" class="mcapp-round-btn" id="history-back" ' +
              'aria-label="Back to cards" title="Back to cards">←</button>' +
            '<button type="button" class="mcapp-round-btn" id="history-fav" ' +
              'aria-label="Add to favourites" title="Add to favourites" aria-pressed="false">☆</button>' +
            '<button type="button" class="mcapp-round-btn" id="history-copy" ' +
              'aria-label="Copy summary" title="Copy summary">⧉</button>' +
            '<button type="button" class="mcapp-round-btn mcapp-close" id="history-reader-close" ' +
              'aria-label="Back to cards" title="Back to cards">×</button>' +
          "</div>" +
        "</div>" +
        '<article class="mcapp-card mcapp-reader-body" id="history-reader-article"></article>' +
        '<footer class="mcapp-pager">' +
          '<button type="button" class="mcapp-pager-btn" id="history-prev" ' +
            'aria-label="Previous period">Previous</button>' +
          '<span class="mcapp-pager-count" id="history-pager-count"></span>' +
          '<button type="button" class="mcapp-pager-btn" id="history-next" ' +
            'aria-label="Next period">Next</button>' +
        "</footer>" +
      "</section>" +
    "</div>";

  var els = {
    main: document.getElementById("history-main"),
    home: document.getElementById("history-home"),
    reader: document.getElementById("history-reader"),
    tabs: document.getElementById("history-tabs"),
    bannerTitle: document.getElementById("history-banner-title"),
    bannerSub: document.getElementById("history-banner-sub"),
    status: document.getElementById("history-status"),
    grid: document.getElementById("history-grid"),
    empty: document.getElementById("history-empty"),
    credit: document.getElementById("history-credit-footer"),
    search: document.getElementById("history-search"),
    close: document.getElementById("history-close"),
    article: document.getElementById("history-reader-article"),
    back: document.getElementById("history-back"),
    fav: document.getElementById("history-fav"),
    copy: document.getElementById("history-copy"),
    readerClose: document.getElementById("history-reader-close"),
    prev: document.getElementById("history-prev"),
    next: document.getElementById("history-next"),
    pagerCount: document.getElementById("history-pager-count")
  };

  /* ---------- home rendering ---------- */

  function currentResults() {
    return searchPeriods(state.flat, state.query, state.ageFilter,
      state.favouritesOnly, state.favourites);
  }

  function renderTabs() {
    var html = '<button type="button" class="mcapp-tab' +
      (!state.favouritesOnly && state.ageFilter === "All" ? " mcapp-on" : "") +
      '" data-age-filter="All" aria-pressed="' +
      (!state.favouritesOnly && state.ageFilter === "All" ? "true" : "false") +
      '">All ages</button>';
    html += state.ages.map(function (age) {
      var on = !state.favouritesOnly && state.ageFilter === age.name;
      return '<button type="button" class="mcapp-tab' + (on ? " mcapp-on" : "") +
        '" data-age-filter="' + esc(age.name) + '" aria-pressed="' +
        (on ? "true" : "false") + '">' + esc(age.name) + "</button>";
    }).join("");
    html += '<button type="button" class="mcapp-tab' +
      (state.favouritesOnly ? " mcapp-on" : "") +
      '" data-favourites="1" aria-pressed="' +
      (state.favouritesOnly ? "true" : "false") + '">Favourites (' +
      state.favourites.length + ")</button>";
    els.tabs.innerHTML = html;
  }

  function renderBanner() {
    var n = state.results.length;
    if (state.query) {
      els.bannerTitle.textContent = 'Search: "' + state.query + '"';
      els.bannerSub.textContent =
        "Periods from every age that match your search. Open a card to read it in full.";
      if (state.ready) {
        els.status.textContent = periodWord(n) + " matching your search.";
      }
      return;
    }
    if (state.favouritesOnly) {
      els.bannerTitle.textContent = "Favourites";
      els.bannerSub.textContent = "Your saved periods, in chronological order.";
      if (state.ready) {
        els.status.textContent = periodWord(n) + " saved as favourites.";
      }
      return;
    }
    if (state.ageFilter !== "All") {
      var age = state.ages.filter(function (a) {
        return a.name === state.ageFilter;
      })[0];
      els.bannerTitle.textContent = state.ageFilter;
      els.bannerSub.textContent = age
        ? age.dates + ". " + firstSentence(age.summary)
        : "";
      if (state.ready) {
        els.status.textContent = periodWord(n) + " in this age.";
      }
      return;
    }
    els.bannerTitle.textContent = "All ages";
    els.bannerSub.textContent =
      "Nine ages, from Old English song to the present day. " +
      "Open a card to read the full story of each period.";
    if (state.ready) {
      els.status.textContent =
        state.flat.length + " periods across " + state.ages.length + " ages.";
    }
  }

  function tileHtml(entry) {
    var fav = state.favourites.indexOf(entry.name) !== -1;
    var colour = AGE_COLOURS[entry.ageIndex % AGE_COLOURS.length];
    var initial = entry.name.replace(/^[^A-Za-z0-9]+/, "").charAt(0).toUpperCase();
    return '<button type="button" class="mcapp-tile" data-period="' + esc(entry.name) +
      '" aria-label="Open ' + esc(entry.name) + ", " + esc(entry.ageName) + ", " +
      esc(entry.period.dates) + (fav ? ", favourite" : "") + '">' +
      '<span class="mcapp-tile-visual" style="background:' + colour + '">' +
        '<span class="mcapp-tile-initial" aria-hidden="true">' + esc(initial) + "</span>" +
        (fav ? '<span class="mcapp-tile-fav" aria-hidden="true">★</span>' : "") +
      "</span>" +
      '<span class="mcapp-tile-body">' +
        "<strong>" + esc(entry.name) + "</strong>" +
        '<span class="mcapp-tile-rule"></span>' +
        '<span class="mcapp-badges">' +
          '<span class="mcapp-badge">' + esc(entry.ageName) + "</span>" +
          '<span class="mcapp-badge">' + esc(entry.period.dates) + "</span>" +
        "</span>" +
        '<span class="mcapp-tile-foot">CLASS WITH MASON</span>' +
      "</span>" +
    "</button>";
  }

  function renderGrid() {
    els.grid.innerHTML = state.results.map(tileHtml).join("");
    if (state.ready && !state.results.length) {
      els.empty.textContent = state.favouritesOnly && !state.query
        ? "No favourites yet. Open a period and tap the star to save it here."
        : "Nothing matches. Try a writer such as Chaucer, a work such as " +
          "Frankenstein, or clear the search and filters.";
      els.empty.hidden = false;
    } else {
      els.empty.hidden = true;
    }
  }

  function renderHome() {
    state.results = currentResults();
    renderTabs();
    renderBanner();
    renderGrid();
  }

  /* ---------- reader rendering ---------- */

  function updateFavButton() {
    var fav = state.selected &&
      state.favourites.indexOf(state.selected.name) !== -1;
    els.fav.textContent = fav ? "★" : "☆";
    els.fav.setAttribute("aria-label",
      fav ? "Remove from favourites" : "Add to favourites");
    els.fav.setAttribute("title",
      fav ? "Remove from favourites" : "Add to favourites");
    els.fav.setAttribute("aria-pressed", fav ? "true" : "false");
    els.fav.classList.toggle("mcapp-on", !!fav);
  }

  function updatePager() {
    var i = state.readerList.indexOf(state.selected);
    var total = state.readerList.length;
    els.pagerCount.textContent = total ? (i + 1) + " of " + total : "";
    els.prev.disabled = i <= 0;
    els.next.disabled = i === -1 || i >= total - 1;
  }

  function renderReader() {
    var entry = state.selected;
    if (!entry) return;
    var p = entry.period;
    var age = entry.age;
    var writers = (p.keyWriters || []).map(function (w) {
      return "<li><strong>" + esc(w.name) + "</strong>, <em>" + esc(w.work) +
        "</em> (" + esc(w.year) + ")</li>";
    }).join("");
    var related = RELATED.map(function (r) {
      return '<a class="mcapp-tag" href="' + esc(r.url) +
        '" target="_blank" rel="noopener">' + esc(r.label) + "</a>";
    }).join("");
    /* Articles already on this site about these writers and works.
       Same tab, so readers stay on the site. */
    var readHere = "";
    if (p.links && p.links.length) {
      readHere = "<h4>Read on this site</h4>" +
        '<ul class="mcapp-readings">' + p.links.map(function (l) {
          return '<li><a href="' + esc(l.url) + '">' + esc(l.title) + "</a></li>";
        }).join("") + "</ul>";
    }
    /* Planned separate articles for this age. Named now, linked here
       once each one is published. */
    var coming = "";
    if (age.plannedArticles && age.plannedArticles.length) {
      coming = "<h4>More articles coming to this site</h4>" +
        '<p class="mcapp-planned-note">Planned articles for this age. ' +
        "We will link each one here when it is published.</p>" +
        '<ul class="mcapp-planned-articles">' + age.plannedArticles.map(function (a) {
          return "<li><strong>" + esc(a.title) + "</strong>" +
            (a.note ? ": " + esc(a.note) : "") + "</li>";
        }).join("") + "</ul>";
    }
    els.article.innerHTML =
      '<div class="mcapp-badges">' +
        '<span class="mcapp-badge">' + esc(age.name) + "</span>" +
        '<span class="mcapp-badge">' + esc(age.dates) + "</span>" +
      "</div>" +
      "<h3>" + esc(p.name) + "</h3>" +
      '<p class="mcapp-dates">' + esc(p.dates) + "</p>" +
      '<span class="mcapp-reader-rule"></span>' +
      "<p>" + esc(p.summary) + "</p>" +
      "<h4>Key writers and works</h4><ul>" + writers + "</ul>" +
      "<h4>Language and context</h4><p>" + esc(p.context) + "</p>" +
      '<div class="mcapp-hook mcapp-callout"><strong>Remember it:</strong> ' +
        esc(p.mnemonic) + "</div>" +
      "<h4>Did you know?</h4><p>" + esc(p.didYouKnow) + "</p>" +
      readHere + coming +
      "<h4>The wider age: " + esc(age.name) + "</h4><p>" + esc(age.summary) + "</p>" +
      "<h4>Keep exploring</h4>" +
      '<div class="mcapp-tags">' + related + "</div>";
    updateFavButton();
    updatePager();
  }

  function renderCredit() {
    var site = (state.meta && state.meta.site) || "https://www.authormasoncarter.com";
    els.credit.innerHTML = esc(creditText()) +
      ' · <a href="' + esc(site) + '" target="_blank" rel="noopener">Visit the site</a>';
    var pageCredit = document.getElementById("history-credit");
    if (pageCredit && state.meta) {
      pageCredit.innerHTML = esc(creditText()) +
        ' · <a href="' + esc(site) + '">Mason Carter | Author</a>';
    }
  }

  /* ---------- view changes ---------- */

  function openReader(entry, list) {
    liftOverlay();
    app.classList.add("mcapp-open");
    if (!entry) return;
    if (state.view === "home") state.homeScroll = els.main.scrollTop;
    state.selected = entry;
    state.readerList = (list && list.indexOf(entry) !== -1)
      ? list.slice()
      : [entry];
    state.view = "reader";
    renderReader();
    els.home.hidden = true;
    els.reader.hidden = false;
    els.main.scrollTop = 0;
    els.back.focus();
  }

  function showHome(restoreScroll, focusCard) {
    state.view = "home";
    els.reader.hidden = true;
    els.home.hidden = false;
    renderHome();
    els.main.scrollTop = restoreScroll ? state.homeScroll : 0;
    if (focusCard) {
      var card = state.selected && els.grid.querySelector(
        '[data-period="' + state.selected.name.replace(/"/g, '\\"') + '"]');
      var target = card || els.tabs.querySelector(".mcapp-tab.mcapp-on") ||
        els.grid.querySelector(".mcapp-tile");
      if (target) {
        try { target.focus({ preventScroll: true }); }
        catch (e) { target.focus(); }
      }
    }
  }

  function goBack() {
    showHome(true, true);
  }

  function moveReader(delta) {
    var i = state.readerList.indexOf(state.selected);
    var next = state.readerList[i + delta];
    if (!next) return;
    state.selected = next;
    renderReader();
    els.main.scrollTop = 0;
    /* Keep focus usable when the pager button just used reaches an end. */
    if (document.activeElement === els.prev && els.prev.disabled) els.next.focus();
    else if (document.activeElement === els.next && els.next.disabled) els.prev.focus();
  }

  /* ---------- actions ---------- */

  function toggleFavourite() {
    if (!state.selected) return;
    var name = state.selected.name;
    var i = state.favourites.indexOf(name);
    if (i === -1) state.favourites.push(name);
    else state.favourites.splice(i, 1);
    try {
      window.localStorage.setItem(FAV_KEY, JSON.stringify(state.favourites));
    } catch (e) { /* storage unavailable; favourites last for this session */ }
    updateFavButton();
    /* Refresh the home grid, tab count and banner behind the reader.
       The reader list stays as it was when the card was opened. */
    renderHome();
  }

  var copyTimer = null;
  function copyFeedback(glyph, title, status) {
    els.copy.textContent = glyph;
    els.copy.setAttribute("title", title);
    els.copy.setAttribute("aria-label", title);
    els.status.textContent = status;
    if (copyTimer) window.clearTimeout(copyTimer);
    copyTimer = window.setTimeout(function () {
      els.copy.textContent = "⧉";
      els.copy.setAttribute("title", "Copy summary");
      els.copy.setAttribute("aria-label", "Copy summary");
    }, 1800);
  }

  function copySummary() {
    var entry = state.selected;
    if (!entry) return;
    var p = entry.period;
    var writers = (p.keyWriters || []).map(function (w) {
      return w.name + ", " + w.work + " (" + w.year + ")";
    }).join("; ");
    var readHere = (p.links || []).map(function (l) {
      return l.title + ": " + l.url;
    }).join("\n");
    var text = p.name + " (" + p.dates + "), " + entry.ageName + "\n\n" +
      p.summary + "\n\nKey writers: " + writers + "\n\n" +
      "Remember it: " + p.mnemonic + "\n\n" +
      (readHere ? "Read on this site:\n" + readHere + "\n\n" : "") +
      creditText();
    function done() {
      copyFeedback("✓", "Summary copied", "Summary copied, credit included.");
    }
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); done(); }
      catch (e) {
        copyFeedback("!", "Copy failed in this browser",
          "Copy failed in this browser.");
      }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  }

  /* ---------- events ---------- */

  els.close.addEventListener("click", function () { close(); });
  /* Reader X returns to the card grid; only the grid X closes the app. */
  els.readerClose.addEventListener("click", goBack);
  els.back.addEventListener("click", goBack);
  els.fav.addEventListener("click", toggleFavourite);
  els.copy.addEventListener("click", copySummary);
  els.prev.addEventListener("click", function () { moveReader(-1); });
  els.next.addEventListener("click", function () { moveReader(1); });

  els.tabs.addEventListener("click", function (ev) {
    var favBtn = ev.target.closest("[data-favourites]");
    var btn = ev.target.closest("[data-age-filter]");
    if (!favBtn && !btn) return;
    /* One filter at a time: choosing a tab clears any search. */
    state.query = "";
    els.search.value = "";
    if (favBtn) {
      state.favouritesOnly = true;
    } else {
      state.favouritesOnly = false;
      state.ageFilter = btn.getAttribute("data-age-filter");
    }
    renderHome();
    els.main.scrollTop = 0;
    var selector = favBtn
      ? "[data-favourites]"
      : '[data-age-filter="' + state.ageFilter.replace(/"/g, '\\"') + '"]';
    var tab = els.tabs.querySelector(selector);
    if (tab) tab.focus();
  });

  els.grid.addEventListener("click", function (ev) {
    var tile = ev.target.closest("[data-period]");
    if (tile) openReader(state.byName[tile.getAttribute("data-period")], state.results);
  });

  els.search.addEventListener("input", function () {
    state.query = els.search.value;
    if (state.query) {
      /* Search looks across every age, whatever tab was open. */
      state.ageFilter = "All";
      state.favouritesOnly = false;
    }
    if (state.view === "reader") {
      showHome(false, false);
    } else {
      renderHome();
      els.main.scrollTop = 0;
    }
  });

  els.search.addEventListener("keydown", function (ev) {
    if (ev.key === "Enter") {
      ev.preventDefault();
      if (state.results.length) openReader(state.results[0], state.results);
    }
  });

  document.addEventListener("keydown", function (ev) {
    if (!app.classList.contains("mcapp-open")) return;
    if (ev.key === "Escape") {
      ev.preventDefault();
      if (state.view === "reader") goBack();
      else close();
      return;
    }
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    var active = document.activeElement;
    var typing = active === els.search || (active &&
      (active.tagName === "INPUT" || active.tagName === "TEXTAREA" ||
       active.tagName === "SELECT" || active.isContentEditable));
    if (typing) return;
    if (ev.key === "/") {
      ev.preventDefault();
      if (state.view === "reader") showHome(true, false);
      els.search.focus();
    } else if (state.view === "reader" && ev.key === "ArrowLeft") {
      ev.preventDefault();
      moveReader(-1);
    } else if (state.view === "reader" && ev.key === "ArrowRight") {
      ev.preventDefault();
      moveReader(1);
    }
  });

  /* ---------- launch / close (session is preserved) ---------- */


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
    state.launched = true;
    liftOverlay();
    app.classList.add("mcapp-open");
    document.body.classList.add("mcapp-locked");
    if (window.__historySetLaunchLoading) window.__historySetLaunchLoading(false);
  }

  function close() {
    state.launched = false;
    app.classList.remove("mcapp-open");
    document.body.classList.remove("mcapp-locked");
    restoreOverlay();
  }

  window.HistoryApp = {
    launch: launch,
    close: close,
    isReady: function () { return state.ready; }
  };

  /* ---------- load data ---------- */

  renderHome();
  renderCredit();
  els.status.textContent = "Loading the history timeline...";
  fetch(BASE + "history/data.json")
    .then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    })
    .then(function (data) {
      state.meta = data._meta || null;
      state.ages = data.ages || [];
      state.flat = flattenPeriods(state.ages);
      state.flat.forEach(function (e) { state.byName[e.name] = e; });
      state.ready = true;
      renderCredit();
      renderHome();
      if (window.__historyLaunchQueued) {
        window.__historyLaunchQueued = false;
        launch();
      } else if (window.__historySetLaunchLoading) {
        window.__historySetLaunchLoading(false);
      }
    })
    .catch(function () {
      els.status.textContent =
        "The history data could not be loaded. Check your connection and reopen the app.";
      els.empty.textContent =
        "The history data could not be loaded. Check your connection and reopen the app.";
      els.empty.hidden = false;
      if (window.__historySetLaunchLoading) window.__historySetLaunchLoading(false);
      window.__historyLaunchQueued = false;
    });
})();
