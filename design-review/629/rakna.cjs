// Räknar om täckningen i tre städer med reglerna i logic.js. Kör från repots rot: node design-review/629/rakna.cjs
// stader.json: [typ, OSM-uppgifter, Stockholm, Göteborg, Malmö]. © OpenStreetMap-bidragsgivare, ODbL.
global.window = global;
const fs = require("fs"), path = require("path"), vm = require("vm");
vm.runInThisContext(fs.readFileSync(path.join(__dirname, "logic.js"), "utf8"));
const rows = JSON.parse(fs.readFileSync(path.join(__dirname, "stader.json"), "utf8"));
const src = fs.readFileSync(path.join(__dirname, "../../src/lib/matrundan/food-tags.ts"), "utf8");
const OLD = {};
for (const m of src.matchAll(/defineFoodTag\("([^"]+)", "([^"]+)", "\w+", \[([^\]]*)\]/g)) for (const a of [m[2], ...[...m[3].matchAll(/"([^"]+)"/g)].map((x) => x[1])]) (OLD[a.toLowerCase().replace(/[\s-]/g, "_")] ||= []).push(m[2]);
// Föreslagna nya normaliseringar
const NEW={kebab:'Kebab',shawarma:'Kebab',gyros:'Kebab',italian_pizza:'Pizza',hamburger:'Burgare',hamburgare:'Burgare',italiensk:'Italienskt',svensk:'Svenskt/nordiskt',asian:'Asiatiskt',oriental:'Asiatiskt',steak_house:'Steakhouse',meat:'Steakhouse',beef:'Steakhouse',salad:'Sallad',sallad:'Sallad',salads:'Sallad',salad_bar:'Sallad',caesarsallad:'Sallad',tacos:'Tacos',tex_mex:'Mexikanskt/latinamerikanskt',dumplings:'Dumplings',noodle:'Ramen',sandwich:'Smörgåsar',smørrebrød:'Smörgåsar',smörgåsar:'Smörgåsar',bagel:'Smörgåsar',wrap:'Smörgåsar',hot_dog:'Korv',sausage:'Korv',sausages:'Korv',korv:'Korv',ice_cream:'Glass',bubble_tea:'Bubbelte',cake:'Bakverk',bakery:'Bakverk',coffee_shop:'Kaffe',poké:'Bowl',hawaiian:'Bowl',cantonese:'Kinesiskt',sichuan:'Kinesiskt',shanghai:'Kinesiskt',syrian:'Mellanöstern',palestinian:'Mellanöstern',kurdish:'Mellanöstern',vietnamese_wok:'Vietnamesiskt',fish_and_chips:'Fisk och skaldjur'};
const T12 = new Set(["pizza", "pasta", "sushi", "burgare", "ramen", "fisk", "indiskt", "thai", "cafe", "bageri", "pub", "snabbmat"]);
const out = {}, motif = {};
for (const [type, raw, ...c] of rows) {
  const n = c[0] + c[1] + c[2], tok = raw.split("+").filter(Boolean);
  const old = [...new Set(tok.filter((x) => x !== "danish").flatMap((x) => OLD[x] || []))], all = [...new Set([...old, ...tok.flatMap((x) => NEW[x] || [])])];
  const o = (out[type] ||= { ställen: 0, "i dag": 0, "nya regler": 0, "nya taggar": 0, "för brett": 0, "ingen uppgift": 0, tillbehör: 0 });
  const now = today(type, old) !== today(type, []), a = resolve(type, old).main, b = resolve(type, all);
  o.ställen += n;
  o[!tok.length ? "ingen uppgift" : !b.main ? "för brett" : now && a ? "i dag" : a ? "nya regler" : "nya taggar"] += n;
  if (b.side) o.tillbehör += n;
  if (a && ["restaurang", "snabbmat"].includes(type)) motif[a] = (motif[a] || 0) + n;
}
console.table(out);
const sum = Object.values(motif).reduce((x, y) => x + y, 0), twelve = Object.entries(motif).reduce((x, [m, n]) => x + (T12.has(m) ? n : 0), 0);
console.log("Motiv med dagens taggar:", Object.entries(motif).sort((a, b) => b[1] - a[1]).map((x) => x.join(" ")).join(", "));
console.log(`Tolv motiv täcker ${twelve} av ${sum} (${Math.round((100 * twelve) / sum)} %)`);
