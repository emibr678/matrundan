// Dagens regler (kopierade från src/lib/matrundan/place-symbol.ts på 8df2159) och det nya förslaget.
(() => {
  const CAT = { restaurang: "🍽️", café: "☕", bageri: "🥐", snabbmat: "🍔", pub: "🍺", matvagn: "🌭" };
  const SPEC = { Sushi: "🍣", Ramen: "🍜", Pizza: "🍕", Burgare: "🍔", Grillat: "🔥", Tapas: "🫒", "Fisk och skaldjur": "🐟", Bowl: "🥗", Pasta: "🍝", Falafel: "🧆", "Street food": "🌯", Husmanskost: "🍲", Smårätter: "🍢", Fika: "☕", Kaffe: "☕", Bakverk: "🥐", Surdeg: "🍞", Wienerbröd: "🥐" };
  const CUIS = { Italienskt: "🍝", Japanskt: "🍱", "Vegetariskt/veganskt": "🌿" };
  window.today = (type, tags) => {
    const s = new Set(tags.map((t) => SPEC[t]).filter(Boolean));
    if (s.size > 1) return CAT[type];
    if (s.size === 1) return [...s][0];
    const c = new Set(tags.map((t) => CUIS[t]).filter(Boolean));
    return c.size === 1 ? [...c][0] : CAT[type];
  };

  // Rätter som ger ett ställe dess namn: "pizzerian", "sushistället". Ordningen gäller bara när flera finns
  // och följer vad sådana ställen faktiskt heter i OSM (se fliken Så väljs symbolen).
  const DISH = { Pizza: "pizza", Sushi: "sushi", Kebab: "kebab", Burgare: "burgare", Ramen: "ramen", Tacos: "taco", Tapas: "tapas", Steakhouse: "kott", Dumplings: "kinesiskt", Falafel: "falafel", Korv: "korv", Smörgåsar: "smorgas", Bubbelte: "bubbelte", Glass: "glass" };
  // Ord från menyn. De räknas först när varken rätt eller kök med eget motiv finns.
  const MENU = { "Fisk och skaldjur": "fisk", Husmanskost: "husman", Pasta: "pasta", Grillat: "kott", Sallad: "sallad", Bowl: "sallad", Kyckling: "kyckling", Smårätter: "tapas", Bakverk: "bulle", Wienerbröd: "bulle", Surdeg: "bageri", Kaffe: "cafe", Fika: "cafe" };
  const CUISINE = { Italienskt: "pasta", Japanskt: "japanskt", Koreanskt: "koreanskt", Kinesiskt: "kinesiskt", Thailändskt: "thai", Vietnamesiskt: "vietnamesiskt", Indiskt: "indiskt", Mellanöstern: "mellanostern", Persiskt: "persiskt", "Mexikanskt/latinamerikanskt": "taco", Grekiskt: "grekiskt", Spanskt: "spanskt", Amerikanskt: "burgare", "Svenskt/nordiskt": "husman", Asiatiskt: "asiatiskt" };
  // Riktiga kök utan eget motiv. De räknas i konflikter men ritas aldrig.
  const PLAIN = ["Franskt"];
  const VAGUE = ["Medelhavsmat", "Internationellt", "Street food"];
  const HOME = { Italienskt: ["Pizza", "Pasta"], Japanskt: ["Sushi", "Ramen"], "Mexikanskt/latinamerikanskt": ["Tacos"], Spanskt: ["Tapas"], Kinesiskt: ["Dumplings"], Mellanöstern: ["Kebab", "Falafel"], Amerikanskt: ["Burgare"] };
  const EAST = ["Japanskt", "Koreanskt", "Kinesiskt", "Thailändskt", "Vietnamesiskt", "Indiskt"];
  const BAKE = { Bakverk: "bulle", Wienerbröd: "bulle", Surdeg: "bageri" };
  const TYPE = { restaurang: "restaurang", café: "cafe", bageri: "bageri", snabbmat: "snabbmat", pub: "pub", matvagn: "snabbmat" };
  const VEG = "Vegetariskt/veganskt";
  window.TAGSETS = { kök: [...Object.keys(CUISINE), ...PLAIN, ...VAGUE, VEG], rätt: Object.keys(DISH), meny: Object.keys(MENU) };
  window.TYPE_MOTIF = TYPE;

  // Svaret har main (motiv eller null), side (motiv eller null) och src (taggarna bakom, i den ordning texten bör visa dem).
  window.resolve = (type, tags) => {
    const has = (t) => tags.includes(t), lower = (x) => x.toLocaleLowerCase("sv");
    const dishes = Object.keys(DISH).filter(has), menu = Object.keys(MENU).filter(has);
    const all = [...Object.keys(CUISINE), ...PLAIN].filter(has), cuis = all.filter((t) => t !== "Asiatiskt" || !all.some((x) => EAST.includes(x)));
    const ans = (main, side, src, why) => ({ main, side: side && side !== main ? side : null, src, why });
    if (["café", "bageri", "pub"].includes(type)) {
      if (type === "café" && ["Glass", "Bubbelte"].includes(dishes[0])) return ans(DISH[dishes[0]], null, [dishes[0]], `${dishes[0]} är det man går dit för.`);
      const extra = Object.keys(BAKE).find((t) => has(t) && BAKE[t] !== TYPE[type]) || dishes[0];
      const noun = { café: "kaféet", bageri: "bageriet", pub: "puben" }[type];
      return ans(TYPE[type], extra ? BAKE[extra] || DISH[extra] : null, extra ? [extra] : [], `Man föreslår ${noun}` + (cuis.length ? ", inte köket." : ".") + " Typen är det tydligaste vi vet." + (extra ? ` ${extra} blir tillbehör.` : ""));
    }
    // Italienskt med både pizza och pasta visas som pasta. Köket får bara sammanfattas av en rätt som finns med i uppgifterna.
    if (cuis.length === 1 && has("Italienskt") && has("Pizza") && has("Pasta") && dishes.length === 1) return ans("pasta", "pizza", ["Italienskt", "Pasta", "Pizza"], "Ett italienskt kök med både pizza och pasta. Pasta visar köket, pizza blir tillbehör.");
    if (dishes.length) {
      const rest = menu.find((t) => !(t === "Pasta" && cuis.includes("Italienskt")) && !["Kaffe", "Fika"].includes(t)), second = dishes[1] || rest;
      const src = [dishes[0], ...(second ? [second] : []), ...cuis];
      return ans(DISH[dishes[0]], second ? DISH[second] || MENU[second] : null, src, `${dishes[0]} ger stället dess namn i vardagen.` + (second ? ` ${second} blir tillbehör.` : "") + (cuis.length ? ` ${cuis.join(" och ")} står i texten.` : ""));
    }
    // Fisk och husmanskost säger mer än att köket är svenskt.
    if (cuis.length === 1 && cuis[0] === "Svenskt/nordiskt" && menu.length) return ans(MENU[menu[0]], menu[1] ? MENU[menu[1]] : null, [...menu.slice(0, 2), ...cuis], `${menu[0]} säger mer om maten än köket.`);
    if (cuis.length === 1 && CUISINE[cuis[0]]) return ans(CUISINE[cuis[0]], null, [cuis[0], ...menu], "Ingen uppgift pekar ut en rätt som ger stället dess namn, så symbolen visar köket.");
    if (cuis.length > 1 && cuis.every((t) => t !== "Indiskt" && EAST.includes(t))) return ans("asiatiskt", null, cuis, "Flera östasiatiska kök och ingen rätt som leder. Symbolen visar det de har gemensamt.");
    if (cuis.length > 1) return ans(null, null, cuis, "Flera kök och ingen rätt som leder. Symbolen blir neutral och köken står i texten.");
    if (menu.length) return ans(MENU[menu[0]], menu[1] ? MENU[menu[1]] : null, [...menu.slice(0, 2), ...cuis], `${menu[0]} är det mest bestämda vi vet om maten.` + (cuis.length ? ` ${cuis[0]} har inget eget motiv.` : ""));
    if (has(VEG)) return ans("gront", null, [VEG], "Vegetariskt är den enda uppgiften och visas därför.");
    return ans(null, null, cuis, cuis.length || tags.some((t) => VAGUE.includes(t)) ? `${cuis[0] || tags[0]} är för brett för en enda rätt. Vi gissar inte.` : "Inga uppgifter om maten. Vi gissar inte.");
  };
  // Beslutat: saknas all uppgift om maten får namnet avgöra symbolen. Bara fem ord som är prövade mot OSM, och det sparas aldrig.
  const NAMED = [[/pizz/i, "Pizza"], [/sushi/i, "Sushi"], [/(^|[^a-zåäö])thai/i, "Thailändskt"], [/burgar|(^|[^a-zåäö])burgers?($|[^a-zåäö])|hamburger/i, "Burgare"], [/(^|[^a-zåäö])(indisk|indian|tandoori)/i, "Indiskt"]];
  window.fromName = (n) => NAMED.filter(([x]) => x.test(n)).map(([, t]) => t);
  window.resolvePlace = (type, tags, name) => {
    const g = tags.length || ["café", "bageri", "pub"].includes(type) ? [] : fromName(name);
    return g.length ? { ...resolve(type, g), src: [], why: `Uppgift om maten saknas, men namnet säger ${g.join(" och ").toLocaleLowerCase("sv")}. Det styr bara symbolen och sparas inte.`, byName: true } : resolve(type, tags);
  };
  // Taggarna i den ordning texten bör visa dem: först de som förklarar symbolen.
  window.orderTags = (type, tags) => { const { src } = resolve(type, tags); return [...src, ...tags.filter((t) => !src.includes(t))]; };
  const SKIP = ["restaurang", "restaurant", "café", "cafe", "kafé", "pizzeria", "trattoria", "osteria", "izakaya", "krogen", "hos", "da", "den", "det", "the", "lilla", "stora"];
  window.initialOf = (n) => { const w = n.split(/\s+/); return (w.find((x) => !SKIP.includes(x.toLowerCase())) || w[0])[0].toUpperCase(); };
  window.MOTIF = { pizza: "Pizza", pasta: "Pasta och italienskt", burgare: "Burgare", sushi: "Sushi", ramen: "Ramen och nudlar", kebab: "Kebab", falafel: "Falafel", taco: "Tacos och mexikanskt", fisk: "Fisk och skaldjur", kott: "Kött och grill", sallad: "Sallad och bowl", husman: "Svenskt och husmanskost", kyckling: "Kyckling", svenskt: "Svenskt/nordiskt", japanskt: "Japanskt", kinesiskt: "Kinesiskt och dumplings", asiatiskt: "Asiatiskt", thai: "Thailändskt", indiskt: "Indiskt", vietnamesiskt: "Vietnamesiskt", koreanskt: "Koreanskt", mellanostern: "Mellanöstern", persiskt: "Persiskt", grekiskt: "Grekiskt", spanskt: "Spanskt", tapas: "Tapas och smårätter", restaurang: "Restaurang", cafe: "Café", bageri: "Bageri och surdeg", bulle: "Fika och bakverk", snabbmat: "Snabbmat", pub: "Pub", glass: "Glass", smorgas: "Smörgåsar", korv: "Korv", bubbelte: "Bubbelte", gront: "Vegetariskt", gryta: "Gryta och soppa" };
  // Gruppens 26 möjliga emoji-val översätts vid visning. Det sparade värdet behöver inte ändras.
  window.EMOJI_MOTIF = { "🍽️": null, "🍕": "pizza", "🍣": "sushi", "🍜": "ramen", "🍛": "indiskt", "🍝": "pasta", "🍔": "burgare", "🌮": "taco", "🥙": "kebab", "🧆": "falafel", "🥟": "kinesiskt", "🥗": "sallad", "🥘": "gryta", "🍲": "gryta", "🍤": "fisk", "🐟": "fisk", "🥩": "kott", "🌭": "korv", "🥐": "bulle", "🍞": "bageri", "☕": "cafe", "🍰": "bulle", "🍦": "glass", "🌿": "gront", "🔥": "kott", "🫒": "tapas" };
  window.MOTIF_EMOJI = { pizza: "🍕", pasta: "🍝", burgare: "🍔", sushi: "🍣", ramen: "🍜", kebab: "🥙", falafel: "🧆", taco: "🌮", fisk: "🐟", kott: "🥩", sallad: "🥗", husman: "🍲", japanskt: "🍱", kinesiskt: "🥟", tapas: "🫒", restaurang: "🍽️", cafe: "☕", bageri: "🍞", bulle: "🥐", snabbmat: "🍔", pub: "🍺", glass: "🍦", indiskt: "🍛" };
})();
