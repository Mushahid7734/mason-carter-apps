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

  /* Flat muted tile colours, chosen by period index. */
  var TILE_COLOURS = ["#7a8b6f", "#8a7a5b", "#6f7f8c", "#93705f",
    "#7d6b7a", "#5f7a72", "#96866a", "#6b6f8a"];

  var state = {
    ready: false,
    loadError: "",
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
    view: "home",
    readerList: [],
    homeScroll: 0,
    launched: false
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

  /* ---------- interface ----------
     Home is a card grid with period tabs, a banner and a quiet
     timeline strip. Opening a card or a timeline point replaces the
     grid with a full height reader inside the overlay; the pager
     walks the filtered results the reader was opened from. */

  app.innerHTML =
    '<div class="mcapp-head">' +
      '<div class="mcapp-brand"><span class="mcapp-brand-mark">M</span>' +
        "<span><strong>Literary Movements</strong>" +
        "<small>Class with Mason</small></span></div>" +
      '<div class="mcapp-head-actions">' +
        '<input type="search" class="mcapp-search" id="movements-q" ' +
          'placeholder="Search movements, authors, works or themes" ' +
          'autocomplete="off" aria-label="Search movements">' +
        '<button type="button" class="mcapp-round-btn mcapp-close" ' +
          'id="movements-close" aria-label="Close the app" title="Close the app">&times;</button>' +
      "</div></div>" +
    '<div class="mcapp-main" id="movements-main">' +
      '<section class="mcapp-home" id="movements-home">' +
        '<div class="mcapp-tabs" id="movements-tabs" role="group" ' +
          'aria-label="Filter by period"></div>' +
        '<div class="mcapp-banner">' +
          '<h3 id="movements-banner-title">All periods</h3>' +
          '<p id="movements-banner-sub">From Classical Antiquity to Cli-Fi: ' +
            "schools, manifestos and the works that carry them</p>" +
          '<p class="mcapp-status" id="movements-status" role="status" ' +
            'aria-live="polite">Opening the movements timeline...</p>' +
        "</div>" +
        '<nav class="mcapp-timeline" id="movements-timeline" ' +
          'aria-label="Movements timeline"></nav>' +
        '<div class="mcapp-grid" id="movements-grid"></div>' +
        '<p class="mcapp-credit" id="movements-app-credit"></p>' +
      "</section>" +
      '<section class="mcapp-reader" id="movements-reader" hidden>' +
        '<div class="mcapp-reader-head">' +
          '<span class="mcapp-reader-brand">Literary Movements</span>' +
          '<div class="mcapp-reader-actions">' +
            '<button type="button" class="mcapp-round-btn" id="movements-back" ' +
              'aria-label="Back to cards" title="Back to cards">&larr;</button>' +
            '<button type="button" class="mcapp-round-btn" id="movements-fav" ' +
              'aria-label="Add to favourites" title="Add to favourites" ' +
              'aria-pressed="false">&#9734;</button>' +
            '<button type="button" class="mcapp-round-btn" id="movements-copy" ' +
              'aria-label="Copy summary" title="Copy summary">&#10697;</button>' +
            '<button type="button" class="mcapp-round-btn mcapp-close" ' +
              'id="movements-reader-close" aria-label="Back to cards" ' +
              'title="Back to cards">&times;</button>' +
          "</div></div>" +
        '<article class="mcapp-card mcapp-reader-body" ' +
          'id="movements-reader-body"></article>' +
        '<footer class="mcapp-pager">' +
          '<button type="button" class="mcapp-pager-btn" id="movements-prev">' +
            "&larr; Previous</button>" +
          '<span class="mcapp-pager-count" id="movements-pager-count"></span>' +
          '<button type="button" class="mcapp-pager-btn" id="movements-next">' +
            "Next &rarr;</button>" +
        "</footer>" +
      "</section>" +
    "</div>";

  var els = {
    q: document.getElementById("movements-q"),
    tabs: document.getElementById("movements-tabs"),
    bannerTitle: document.getElementById("movements-banner-title"),
    bannerSub: document.getElementById("movements-banner-sub"),
    status: document.getElementById("movements-status"),
    timeline: document.getElementById("movements-timeline"),
    main: document.getElementById("movements-main"),
    home: document.getElementById("movements-home"),
    reader: document.getElementById("movements-reader"),
    grid: document.getElementById("movements-grid"),
    readerBody: document.getElementById("movements-reader-body"),
    back: document.getElementById("movements-back"),
    fav: document.getElementById("movements-fav"),
    copy: document.getElementById("movements-copy"),
    readerClose: document.getElementById("movements-reader-close"),
    prev: document.getElementById("movements-prev"),
    next: document.getElementById("movements-next"),
    pagerCount: document.getElementById("movements-pager-count"),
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

  function focusEl(el) {
    if (!el) return;
    try { el.focus({ preventScroll: true }); }
    catch (e) { el.focus(); }
  }

  function tileColour(movement) {
    var i = state.periods.indexOf(movement.period);
    if (i < 0) i = String(movement.name || "").length;
    return TILE_COLOURS[i % TILE_COLOURS.length];
  }

  function tileInitial(movement) {
    var name = String(movement.name || "").replace(/^the\s+/i, "");
    var match = name.match(/[A-Za-z0-9]/);
    return match ? match[0].toUpperCase() : "M";
  }

  function buildTabs() {
    var counts = {};
    state.movements.forEach(function (m) {
      counts[m.period] = (counts[m.period] || 0) + 1;
    });
    var html = "";
    ["All"].concat(state.periods).forEach(function (period) {
      var on = !state.favouritesOnly && state.period === period;
      var n = period === "All" ? state.movements.length : (counts[period] || 0);
      var label = period === "All" ? "All periods" : period;
      html += '<button type="button" class="mcapp-tab' + (on ? " mcapp-on" : "") +
        '" data-tab="' + esc(period) + '" aria-pressed="' + on + '">' +
        esc(label) + " (" + n + ")</button>";
    });
    html += '<button type="button" class="mcapp-tab' +
      (state.favouritesOnly ? " mcapp-on" : "") +
      '" data-tab="__favourites" aria-pressed="' + state.favouritesOnly +
      '">&#9733; Favourites (' + state.favourites.length + ")</button>";
    els.tabs.innerHTML = html;
    Array.prototype.forEach.call(
      els.tabs.querySelectorAll("[data-tab]"), function (btn) {
        btn.addEventListener("click", function () {
          var tab = btn.getAttribute("data-tab");
          if (tab === "__favourites") {
            state.favouritesOnly = true;
            state.period = "All";
          } else {
            state.favouritesOnly = false;
            state.period = tab;
          }
          state.homeScroll = 0;
          refresh();
          showHome(false);
          focusEl(els.tabs.querySelector(
            '[data-tab="' + tab.replace(/"/g, "") + '"]'));
        });
      });
  }

  function renderBanner() {
    var title, sub;
    if (state.favouritesOnly) {
      title = "Favourites";
      sub = "Movements you have saved on this device.";
    } else if (state.period !== "All") {
      title = state.period;
      sub = "Movements in this period, in chronological order.";
    } else {
      title = "All periods";
      sub = "From Classical Antiquity to Cli-Fi: schools, manifestos " +
        "and the works that carry them";
    }
    if (state.query) {
      sub = title + ". " + sub;
      title = 'Results for "' + state.query + '"';
    }
    els.bannerTitle.textContent = title;
    els.bannerSub.textContent = sub;
    if (state.loadError) {
      els.status.textContent = state.loadError;
    } else if (!state.ready) {
      els.status.textContent = "Opening the movements timeline...";
    } else {
      var n = state.results.length;
      els.status.textContent =
        n + (n === 1 ? " movement" : " movements") + " on the timeline" +
        (state.query ? ' for "' + state.query + '"' : "") +
        (state.period !== "All" ? ", " + state.period : "") +
        (state.favouritesOnly ? ", favourites only" : "") + ".";
    }
  }

  /* The timeline strip always shows every movement in chronological
     order, whatever the filters say, so the shape of literary
     history stays visible. Clicking a point opens that movement. */
  function renderTimeline() {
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
  }

  function centreTimeline() {
    var sel = els.timeline.querySelector(".mcapp-tl-item.mcapp-on");
    if (!sel) return;
    els.timeline.scrollLeft = Math.max(0,
      sel.offsetLeft - (els.timeline.clientWidth - sel.offsetWidth) / 2);
  }

  function renderGrid() {
    if (!state.ready) {
      els.grid.innerHTML = state.loadError
        ? '<div class="mcapp-empty">The movements timeline could not be ' +
          "opened. Check your connection and launch again.</div>"
        : "";
      return;
    }
    if (!state.results.length) {
      els.grid.innerHTML = '<div class="mcapp-empty">' +
        (state.favouritesOnly && !state.query
          ? "No favourites yet. Open a movement and tap the star to save it here."
          : "No movement matches that search. Try a shorter spelling, " +
            "another author or theme, or clear the period and " +
            "favourites filters.") +
        "</div>";
      return;
    }
    var html = "";
    state.results.forEach(function (m, i) {
      var fav = state.favourites.indexOf(m.name) !== -1;
      html += '<button type="button" class="mcapp-tile" data-i="' + i +
        '" data-name="' + esc(m.name) + '" aria-label="' +
        esc(m.name + ", " + m.dates + ", " + m.period +
          (fav ? ", favourite" : "")) + '">' +
        '<span class="mcapp-tile-visual" style="background-color:' +
          tileColour(m) + '">' +
          '<span class="mcapp-tile-initial">' + esc(tileInitial(m)) + "</span>" +
          (fav ? '<span class="mcapp-tile-fav">&#9733;</span>' : "") +
        "</span>" +
        '<span class="mcapp-tile-body"><strong>' + esc(m.name) + "</strong>" +
          '<span class="mcapp-tile-rule"></span>' +
          '<span class="mcapp-badges">' +
            '<span class="mcapp-badge">' + esc(m.period) + "</span>" +
            '<span class="mcapp-badge">' + esc(m.dates) + "</span>" +
          "</span>" +
          '<span class="mcapp-tile-foot">CLASS WITH MASON</span>' +
        "</span></button>";
    });
    els.grid.innerHTML = html;
    Array.prototype.forEach.call(
      els.grid.querySelectorAll(".mcapp-tile"), function (btn) {
        btn.addEventListener("click", function () {
          openReader(state.results[Number(btn.getAttribute("data-i"))],
            state.results);
        });
      });
  }

  function tagList(items) {
    return '<div class="mcapp-tags">' + (items || []).map(function (item) {
      return '<span class="mcapp-tag">' + esc(item) + "</span>";
    }).join("") + "</div>";
  }

  function updateReaderActions() {
    var m = state.selected;
    var fav = !!m && state.favourites.indexOf(m.name) !== -1;
    els.fav.innerHTML = fav ? "&#9733;" : "&#9734;";
    els.fav.setAttribute("aria-pressed", String(fav));
    els.fav.setAttribute("aria-label",
      fav ? "Remove from favourites" : "Add to favourites");
    els.fav.setAttribute("title",
      fav ? "Remove from favourites" : "Add to favourites");
    els.fav.classList.toggle("mcapp-on", fav);
  }

  function updatePager() {
    var i = state.readerList.indexOf(state.selected);
    els.pagerCount.textContent = state.readerList.length && i !== -1
      ? (i + 1) + " of " + state.readerList.length : "";
    els.prev.disabled = i <= 0;
    els.next.disabled = i === -1 || i >= state.readerList.length - 1;
  }

  function renderReader() {
    var m = state.selected;
    updateReaderActions();
    updatePager();
    if (!m) {
      els.readerBody.innerHTML = '<div class="mcapp-empty">Choose a movement ' +
        "from the timeline or the cards, or search for an author, work " +
        "or theme above.</div>";
      return;
    }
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
    els.readerBody.innerHTML =
      '<div class="mcapp-badges">' +
        '<span class="mcapp-badge">' + esc(m.period) + "</span>" +
        '<span class="mcapp-badge">' + esc(m.dates) + "</span></div>" +
      "<h3>" + esc(m.name) + "</h3>" +
      '<p class="mcapp-dates">' + esc(m.dates) + " · " + esc(m.region) + "</p>" +
      '<span class="mcapp-reader-rule"></span>' +
      '<div class="mcapp-hook mcapp-callout"><strong>Memory hook:</strong> ' +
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
        : "");
  }

  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); } catch (e) { /* clipboard unavailable */ }
    document.body.removeChild(ta);
  }

  var copyTimer = null;
  function copySummary() {
    var m = state.selected;
    if (!m) return;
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
      els.copy.innerHTML = "&#10003;";
      els.copy.setAttribute("aria-label", "Summary copied");
      els.copy.setAttribute("title", "Summary copied");
      window.clearTimeout(copyTimer);
      copyTimer = window.setTimeout(function () {
        els.copy.innerHTML = "&#10697;";
        els.copy.setAttribute("aria-label", "Copy summary");
        els.copy.setAttribute("title", "Copy summary");
      }, 1600);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () {
        fallbackCopy(text); done();
      });
    } else { fallbackCopy(text); done(); }
  }

  function toggleFavourite() {
    var m = state.selected;
    if (!m) return;
    var i = state.favourites.indexOf(m.name);
    if (i === -1) state.favourites.push(m.name);
    else state.favourites.splice(i, 1);
    saveFavourites();
    /* Results, tiles, banner and counts update at once, but the
       reader stays open and its pager keeps the snapshot list, so
       un-favouriting under the favourites filter does not break it. */
    state.results = searchMovements(state.movements, state.query,
      state.period, state.favouritesOnly, state.favourites);
    buildTabs();
    renderBanner();
    renderTimeline();
    renderGrid();
    updateReaderActions();
    updatePager();
  }

  /* ---------- home and reader ---------- */

  function refresh() {
    state.results = searchMovements(state.movements, state.query, state.period,
      state.favouritesOnly, state.favourites);
    buildTabs();
    renderBanner();
    renderTimeline();
    renderGrid();
  }

  function showHome(focusCard) {
    state.view = "home";
    els.reader.hidden = true;
    els.home.hidden = false;
    buildTabs();
    renderBanner();
    renderTimeline();
    renderGrid();
    els.main.scrollTop = state.homeScroll;
    centreTimeline();
    if (focusCard) {
      var tile = null;
      if (state.selected) {
        Array.prototype.forEach.call(
          els.grid.querySelectorAll(".mcapp-tile"), function (btn) {
            if (btn.getAttribute("data-name") === state.selected.name) tile = btn;
          });
      }
      focusEl(tile || els.q);
    }
  }

  function openReader(movement, list, savedScroll) {
    liftOverlay();
    app.classList.add("mcapp-open");
    if (!movement) return;
    if (savedScroll != null) state.homeScroll = savedScroll;
    else if (state.view === "home") state.homeScroll = els.main.scrollTop;
    state.selected = movement;
    state.readerList = (list && list.length ? list : state.results).slice();
    if (state.readerList.indexOf(movement) === -1) {
      state.readerList = [movement];
    }
    state.view = "reader";
    els.home.hidden = true;
    els.reader.hidden = false;
    renderTimeline();
    renderReader();
    els.main.scrollTop = 0;
    focusEl(els.back);
  }

  /* Open one specific movement (timeline click) whatever the
     current search and filters say: clear them so the movement is
     in the results, then open the reader over the full timeline. */
  function openMovement(movement) {
    if (!movement) return;
    var savedScroll = els.main.scrollTop;
    state.query = ""; els.q.value = "";
    state.period = "All"; state.favouritesOnly = false;
    refresh();
    openReader(movement, state.results, savedScroll);
  }

  function moveReader(delta) {
    var i = state.readerList.indexOf(state.selected);
    var j = i + delta;
    if (i === -1 || j < 0 || j >= state.readerList.length) return;
    state.selected = state.readerList[j];
    renderTimeline();
    renderReader();
    els.main.scrollTop = 0;
    if ((document.activeElement === els.prev && els.prev.disabled) ||
        (document.activeElement === els.next && els.next.disabled)) {
      focusEl(els.back);
    }
  }

  /* ---------- events ---------- */

  var debounce = null;
  els.q.addEventListener("input", function () {
    if (state.view === "reader") {
      state.homeScroll = 0;
      showHome(false);
    }
    window.clearTimeout(debounce);
    debounce = window.setTimeout(function () {
      state.query = els.q.value.trim();
      state.homeScroll = 0;
      refresh();
      if (state.view === "home") els.main.scrollTop = 0;
    }, 90);
  });

  els.back.addEventListener("click", function () { showHome(true); });
  els.fav.addEventListener("click", toggleFavourite);
  els.copy.addEventListener("click", copySummary);
  els.prev.addEventListener("click", function () { moveReader(-1); });
  els.next.addEventListener("click", function () { moveReader(1); });

  document.addEventListener("keydown", function (e) {
    if (!state.launched) return;
    var tag = (e.target && e.target.tagName) || "";
    var typing = tag === "INPUT" || tag === "TEXTAREA";
    if (e.key === "/" && !typing) {
      e.preventDefault();
      if (state.view === "reader") showHome(false);
      els.q.focus(); els.q.select();
    } else if (e.key === "Enter" && e.target === els.q) {
      e.preventDefault();
      window.clearTimeout(debounce);
      state.query = els.q.value.trim();
      refresh();
      if (state.results.length) openReader(state.results[0], state.results);
    } else if (e.key === "Escape") {
      e.preventDefault();
      if (state.view === "reader") showHome(true);
      else close();
    } else if (state.view === "reader" && !typing &&
        !e.metaKey && !e.ctrlKey && !e.altKey &&
        (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault();
      moveReader(e.key === "ArrowLeft" ? -1 : 1);
    }
  });

  /* ---------- launch and close ----------
     Launch opens the app as a fixed overlay covering the browser
     viewport, inside the browser window only; it never takes over
     the whole screen. Closing returns to the page with the session
     (search, filters, reader, favourites) preserved. */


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
    window.setTimeout(function () { els.q.focus(); }, 60);
  }

  function close() {
    state.launched = false;
    app.classList.remove("mcapp-open");
    document.body.classList.remove("mcapp-locked");
    restoreOverlay();
    var btn = document.getElementById("movements-launch-btn");
    if (btn) btn.focus();
  }

  els.close.addEventListener("click", close);
  /* Reader X returns to the card grid; only the grid X closes the app. */
  els.readerClose.addEventListener("click", function () { showHome(true); });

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
  buildTabs();
  renderBanner();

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
      refresh();
      if (window.__movementsSetLaunchLoading) window.__movementsSetLaunchLoading(false);
      if (window.__movementsLaunchQueued) {
        window.__movementsLaunchQueued = false;
        launch();
      }
    })
    .catch(function () {
      state.ready = false;
      state.loadError = "The movements timeline could not be opened. " +
        "Check your connection and launch again; the introduction and FAQ " +
        "on the page still work.";
      renderBanner();
      renderGrid();
      if (window.__movementsSetLaunchLoading) window.__movementsSetLaunchLoading(false);
      window.__movementsLaunchQueued = false;
    });
})();
