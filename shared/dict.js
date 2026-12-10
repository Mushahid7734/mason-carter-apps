/* Shared dictionary app for Class with Mason free dictionaries.
   One script for Literary Dictionary, Literary Allusions and Poetic Devices.
   Usage: MasonDict.open({ title: "Literary Allusions", dataUrl: ".../allusions.json" })
   Data schema: { _meta:{title,credit,url}, entries:[{name,category,definition,usage,example,related?}] }
   By Mason Carter | Author (https://www.authormasoncarter.com). Free to use with credit. */
(function () {
  "use strict";
  var cache = {};        // dataUrl -> Promise<data>
  var root = null;       // single overlay element, reused
  var state = null;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function favKey(title) { return "masonDictFav:" + title; }
  function loadFavs(title) {
    try { return JSON.parse(window.localStorage.getItem(favKey(title)) || "[]"); }
    catch (e) { return []; }
  }
  function saveFavs() {
    try { window.localStorage.setItem(favKey(state.title), JSON.stringify(state.favs)); } catch (e) {}
  }

  function fetchData(url) {
    if (!cache[url]) {
      cache[url] = fetch(url).then(function (r) {
        if (!r.ok) throw new Error("Could not load entries.");
        return r.json();
      }).catch(function (err) { delete cache[url]; throw err; });
    }
    return cache[url];
  }

  function build() {
    root = document.createElement("div");
    root.className = "mdict-app mdict-overlay mdict-app-closed";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.innerHTML =
      '<div class="mdict-head">' +
        '<h2 class="mdict-title"></h2>' +
        '<label class="mdict-search"><input type="search" placeholder="Search entries" aria-label="Search entries"><kbd>/</kbd></label>' +
        '<button type="button" class="mdict-smallbtn mdict-ghost mdict-filters-btn" aria-expanded="false">Filters</button>' +
        '<button type="button" class="mdict-smallbtn mdict-ghost mdict-fav-btn" aria-pressed="false" title="Show favourites only">&#9733;</button>' +
        '<button type="button" class="mdict-close" aria-label="Close">&times;</button>' +
      '</div>' +
      '<div class="mdict-filters" hidden><div class="mdict-chips"></div><div class="mdict-az"></div></div>' +
      '<p class="mdict-notice" hidden></p>' +
      '<div class="mdict-layout">' +
        '<div class="mdict-listwrap"><div class="mdict-list" role="listbox" aria-label="Entries"></div></div>' +
        '<div class="mdict-detailwrap"><button type="button" class="mdict-back mdict-ghost">&larr; All entries</button><div class="mdict-detail"></div></div>' +
      '</div>' +
      '<p class="mdict-credit"></p>' +
      '<p class="mdict-sr" role="status" aria-live="polite"></p>';
    document.body.appendChild(root);

    root.querySelector(".mdict-close").addEventListener("click", close);
    root.querySelector(".mdict-back").addEventListener("click", function () {
      root.classList.remove("mdict-show-detail");
    });
    var input = root.querySelector(".mdict-search input");
    var timer = null;
    input.addEventListener("input", function () {
      window.clearTimeout(timer);
      timer = window.setTimeout(function () { state.query = input.value.trim().toLowerCase(); renderList(); }, 120);
    });
    var fbtn = root.querySelector(".mdict-filters-btn");
    fbtn.addEventListener("click", function () {
      var panel = root.querySelector(".mdict-filters");
      panel.hidden = !panel.hidden;
      fbtn.setAttribute("aria-expanded", String(!panel.hidden));
    });
    var favBtn = root.querySelector(".mdict-fav-btn");
    favBtn.addEventListener("click", function () {
      state.favOnly = !state.favOnly;
      favBtn.setAttribute("aria-pressed", String(state.favOnly));
      renderList();
    });
    document.addEventListener("keydown", function (e) {
      if (!root || root.classList.contains("mdict-app-closed")) return;
      if (e.key === "Escape") close();
      else if (e.key === "/" && document.activeElement !== input) { e.preventDefault(); input.focus(); }
    });
  }

  function filtered() {
    return state.entries.filter(function (e) {
      if (state.category && e.category !== state.category) return false;
      if (state.letter && e.name.charAt(0).toUpperCase() !== state.letter) return false;
      if (state.favOnly && state.favs.indexOf(e.name) === -1) return false;
      if (state.query) {
        var hay = (e.name + " " + e.definition + " " + (e.usage || "") + " " + (e.example || "")).toLowerCase();
        if (hay.indexOf(state.query) === -1) return false;
      }
      return true;
    });
  }

  function renderFilters() {
    var cats = [];
    state.entries.forEach(function (e) { if (cats.indexOf(e.category) === -1) cats.push(e.category); });
    var chips = root.querySelector(".mdict-chips");
    chips.innerHTML = "";
    ["All"].concat(cats).forEach(function (c) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "mdict-chip"; b.textContent = c;
      b.setAttribute("aria-pressed", String((c === "All" && !state.category) || c === state.category));
      b.addEventListener("click", function () {
        state.category = c === "All" ? "" : c; renderFilters(); renderList(); markFiltersBtn();
      });
      chips.appendChild(b);
    });
    var az = root.querySelector(".mdict-az");
    az.innerHTML = "";
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").forEach(function (L) {
      var has = state.entries.some(function (e) { return e.name.charAt(0).toUpperCase() === L; });
      var b = document.createElement("button");
      b.type = "button"; b.textContent = L; b.disabled = !has;
      b.setAttribute("aria-pressed", String(state.letter === L));
      b.addEventListener("click", function () {
        state.letter = state.letter === L ? "" : L; renderFilters(); renderList(); markFiltersBtn();
      });
      az.appendChild(b);
    });
  }
  function markFiltersBtn() {
    root.querySelector(".mdict-filters-btn").textContent =
      (state.category || state.letter) ? "Filters \u2022" : "Filters";
  }

  function renderList() {
    var list = root.querySelector(".mdict-list");
    var items = filtered();
    list.innerHTML = "";
    if (!items.length) {
      list.innerHTML = '<p class="mdict-empty">No entries match. Try another search.</p>';
    }
    items.forEach(function (e) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "mdict-item"; b.setAttribute("role", "option");
      b.setAttribute("data-category", e.category || ""); b.setAttribute("data-name", e.name);
      b.setAttribute("aria-selected", String(state.current === e));
      b.innerHTML = (state.favs.indexOf(e.name) !== -1 ? '<span class="mdict-fav-star">&#9733;</span>' : "") +
        esc(e.name) + '<span class="mdict-item-cat">' + esc(e.category || "") + "</span>";
      b.addEventListener("click", function () { select(e, true); });
      list.appendChild(b);
    });
    root.querySelector(".mdict-sr").textContent = items.length + " entries shown.";
    if (items.length && (!state.current || items.indexOf(state.current) === -1)) select(items[0], false);
  }

  function select(e, showDetail) {
    state.current = e;
    var isFav = state.favs.indexOf(e.name) !== -1;
    var related = (e.related || []).filter(function (r) {
      return state.entries.some(function (x) { return x.name === r; });
    });
    root.querySelector(".mdict-detail").innerHTML =
      '<article class="mdict-card">' +
        '<p class="mdict-card-cat">' + esc(e.category || "") + "</p>" +
        "<h3>" + esc(e.name) + "</h3>" +
        '<p class="mdict-def">' + esc(e.definition) + "</p>" +
        (e.usage ? '<div class="mdict-example"><b>How to use it</b>' + esc(e.usage) + "</div>" : "") +
        (e.example ? '<div class="mdict-example"><b>Example</b>' + esc(e.example) + "</div>" : "") +
        (related.length
          ? '<p class="mdict-related"><span>See also</span>' + related.map(function (r) {
              return '<button type="button" data-related="' + esc(r) + '">' + esc(r) + "</button>";
            }).join("") + "</p>"
          : "") +
        '<div class="mdict-card-actions"><button type="button" class="mdict-ghost mdict-fav-toggle">' +
          (isFav ? "&#9733; Favourited" : "&#9734; Favourite") + "</button></div>" +
      "</article>";
    root.querySelectorAll("[data-related]").forEach(function (b) {
      b.addEventListener("click", function () {
        var target = state.entries.filter(function (x) { return x.name === b.getAttribute("data-related"); })[0];
        if (target) { state.query = ""; root.querySelector(".mdict-search input").value = ""; renderList(); select(target, true); }
      });
    });
    root.querySelector(".mdict-fav-toggle").addEventListener("click", function () {
      var i = state.favs.indexOf(e.name);
      if (i === -1) state.favs.push(e.name); else state.favs.splice(i, 1);
      saveFavs(); renderList(); select(e, showDetail);
    });
    root.querySelectorAll(".mdict-item").forEach(function (el) {
      el.setAttribute("aria-selected", String(el.getAttribute("data-name") === e.name));
    });
    if (showDetail) root.classList.add("mdict-show-detail");
  }

  function open(opts) {
    if (!root) build();
    state = {
      title: opts.title || "Dictionary", entries: [], query: "", category: "",
      letter: "", favOnly: false, favs: loadFavs(opts.title || "Dictionary"), current: null
    };
    root.querySelector(".mdict-title").textContent = state.title;
    root.querySelector(".mdict-search input").value = "";
    root.querySelector(".mdict-filters").hidden = true;
    root.querySelector(".mdict-fav-btn").setAttribute("aria-pressed", "false");
    root.classList.remove("mdict-app-closed", "mdict-show-detail");
    document.body.classList.add("mdict-scroll-lock");
    var notice = root.querySelector(".mdict-notice");
    notice.hidden = false; notice.textContent = "Loading entries...";
    root.querySelector(".mdict-list").innerHTML = "";
    root.querySelector(".mdict-detail").innerHTML = "";
    markFiltersBtn();
    fetchData(opts.dataUrl).then(function (data) {
      state.entries = data.entries || [];
      var meta = data._meta || {};
      root.querySelector(".mdict-credit").innerHTML =
        esc(meta.title || state.title) + " &middot; Built by " +
        '<a href="' + esc(meta.url || "https://www.authormasoncarter.com") + '">' +
        esc(meta.credit || "Mason Carter | Author") + "</a>";
      notice.hidden = true;
      renderFilters(); renderList();
      window.setTimeout(function () { root.querySelector(".mdict-search input").focus(); }, 60);
    }).catch(function () {
      notice.hidden = false;
      notice.textContent = "Entries could not be loaded. Check your connection and try again.";
    });
  }

  function close() {
    if (!root) return;
    root.classList.add("mdict-app-closed");
    root.classList.remove("mdict-show-detail");
    document.body.classList.remove("mdict-scroll-lock");
  }

  window.MasonDict = { open: open, close: close };
})();
