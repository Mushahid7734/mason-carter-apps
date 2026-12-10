/* Literary Movements: engine and interface.
   Movements live in movements/data.json in the mason-carter-apps repo and
   load lazily from jsDelivr, so the Blogger page stays a light shell.
   Shared styles live in shared/apps.css, scoped under .mcapp-scope.
   The app opens as an overlay inside the browser window; it never uses
   the Fullscreen API.
   Literary Movements by Mason Carter | Author (authormasoncarter.com). */
(function () {
  "use strict";

  var VERSION = (typeof window !== "undefined" && window.MOVEMENTS_VERSION) || "main";
  var BASE = "https://cdn.jsdelivr.net/gh/Mushahid7734/mason-carter-apps@" + VERSION + "/";
  var FAV_KEY = "movements-favourites";
  var FALLBACK_CREDIT = "Literary Movements by Mason Carter | Author (authormasoncarter.com)";
  var FALLBACK_SITE = "https://www.authormasoncarter.com";

  /* ---------- pure helpers (also used by the Node tests) ---------- */

  function normalise(s) {
    return String(s || "")
      .toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/['’]/g, "")
      .trim();
  }

  function haystacks(entry) {
    var works = (entry.majorWorks || []).map(function (w) {
      return (w.title || "") + " " + (w.author || "");
    }).join(" ");
    var readings = (entry.suggestedReadings || []).map(function (r) {
      return r.title || "";
    }).join(" ");
    var dives = (entry.deepDives || []).map(function (d) {
      return (d.title || "") + " " + (d.note || "");
    }).join(" ");
    return {
      name: normalise(entry.name),
      people: normalise((entry.keyAuthors || []).join(" ") + " " + works),
      themes: normalise((entry.themes || []).join(" ") + " " +
        (entry.characteristics || []).join(" ") + " " + (entry.period || "") +
        " " + (entry.region || "") + " " + readings + " " + dives),
      body: normalise((entry.overview || "") + " " + (entry.philosophy || "") +
        " " + (entry.legacy || "") + " " + (entry.memoryHook || ""))
    };
  }

  /* Score a movement against a query. Higher is better; 0 means no
     match. Name matches beat author and work matches, which beat
     theme matches, which beat a mention in the overview. Every word
     of a multi word query must match somewhere. */
  function scoreMovement(entry, query) {
    var q = normalise(query);
    if (!q) return 1;
    var h = haystacks(entry);
    var words = q.split(/\s+/);
    var total = 0;
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      var score = 0;
      if (h.name === w) score = 100;
      else if (h.name.indexOf(w) === 0) score = 90;
      else if (h.name.split(/[\s-]+/).some(function (part) {
        return part.indexOf(w) === 0;
      })) score = 80;
      else if (h.name.indexOf(w) !== -1) score = 70;
      else if (h.people.indexOf(w) !== -1) score = 60;
      else if (h.themes.indexOf(w) !== -1) score = 40;
      else if (h.body.indexOf(w) !== -1) score = 30;
      if (!score) return 0;
      total += score;
    }
    if (h.name === q) total += 50;
    return total;
  }

  /* Filter by period, favourites and query. With no query, results
     stay in chronological order by startYear, because this is a
     timeline. With a query, best match first (so searching
     "romanticism" opens Romanticism, not an earlier movement that
     merely mentions it), ties broken chronologically. */
  function searchMovements(movements, query, period, favouritesOnly, favourites) {
    var favs = favourites || [];
    var out = [];
    for (var i = 0; i < movements.length; i++) {
      var m = movements[i];
      if (period && period !== "All" && m.period !== period) continue;
      if (favouritesOnly && favs.indexOf(m.name) === -1) continue;
      var score = scoreMovement(m, query);
      if (score > 0) out.push({ entry: m, score: score });
    }
    var searching = normalise(query).length > 0;
    out.sort(function (a, b) {
      if (searching && b.score !== a.score) return b.score - a.score;
      if (a.entry.startYear !== b.entry.startYear) {
        return a.entry.startYear - b.entry.startYear;
      }
      return String(a.entry.name).localeCompare(String(b.entry.name));
    });
    return out.map(function (r) { return r.entry; });
  }

  /* Which movement the detail pane shows after the result list
     changes. keepSelection preserves the current movement when it is
     still in the list (timeline clicks, keyboard moves); otherwise
     the first result is shown (typing, changing filters). Callers
     that have just selected a specific movement MUST pass
     keepSelection, or the fresh selection is overwritten. */
  function pickSelection(results, selected, keepSelection) {
    if (keepSelection && selected && results.indexOf(selected) !== -1) {
      return selected;
    }
    return results.length ? results[0] : null;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { normalise: normalise, scoreMovement: scoreMovement,
      searchMovements: searchMovements, pickSelection: pickSelection };
  }
  if (typeof document === "undefined") return;

  /* ---------- state ---------- */

  var app = document.getElementById("movements-app");
  if (!app) return;
  app.classList.add("mcapp-scope");
  app.classList.add("mcapp-overlay");

  var state = {
    ready: false,
    movements: [],
    byName: {},
    periods: [],
    credit: FALLBACK_CREDIT,
    site: FALLBACK_SITE,
    query: "",
    period: "All",
    favouritesOnly: false,
    favourites: loadFavourites(),
    results: [],
    selected: null,
    launched: false,
    mobileView: "list"
  };

  function loadFavourites() {
    try {
      var raw = window.localStorage.getItem(FAV_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) { return []; }
  }
  function saveFavourites() {
    try { window.localStorage.setItem(FAV_KEY, JSON.stringify(state.favourites)); }
    catch (e) { /* private mode: favourites simply do not persist */ }
  }

  /* ---------- interface ---------- */

  app.innerHTML =
    '<div class="mcapp-head"><div>' +
      "<h2>Literary Movements</h2>" +
      '<p class="mcapp-sub">From Classical Antiquity to Cli-Fi: schools, manifestos and the works that carry them</p>' +
    "</div>" +
    '<button type="button" class="mcapp-close" id="movements-close">Close</button></div>' +
    '<div class="mcapp-tools">' +
      '<input type="search" class="mcapp-search" id="movements-q" ' +
        'placeholder="Search a movement, author, work or theme, for example Gothic, Woolf, alienation" ' +
        'autocomplete="off" aria-label="Search movements">' +
      '<div class="mcapp-chips" id="movements-chips" role="group" aria-label="Filter by period"></div>' +
      '<p class="mcapp-status" id="movements-status" role="status" aria-live="polite">Opening the movements timeline...</p>' +
      '<p class="mcapp-kbd-hint">Press / to search, arrow keys to walk the timeline, Esc to step back or close.</p>' +
    "</div>" +
    '<nav class="mcapp-timeline" id="movements-timeline" aria-label="Movements timeline"></nav>' +
    '<div class="mcapp-panes" id="movements-panes">' +
      '<div class="mcapp-list">' +
        '<p class="mcapp-count" id="movements-count" aria-live="polite"></p>' +
        '<div id="movements-list" role="listbox" aria-label="Matching movements"></div>' +
      "</div>" +
      '<div class="mcapp-detail" id="movements-detail"></div>' +
    "</div>" +
    '<p class="mcapp-credit" id="movements-app-credit"></p>';

  var els = {
    q: document.getElementById("movements-q"),
    chips: document.getElementById("movements-chips"),
    status: document.getElementById("movements-status"),
    timeline: document.getElementById("movements-timeline"),
    panes: document.getElementById("movements-panes"),
    list: document.getElementById("movements-list"),
    count: document.getElementById("movements-count"),
    detail: document.getElementById("movements-detail"),
    close: document.getElementById("movements-close"),
    credit: document.getElementById("movements-app-credit")
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function yearLabel(year) {
    if (year == null) return "present";
    return year < 0 ? Math.abs(year) + " BCE" : String(year);
  }

  function buildChips() {
    var counts = {};
    state.movements.forEach(function (m) {
      counts[m.period] = (counts[m.period] || 0) + 1;
    });
    var html = "";
    ["All"].concat(state.periods).forEach(function (period) {
      var n = period === "All" ? state.movements.length : (counts[period] || 0);
      var label = period === "All" ? "All periods" : period;
      html += '<button type="button" class="mcapp-chip' +
        (state.period === period ? " mcapp-on" : "") +
        '" data-period="' + esc(period) + '" aria-pressed="' +
        (state.period === period) + '">' + esc(label) + " (" + n + ")</button>";
    });
    html += '<button type="button" class="mcapp-chip' +
      (state.favouritesOnly ? " mcapp-on" : "") +
      '" id="movements-favchip" aria-pressed="' + state.favouritesOnly +
      '">&#9733; Favourites (' + state.favourites.length + ")</button>";
    els.chips.innerHTML = html;
    Array.prototype.forEach.call(
      els.chips.querySelectorAll("[data-period]"), function (btn) {
        btn.addEventListener("click", function () {
          state.period = btn.getAttribute("data-period");
          setMobileView("list");
          refresh(false);
        });
      });
    document.getElementById("movements-favchip").addEventListener("click", function () {
      state.favouritesOnly = !state.favouritesOnly;
      setMobileView("list");
      refresh(false);
    });
  }

  /* The timeline strip always shows every movement in chronological
     order, whatever the filters say, so the shape of literary
     history stays visible. Clicking a point opens that movement. */
  function renderTimeline(scrollToSelected) {
    var html = "";
    state.movements.forEach(function (m, i) {
      var on = state.selected === m;
      html += '<button type="button" class="mcapp-tl-item' + (on ? " mcapp-on" : "") +
        '" data-i="' + i + '" aria-current="' + on + '">' +
        "<strong>" + esc(m.name) + "</strong>" + esc(yearLabel(m.startYear)) +
        "</button>";
    });
    els.timeline.innerHTML = html;
    Array.prototype.forEach.call(
      els.timeline.querySelectorAll(".mcapp-tl-item"), function (btn) {
        btn.addEventListener("click", function () {
          openMovement(state.movements[Number(btn.getAttribute("data-i"))]);
        });
      });
    if (scrollToSelected) {
      var sel = els.timeline.querySelector(".mcapp-tl-item.mcapp-on");
      if (sel && sel.scrollIntoView) {
        sel.scrollIntoView({ block: "nearest", inline: "center" });
      }
    }
  }

  function renderList() {
    if (!state.results.length) {
      els.list.innerHTML = '<div class="mcapp-empty">No movement matches that search. ' +
        "Try a shorter spelling, another author or theme, or clear the period and " +
        "favourites filters.</div>";
      return;
    }
    var html = "";
    state.results.forEach(function (m, i) {
      var fav = state.favourites.indexOf(m.name) !== -1;
      html += '<button type="button" class="mcapp-item' +
        (state.selected === m ? " mcapp-sel" : "") +
        '" role="option" data-i="' + i + '" aria-selected="' +
        (state.selected === m) + '">' +
        "<strong>" + (fav ? "&#9733; " : "") + esc(m.name) + "</strong>" +
        '<span class="mcapp-item-meta">' + esc(m.dates) + " · " + esc(m.period) +
        "</span></button>";
    });
    els.list.innerHTML = html;
    Array.prototype.forEach.call(
      els.list.querySelectorAll(".mcapp-item"), function (btn) {
        btn.addEventListener("click", function () {
          select(state.results[Number(btn.getAttribute("data-i"))], true);
        });
      });
  }

  function tagList(items) {
    return '<div class="mcapp-tags">' + (items || []).map(function (item) {
      return '<span class="mcapp-tag">' + esc(item) + "</span>";
    }).join("") + "</div>";
  }

  function renderDetail() {
    var m = state.selected;
    if (!m) {
      els.detail.innerHTML = '<div class="mcapp-empty">Choose a movement from the ' +
        "timeline or the list, or search for an author, work or theme above.</div>";
      return;
    }
    var fav = state.favourites.indexOf(m.name) !== -1;
    var works = (m.majorWorks || []).map(function (w) {
      return "<li><em>" + esc(w.title) + "</em> by " + esc(w.author) +
        " (" + esc(yearLabel(w.year)) + ")</li>";
    }).join("");
    var characteristics = (m.characteristics || []).map(function (c) {
      return "<li>" + esc(c) + "</li>";
    }).join("");
    var readings = (m.suggestedReadings || []).map(function (r) {
      return '<li><a href="' + esc(r.url) + '">' + esc(r.title) + "</a></li>";
    }).join("");
    var dives = (m.deepDives || []).map(function (d) {
      return "<li><strong>" + esc(d.title) + "</strong>" +
        (d.note ? ": " + esc(d.note) : "") + "</li>";
    }).join("");
    els.detail.innerHTML =
      '<button type="button" class="mcapp-back" id="movements-back">' +
        "&larr; Back to movements</button>" +
      '<article class="mcapp-card">' +
      '<div class="mcapp-kicker">' + esc(m.period) + "</div>" +
      "<h3>" + esc(m.name) + "</h3>" +
      '<p class="mcapp-dates">' + esc(m.dates) + " · " + esc(m.region) + "</p>" +
      '<div class="mcapp-hook"><strong>Memory hook:</strong> ' +
        esc(m.memoryHook) + "</div>" +
      "<h4>Overview</h4><p>" + esc(m.overview) + "</p>" +
      "<h4>Philosophy</h4><p>" + esc(m.philosophy) + "</p>" +
      "<h4>Characteristics</h4><ul>" + characteristics + "</ul>" +
      "<h4>Key authors</h4>" + tagList(m.keyAuthors) +
      "<h4>Major works</h4><ul>" + works + "</ul>" +
      "<h4>Themes</h4>" + tagList(m.themes) +
      "<h4>Legacy</h4><p>" + esc(m.legacy) + "</p>" +
      (readings
        ? "<h4>Suggested readings on this site</h4>" +
          '<ul class="mcapp-readings">' + readings + "</ul>"
        : "") +
      (dives
        ? "<h4>More articles coming to this site</h4>" +
          '<p class="mcapp-planned-note">Planned full articles expanding this ' +
          "entry. They will be linked here as each one is published.</p>" +
          '<ul class="mcapp-planned-articles">' + dives + "</ul>"
        : "") +
      '<div class="mcapp-actions">' +
        '<button type="button" class="mcapp-btn' + (fav ? " mcapp-on" : "") +
          '" id="movements-fav" aria-pressed="' + fav + '">' +
          (fav ? "&#9733; Favourited" : "&#9734; Add to favourites") + "</button>" +
        '<button type="button" class="mcapp-btn" id="movements-copy">' +
          "Copy summary</button>" +
      "</div></article>";

    document.getElementById("movements-back").addEventListener("click", function () {
      setMobileView("list");
      els.q.focus();
    });
    document.getElementById("movements-fav").addEventListener("click", function () {
      var i = state.favourites.indexOf(m.name);
      if (i === -1) state.favourites.push(m.name);
      else state.favourites.splice(i, 1);
      saveFavourites();
      /* Re-render only, with keepSelection: the open movement stays
         open even if it was just un-favourited under the
         favourites filter. Chips update their counts too. */
      buildChips();
      renderList();
      renderDetail();
      renderTimeline(false);
    });
    document.getElementById("movements-copy").addEventListener("click", function () {
      var readingText = (m.suggestedReadings || []).map(function (r) {
        return r.title + ": " + r.url;
      }).join("\n");
      var text = m.name + " (" + m.dates + ", " + m.period + ")\n" +
        m.overview + "\nMemory hook: " + m.memoryHook + "\n" +
        "Key authors: " + (m.keyAuthors || []).join(", ") + ".\n" +
        (readingText ? "Suggested readings on this site:\n" + readingText + "\n" : "") +
        "From " + state.credit + ", " + state.site;
      var done = function () {
        els.status.textContent = "Summary copied, credit and all.";
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () {
          fallbackCopy(text); done();
        });
      } else { fallbackCopy(text); done(); }
    });
  }

  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); } catch (e) { /* clipboard unavailable */ }
    document.body.removeChild(ta);
  }

  function isNarrow() {
    return window.matchMedia("(max-width: 760px)").matches;
  }

  /* On narrow screens the two panes become two views: the movement
     list and the detail card. The class on the panes container
     switches between them; on desktop both always show. */
  function setMobileView(view) {
    state.mobileView = view;
    els.panes.classList.toggle("mcapp-show-detail", view === "detail");
    if (view === "detail") els.detail.scrollTop = 0;
  }

  function select(movement, showDetail) {
    state.selected = movement;
    renderList();
    renderDetail();
    renderTimeline(true);
    if (showDetail && isNarrow()) setMobileView("detail");
  }

  /* Open one specific movement (timeline click) whatever the
     current search and filters say: clear them so the movement is
     in the list, select it, and refresh WITH keepSelection so
     refresh does not overwrite it with the first result. */
  function openMovement(movement) {
    if (!movement) return;
    state.query = ""; els.q.value = "";
    state.period = "All"; state.favouritesOnly = false;
    state.selected = movement;
    refresh(true);
    renderTimeline(true);
    if (isNarrow()) {
      setMobileView("detail");
    } else {
      var sel = els.list.querySelector(".mcapp-item.mcapp-sel");
      if (sel) sel.scrollIntoView({ block: "nearest" });
    }
  }

  function refresh(keepSelection) {
    state.results = searchMovements(state.movements, state.query, state.period,
      state.favouritesOnly, state.favourites);
    buildChips();
    state.selected = pickSelection(state.results, state.selected, keepSelection);
    var n = state.results.length;
    els.status.textContent = state.ready
      ? n + (n === 1 ? " movement" : " movements") + " on the timeline" +
        (state.query ? ' for "' + state.query + '"' : "") +
        (state.period !== "All" ? ", " + state.period : "") +
        (state.favouritesOnly ? ", favourites only" : "") + "."
      : "Opening the movements timeline...";
    els.count.textContent = !state.ready ? "" :
      n === state.movements.length
        ? "All " + n + " movements, in chronological order"
        : n + " of " + state.movements.length + " movements";
    renderTimeline(false);
    renderList();
    renderDetail();
  }

  /* ---------- events ---------- */

  var debounce = null;
  els.q.addEventListener("input", function () {
    window.clearTimeout(debounce);
    debounce = window.setTimeout(function () {
      state.query = els.q.value.trim();
      setMobileView("list");
      refresh(false);
    }, 90);
  });

  document.addEventListener("keydown", function (e) {
    if (!state.launched) return;
    var tag = (e.target && e.target.tagName) || "";
    if (e.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA") {
      e.preventDefault();
      els.q.focus(); els.q.select();
    } else if (e.key === "Enter" && tag === "INPUT" && state.selected) {
      e.preventDefault();
      select(state.selected, true);
      var sel = els.list.querySelector(".mcapp-item.mcapp-sel");
      if (sel && !isNarrow()) sel.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Escape") {
      /* Esc steps back before it closes: detail to list on mobile,
         then clear a search, then close the overlay. */
      if (isNarrow() && state.mobileView === "detail") {
        setMobileView("list");
      } else if (document.activeElement === els.q && els.q.value) {
        els.q.value = ""; state.query = ""; refresh(false);
      } else {
        close();
      }
    } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && state.results.length) {
      if (tag === "INPUT" && e.key === "ArrowUp") return;
      e.preventDefault();
      var i = state.results.indexOf(state.selected);
      i = e.key === "ArrowDown"
        ? Math.min(state.results.length - 1, i + 1)
        : Math.max(0, i - 1);
      select(state.results[i], false);
      var btn = els.list.querySelector('[data-i="' + i + '"]');
      if (btn) btn.scrollIntoView({ block: "nearest" });
    }
  });

  /* ---------- launch and close ----------
     Launch opens the app as a fixed overlay covering the browser
     viewport, inside the browser window only; it never takes over
     the whole screen. Closing returns to the page with the session
     (search, filters, selection, favourites) preserved. */

  function launch() {
    state.launched = true;
    app.classList.add("mcapp-open");
    document.body.classList.add("mcapp-locked");
    window.setTimeout(function () { els.q.focus(); }, 60);
  }

  function close() {
    state.launched = false;
    app.classList.remove("mcapp-open");
    document.body.classList.remove("mcapp-locked");
    var btn = document.getElementById("movements-launch-btn");
    if (btn) btn.focus();
  }

  els.close.addEventListener("click", close);

  window.MovementsApp = {
    launch: launch,
    close: close,
    isReady: function () { return state.ready; }
  };

  /* ---------- load movements ---------- */

  function applyCredit(meta) {
    if (meta) {
      state.credit = meta.credit || FALLBACK_CREDIT;
      state.site = meta.site || FALLBACK_SITE;
    }
    var html = esc(state.credit).replace(
      "Mason Carter | Author",
      '<a href="' + esc(state.site) + '">Mason Carter | Author</a>');
    els.credit.innerHTML = html;
    var stubCredit = document.getElementById("movements-credit");
    if (stubCredit) stubCredit.innerHTML = html;
  }
  applyCredit(null);

  fetch(BASE + "movements/data.json")
    .then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    })
    .then(function (data) {
      state.movements = (data.movements || []).slice().sort(function (a, b) {
        if (a.startYear !== b.startYear) return a.startYear - b.startYear;
        return String(a.name).localeCompare(String(b.name));
      });
      state.periods = data.periods || [];
      state.byName = {};
      state.movements.forEach(function (m) { state.byName[m.name] = m; });
      state.ready = true;
      applyCredit(data._meta);
      refresh(false);
      if (window.__movementsSetLaunchLoading) window.__movementsSetLaunchLoading(false);
      if (window.__movementsLaunchQueued) {
        window.__movementsLaunchQueued = false;
        launch();
      }
    })
    .catch(function () {
      state.ready = false;
      els.status.textContent = "The movements timeline could not be opened. " +
        "Check your connection and launch again; the introduction and FAQ " +
        "on the page still work.";
      if (window.__movementsSetLaunchLoading) window.__movementsSetLaunchLoading(false);
      window.__movementsLaunchQueued = false;
    });
})();
