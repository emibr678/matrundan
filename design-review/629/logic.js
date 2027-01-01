// Dagens regler (kopierade från src/lib/matrundan/place-symbol.ts på 8df2159) och det nya förslaget.
(() => {
  const CAT = { restaurang: "🍽️", café: "☕", bageri: "🥐", snabbmat: "🍔", pub: "🍺", matvagn: "🌭" };
  const SPEC = { Sushi: "🍣", Ramen: "🍜", Pizza: "🍕", Burgare: "🍔", Grillat: "🔥", Tapas: "🫒", "Fisk och skaldjur": "🐟", Bowl: "🥗", Pasta: "🍝", Falafel: "🧆", Husmanskost: "🍲", Smårätter: "🍢", Fika: "☕", Kaffe: "☕", Bakverk: "🥐", Surdeg: "🍞", Wienerbröd: "🥐" };
  const CUIS = { Italienskt: "🍝", Japanskt: "🍱", "Vegetariskt/veganskt": "🌿" };
  window.today = (type, tags) => {
    const s = new Set(tags.map((t) => SPEC[t]).filter(Boolean));
    if (s.size > 1) return CAT[type];
    if (s.size === 1) return [...s][0];
    const c = new Set(tags.map((t) => CUIS[t]).filter(Boolean));
    return c.size === 1 ? [...c][0] : CAT[type];
  };

  // Rätter som ger ett ställe dess namn: "pizzerian", "sushistället". Ordningen gäller bara när flera finns
  // och följer vad sådana ställen faktiskt heter i OSM (se fliken Tre städer).
  const DISH = { Pizza: "pizza", Sushi: "sushi", Kebab: "kebab", Burgare: "burgare", Ramen: "ramen", Tacos: "taco", Tapas: "tapas", Steakhouse: "kott", Dumplings: "kinesiskt", Falafel: "falafel", Korv: "korv", Smörgåsar: "smorgas", Bubbelte: "bubbelte", Glass: "glass" };
  // Ord från menyn. De räknas först när varken rätt eller kök finns.
  const MENU = { Pasta: "pasta", "Fisk och skaldjur": "fisk", Grillat: "kott", Husmanskost: "husman", Sallad: "sallad", Bowl: "sallad", Smårätter: "tapas" };
  const CUISINE = { Italienskt: "pasta", Japanskt: "japanskt", Koreanskt: "koreanskt", Kinesiskt: "kinesiskt", Thailändskt: "thai", Vietnamesiskt: "vietnamesiskt", Indiskt: "indiskt", Mellanöstern: "mellanostern", Persiskt: "persiskt", "Mexikanskt/latinamerikanskt": "taco", Grekiskt: "grekiskt", Spanskt: "spanskt", "Svenskt/nordiskt": "svenskt", Asiatiskt: "asiatiskt" };
  const VAGUE = ["Franskt", "Amerikanskt", "Medelhavsmat", "Internationellt", "Vegetariskt/veganskt"];
  const HOME = { Italienskt: ["Pizza", "Pasta"], Japanskt: ["Sushi", "Ramen"], "Mexikanskt/latinamerikanskt": ["Tacos"], Spanskt: ["Tapas"], Kinesiskt: ["Dumplings"], Mellanöstern: ["Kebab", "Falafel"], Amerikanskt: ["Burgare"] };
  const EAST = ["Japanskt", "Koreanskt", "Kinesiskt", "Thailändskt", "Vietnamesiskt", "Asiatiskt"];
  const BAKE = { Bakverk: "bulle", Wienerbröd: "bulle", Fika: "bulle" };
  const TYPE = { restaurang: "restaurang", café: "cafe", bageri: "bageri", snabbmat: "snabbmat", pub: "pub", matvagn: "snabbmat" };
  const NAME = { restaurang: "Restaurang", café: "Café", bageri: "Bageri", snabbmat: "Snabbmat", pub: "Pub", matvagn: "Matvagn" };
  window.TAGSETS = { kök: [...Object.keys(CUISINE), ...VAGUE], rätt: Object.keys(DISH), meny: [...Object.keys(MENU), "Fika", "Bakverk", "Kaffe", "Surdeg"] };
  window.TYPE_MOTIF = TYPE;

  window.resolve = (type, tags) => {
    const dishes = Object.keys(DISH).filter((t) => tags.includes(t));
    // "Asiatiskt" tillför inget när ett mer bestämt kök i samma del av världen är känt.
    const all = Object.keys(CUISINE).filter((t) => tags.includes(t)), cuis = all.filter((t) => t !== "Asiatiskt" || !all.some((x) => x !== t && (EAST.includes(x) || x === "Indiskt")));
    const menu = Object.keys(MENU).filter((t) => tags.includes(t));
    const lower = (s) => s.toLocaleLowerCase("sv");
    if (["café", "bageri", "pub"].includes(type)) {
      if (type === "café" && ["Glass", "Bubbelte"].includes(dishes[0])) return { main: DISH[dishes[0]], side: null, why: `${dishes[0]} är det man går dit för.` };
      const bake = Object.keys(BAKE).find((t) => tags.includes(t));
      const side = bake ? BAKE[bake] : dishes[0] ? DISH[dishes[0]] : null;
      const what = bake || dishes[0];
      const noun = { café: "kaféet", bageri: "bageriet", pub: "puben" }[type];
      const hasCuisine = tags.some((t) => VAGUE.includes(t) || CUISINE[t]);
      return { main: TYPE[type], side, why: `Man föreslår ${noun}` + (hasCuisine ? ", inte köket." : ".") + ` Typen är det tydligaste vi vet.` + (what ? ` ${what} blir tillbehör.` : "") };
    }
    // Ett kök som täcker minst två av sina egna rätter är en bättre sammanfattning än någon av dem.
    for (const [k, own] of Object.entries(HOME)) {
      const has = own.filter((t) => tags.includes(t));
      if (CUISINE[k] && has.length > 1 && dishes.every((d) => own.includes(d)) && tags.includes(k)) return { main: CUISINE[k], side: null, why: `${has[0]} och ${lower(has[1])} hör båda till ett ${lower(k)} kök. Då sammanfattar köket dem båda.` };
    }
    if (dishes.length) {
      const home = (c) => dishes.some((d) => HOME[c]?.includes(d));
      const loose = cuis.filter((c) => !home(c));
      const rest = menu.find((t) => MENU[t] !== DISH[dishes[0]] && !(t === "Pasta" && cuis.includes("Italienskt")));
      const second = dishes[1] ? [dishes[1], DISH[dishes[1]]] : loose[0] ? [loose[0], CUISINE[loose[0]]] : rest ? [rest, MENU[rest]] : null;
      const dup = second && second[1] === DISH[dishes[0]];
      const more = new Set([...dishes, ...loose, ...menu]).size - 2;
      return { main: DISH[dishes[0]], side: second && !dup ? second[1] : null, why: `${dishes[0]} ger stället dess namn i vardagen.` + (second && !dup ? ` ${second[0]} blir tillbehör.` + (more > 0 ? " Resten står som text." : "") : cuis.length ? ` Köket är redan förklarat av rätten.` : "") };
    }
    if (cuis.length === 1) return { main: CUISINE[cuis[0]], side: null, why: `Ingen uppgift pekar ut en rätt som ger stället dess namn, så symbolen visar köket.` };
    if (cuis.length > 1 && cuis.every((c) => EAST.includes(c))) return { main: "asiatiskt", side: null, why: "Flera östasiatiska kök. En risskål är sann för alla." };
    if (cuis.length > 1) return { main: null, side: null, why: "Flera kök utan gemensam nämnare. Vi väljer inte ett av dem." };
    if (menu.length) return { main: MENU[menu[0]], side: null, why: `${menu[0]} är det enda vi vet om maten.` };
    return { main: null, side: null, why: tags.some((t) => VAGUE.includes(t)) ? `${tags[0]} säger inte vilken mat som serveras. Vi gissar inte.` : "Inga uppgifter om maten. Vi gissar inte." };
  };
  const SKIP = ["restaurang", "restaurant", "café", "cafe", "kafé", "pizzeria", "trattoria", "osteria", "izakaya", "krogen", "hos", "da", "den", "det", "the", "lilla", "stora"];
  window.initialOf = (n) => { const w = n.split(/\s+/); return (w.find((x) => !SKIP.includes(x.toLowerCase())) || w[0])[0].toUpperCase(); };
  window.MOTIF = { pizza: "Pizza", pasta: "Pasta och italienskt", burgare: "Burgare", sushi: "Sushi", ramen: "Ramen och nudlar", kebab: "Kebab", falafel: "Falafel", taco: "Tacos och mexikanskt", fisk: "Fisk och skaldjur", kott: "Kött och grill", sallad: "Sallad och bowl", husman: "Husmanskost", svenskt: "Svenskt/nordiskt", japanskt: "Japanskt", kinesiskt: "Kinesiskt och dumplings", asiatiskt: "Asiatiskt", thai: "Thailändskt", indiskt: "Indiskt", vietnamesiskt: "Vietnamesiskt", koreanskt: "Koreanskt", mellanostern: "Mellanöstern", persiskt: "Persiskt", grekiskt: "Grekiskt", spanskt: "Spanskt", tapas: "Tapas och smårätter", restaurang: "Restaurang", cafe: "Café", bageri: "Bageri och surdeg", bulle: "Fika och bakverk", snabbmat: "Snabbmat", pub: "Pub", glass: "Glass", smorgas: "Smörgåsar", korv: "Korv", bubbelte: "Bubbelte" };
  window.MOTIF_EMOJI = { pizza: "🍕", pasta: "🍝", burgare: "🍔", sushi: "🍣", ramen: "🍜", kebab: "🥙", falafel: "🧆", taco: "🌮", fisk: "🐟", kott: "🥩", sallad: "🥗", husman: "🍲", japanskt: "🍱", kinesiskt: "🥟", tapas: "🫒", restaurang: "🍽️", cafe: "☕", bageri: "🍞", bulle: "🥐", snabbmat: "🍔", pub: "🍺", glass: "🍦", indiskt: "🍛" };
})();
