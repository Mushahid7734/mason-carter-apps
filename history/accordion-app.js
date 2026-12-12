/* History of English Literature: accordion engine and interface.
   Data lives in data.json in the mason-carter-apps repo and loads lazily
   from jsDelivr, so the Blogger page stays a light shell. Scoped under
   #history-app, using the shared mcapp design system. Ages render as
   top-level accordions in chronological order; periods render as
   accordion items inside their age. Opening a period shows its summary,
   context blocks, inventions, authors with round portraits, works with
   guide links, article links, mnemonic, did you know fact and links to
   read on this site. Periods that do not yet carry the new fields show
   only the sections their data supports; nothing empty is rendered.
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

  /* Flat muted colours, one per age, in chronological order. The
     Classical Age takes the bronze at the front, and the nine colours
     of the old sequence shift down one place. The old third colour
     was the same bronze, so it is replaced here by a muted taupe to
     keep every age visually distinct. */
  var AGE_COLOURS = [
    "#8a6d3f", "#6b6350", "#5f705f", "#7a6a55", "#52687c",
    "#7d5a6b", "#52706a", "#66597d", "#8a5a4a", "#4f6d5a"
  ];

  /* Context blocks, in the order they appear inside a period. */
  var CONTEXT_BLOCKS = [
    { key: "economy", heading: "Economy" },
    { key: "politics", heading: "Politics" },
    { key: "religion", heading: "Religion" },
    { key: "technology", heading: "Technology" },
    { key: "philosophy", heading: "Philosophy" }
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

  /* Initials for the monogram ring shown where no portrait exists:
     the first letter of each of the first two words of the name. */
  function initials(name) {
    var words = String(name || "").replace(/[()]/g, " ").split(/\s+/)
      .filter(Boolean);
    return words.slice(0, 2).map(function (w) {
      return w.replace(/^[^A-Za-z0-9]+/, "").charAt(0).toUpperCase();
    }).join("") || "?";
  }

  /* Every searchable word of a period: old fields plus the new ones,
     so searching an author, a work, a context word, an invention or
     an article title all find the period. Missing fields add nothing. */
  function entryHaystack(entry) {
    var p = entry.period;
    var writers = (p.keyWriters || []).map(function (w) {
      return w.name + " " + w.work + " " + w.year;
    }).join(" ");
    var reading = (p.links || []).map(function (l) { return l.title; })
      .concat((entry.age.plannedArticles || []).map(function (a) {
        return a.title + " " + a.note;
      })).join(" ");
    var authors = (p.authors || []).map(function (a) {
      return a.name + " " + (a.dates || "") + " " + (a.note || "");
    }).join(" ");
    var works = (p.works || []).map(function (w) {
      return w.title + " " + w.author;
    }).join(" ");
    var inventions = (p.inventions || []).map(function (i) {
      return i.name;
    }).join(" ");
    var articles = [p.readMore, p.themesArticle, p.styleArticle]
      .filter(Boolean).map(function (a) { return a.title; }).join(" ");
    var contextual = (p.contextualCriticism || []).map(function (c) {
      return c.point + " " + c.text;
    }).join(" ");
    return normalise([
      entry.ageName, entry.age.dates, p.name, p.dates,
      p.summary, p.context, p.mnemonic, p.didYouKnow, writers, reading,
      authors, works, inventions, articles, contextual,
      p.economy, p.politics, p.religion, p.technology, p.philosophy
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

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /* Seamless inline links (Mushahid, 2026-12-12): where the
     existing text already names an author or work we have an
     article on, that name links to our article, same tab, no
     added wording. data.links maps name to URL; longest names
     first, each name linked once per paragraph. */
  var LINK_NAMES = [];
  function rich(text) {
    var html = esc(text);
    LINK_NAMES.forEach(function (name) {
      var pattern = new RegExp(
        "(^|[^A-Za-z0-9])(" +
        esc(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") +
        ")(?![A-Za-z0-9])");
      html = html.replace(pattern, function (m, before, hit, offset, whole) {
        var upto = whole.slice(0, offset);
        if (upto.lastIndexOf("<a ") > upto.lastIndexOf("</a>")) return m;
        return before + '<a class="extL" href="' + esc(LINKS[name]) +
          '" rel="nofollow noreferrer noopener">' + hit + "</a>";
      });
    });
    return html;
  }
  var LINKS = {};

  /* One context block: heading plus text. Returns an empty string
     when the period carries no text for that field, so old periods
     never render an empty section. */
  function contextBlockHtml(p, block) {
    var text = p[block.key];
    if (!text) return "";
    return "<h4>" + esc(block.heading) + "</h4><p>" + rich(text) + "</p>";
  }

  /* The authors cloud. Names only, as chips, so the page loads fast
     with no portrait images (Mushahid, 2026-12-12). Dates and the
     note ride in the title tooltip. A name links to the author's
     profile in the same tab where one exists; where profileUrl is
     null the chip is plain text. Portrait URLs stay in the data
     for the profile pages and future use. */
  function authorsHtml(p) {
    var authors = p.authors || [];
    if (!authors.length) return "";
    var items = authors.map(function (a) {
      var tip = [a.dates, a.note].filter(Boolean).join(". ");
      var label = esc(a.name) +
        (a.dates ? ' <span class="mcapp-author-chip-dates">' +
          esc(a.dates) + "</span>" : "");
      if (a.profileUrl) {
        return '<a class="mcapp-author-chip" href="' + esc(a.profileUrl) +
          '" title="' + esc(tip) + '">' + label + "</a>";
      }
      /* Minor authors get a Wikipedia link instead of a profile
         post (Mushahid, 2026-12-12); profiles cover major figures,
         women writers and silenced writers. */
      if (a.wikiUrl) {
        return '<a class="mcapp-author-chip mcapp-author-chip-wiki" href="' +
          esc(a.wikiUrl) + '" target="_blank" rel="noopener" title="' +
          esc(tip ? tip + ". Wikipedia" : "Wikipedia") + '">' + label + "</a>";
      }
      return '<span class="mcapp-author-chip mcapp-author-chip-plain" title="' +
        esc(tip) + '">' + label + "</span>";
    }).join("");
    return "<h4>Major authors</h4>" +
      '<div class="mcapp-author-cloud" role="list">' + items + "</div>";
  }

  /* The works list. A work with a guideUrl links to its guide; a
     work without one is plain text, never a dead link. */
  function worksHtml(p) {
    var works = p.works || [];
    if (!works.length) return "";
    var items = works.map(function (w) {
      var label = "<em>" + esc(w.title) + "</em>" +
        (w.author ? " by " + esc(w.author) : "");
      if (w.guideUrl) {
        return '<li><a href="' + esc(w.guideUrl) + '">' + label + "</a></li>";
      }
      return "<li>" + label + "</li>";
    }).join("");
    return "<h4>Major works</h4>" +
      '<ul class="mcapp-works">' + items + "</ul>";
  }

  /* The three article links. Each is hidden while null, so nothing
     links to an article that does not exist yet. */
  function articlesHtml(p) {
    var links = [];
    if (p.readMore) {
      links.push({ title: p.readMore.title, url: p.readMore.url });
    }
    if (p.themesArticle) {
      links.push({ title: p.themesArticle.title, url: p.themesArticle.url });
    }
    if (p.styleArticle) {
      links.push({ title: p.styleArticle.title, url: p.styleArticle.url });
    }
    if (!links.length) return "";
    var items = links.map(function (l) {
      return '<li><a href="' + esc(l.url) + '">' + esc(l.title) + "</a></li>";
    }).join("");
    return "<h4>Go deeper</h4>" +
      '<ul class="mcapp-articles">' + items + "</ul>";
  }

  /* "Read on this site": existing on-site posts about the period.
     Same tab, so readers stay on the site. */
  function readHereHtml(p) {
    if (!p.links || !p.links.length) return "";
    var items = p.links.map(function (l) {
      return '<li><a href="' + esc(l.url) + '">' + esc(l.title) + "</a></li>";
    }).join("");
    return "<h4>Read on this site</h4>" +
      '<ul class="mcapp-readings">' + items + "</ul>";
  }

  /* Contextual criticism: how the period's contexts enter the
     literature itself, as symbols, themes and changed forms, with
     the works where students can see each point. Rendered as its
     own accordion after the contexts accordion (Mushahid,
     2026-12-12), so readers open only what they want. */
  function contextualHtml(p) {
    var items = p.contextualCriticism || [];
    if (!items.length) return "";
    var list = items.map(function (c) {
      return "<li><strong>" + esc(c.point) + ".</strong> " +
        rich(c.text) + "</li>";
    }).join("");
    return '<details class="mcapp-sub"><summary>' +
      "Contextual criticism: how the age enters the literature" +
      '<span class="mcapp-sub-chev" aria-hidden="true"></span></summary>' +
      '<div class="mcapp-sub-body"><ul class="mcapp-contextual">' +
      list + "</ul></div></details>";
  }

  /* The full body of one open period, in the order the data model
     sets out: summary, contexts accordion, contextual criticism
     accordion, authors, works, article links, mnemonic, did you
     know, read on this site. Contexts sit inside an accordion so
     readers who only want authors and works need not scroll past
     them (Mushahid, 2026-12-12). Any section whose data is
     missing is left out entirely. */
  function periodBodyHtml(entry) {
    var p = entry.period;
    var context = CONTEXT_BLOCKS.map(function (b) {
      return contextBlockHtml(p, b);
    }).join("");
    var inventions = "";
    if (p.inventions && p.inventions.length) {
      inventions = "<h4>Key inventions</h4>" +
        '<ul class="mcapp-inventions">' + p.inventions.map(function (i) {
          return "<li><strong>" + esc(i.name) + "</strong>" +
            (i.year ? " (" + esc(i.year) + ")" : "") + "</li>";
        }).join("") + "</ul>";
    }
    var contexts = (context || inventions)
      ? '<details class="mcapp-sub"><summary>' +
        "Contexts: economy, politics, religion, technology, philosophy" +
        '<span class="mcapp-sub-chev" aria-hidden="true"></span></summary>' +
        '<div class="mcapp-sub-body">' + context + inventions +
        "</div></details>"
      : "";
    var mnemonic = p.mnemonic
      ? '<div class="mcapp-hook mcapp-callout"><strong>Remember it:</strong> ' +
        esc(p.mnemonic) + "</div>"
      : "";
    var didYouKnow = p.didYouKnow
      ? "<h4>Did you know?</h4><p>" + rich(p.didYouKnow) + "</p>"
      : "";
    return "<p>" + rich(p.summary) + "</p>" +
      contexts + contextualHtml(p) + authorsHtml(p) + worksHtml(p) +
      articlesHtml(p) + mnemonic + didYouKnow + readHereHtml(p);
  }

  /* Planned separate articles for this age. Named now, linked here
     once each one is published. */
  function plannedArticlesHtml(age) {
    if (!age.plannedArticles || !age.plannedArticles.length) return "";
    var items = age.plannedArticles.map(function (a) {
      return "<li><strong>" + esc(a.title) + "</strong>" +
        (a.note ? ": " + esc(a.note) : "") + "</li>";
    }).join("");
    return "<h4>More articles coming to this site</h4>" +
      '<p class="mcapp-planned-note">Planned articles for this age. ' +
      "We will link each one here when it is published.</p>" +
      '<ul class="mcapp-planned-articles">' + items + "</ul>";
  }

  /* The whole accordion area for a set of visible entries, grouped
     by age in data order. openPeriods is a list of period names to
     render open; openAges is a list of age names to render open.
     Used by the browser render and by the Node smoke test. */
  function accordionHtml(ages, entries, openPeriods, openAges, favourites) {
    var openP = openPeriods || [];
    var openA = openAges || [];
    var favs = favourites || [];
    var byAge = {};
    entries.forEach(function (e) {
      (byAge[e.ageName] = byAge[e.ageName] || []).push(e);
    });
    return ages.map(function (age, ageIndex) {
      var list = byAge[age.name] || [];
      if (!list.length) return "";
      var colour = AGE_COLOURS[ageIndex % AGE_COLOURS.length];
      var periods = list.map(function (entry) {
        var p = entry.period;
        var fav = favs.indexOf(entry.name) !== -1;
        var open = openP.indexOf(entry.name) !== -1 ? " open" : "";
        return '<details class="mcapp-period" data-period="' + esc(entry.name) +
          '"' + open + ">" +
          '<summary class="mcapp-period-head">' +
            '<span class="mcapp-period-dot" style="background:' + colour +
              '" aria-hidden="true"></span>' +
            '<span class="mcapp-period-title">' + esc(p.name) + "</span>" +
            '<span class="mcapp-period-dates">' + esc(p.dates) + "</span>" +
            (fav ? '<span class="mcapp-period-fav" aria-hidden="true" ' +
              'title="Favourite">★</span>' : "") +
            '<span class="mcapp-period-chev" aria-hidden="true"></span>' +
          "</summary>" +
          '<div class="mcapp-period-body">' +
            '<div class="mcapp-period-actions">' +
              '<button type="button" class="mcapp-fav-btn" data-fav="' +
                esc(entry.name) + '" aria-pressed="' + (fav ? "true" : "false") +
                '">' + (fav ? "★ Saved to favourites" : "☆ Save to favourites") +
              "</button>" +
            "</div>" +
            periodBodyHtml(entry) +
          "</div>" +
        "</details>";
      }).join("");
      var ageOpen = openA.indexOf(age.name) !== -1 ? " open" : "";
      return '<details class="mcapp-age" data-age="' + esc(age.name) + '"' +
        ageOpen + ">" +
        '<summary class="mcapp-age-head">' +
          '<span class="mcapp-age-swatch" style="background:' + colour +
            '" aria-hidden="true"></span>' +
          '<span class="mcapp-age-title">' + esc(age.name) + "</span>" +
          '<span class="mcapp-age-dates">' + esc(age.dates) + "</span>" +
          '<span class="mcapp-age-count">' + list.length +
            (list.length === 1 ? " period" : " periods") + "</span>" +
          '<span class="mcapp-age-chev" aria-hidden="true"></span>' +
        "</summary>" +
        '<div class="mcapp-age-body">' +
          '<p class="mcapp-age-summary">' + esc(age.summary) + "</p>" +
          '<div class="mcapp-periods">' + periods + "</div>" +
          plannedArticlesHtml(age) +
        "</div>" +
      "</details>";
    }).join("");
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      normalise: normalise,
      flattenPeriods: flattenPeriods,
      searchPeriods: searchPeriods,
      entryHaystack: entryHaystack,
      initials: initials,
      periodBodyHtml: periodBodyHtml,
      accordionHtml: accordionHtml,
      AGE_COLOURS: AGE_COLOURS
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
    openPeriods: [],
    openAges: []
  };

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

  /* Extra styles for the accordion and the authors row. The shared
     apps.css carries the mcapp design system; these rules cover only
     what is new here, including the round author portraits modelled
     on the .cwa-ph treatment from the author profile template. */
  var ACC_STYLES =
    ".mcapp-age{border:1px solid var(--mcapp-border,#ddd5c3);border-radius:6px;" +
    "margin:0 0 12px;background:var(--mcapp-card,#fffdf6)}" +
    ".mcapp-age-head{display:flex;align-items:center;gap:10px;padding:14px 16px;" +
    "cursor:pointer;list-style:none;font-family:Georgia,serif}" +
    ".mcapp-age-head::-webkit-details-marker{display:none}" +
    ".mcapp-age-swatch{flex:0 0 14px;width:14px;height:14px;border-radius:50%}" +
    ".mcapp-age-title{font-size:1.15rem;font-weight:700}" +
    ".mcapp-age-dates{color:#6e6252;font-size:.9rem}" +
    ".mcapp-age-count{margin-left:auto;color:#6e6252;font-size:.85rem;white-space:nowrap}" +
    ".mcapp-age-chev{flex:0 0 auto;width:10px;height:10px;border-right:2px solid #6e6252;" +
    "border-bottom:2px solid #6e6252;transform:rotate(45deg);transition:transform .2s}" +
    ".mcapp-age[open]>.mcapp-age-head .mcapp-age-chev{transform:rotate(-135deg)}" +
    ".mcapp-age-body{padding:0 16px 16px}" +
    ".mcapp-age-summary{margin:0 0 14px;line-height:1.7}" +
    ".mcapp-period{border:1px solid var(--mcapp-border,#e3dcc8);border-radius:5px;" +
    "margin:0 0 8px;background:#fff}" +
    ".mcapp-period-head{display:flex;align-items:center;gap:10px;padding:11px 14px;" +
    "cursor:pointer;list-style:none}" +
    ".mcapp-period-head::-webkit-details-marker{display:none}" +
    ".mcapp-period-dot{flex:0 0 10px;width:10px;height:10px;border-radius:50%}" +
    ".mcapp-period-title{font-weight:700}" +
    ".mcapp-period-dates{color:#6e6252;font-size:.88rem}" +
    ".mcapp-period-fav{color:#b9975b}" +
    ".mcapp-period-chev{margin-left:auto;flex:0 0 auto;width:9px;height:9px;" +
    "border-right:2px solid #6e6252;border-bottom:2px solid #6e6252;" +
    "transform:rotate(45deg);transition:transform .2s}" +
    ".mcapp-period[open]>.mcapp-period-head .mcapp-period-chev{transform:rotate(-135deg)}" +
    ".mcapp-period-body{padding:0 16px 16px;line-height:1.7}" +
    ".mcapp-period-body h4{margin:18px 0 6px}" +
    ".mcapp-period-body p{margin:0 0 10px}" +
    ".mcapp-period-actions{margin:0 0 6px;text-align:right}" +
    ".mcapp-fav-btn{font:inherit;font-size:.85rem;padding:4px 10px;border:1px solid #ddd5c3;" +
    "border-radius:999px;background:#fffdf6;cursor:pointer}" +
    ".mcapp-fav-btn[aria-pressed=\"true\"]{background:#6b4f3a;color:#efe9da;border-color:#6b4f3a}" +
    ".mcapp-author-cloud{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0 4px}" +
    ".mcapp-author-chip{display:inline-block;padding:5px 12px;border:1px solid #ddd5c3;" +
    "border-radius:999px;background:#fffdf6;font-weight:600;line-height:1.35;" +
    "text-decoration:none;color:inherit}" +
    "a.mcapp-author-chip:hover{background:#6b4f3a;color:#efe9da;border-color:#6b4f3a}" +
    "a.mcapp-author-chip:hover .mcapp-author-chip-dates{color:#d8cbb2}" +
    ".mcapp-author-chip-dates{font-weight:400;font-size:.82rem;color:#6e6252}" +
    ".mcapp-works,.mcapp-inventions,.mcapp-articles,.mcapp-readings," +
    ".mcapp-planned-articles{margin:4px 0 10px;padding-left:20px}" +
    ".mcapp-works li,.mcapp-inventions li,.mcapp-articles li,.mcapp-readings li," +
    ".mcapp-planned-articles li{margin-bottom:4px}" +
    ".mcapp-sub{border:1px solid var(--mcapp-border,#e3dcc8);border-radius:5px;" +
    "margin:10px 0;background:#fffdf6}" +
    ".mcapp-sub>summary{display:flex;align-items:center;gap:10px;padding:10px 14px;" +
    "cursor:pointer;list-style:none;font-weight:700}" +
    ".mcapp-sub>summary::-webkit-details-marker{display:none}" +
    ".mcapp-sub-chev{margin-left:auto;flex:0 0 auto;width:9px;height:9px;" +
    "border-right:2px solid #6e6252;border-bottom:2px solid #6e6252;" +
    "transform:rotate(45deg);transition:transform .2s}" +
    ".mcapp-sub[open]>.mcapp-sub-chev,.mcapp-sub[open]>summary .mcapp-sub-chev{" +
    "transform:rotate(-135deg)}" +
    ".mcapp-sub-body{padding:0 16px 12px}" +
    ".mcapp-sub-body h4{margin:14px 0 6px}" +
    ".mcapp-contextual{margin:6px 0 10px;padding-left:20px}" +
    ".mcapp-contextual li{margin-bottom:8px}" +
    ".mcapp-scope a.extL{color:inherit;text-decoration:underline;" +
    "text-decoration-style:dotted;text-underline-offset:3px}" +
    ".mcapp-scope a.extL:hover{color:#9a5b13}" +
    /* Critical shell styles inlined so the header, search, filter
       chips and banner stay styled even if shared/apps.css is slow
       or blocked (Mushahid reported the page looking broken,
       2026-12-12). Values mirror shared/apps.css. */
    ".mcapp-scope{font-family:Georgia,'Times New Roman',serif;color:#33404d;" +
    "font-size:17px;line-height:1.65;box-sizing:border-box}" +
    ".mcapp-scope *,.mcapp-scope *::before,.mcapp-scope *::after{box-sizing:border-box}" +
    ".mcapp-embedded{position:relative;display:block;background:#fbf7e8;" +
    "border:1px solid #e8dcc0;border-radius:18px;overflow:hidden;margin:0 auto 22px}" +
    ".mcapp-head{display:flex;align-items:center;gap:14px;padding:12px 20px;" +
    "background:#fffdf6;border-bottom:1px solid #e8dcc0;flex-wrap:wrap}" +
    ".mcapp-brand{display:flex;align-items:center;gap:10px}" +
    ".mcapp-brand-mark{display:flex;align-items:center;justify-content:center;" +
    "width:38px;height:38px;border-radius:50%;background:#6b4f3a;color:#efe9da;" +
    "font-weight:700;font-size:1.1rem}" +
    ".mcapp-brand strong{display:block;line-height:1.2}" +
    ".mcapp-brand small{display:block;color:#5d6b78;font-size:.82rem}" +
    ".mcapp-head-actions{margin-left:auto;display:flex;align-items:center;gap:10px}" +
    ".mcapp-search{width:100%;max-width:380px;font-size:16px;padding:10px 16px;" +
    "border:1px solid #e3d9c2;border-radius:999px;background:#fff;font:inherit}" +
    ".mcapp-main{padding:16px 20px 20px}" +
    ".mcapp-tabs{display:flex;flex-wrap:nowrap;gap:8px;overflow-x:auto;" +
    "padding:2px 2px 10px;scrollbar-width:none}" +
    ".mcapp-tabs::-webkit-scrollbar{display:none}" +
    ".mcapp-tab{flex:0 0 auto;font:inherit;font-size:.9rem;padding:6px 14px;" +
    "border:1px solid #ddd5c3;border-radius:999px;background:#fffdf6;cursor:pointer}" +
    ".mcapp-tab.mcapp-on{background:#6b4f3a;color:#efe9da;border-color:#6b4f3a}" +
    ".mcapp-banner{background:#fff;border:1px solid #e8dcc0;border-radius:12px;" +
    "padding:16px 18px;margin:0 0 16px}" +
    ".mcapp-banner h3{margin:0 0 4px;font-size:27px;line-height:1.15}" +
    ".mcapp-banner p{margin:0;color:#5d6b78;line-height:1.55}" +
    ".mcapp-status{font-size:.9rem;margin-top:6px}" +
    ".mcapp-empty{padding:24px;text-align:center;color:#5d6b78}" +
    ".mcapp-credit{font-size:12.5px;color:#5d6b78;text-align:center}";

  /* ---------- skeleton ---------- */

  app.classList.add("mcapp-scope", "mcapp-embedded");
  var loadingEl = document.getElementById("history-loading");
  if (loadingEl && loadingEl.parentNode === app) {
    app.removeChild(loadingEl);
  }
  var styleEl = document.createElement("style");
  styleEl.textContent = ACC_STYLES;
  app.appendChild(styleEl);
  app.innerHTML +=
    '<div class="mcapp-head">' +
      '<div class="mcapp-brand">' +
        '<span class="mcapp-brand-mark" aria-hidden="true">M</span>' +
        "<span><strong>History of English Literature</strong>" +
        "<small>Class with Mason</small></span>" +
      "</div>" +
      '<div class="mcapp-head-actions">' +
        '<input type="search" class="mcapp-search" id="history-search" ' +
          'placeholder="Search writers, works, periods or ages" aria-label="Search the history">' +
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
        '<div class="mcapp-accordions" id="history-accordions"></div>' +
        '<div class="mcapp-empty" id="history-empty" hidden></div>' +
        '<p class="mcapp-credit" id="history-credit-footer"></p>' +
      "</section>" +
    "</div>";

  var els = {
    main: document.getElementById("history-main"),
    home: document.getElementById("history-home"),
    tabs: document.getElementById("history-tabs"),
    bannerTitle: document.getElementById("history-banner-title"),
    bannerSub: document.getElementById("history-banner-sub"),
    status: document.getElementById("history-status"),
    accordions: document.getElementById("history-accordions"),
    empty: document.getElementById("history-empty"),
    credit: document.getElementById("history-credit-footer"),
    search: document.getElementById("history-search")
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
        "Periods from every age that match your search. Open an age, then a period, to read it in full.";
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
      "Twelve ages, from Gilgamesh to the present day. " +
      "Open an age, then a period, to read the full story.";
    if (state.ready) {
      els.status.textContent =
        state.flat.length + " periods across " + state.ages.length + " ages.";
    }
  }

  function renderAccordions() {
    /* While searching, open every age and period that matches, so
       the reader sees the results at once. Otherwise keep the open
       state the reader chose. */
    var openPeriods = state.query
      ? state.results.map(function (e) { return e.name; })
      : state.openPeriods;
    var openAges = state.query
      ? state.results.map(function (e) { return e.ageName; })
      : state.openAges;
    els.accordions.innerHTML = accordionHtml(
      state.ages, state.results, openPeriods, openAges, state.favourites);
    if (state.ready && !state.results.length) {
      els.empty.textContent = state.favouritesOnly && !state.query
        ? "No favourites yet. Open a period and tap the star to save it here."
        : "Nothing matches. Try a writer such as Sappho, a work such as " +
          "the Aeneid, or clear the search and filters.";
      els.empty.hidden = false;
    } else {
      els.empty.hidden = true;
    }
  }

  function renderHome() {
    state.results = currentResults();
    renderTabs();
    renderBanner();
    renderAccordions();
  }

  function renderCredit() {
    var site = (state.meta && state.meta.site) || "https://www.authormasoncarter.com";
    els.credit.innerHTML = esc(creditText()) +
      ' · <a href="' + esc(site) + '">Visit the site</a>';
    var pageCredit = document.getElementById("history-credit");
    if (pageCredit && state.meta) {
      pageCredit.innerHTML = esc(creditText()) +
        ' · <a href="' + esc(site) + '">Mason Carter | Author</a>';
    }
  }

  /* ---------- actions ---------- */

  function toggleFavourite(name) {
    var i = state.favourites.indexOf(name);
    if (i === -1) state.favourites.push(name);
    else state.favourites.splice(i, 1);
    try {
      window.localStorage.setItem(FAV_KEY, JSON.stringify(state.favourites));
    } catch (e) { /* storage unavailable; favourites last for this session */ }
    renderHome();
  }

  /* ---------- events ---------- */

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
    var selector = favBtn
      ? "[data-favourites]"
      : '[data-age-filter="' + state.ageFilter.replace(/"/g, '\\"') + '"]';
    var tab = els.tabs.querySelector(selector);
    if (tab) tab.focus();
  });

  /* Keep the open state across re-renders, for example when a
     favourite is saved and the list redraws. The toggle event is
     caught in the capture phase so it is seen in every browser. */
  els.accordions.addEventListener("toggle", function (ev) {
    var el = ev.target;
    if (!el || !el.classList) return;
    if (el.classList.contains("mcapp-period")) {
      var name = el.getAttribute("data-period");
      var i = state.openPeriods.indexOf(name);
      if (el.open && i === -1) state.openPeriods.push(name);
      if (!el.open && i !== -1) state.openPeriods.splice(i, 1);
    } else if (el.classList.contains("mcapp-age")) {
      var ageName = el.getAttribute("data-age");
      var j = state.openAges.indexOf(ageName);
      if (el.open && j === -1) state.openAges.push(ageName);
      if (!el.open && j !== -1) state.openAges.splice(j, 1);
    }
  }, true);

  els.accordions.addEventListener("click", function (ev) {
    var favBtn = ev.target.closest("[data-fav]");
    if (favBtn) {
      ev.preventDefault();
      toggleFavourite(favBtn.getAttribute("data-fav"));
    }
  });

  els.search.addEventListener("input", function () {
    state.query = els.search.value;
    if (state.query) {
      /* Search looks across every age, whatever tab was open. */
      state.ageFilter = "All";
      state.favouritesOnly = false;
    }
    renderHome();
  });

  els.search.addEventListener("keydown", function (ev) {
    if (ev.key === "Enter") {
      ev.preventDefault();
      /* Focus the first matching period, opening its age on the way. */
      var first = els.accordions.querySelector(".mcapp-period");
      if (first) {
        var age = first.closest(".mcapp-age");
        if (age) age.open = true;
        first.open = true;
        var summary = first.querySelector("summary");
        if (summary) summary.focus();
      }
    }
  });

  document.addEventListener("keydown", function (ev) {
    /* Embedded: only handle keys aimed at the app. Never hijack the
       rest of the page. */
    if (!app.contains(ev.target)) return;
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    var active = document.activeElement;
    var typing = active === els.search || (active &&
      (active.tagName === "INPUT" || active.tagName === "TEXTAREA" ||
       active.tagName === "SELECT" || active.isContentEditable));
    if (typing) return;
    if (ev.key === "/") {
      ev.preventDefault();
      els.search.focus();
    }
  });

  /* Compatibility: launch scrolls to the embedded accordions; close
     collapses every open accordion. The accordions themselves are
     part of the page and are never dismissed. */
  function launch() {
    if (app.scrollIntoView) app.scrollIntoView();
  }

  function close() {
    state.openPeriods = [];
    state.openAges = [];
    renderHome();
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
      LINKS = data.links || {};
      LINK_NAMES = Object.keys(LINKS).sort(function (a, b) {
        return b.length - a.length;
      });
      state.ages = data.ages || [];
      state.flat = flattenPeriods(state.ages);
      state.flat.forEach(function (e) { state.byName[e.name] = e; });
      state.ready = true;
      renderCredit();
      renderHome();
    })
    .catch(function () {
      els.status.textContent =
        "The history data could not be loaded. Check your connection and reload the page.";
      els.empty.textContent =
        "The history data could not be loaded. Check your connection and reload the page.";
      els.empty.hidden = false;
    });
})();
