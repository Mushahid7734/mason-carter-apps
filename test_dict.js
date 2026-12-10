const fs = require("fs");
const path = require("path");
let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; } else { fail++; console.log("FAIL:", msg); } }
const base = __dirname;
const expected = { literary: 700, allusions: 605, devices: 500 };
for (const [name, count] of Object.entries(expected)) {
  const file = path.join(base, "dictionaries", name + ".json");
  ok(fs.existsSync(file), name + ".json exists");
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  ok(data._meta && data._meta.credit === "Mason Carter | Author", name + " credit");
  ok(data._meta.url === "https://www.authormasoncarter.com", name + " credit url");
  ok(Array.isArray(data.entries), name + " entries array");
  ok(data.entries.length === count, name + " count " + data.entries.length + " === " + count);
  ok(data.entries.every(e => e.name && e.category && e.definition && "usage" in e && "example" in e),
     name + " schema fields");
  ok(data.entries.every(e => e.example), name + " examples present");
  if (name !== "literary") ok(data.entries.every(e => e.usage), name + " usage present");
}
for (const f of ["shared/dict.css", "shared/dict.js"]) {
  ok(fs.existsSync(path.join(base, f)), f + " exists");
  const text = fs.readFileSync(path.join(base, f), "utf8");
  ok(!text.includes("\u2014") && !text.includes("\u2013"), f + " no em/en dashes");
}
const js = fs.readFileSync(path.join(base, "shared/dict.js"), "utf8");
ok(js.includes("window.MasonDict"), "MasonDict API");
ok(js.includes("dataUrl"), "lazy dataUrl loading");
ok(!js.includes("requestFullscreen"), "no Fullscreen API");
ok(js.includes("Escape"), "Esc closes");
const css = fs.readFileSync(path.join(base, "shared/dict.css"), "utf8");
ok(css.includes("2147483000"), "overlay above site top bar");
ok(css.includes(".mdict-filters[hidden]"), "filters hidden by default");
console.log(pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
