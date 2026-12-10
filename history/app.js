/* History of English Literature: engine and interface.
   Data lives in data.json in the mason-carter-apps repo and loads lazily
   from jsDelivr, so the Blogger page stays a light shell. Scoped under
   #history-app, using the shared mcapp design system.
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
    expanded: {},
    results: [],
    selected: null,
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

  /* ---------- skeleton ---------- */

  app.classList.add("mcapp-scope", "mcapp-overlay");
  app.innerHTML =
    '<div class="mcapp-head">' +
      "<div><h2>History of English Literature</h2>" +
      '<p class="mcapp-sub">Nine ages, from Old English song to the present day</p></div>' +
      '<button type="button" class="mcapp-close" id="history-close">Close</button>' +
    "</div>" +
    '<div class="mcapp-timeline" id="history-timeline" aria-label="Timeline of ages"></div>' +
    '<div class="mcapp-tools">' +
      '<input type="search" class="mcapp-search" id="history-search" ' +
        'placeholder="Search writers, works, periods or ages" aria-label="Search the history">' +
      '<div class="mcapp-chips" id="history-chips"></div>' +
      '<div class="mcapp-status" id="history-status" role="status"></div>' +
      '<div class="mcapp-kbd-hint">Press / to search, arrow keys to move, Esc to go back or close.</div>' +
    "</div>" +
    '<div class="mcapp-panes" id="history-panes">' +
      '<div class="mcapp-list" id="history-list"></div>' +
      '<div class="mcapp-detail" id="history-detail"></div>' +
    "</div>" +
    '<div class="mcapp-credit" id="history-credit-footer"></div>';

  var els = {
    timeline: document.getElementById("history-timeline"),
    search: document.getElementById("history-search"),
    chips: document.getElementById("history-chips"),
    status: document.getElementById("history-status"),
    panes: document.getElementById("history-panes"),
    list: document.getElementById("history-list"),
    detail: document.getElementById("history-detail"),
    credit: document.getElementById("history-credit-footer"),
    close: document.getElementById("history-close")
  };

  /* ---------- rendering ---------- */

  function currentResults() {
    return searchPeriods(state.flat, state.query, state.ageFilter,
      state.favouritesOnly, state.favourites);
  }

  function renderTimeline() {
    els.timeline.innerHTML = state.ages.map(function (age) {
      var on = state.selected && state.selected.ageName === age.name;
      return '<button type="button" class="mcapp-tl-item' + (on ? " mcapp-on" : "") +
        '" data-age="' + esc(age.name) + '"><strong>' + esc(age.name) + "</strong>" +
        esc(age.dates) + "</button>";
    }).join("");
  }

  function renderChips() {
    var html = '<button type="button" class="mcapp-chip' +
      (state.ageFilter === "All" ? " mcapp-on" : "") +
      '" data-age-filter="All">All ages</button>';
    html += state.ages.map(function (age) {
      return '<button type="button" class="mcapp-chip' +
        (state.ageFilter === age.name ? " mcapp-on" : "") +
        '" data-age-filter="' + esc(age.name) + '">' + esc(age.name) + "</button>";
    }).join("");
    html += '<button type="button" class="mcapp-chip' +
      (state.favouritesOnly ? " mcapp-on" : "") +
      '" data-favourites="1">Favourites' +
      (state.favourites.length ? " (" + state.favourites.length + ")" : "") + "</button>";
    els.chips.innerHTML = html;
  }

  function itemHtml(entry) {
    var sel = state.selected === entry;
    var fav = state.favourites.indexOf(entry.name) !== -1;
    return '<button type="button" class="mcapp-item' + (sel ? " mcapp-sel" : "") +
      '" data-period="' + esc(entry.name) + '"><strong>' + esc(entry.name) +
      (fav ? " ★" : "") + '</strong><span class="mcapp-item-meta">' +
      esc(entry.period.dates) + " · " + esc(entry.ageName) + "</span></button>";
  }

  function renderList() {
    var results = state.results;
    var count = '<p class="mcapp-count">' + results.length +
      (results.length === 1 ? " period" : " periods") +
      (state.query ? " matching your search" : "") + "</p>";
    if (!results.length) {
      els.list.innerHTML = count +
        '<div class="mcapp-empty">Nothing matches. Try a writer such as Chaucer, ' +
        "a work such as Frankenstein, or clear the search and filters.</div>";
      return;
    }
    if (state.query) {
      /* Search flattens matching sub-periods across all ages. */
      els.list.innerHTML = count + results.map(itemHtml).join("");
      return;
    }
    var html = count;
    state.ages.forEach(function (age) {
      var inAge = results.filter(function (e) { return e.ageName === age.name; });
      if (!inAge.length) return;
      var open = !!state.expanded[age.name];
      html += '<div class="mcapp-group">' +
        '<button type="button" class="mcapp-group-head" data-group="' + esc(age.name) +
        '" aria-expanded="' + (open ? "true" : "false") + '"><strong>' +
        (open ? "▾ " : "▸ ") + esc(age.name) + '</strong>' +
        '<span class="mcapp-item-meta">' + esc(age.dates) + " · " +
        inAge.length + (inAge.length === 1 ? " period" : " periods") + "</span></button>";
      if (open) {
        html += '<div class="mcapp-group-body">' + inAge.map(itemHtml).join("") + "</div>";
      }
      html += "</div>";
    });
    els.list.innerHTML = html;
  }

  function renderDetail() {
    var entry = state.selected;
    if (!entry) {
      els.detail.innerHTML =
        '<div class="mcapp-empty">Choose a period from the list, tap an age on the ' +
        "timeline, or search for a writer or work.</div>";
      return;
    }
    var p = entry.period;
    var age = entry.age;
    var fav = state.favourites.indexOf(entry.name) !== -1;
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
    els.detail.innerHTML =
      '<button type="button" class="mcapp-back" id="history-back">Back to periods</button>' +
      '<article class="mcapp-card">' +
        '<div class="mcapp-kicker">' + esc(age.name) + " · " + esc(age.dates) + "</div>" +
        "<h3>" + esc(p.name) + "</h3>" +
        '<p class="mcapp-dates">' + esc(p.dates) + "</p>" +
        "<p>" + esc(p.summary) + "</p>" +
        "<h4>Key writers and works</h4><ul>" + writers + "</ul>" +
        "<h4>Language and context</h4><p>" + esc(p.context) + "</p>" +
        '<div class="mcapp-hook"><strong>Remember it:</strong> ' + esc(p.mnemonic) + "</div>" +
        "<h4>Did you know?</h4><p>" + esc(p.didYouKnow) + "</p>" +
        readHere + coming +
        "<h4>The wider age: " + esc(age.name) + "</h4><p>" + esc(age.summary) + "</p>" +
        "<h4>Keep exploring</h4>" +
        '<div class="mcapp-tags">' + related + "</div>" +
        '<div class="mcapp-actions">' +
          '<button type="button" class="mcapp-btn' + (fav ? " mcapp-on" : "") +
            '" id="history-fav">' + (fav ? "★ Favourited" : "☆ Add to favourites") + "</button>" +
          '<button type="button" class="mcapp-btn" id="history-copy">Copy summary</button>' +
        "</div>" +
      "</article>";
    var back = document.getElementById("history-back");
    if (back) back.addEventListener("click", function () {
      els.panes.classList.remove("mcapp-show-detail");
    });
    document.getElementById("history-fav").addEventListener("click", toggleFavourite);
    document.getElementById("history-copy").addEventListener("click", copySummary);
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

  function refresh(keepSelection) {
    state.results = currentResults();
    state.selected = pickSelection(state.results, state.selected, keepSelection);
    renderTimeline();
    renderChips();
    renderList();
    renderDetail();
    els.status.textContent = state.ready
      ? state.flat.length + " periods across " + state.ages.length + " ages."
      : "";
  }

  function select(entry, showDetail) {
    if (!entry) return;
    state.selected = entry;
    state.expanded[entry.ageName] = true;
    refresh(true);
    if (showDetail) els.panes.classList.add("mcapp-show-detail");
    els.detail.scrollTop = 0;
    var sel = els.list.querySelector(".mcapp-item.mcapp-sel");
    if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: "nearest" });
  }

  function jumpToAge(ageName) {
    var age = state.ages.filter(function (a) { return a.name === ageName; })[0];
    if (!age) return;
    state.ageFilter = "All";
    state.favouritesOnly = false;
    state.query = "";
    els.search.value = "";
    state.expanded[ageName] = true;
    var first = state.flat.filter(function (e) { return e.ageName === ageName; })[0];
    select(first, true);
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
    refresh(true);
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
    function done() { els.status.textContent = "Summary copied, credit included."; }
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); done(); }
      catch (e) { els.status.textContent = "Copy failed in this browser."; }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  }

  function moveSelection(delta) {
    if (!state.results.length) return;
    var i = state.results.indexOf(state.selected);
    var next = i === -1 ? 0 : Math.min(state.results.length - 1, Math.max(0, i + delta));
    select(state.results[next], false);
  }

  /* ---------- events ---------- */

  els.close.addEventListener("click", function () { close(); });

  els.timeline.addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-age]");
    if (btn) jumpToAge(btn.getAttribute("data-age"));
  });

  els.chips.addEventListener("click", function (ev) {
    var favBtn = ev.target.closest("[data-favourites]");
    if (favBtn) {
      state.favouritesOnly = !state.favouritesOnly;
      refresh(false);
      return;
    }
    var btn = ev.target.closest("[data-age-filter]");
    if (!btn) return;
    state.ageFilter = btn.getAttribute("data-age-filter");
    if (state.ageFilter !== "All") state.expanded[state.ageFilter] = true;
    refresh(false);
  });

  els.list.addEventListener("click", function (ev) {
    var head = ev.target.closest("[data-group]");
    if (head) {
      var name = head.getAttribute("data-group");
      state.expanded[name] = !state.expanded[name];
      renderList();
      return;
    }
    var item = ev.target.closest("[data-period]");
    if (item) select(state.byName[item.getAttribute("data-period")], true);
  });

  els.search.addEventListener("input", function () {
    state.query = els.search.value;
    refresh(false);
  });

  document.addEventListener("keydown", function (ev) {
    if (!app.classList.contains("mcapp-open")) return;
    var typing = document.activeElement === els.search;
    if (ev.key === "/" && !typing) {
      ev.preventDefault();
      els.search.focus();
    } else if (ev.key === "ArrowDown") {
      ev.preventDefault();
      moveSelection(1);
    } else if (ev.key === "ArrowUp") {
      ev.preventDefault();
      moveSelection(-1);
    } else if (ev.key === "Escape") {
      if (els.panes.classList.contains("mcapp-show-detail")) {
        els.panes.classList.remove("mcapp-show-detail");
      } else {
        close();
      }
    }
  });

  /* ---------- launch / close (session is preserved) ---------- */

  function launch() {
    state.launched = true;
    app.classList.add("mcapp-open");
    document.body.classList.add("mcapp-locked");
    if (window.__historySetLaunchLoading) window.__historySetLaunchLoading(false);
  }

  function close() {
    state.launched = false;
    app.classList.remove("mcapp-open");
    document.body.classList.remove("mcapp-locked");
  }

  window.HistoryApp = {
    launch: launch,
    close: close,
    isReady: function () { return state.ready; }
  };

  /* ---------- load data ---------- */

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
      if (state.ages.length) state.expanded[state.ages[0].name] = true;
      state.ready = true;
      renderCredit();
      refresh(false);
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
      if (window.__historySetLaunchLoading) window.__historySetLaunchLoading(false);
      window.__historyLaunchQueued = false;
    });
})();
