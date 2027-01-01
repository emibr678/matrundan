// Räknar om täckningen med reglerna i logic.js. Kör från repots rot: node design-review/629/rakna.cjs [stader]
// sverige.json: [typ, OSM-uppgifter, antal], namngivna ställen i appens OSM-index (25 december 2026).
// stader.json: [typ, OSM-uppgifter, Stockholm, Göteborg, Malmö]. © OpenStreetMap-bidragsgivare, ODbL.
global.window = global;
const fs = require("fs"), path = require("path"), vm = require("vm");
vm.runInThisContext(fs.readFileSync(path.join(__dirname, "logic.js"), "utf8"));
const arg = process.argv[2] === "stader" ? "stader.json" : "sverige.json";
const rows = JSON.parse(fs.readFileSync(path.join(__dirname, arg), "utf8")).map(([t, raw, ...c]) => [t, raw.replace(/-/g, "_"), c.reduce((a, b) => a + b, 0)]);
const src = fs.readFileSync(path.join(__dirname, "../../src/lib/matrundan/food-tags.ts"), "utf8");
const OLD = {};
for (const m of src.matchAll(/defineFoodTag\("([^"]+)", "([^"]+)", "\w+", \[([^\]]*)\]/g)) for (const a of [m[2], ...[...m[3].matchAll(/"([^"]+)"/g)].map((x) => x[1])]) (OLD[a.toLowerCase().replace(/[\s-]/g, "_")] ||= []).push(m[2]);
// Föreslagna nya normaliseringar
const NEW={kebab:'Kebab',shawarma:'Kebab',gyros:'Kebab',italian_pizza:'Pizza',hamburger:'Burgare',hamburgare:'Burgare',italiensk:'Italienskt',svensk:'Svenskt/nordiskt',asian:'Asiatiskt',oriental:'Asiatiskt',steak_house:'Steakhouse',meat:'Steakhouse',beef:'Steakhouse',salad:'Sallad',sallad:'Sallad',salads:'Sallad',salad_bar:'Sallad',caesarsallad:'Sallad',tacos:'Tacos',tex_mex:'Mexikanskt/latinamerikanskt',dumplings:'Dumplings',noodle:'Ramen',sandwich:'Smörgåsar',smørrebrød:'Smörgåsar',smörgåsar:'Smörgåsar',bagel:'Smörgåsar',wrap:'Smörgåsar',hot_dog:'Korv',sausage:'Korv',sausages:'Korv',korv:'Korv',ice_cream:'Glass',bubble_tea:'Bubbelte',cake:'Bakverk',bakery:'Bakverk',coffee_shop:'Kaffe',poké:'Bowl',hawaiian:'Bowl',cantonese:'Kinesiskt',sichuan:'Kinesiskt',shanghai:'Kinesiskt',syrian:'Mellanöstern',palestinian:'Mellanöstern',kurdish:'Mellanöstern',vietnamese_wok:'Vietnamesiskt',fish_and_chips:'Fisk och skaldjur',chicken:'Kyckling',gyro:'Kebab',husman:'Husmanskost',svensk_husmanskost:'Husmanskost',swedish_husman:'Husmanskost',skandinaviskt:'Svenskt/nordiskt',noodles:'Ramen',steak:'Steakhouse',barbeque:'Grillat',bowls:'Bowl'};
const out = {}, old12 = {}, motif = {}, tag = {}, near = {};
const add = (o, k, n) => (o[k] = (o[k] || 0) + n), list = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map((x) => x.join(" ")).join(", ");
for (const [type, raw, n] of rows) {
  const tok = raw.split("+").filter(Boolean);
  const old = [...new Set(tok.filter((x) => x !== "danish").flatMap((x) => OLD[x] || []))], all = [...new Set([...old, ...tok.flatMap((x) => NEW[x] || [])])];
  const o = (out[type] ||= { ställen: 0, "i dag": 0, "nya regler": 0, "nya taggar": 0, "för brett": 0, "ingen uppgift": 0, tillbehör: 0 });
  const now = today(type, old) !== today(type, []), a = resolve(type, old).main, b = resolve(type, all);
  o.ställen += n;
  o[!tok.length ? "ingen uppgift" : !b.main ? "för brett" : now && a ? "i dag" : a ? "nya regler" : "nya taggar"] += n;
  if (b.side) o.tillbehör += n;
  for (const t of all) add(tag, t, n);
  if (a) add(old12, a, n);
  add(motif, b.main || "bestick", n);
  if (!b.main) for (const x of tok) add(near, x, n);
}
console.table(out);
console.log("Ställen per tagg:", list(tag));
console.log("\nMotiv med dagens taggar:", list(old12));
console.log("\nMotiv med föreslagna taggar:", list(motif));
console.log("\nUppgifter på ställen som får bestick:", list(near).slice(0, 700));
