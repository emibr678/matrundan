{
  const $ = (s, r = document) => r.querySelector(s);
  const I = {
    house: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .7-1.5l7-6a2 2 0 0 1 2.600 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    pin: '<path d="M20 10c0 5-5.500 10.200-7.400 11.800a1 1 0 0 1-1.200 0C9.500 20.200 4 15 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 3.100a4 4 0 0 1 0 7.800M22 21v-2a4 4 0 0 0-3-3.900"/><circle cx="9" cy="7" r="4"/>',
    heart: '<path d="M2 9.500a5.500 5.500 0 0 1 9.600-3.700.6.6 0 0 0 .8 0A5.500 5.500 0 0 1 22 9.500c0 2.300-1.500 4-3 5.500l-5.500 5.300a2 2 0 0 1-3 0L5 15c-1.500-1.500-3-3.200-3-5.500"/>',
    search: '<path d="m21 21-4.300-4.300"/><circle cx="11" cy="11" r="8"/>', right: '<path d="m9 18 6-6-6-6"/>', left: '<path d="m12 19-7-7 7-7M19 12H5"/>', plus: '<path d="M5 12h14M12 5v14"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>',
    cal: '<path d="M8 2v4M16 2v4M3 10h18"/><rect width="18" height="18" x="3" y="4" rx="2"/>',
    star: '<path d="M12 2.500l2.900 6 6.600.9-4.800 4.600 1.200 6.500L12 17.400l-5.900 3.100 1.200-6.500L2.500 9.400l6.600-.9z"/>',
  };
  const ico = (n, c = "") => `<svg class="ico ${c}" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
  const esc = (s) => String(s).replace(/[&<>"']/g, (m) => `&#${m.charCodeAt(0)};`);
  // Knäckebrödet är ersatt av husmanskost, som också visar svenskt.
  const PAUSED = ["svenskt"];
  const CAT = { restaurang: "Restaurang", café: "Café", bageri: "Bageri", snabbmat: "Snabbmat", pub: "Pub", matvagn: "Matvagn" };
  const GRAD = { restaurang: "var(--pri) 25%,var(--mus) 30%", café: "var(--mus) 35%,var(--sec) 100%", bageri: "var(--mus) 45%,var(--pri) 15%", snabbmat: "var(--pri) 20%,var(--sage) 30%", pub: "var(--sage) 40%,var(--sec) 100%", matvagn: "var(--sage) 30%,var(--mus) 30%" };
  const CON = {
    idag: { s: "I dag", h: "I dag: emoji", p: "Systemets egna tecken på en tonad platta. Varje plattform ritar sina egna, så gruppen ser inte samma bild." },
    a: { s: "A", l: "Skafferiet", h: "Skafferiet", p: "Målade rätter snett framifrån med ljus och skugga. Närmast den riktning ni redan har börjat utforska." },
    b: { s: "B", l: "Trycket", h: "Trycket", p: "Få toner, stora former och en egen färg per motiv. Ritat för att fungera vid 20 pixlar." },
    c: { s: "C", l: "Porslinet", h: "Porslinet", p: "Ett dukat bord ovanifrån. Maten säger vad, kärlet vilken typ och dekoren vilket ställe." },
  };
  const LIST = [
    ["idag", "I dag"], ["a", "Skafferiet"], ["b", "Trycket"], ["c", "Porslinet"]];
  const TABS = [["appen", "I appen"], ["jamfor", "Jämför"], ["bibliotek", "Bibliotek"], ["regler", "Så väljs symbolen"], ["stader", "Underlaget"], ["bedomning", "Bedömning"]];
  const st = { con: "c", tab: "appen", view: "lista", place: "p01", list: "blandat", q: "", anon: false, side: false, size: 56, neutral: "bestick", cmp: "blandat", wall: false, libsize: 92, type: "restaurang", tags: ["Pizza", "Kebab"], over: {}, next: "p02", prev: "lista", score: {}, quiz: null };
  try { Object.assign(st, JSON.parse(sessionStorage.getItem("sym629c") || "{}"), { quiz: null }); } catch {}
  const keep = () => { try { const { con, over, next, list, side, score, neutral } = st; sessionStorage.setItem("sym629c", JSON.stringify({ con, over, next, list, side, score, neutral })); } catch {} };
  const P = Object.fromEntries(PLACES.map((p) => [p.id, p]));
  // Förslaget räknar även med uppgifter som leverantören har men som tappas i dag.
  const res = (p) => { const r = resolvePlace(p.t, [...p.tags, ...(p.raw || [])], p.n); return st.over[p.id] ? { main: st.over[p.id] === "bestick" ? null : st.over[p.id], plain: st.over[p.id] === "bestick", side: null, why: "Gruppen har valt symbolen själv. Den ligger kvar även när uppgifterna ändras.", own: true } : r; };

  // ---- En symbol, i valt koncept ----
  const tile = (type, px, inner) => `<span class="sym" style="width:${px}px;height:${px}px;border-radius:${Math.min(18, px * 0.32)}px;border:1px solid color-mix(in oklab,var(--line) 60%,transparent);background:linear-gradient(135deg,${GRAD[type].split(",").map((g) => { const [c, a] = g.split(" "); return `color-mix(in oklab,${c} ${a},transparent)`; }).join(",")}),var(--card)">${inner}</span>`;
  const aSvg = (m, px) => `<svg viewBox="0 0 100 100" width="${px}" height="${px}" style="overflow:visible">${ART_A[m]()}</svg>`;
  const badge = (px, inner) => `<span style="position:absolute;right:${-px * 0.1}px;bottom:${-px * 0.1}px">${inner}</span>`;
  function sym(con, o, px) {
    // Tre motiv är bara ritade för Porslinet. De andra koncepten visar då typens symbol.
    const has = (k) => k && (con === "a" ? ART_A : con === "b" ? ART_B : ART_C)[k], main = has(o.main) ? o.main : o.plain ? "restaurang" : TYPE_MOTIF[o.type], side = px >= (st.side ? 52 : 80) && has(o.side) ? o.side : null;
    if (con === "idag") return tile(o.type, px, `<span style="font-size:${px * 0.54}px;filter:drop-shadow(0 1px 1px rgb(0 0 0/.15))">${o.emoji}</span>`);
    if (con === "a") return tile(o.type, px, aSvg(main, px * (px < 34 ? 0.94 : 0.84)) + (side ? badge(px, `<span class="sym" style="width:${px * 0.46}px;height:${px * 0.46}px;border-radius:${px * 0.15}px;background:var(--card);box-shadow:0 0 0 1px var(--line)">${aSvg(side, px * 0.4)}</span>`) : ""));
    if (con === "b") return `<span class="sym" style="width:${px}px;height:${px}px">${renderB(main, px)}${side ? badge(px, `<span class="sym" style="border-radius:${px * 0.13}px;box-shadow:0 0 0 2px var(--card)">${renderB(side, px * 0.42)}</span>`) : ""}</span>`;
    const empty = o.plain || !o.main && o.type === "restaurang" || (!o.main && o.type === "matvagn");
    return `<span class="sym" style="width:${px}px;height:${px}px">${renderC({ type: o.type, food: empty ? null : main, side, decor: o.decor, initial: o.initial, neutral: o.neutral || st.neutral }, px)}</span>`;
  }
  // Texten bygger på samma uppgifter som symbolen, med de förklarande först.
  const shown = (p) => st.con === "idag" ? p.tags : orderTags(p.t, [...p.tags, ...(p.raw || [])]);
  const own = (p) => { const r = res(p); return { type: p.t, plain: r.plain, main: r.main, side: r.side, decor: decorFor(p.id), initial: initialOf(p.n), emoji: r.own ? MOTIF_EMOJI[r.main] || "🍽️" : today(p.t, p.tags) }; };
  const S = (p, px, con = st.con) => sym(con, own(p), px);
  // På Hem ligger dagens symbol på en tallrik. I Porslinet är symbolen redan en tallrik.
  const plated = (o, px, con = st.con) => {
    if (con === "c") return sym("c", o, px);
    const inner = con === "idag" ? `<span style="font-size:${px * 0.5}px">${o.emoji}</span>` : con === "a" ? aSvg(ART_A[o.main] ? o.main : TYPE_MOTIF[o.type], px * 0.62) : `<span style="border-radius:50%;overflow:hidden;width:${px * 0.62}px;height:${px * 0.62}px;display:grid;place-items:center">${renderB(ART_B[o.main] ? o.main : TYPE_MOTIF[o.type], px * 0.74)}</span>`;
    return `<span class="sym" style="width:${px}px;height:${px}px"><svg viewBox="0 0 104 104" width="${px}" height="${px}" style="position:absolute;inset:0"><circle cx="52" cy="52" r="50" fill="#fffaf2" stroke="#e1d3bf" stroke-width="1.400"/><circle cx="52" cy="52" r="47.500" fill="none" stroke="rgba(193,96,66,.45)"/><circle cx="52" cy="52" r="29" fill="#f4eadb"/><circle cx="52" cy="52" r="31" fill="none" stroke="rgba(193,96,66,.3)" stroke-dasharray="2 4"/></svg><span style="position:relative;display:grid;line-height:1">${inner}</span></span>`;
  };
  const meta = (p) => `<span class="nm">${[CAT[p.t], ...shown(p).slice(0, 2)].map(esc).join(" · ")}</span>`;
  const stars = (r) => `<span class="st">${ico("star")}<b>${String(r.toFixed(1)).replace(".", ",")}</b></span>`;

  // ---- Appens vyer ----
  const head = () => `<div class="ah"><span class="logo"><img src="matrundan-mark.png" alt="">Matrundan</span><span class="grp">Fredagsgänget</span></div>`;
  const visits = [["p06", "För 5 dagar sedan · Fika", "Emilia, Sara", "Emilia", "Kardemummabullen vann hela eftermiddagen."], ["p13", "För en vecka sedan · Middag", "Emilia, Johan", ""], ["p09", "För 2 veckor sedan · Ett glas", "Johan, Alex", ""], ["p05", "För 3 veckor sedan · Middag", "Alex, Sara", "Alex", "Lugnt, varmt och god service."], ["p10", "För en månad sedan · Hämtmat", "Hela gänget", ""]];
  const V = {
    hem() {
      const p = P[st.next];
      return `${head()}<div class="row"><h2>Nästa ställe</h2><button class="pill" data-do="draw">${ico("plus")}Föreslå ställe</button></div>
<div class="card next"><button class="top" data-open="${p.id}">${`<span class="sym ring" style="width:76px;height:76px">${plated(own(p), 76)}</span>`}<span><span class="sm">${meta(p)}</span><h3 class="nm">${esc(p.n)}</h3><span class="sm">Johan föreslog</span></span></button><div class="day">${ico("cal")}Ingen dag vald än</div><div class="two"><button class="btn" data-do="draw">Slumpa igen</button><button class="btn p" data-open="${p.id}">Visa stället</button></div></div>
<div class="row" style="margin-top:28px"><h2>Senaste besöken</h2></div><div class="card visits">${visits.map(([id, w, who, by, q]) => `<button class="visit" data-open="${id}">${S(P[id], 56)}<span><h3 class="nm">${esc(P[id].n)}</h3><span class="sm">${w}</span><span class="meta">${stars(P[id].r)}<span class="sm">${who}</span></span></span>${ico("right")}</button>${q ? `<p class="quote"><b>${by}</b> · ${q}</p>` : ""}`).join("")}</div>`;
    },
    lista() {
      return `${head()}<h2 style="font-size:24px">Matställen</h2><p class="sm" style="font-size:14px">Vad gruppen vill prova och har provat</p><label class="search">${ico("search")}<input id="q" placeholder="Sök bland gruppens ställen" aria-label="Sök bland gruppens ställen" value="${esc(st.q)}"></label><div class="seg" aria-label="Urval">${Object.entries(LISTS).map(([k, v]) => `<button class="chip s" data-list="${k}" aria-pressed="${st.list === k}">${v.l}</button>`).join("")}</div><div class="places" id="places">${places()}</div>`;
    },
    detalj() {
      const p = P[st.place], r = res(p), o = own(p);
      return `${head()}<button class="back" data-do="back">${ico("left")}Tillbaka</button><div class="card det"><div class="hd"><button data-do="pick" aria-label="Ändra symbol för ${esc(p.n)}">${sym(st.con, o, 80)}</button><div><span class="sm nm">${CAT[p.t]} · ${esc(p.a.split(", ").pop())}</span><h2 class="nm">${esc(p.n)}</h2><span class="meta">${p.r ? `${stars(p.r)}<span class="sm">${p.c} omdömen</span>` : '<span class="sm">Inga besök än</span>'}</span></div></div>${p.tags.length ? `<div class="tags">${shown(p).map((t) => `<span class="tag nm">${esc(t)}</span>`).join("")}</div>` : `<button class="sm" style="margin-top:14px;color:var(--pri-text);font-size:14px;min-height:32px">+ Lägg till kök, upplevelse och anteckning</button>`}
<button class="btn p" style="width:100%;margin-top:18px" data-do="next">${ico("plus")}Gör till nästa ställe</button></div>
<div class="why"><b style="color:var(--fg)">Varför den här symbolen?</b><br>${st.con === "idag" ? "Dagens regler. Två inriktningar tar ut varandra och bara tre kök har en egen symbol." : esc(r.why) + (p.raw && !r.own ? ` ${p.raw.join(", ")} är en uppgift som appen inte sparar i dag.` : "")}<br><br>Förklaringen hör till prototypen. Tryck på symbolen för att välja en egen.</div>`;
    },
  };
  const places = () => {
    const q = st.q.trim().toLowerCase();
    const ids = q ? PLACES.map((p) => p.id).filter((id) => [P[id].n, CAT[P[id].t], ...P[id].tags].join(" ").toLowerCase().includes(q)) : LISTS[st.list].ids;
    return ids.map((id) => { const p = P[id]; return `<button class="card pc" data-open="${id}">${S(p, 56)}<span><h3 class="nm">${esc(p.n)}</h3><span class="sm">${meta(p)}</span><span class="rt">${p.r ? `${stars(p.r)}<span class="sm">${p.c} omdömen</span>` : '<em class="sm">Inga omdömen än</em>'}</span><span class="sm ad">${ico("pin")}<span class="nm">${esc(p.a)}</span></span></span>${ico("heart", "h")}</button>`; }).join("") || `<p class="sm">Inget ställe matchar sökningen.</p>`;
  };
  const appTab = () => {
    const c = CON[st.con], ex = [["p01"], ["p04"], ["p05"]];
    const legend = st.con === "c" ? [["p02", "Maten", "Persiskt ris och grillspett"], ["p09", "Kärlet", "Kapsyl betyder pub, bricka snabbmat, duk bageri"], ["p31", "Dekoren", "Hör till just det här stället. Utan uppgift om maten läggs bestick på tallriken"]]
      : st.con === "b" ? [["p08", "Formen", "Ett motiv, två eller tre detaljer"], ["p04", "Färgen", "Följer motivet, så att listan går att skanna"], ["p05", "Utan uppgift", "Alla okända restauranger ser likadana ut"]]
      : st.con === "a" ? [["p07", "Motivet", "En rätt eller ett kök med volym och ljus"], ["p06", "Plattan", "Samma toner per typ som i dag"], ["p05", "Utan uppgift", "Alla okända restauranger ser likadana ut"]]
      : [["p01", "Italienskt, pizza, pasta", "Två inriktningar ger neutral symbol"], ["p04", "Thailändskt", "Köket saknar symbol"], ["p05", "Utan uppgift", "Samma symbol som de två ovanför"]];
    return `<div class="mopts"><p>${c.p}</p><button class="chip s" data-t="anon" aria-pressed="${st.anon}">Dölj text</button></div><div id="stage"><div class="side l"><h2>${c.h}</h2><p>${c.p}</p><ul>${legend.map(([id, b, t]) => `<li>${S(P[id], 56)}<span><b style="color:var(--fg)">${b}</b><span style="color:var(--mfg)">${t}</span></span></li>`).join("")}</ul></div>
<div class="phone${st.anon ? " anon" : ""}"><div class="screen" id="screen">${V[st.view]()}</div><div class="tabbar">${[["hem", "house", "Hem"], ["lista", "pin", "Matställen"], ["detalj", "users", "Platsdetalj"]].map(([v, i, l]) => `<button data-view="${v}" ${st.view === v ? 'aria-current="page"' : ""}>${ico(i)}${l}</button>`).join("")}</div></div>
<div class="side r"><h3>Prova i appen</h3><div class="opts"><button class="chip" data-t="anon" aria-pressed="${st.anon}">Dölj namn och taggar</button><button class="chip" data-t="side" aria-pressed="${st.side}">Tillbehör även i listan</button><button class="chip" data-do="draw">Slumpa nästa ställe</button></div><p style="margin-top:20px">Tillbehöret är en andra rätt, till exempel kebab på en pizzeria. Det visas på platsdetaljen. I listan gör texten bredvid redan jobbet.</p><p>Öppna ett ställe och tryck på symbolen för att välja en egen.</p></div></div>`;
  };

  // ---- Jämför ----
  const SIZES = [22, 36, 56, 80], WHERE = { 22: "Runt kupan", 36: "Sökträffar", 56: "Listor", 80: "Platsdetalj" };
  const cmpTab = () => `<div class="wrap"><h2>Samma ställen, fyra uttryck</h2><p class="lead">Listan är densamma i alla kolumner. Dölj namnen och se vilka ställen du fortfarande känner igen.</p><div class="ctl">${Object.entries(LISTS).map(([k, v]) => `<button class="chip" data-cmp="${k}" aria-pressed="${st.cmp === k}">${v.l}</button>`).join("")}</div><div class="ctl"><span class="lab">Storlek</span>${SIZES.map((s) => `<button class="chip s" data-size="${s}" aria-pressed="${st.size === s}">${WHERE[s]} · ${s}</button>`).join("")}<button class="chip s" data-t="wall" aria-pressed="${st.wall}">Dölj namnen</button></div>
${st.wall ? `<div class="walls">${LIST.map(([k, l]) => `<div><h3>${l}</h3><div class="w">${LISTS[st.cmp].ids.map((id) => S(P[id], st.size, k)).join("")}</div></div>`).join("")}</div>` : `<div class="cmp"><div class="cr head"><div class="who"></div>${LIST.map(([k, l]) => `<div class="${k === st.con ? "on" : ""}">${l}</div>`).join("")}</div>${LISTS[st.cmp].ids.map((id) => `<div class="cr"><div class="who"><b>${esc(P[id].n)}</b><span class="sm">${[CAT[P[id].t], ...P[id].tags, ...(P[id].raw || [])].map(esc).join(" · ")}</span></div>${LIST.map(([k]) => `<div>${S(P[id], st.size, k)}</div>`).join("")}</div>`).join("")}</div>`}
<section class="quiz" id="quiz"></section></div>`;
  const QK = ["pizza", "pasta", "burgare", "sushi", "ramen", "kebab", "falafel", "taco", "fisk", "kott", "sallad", "husman", "korv", "smorgas", "gront", "gryta", "japanskt", "kinesiskt", "thai", "indiskt", "vietnamesiskt", "koreanskt", "mellanostern", "persiskt", "grekiskt", "spanskt", "tapas"];
  const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const newQ = () => { const k = shuffle(QK.filter((x) => x !== st.quiz?.k && { a: ART_A, b: ART_B, c: ART_C }[qCon()][x]))[0]; st.quiz = { k, opts: shuffle([k, ...shuffle(QK.filter((x) => x !== k && { a: ART_A, b: ART_B, c: ART_C }[qCon()][x])).slice(0, 3)]), got: null }; };
  const qCon = () => (st.con === "idag" ? "c" : st.con);
  const drawQuiz = () => {
    const el = $("#quiz"); if (!el) return; if (!st.quiz) newQ();
    const c = qCon(), { k, opts, got } = st.quiz;
    el.innerHTML = `<div><h2>Vad serveras här?</h2><p class="lead">Gissa utan etikett. Byt koncept och storlek högre upp och jämför dina träffar.</p><div class="score">${["a", "b", "c"].map((x) => { const s = st.score[x] || [0, 0]; return `<div><span>${CON[x].l}</span><i><b style="width:${s[1] ? (100 * s[0]) / s[1] : 0}%"></b></i><span>${s[0]} av ${s[1]}</span></div>`; }).join("")}</div></div><div class="q"><div>${sym(c, { type: "restaurang", main: k, decor: decorFor(k + st.score[c]), emoji: "" }, Math.max(st.size, 20))}</div><div class="ans">${opts.map((o) => `<button class="btn ${got ? (o === k ? "ok" : o === got ? "no" : "") : ""}" data-ans="${o}" ${got ? "disabled" : ""}>${MOTIF[o]}</button>`).join("")}</div><button class="btn p" data-do="nextq" style="width:100%;${got ? "" : "visibility:hidden"}">Nästa</button></div>`;
  };

  // ---- Bibliotek ----
  const libTab = () => {
    const c = qCon(), ks = Object.keys(MOTIF).filter((k) => !PAUSED.includes(k) && (c === "c" ? ART_C : c === "a" ? ART_A : ART_B)[k]), D = { type: "restaurang", emoji: "" };
    const typeFor = (k) => ({ cafe: "café", bageri: "bageri", bulle: "bageri", snabbmat: "snabbmat", pub: "pub", korv: "snabbmat", smorgas: "snabbmat", bubbelte: "café" })[k] || "restaurang";
    return `<div class="wrap"><h2>${CON[c].h}: ${ks.length} motiv</h2><p class="lead">${{ a: "Rikast på detaljer. Volymen gör maten aptitlig i 80 pixlar men mycket av den försvinner under 28.", b: "Lägst detaljnivå. Siluetten och färgen gör jobbet, så samma teckning räcker i alla storlekar.", c: "Maten ritas uppifrån, utom när en annan vinkel är lättare att känna igen. Burgare, taco, öl och strut visas från sidan." }[c]}</p><div class="ctl"><span class="lab">Storlek</span>${[22, 36, 56, 92].map((s) => `<button class="chip s" data-lib="${s}" aria-pressed="${st.libsize === s}">${s} px</button>`).join("")}<button class="chip s" data-t="anon" aria-pressed="${st.anon}">Dölj namn</button></div>
<div class="lib" style="--s:${st.libsize}px">${ks.map((k, i) => `<figure><div class="box">${sym(c, { ...D, type: typeFor(k), main: k, decor: { hue: (i * 5 + Math.floor(i / 6)) % 6, pat: (i * 7 + 2) % 6 } }, st.libsize)}</div>${st.anon ? "" : `<figcaption>${MOTIF[k]}</figcaption>`}</figure>`).join("")}</div>
${c === "c" ? `<section class="sec"><h2>Kärlet visar typen</h2><p>Samma dekor i alla sex, så att bara kärlet skiljer.</p><div class="three six">${Object.entries(CAT).map(([t, l]) => `<div>${`<span class="sym">${renderC({ type: t, food: { café: "cafe", bageri: "bageri", snabbmat: "snabbmat", pub: "pub" }[t], decor: { hue: 2, pat: 4 }, initial: "M" }, 88)}</span>`}<p>${l}</p></div>`).join("")}</div></section>
<section class="sec"><h2>Dekoren hör till stället</h2><p>Sex färger och sex mönster ger 36 tallrikar. Valet räknas fram ur ställets id, så det blir samma för alla i gruppen och ändras aldrig av grannar i listan. Dekoren betyder inget om maten.</p><div class="decor">${[0, 1, 2, 3, 4, 5].flatMap((p) => [0, 1, 2, 3, 4, 5].map((h) => `<span class="sym">${renderC({ decor: { hue: h, pat: p }, initial: "MATRUN"[h] }, 64)}</span>`)).join("")}</div></section>` : ""}
${c === "c" ? `<section class="sec"><h2>Hur stort ska tillbehöret vara?</h2><p>48 procent är bäst av de tre. Men i listan är maten på det ändå bara omkring 20 pixlar, och texten bredvid säger samma sak. Därför visas det nu bara på platsdetaljen och när kupan lyfts. Du kan slå på det i listan under I appen.</p><div class="three">${[[20, "38 %", "För liten."], [25, "48 %", "Läsbar på platsdetaljen, och huvudrätten leder."], [31, "60 %", "Konkurrerar och skymmer mer."]].map(([R, l, t]) => `<div class="sz"><span>${[56, 80].map((px) => ["pizza kebab", "kebab falafel"].map((x, i) => { const [f, s] = x.split(" "); return renderC({ type: "restaurang", food: f, side: s, sideR: R, decor: { hue: i * 3, pat: 2 - i } }, px); }).join("")).join("")}</span><h3>${l}</h3><p>${t}</p></div>`).join("")}</div></section>` : ""}
<section class="sec"><h2>När vi inte vet vad som serveras</h2><p>Ungefär hälften av restaurangerna får den här symbolen, även med de nya reglerna. Välj en variant så används den i hela prototypen när Porslinet är valt.</p><div class="neu" role="radiogroup" aria-label="Symbol för okända ställen">${[["bestick", "Bestick i ställets färg", "Min rekommendation. Alla förstår det, och färgen gör ställena olika."], ["malad", "Målad tallrik", "Skiljer ställen åt bäst och är vackrast. Men den säger inte ”mat” lika tydligt."], ["bokstav", "Bokstav", "Första förslaget. Ser märkligt ut bland maten och kan likna en profilbild."]].map(([k, l, t]) => `<button role="radio" aria-checked="${st.neutral === k}" data-neutral="${k}"><span class="pl">${[[0, 2], [3, 1], [2, 4], [1, 3], [4, 5], [5, 0]].map(([hue, pat], i) => renderC({ neutral: k, initial: "NMLGEV"[i], decor: { hue, pat } }, 56)).join("")}</span><b>${l}</b><span class="sm">${t}</span></button>`).join("")}</div><p class="note">Serveringskupan är bortvald. På Hem betyder den att något snart avslöjas.</p></section></div>`;
  };

  // ---- Regler ----
  const out = () => {
    const r = resolve(st.type, st.tags), o = { type: st.type, ...r, decor: decorFor("exempel7"), initial: "L", emoji: today(st.type, st.tags.filter((t) => !["Kebab", "Steakhouse", "Dumplings", "Tacos", "Sallad", "Glass", "Asiatiskt", "Smörgåsar", "Korv", "Bubbelte"].includes(t))) };
    return `<div class="big">${LIST.map(([k, l]) => `<div>${sym(k, o, 80)}${l}</div>`).join("")}</div><p>${esc(r.why)}</p>`;
  };
  const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
  const ruleTab = () => `<div class="wrap"><h2>Vad skulle du säga när du föreslår stället?</h2><p class="lead">”Ska vi ta pizzerian?” Den rätt som ger stället dess namn blir huvudrätt. En andra uppgift blir tillbehör. Köket visas när ingen rätt redan förklarar det.</p><div class="ctl">${CASES.map(([l, t, g], i) => `<button class="chip s" data-case="${i}" aria-pressed="${st.type === t && same(st.tags, g)}">${l}</button>`).join("")}</div>
<div class="lab2"><div><span class="lab">Typ av ställe</span><div class="tg">${Object.entries(CAT).map(([k, l]) => `<button class="chip s" data-type="${k}" aria-pressed="${st.type === k}">${l}</button>`).join("")}</div>${[["Rätter som ger namn åt ett ställe", TAGSETS.rätt], ["Kök", TAGSETS.kök], ["Ord från menyn", TAGSETS.meny]].map(([l, a]) => `<span class="lab">${l}</span><div class="tg">${a.map((t) => `<button class="chip s" data-tag="${t}" aria-pressed="${st.tags.includes(t)}">${t}</button>`).join("")}</div>`).join("")}</div><div class="out" id="out">${out()}</div></div>
<section class="sec"><h2>När ett ställe har flera kök</h2><div class="three"><div>${multi(["Pizza", "Kebab", "Burgare", "Sallad"])}<h3>Flera rätter</h3><p>En leder, högst en blir tillbehör. Resten står som text.</p></div><div>${multi(["Thailändskt", "Sushi"])}<h3>Kök och rätt</h3><p>Rätten visas, köket står i texten. Ett kök ritas aldrig som en liten sidorätt, för då ser det ut som ännu en rätt.</p></div><div>${multi(["Indiskt", "Italienskt"])}<h3>Flera kök, ingen rätt</h3><p>Bestick. Gruppen kan välja själv.</p></div></div><p class="note">I OpenStreetMap har 13 procent av ställena med känd mat två uppgifter eller fler. Gruppernas egna taggar kan vara fylligare, så textraden visar alltid först de uppgifter som symbolen bygger på.</p></section>
<section class="sec"><h2>Så följer era egna val med</h2><p>Varje emoji som gruppen har kunnat välja får ett ritat motiv. Det sparade valet ligger kvar och visas bara på ett nytt sätt, så inga emoji finns kvar bland de nya symbolerna.</p><div class="emo">${Object.entries(EMOJI_MOTIF).map(([k, m], i) => `<div><span>${k}</span>${sym("c", { type: "restaurang", main: m, decor: { hue: i % 6, pat: (i * 5) % 6 }, emoji: "" }, 56)}</div>`).join("")}</div><p class="note">I väljaren kan gruppen byta till något av motiven ovan utan att databasen ändras. Motiv som aldrig har haft en emoji, till exempel thailändskt och koreanskt, kräver en liten databasändring innan de kan väljas för hand. Automatiken kan visa dem ändå.</p></section>
<section class="sec"><h2>När uppgift om maten saknas</h2><p>Då får namnet avgöra symbolen, men bara när rätten eller köket står i klartext. Det gäller pizza, sushi, thai, burgare och indiskt. Gissningen sparas inte och visas inte som kök.</p><div class="three">${[["Pizzeria Vinden", "Namnet säger pizza."], ["Hamnens Sushi", "Namnet säger sushi."], ["Lilla Lyktan", "Namnet säger inget om maten, så det blir bestick."]].map(([n, x]) => `<div>${sym("c", { type: "restaurang", ...resolvePlace("restaurang", [], n), decor: decorFor(n), emoji: "" }, 92)}<h3>${n}</h3><p>${x}</p></div>`).join("")}</div><p class="note">Så fort stället får en riktig uppgift gäller den i stället för namnet.</p></section>
<section class="sec"><h2>Vad går först?</h2><p>En känd rätt går före köket. Jag jämförde med vad ställen som har båda uppgifterna heter. Det ljusa fältet är ställen vars namn inte avgör saken.</p><div class="duel">${NAMES.map(([x, y, n, p, q]) => `<div><span>${duo(x)}${x}</span><i><b style="width:${(100 * p) / n}%"></b><u style="width:${(100 * q) / n}%"></u></i><span>${y}${duo(y)}</span><small>${p} mot ${q}, av ${n} ställen</small></div>`).join("")}</div><p class="note">Hela Sverige, restauranger och snabbmat. Metoden mäter hur ställen döps, inte vad gäster säger eller känner igen. Den ger stöd för pizza och sushi. Thai och sushi, pizza och italienskt samt falafel och kebab är för jämna.</p></section></div>`;
  const multi = (tags) => sym("c", { type: "restaurang", ...resolve("restaurang", tags), decor: decorFor(tags.join("")), emoji: "" }, 92);
  const duo = (t) => sym("c", { type: "restaurang", ...resolve("restaurang", [t]), decor: { hue: 0, pat: 1 }, emoji: "" }, 30);

  // ---- Underlaget ----
  const cityTab = () => `<div class="wrap"><h2>Det här finns att äta i Sverige</h2><p class="lead">Uppgifter om mat på ${CITY.n.toLocaleString("sv-SE")} ställen i hela landet. Ett ställe kan räknas på flera rader. Gruppernas egna ställen ingår inte, för de är för få.</p>
<div class="city">${CITY.tags.map(([t, n, ny]) => { const type = { Kaffe: "café", Bakverk: "bageri", Glass: "café", Bubbelte: "café" }[t] || "restaurang", m = resolve(type, [t]); return `<div>${sym("c", { type, main: t === "Bakverk" ? "bulle" : m.main, decor: decorFor(t), emoji: "" }, 44)}<span>${t}${ny ? ' <em>ny</em>' : ""}<i><b style="width:${(100 * n) / CITY.tags[0][1]}%"></b></i></span><strong>${n}</strong></div>`; }).join("")}</div>
<p class="note"><b>Ny</b> betyder att uppgiften ofta finns i källan utan att bli en tagg i appen i dag. Kaffe och bakverk fångas delvis.</p>
<section class="sec"><h2>Så ser en riktig sökning ut</h2><p>Jag sökte på restauranger och snabbmat i appens testmiljö, i sex områden, och slog ihop svaren på samma sätt som appen gör. Det gav ${HYB.n.toLocaleString("sv-SE")} träffar.</p><div class="three hyb">${HYB.cards.map(([n, h, t]) => `<div><strong>${n}</strong><h3>${h}</h3><p>${t}</p></div>`).join("")}</div>
<h3 class="hh">Uppgifterna om mat, träff för träff</h3><div class="bars"><div><div class="b">${HYB.v.map(([n], i) => `<span style="width:${(100 * n) / HYB.n}%;background:${["var(--pri-deep)", "var(--sage)", "var(--muted)"][i]};color:${["var(--pri-fg)", "#1d2f22", "var(--mfg)"][i]}">${Math.round((100 * n) / HYB.n)} %</span>`).join("")}</div></div></div><div class="key">${HYB.v.map(([n, l], i) => `<div><i style="background:${["var(--pri-deep)", "var(--sage)", "var(--muted)"][i]};box-shadow:inset 0 0 0 1px var(--line)"></i>${l} (${n.toLocaleString("sv-SE")})</div>`).join("")}</div>
<p class="note">Två kilometer runt en punkt i Stockholm (två områden), Göteborg, Malmö, Uppsala och Värnamo, 1 januari 2027. Platsdata: Geoapify och © OpenStreetMap-bidragsgivare. Vanligast bland orden som appen missar: asiatiskt 51, smörgåsar 39, regionalt 36, kebab 28, sallad 25 och steakhouse 13.</p></section>
<section class="sec"><h2>Hjälper OSM:s övriga uppgifter?</h2><p>Knappt. I hela landet saknar 5 740 av 15 014 restauranger och snabbmatsställen uppgift om kök.</p><div class="three txt"><div><h3>Kost, 329 ställen</h3><p>Anger att det finns vegetariskt, inte vad stället är känt för. Bara 24 är helt vegetariska eller veganska.</p></div><div><h3>Kedja eller beskrivning, 74 ställen</h3><p>För få och för ojämna för en egen regel.</p></div><div><h3>Namnet, 629 ställen</h3><p>Säger pizza, sushi, thai, burgare eller indiskt. Där köket också är känt stämmer namnet i 92 till 99 procent av fallen.</p></div></div></section>
<section class="sec"><h2>Så många ställen får varje motiv</h2><p>Hela Sverige med de föreslagna taggarna. Asiatiskt och kyckling kom till för att siffrorna visade luckor.</p><div class="tolv">${USE.map(([m, n, ny]) => `<div class="${ny ? "" : "on"}">${sym("c", { type: "restaurang", main: m, decor: { hue: ny ? 3 : 0, pat: 1 }, emoji: "" }, 40)}<i style="height:${Math.max(2, n / 14)}px"></i><strong>${n}</strong></div>`).join("")}</div><p class="note">Blått kräver att uppgiften blir en egen tagg. Café, bageri och pub visas inte här eftersom de följer typen. Vegetariskt och gryta finns i första hand för gruppens egna val.</p></section>
<section class="sec"><h2>Det som fortfarande får bestick</h2><div class="three txt"><div><h3>428 regionalt</h3><p>Den största luckan. Många är värdshus och lunchrestauranger, men av tio slumpade hade fyra svensk mat, tre något annat och tre gick inte att avgöra. Det räcker inte för en symbol.</p></div><div><h3>83 internationellt</h3><p>Säger inget om vad som serveras.</p></div><div><h3>51 franskt</h3><p>Nästa kandidat för ett eget motiv. Det är fler än persiskt, koreanskt och spanskt.</p></div></div></section>
<section class="sec"><h2>Reglerna ger mer än ny data</h2><p>Andel av ställena i Sverige som får en symbol med betydelse.</p><div class="bars">${STATS.map((s) => `<div><div class="row" style="margin-bottom:8px"><b>${s.l}</b><span class="sm">${s.n} ställen</span></div><div class="b">${s.v.map((v, i) => `<span style="width:${v}%;background:${["var(--pri-deep)", "var(--mus)", "var(--sage)", "var(--sec)", "var(--muted)"][i]};color:${["var(--pri-fg)", "#3a2410", "#1d2f22", "var(--fg)", "var(--mfg)"][i]}">${v >= 9 ? Math.round(v) + " %" : ""}</span>`).join("")}</div></div>`).join("")}</div><div class="key">${[["var(--pri-deep)", "Har egen symbol i dag"], ["var(--mus)", "Nya regler och motiv, samma taggar som redan sparas"], ["var(--sage)", "Nya taggar, till exempel kebab, smörgåsar och sallad"], ["var(--sec)", "För bred uppgift eller flera kök, till exempel regionalt"], ["var(--muted)", "Ingen uppgift om kök alls"]].map(([c, t]) => `<div><i style="background:${c};box-shadow:inset 0 0 0 1px var(--line)"></i>${t}</div>`).join("")}</div><p class="note">Räknat på namngivna ställen i appens OSM-index i staging, 1 januari 2027. © OpenStreetMap-bidragsgivare. Måttet säger hur många som får en symbol, inte att uppgiften stämmer på plats.</p></section></div>`;

  // ---- Bedömning ----
  const verdTab = () => `<div class="wrap"><h2>Porslinet, med ett motiv i listan</h2><p class="lead">Granskningen landar i samma koncept. Reglerna har blivit strängare efter den.</p><div class="hero">${["p31", "p01", "p04", "p07", "p12", "p09", "p24"].map((id) => S(P[id], 84, "c")).join("")}</div>
<div class="verd"><div>
<section><h3>Ändrat efter granskningen</h3><ul><li>Ett motiv i listor. Tillbehör bara på platsdetaljen och när kupan lyfts.</li><li>Ett kök ritas aldrig som tillbehör, och symbolen visar aldrig en rätt som saknas i uppgifterna när en rätt är känd.</li><li>Texten visar först de uppgifter som symbolen bygger på.</li><li>Svenskt visas som husmanskost och asiatiskt som en skål ris. Fisk går före svenskt när det är känt.</li><li>Amerikanskt visas som burgare. Kyckling har ett eget motiv.</li><li>Vegetariskt får ett eget motiv när det är den enda uppgiften.</li><li>Enklare tallrik och större mat under 48 pixlar.</li></ul></section>
<section><h3>Där jag tycker annorlunda</h3><ul><li><b>Svenskt och asiatiskt ska inte ha bestick.</b> Bestick betyder att vi inte vet. Här vet vi, och i hela landet är asiatiskt bland de sex vanligaste motiven.</li><li><b>Gamla emoji ska inte ligga kvar.</b> De får ritade motsvarigheter.</li><li><b>20 pixlar är fel ribba.</b> Appen visar platsens symbol i 36 pixlar eller större. Bara kanten runt kupan är mindre, och den är dekoration.</li></ul></section>
<section><h3>Vad matapparna gör</h3><ul><li><b>Foodora</b> visar varje kök som ett foto av en enda rätt, tätt beskuret och med namnet under. Ritade symboler används bara för tjänster som rabatter.</li><li><b>Uber Eats</b> har en rullande rad med en ritad rätt per kategori och namnet under. Rätter, kök och tillfällen blandas: pizza, kinesiskt och frukost. Varje rätt har få färger, ingen kontur och en egen siluett.</li><li><b>Samma val som vi</b> gör Uber Eats för amerikanskt, som är en burgare, och för kinesiskt, som är en ångkorg i den svenska bilden.</li><li><b>Lärdomen</b> är att ljus mat behöver en mörk yta bakom sig. Kinesiskt och vietnamesiskt är därför omritade med ett blad under maten.</li><li><b>Allt stödjer</b> en rätt per motiv, mat som fyller ytan och alltid text bredvid. I Foodoras egen bild har bowl och pizza samma foto. Så får våra motiv inte bli.</li><li><b>Det vi inte tar efter</b> är fotona. Vi har inga bilder av maten, och ett foto av fel mat lovar mer än vi vet. Vi behåller också tallriken, för den skiljer ställena åt. Uber Eats symboler står för en kategori och behöver inte det.</li></ul><p class="sm">Sett i apparnas egna bilder på App Store, januari 2027.</p></section>
<section><h3>Blindtest med andra AI-agenter</h3><ul><li><b>Första omgången:</b> 30 av 35 rätt, 4 delvis och 1 fel. Falafeln lästes som köttbullar.</li><li><b>Efter omritning, ny testare:</b> 33 av 35 rätt, 2 delvis och inget fel. Gryta och tapas är fortfarande svagast.</li><li><b>Tacos räknas inte</b>, eftersom testarna hade fått höra om felet i förväg.</li><li><b>Omritade:</b> tacos, falafel, sushi, japanskt, thailändskt, vietnamesiskt och asiatiskt. Åtta andra är justerade.</li><li><b>Omritade efter egen blick:</b> tapas, mellanöstern, koreanskt, vietnamesiskt och asiatiskt. De klarade AI-testet men gick inte att gissa för en människa.</li><li><b>Justerade efter ChatGPT:s test:</b> 32 av 36 rätt på första gissningen i 36 pixlar och inget helt fel. Thailändskt, persiskt och mellanöstern är omritade. Köttet i kebaben och skinkan i tapas är tydligare. De nya versionerna är inte testade.</li><li><b>Pinnarna</b> i risskålen ligger nu över kanten. Att sticka ner dem i riset hör till begravningar i Japan och Kina.</li></ul><p class="sm">En AI känner igen mat lättare än de flesta vid en snabb blick. Testet hittar fel i teckningarna men ersätter inte riktiga personer.</p></section>
<section><h3>Det som fortfarande talar emot</h3><ul><li>Drygt hälften av restaurangerna får bestick, oftast för att uppgift om mat saknas helt.</li><li>Kärlen är svåra att förstå utan text. De är en bonus, inte en kod.</li><li>36 dekorer räcker inte för att alla ska bli unika.</li></ul></section></div><div>
<section><h3>Beslutat</h3><ul><li>Porslinet, med bestick när maten är okänd.</li><li>Alla motiv i första versionen.</li><li>Svenskt visas som husmanskost.</li><li>Namnet får avgöra symbolen när uppgift om maten saknas. Det sparas inte.</li><li>En rätt ska gå att känna igen utan text. Ett kök ska kännas rätt med namnet bredvid och aldrig leda fel.</li></ul></section>
<section><h3>Första versionen</h3><p>Alla motiv. Ett motiv som inte klarar testet ersätts av bestick, så inget behöver vänta på det sista.</p></section>
<section><h3>Vad en symbol kan klara</h3><p>En rätt som pizza ska gå att känna igen utan text. Ett kök behöver bara kännas rätt när man läser namnet bredvid, och aldrig leda fel.</p><ul><li><b>Går att gissa:</b> 22 motiv, till exempel pizza, sushi, taco, husmanskost och glass.</li><li><b>Hjälper tillsammans med namnet:</b> 14 motiv, till exempel grekiskt, spanskt, thailändskt och mellanöstern.</li><li><b>Kräver att man känner till rätten:</b> koreanskt, persiskt och vietnamesiskt, som ingår i de 14.</li></ul></section>
<section><h3>Beslut som återstår</h3><ol><li>Ska igenkänningen testas med riktiga personer innan något byggs?</li></ol><p>Ord som kebab, smörgåsar och asiatiskt försvinner i dag när ett ställe läggs till, fast sökningen känner till dem. Det tas i Issue #648.</p></section>
<section><h3>Nästa steg</h3><p>Fem till åtta personer får säga vad de ser i 36 och 56 pixlar, utan svarsalternativ.</p></section></div></div><p class="note">Ställena är påhittade. Inget i prototypen är byggt i appen. Underlag och siffror finns i Issue #629.</p></div>`;

  // ---- Slumpning och eget val ----
  let drawn = null, run = 0;
  const closeSheet = () => { $("#sheet").hidden = true; $("#sheet").innerHTML = ""; run++; if (opener?.isConnected) opener.focus(); };
  let opener = null;
  const openSheet = (html) => { opener = document.activeElement; const s = $("#sheet"); s.hidden = false; s.innerHTML = `<div class="sh" role="dialog" aria-modal="true" aria-labelledby="sht">${html}</div>`; $("#sht").focus(); };
  const pool = ["p01", "p04", "p07", "p05", "p08", "p13", "p11", "p12", "p40", "p31", "p24", "p25"];
  const cloche = `<svg class="cl" viewBox="0 0 88 64"><defs><linearGradient id="kg" x1="0" x2="1"><stop offset="0" stop-color="#b9583a"/><stop offset=".32" stop-color="#e59b74"/><stop offset=".55" stop-color="#c46443"/><stop offset="1" stop-color="#8d3d24"/></linearGradient></defs><path d="M6 56A38 38 0 0 1 82 56Z" fill="url(#kg)"/><path d="M19 46a26 26 0 0 1 15-20" stroke="rgba(255,240,225,.7)" stroke-width="4" fill="none" stroke-linecap="round"/><rect x="2" y="54" width="84" height="7" rx="3.500" fill="#8d3d24"/><circle cx="44" cy="12" r="5.500" fill="#a24a2d"/></svg>`;
  const draw = async () => {
    const me = ++run, c = st.con; drawn = shuffle(pool.filter((x) => x !== drawn && x !== st.next))[0];
    const o = own(P[drawn]), calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rim = shuffle(pool).slice(0, 8).map((id, i) => `<span style="transform:translate(-50%,-50%) rotate(${i * 45}deg) translateY(-92px) rotate(${-i * 45}deg)">${c === "idag" ? `<span style="font-size:24px">${own(P[id]).emoji}</span>` : c === "b" ? renderB(own(P[id]).main || TYPE_MOTIF[P[id].t], 28) : c === "a" ? aSvg(own(P[id]).main || TYPE_MOTIF[P[id].t], 30) : sym("c", own(P[id]), 32)}</span>`).join("");
    openSheet(`<div class="row"><h2 id="sht" tabindex="-1">Föreslå ställe</h2><button class="x" data-do="close" aria-label="Stäng">${ico("x")}</button></div><div class="scene busy" id="scene"><div class="dish"><svg viewBox="0 0 104 104" width="${c === "c" ? 140 : 190}" style="position:absolute"><circle cx="52" cy="52" r="50" fill="#fffaf2" stroke="#e1d3bf" stroke-width="1.400"/><circle cx="52" cy="52" r="36" fill="#f4eadb"/></svg><span class="food hide">${c === "c" ? sym("c", o, 150) : `<span style="display:grid;place-items:center">${c === "idag" ? `<span style="font-size:74px;line-height:1">${o.emoji}</span>` : c === "a" ? aSvg(o.main || TYPE_MOTIF[o.type], 104) : renderB(o.main || TYPE_MOTIF[o.type], 92)}</span>`}</span></div><div class="orb">${rim}</div>${cloche}</div><div class="reveal" id="rev" aria-live="polite"></div><div class="two"><button class="btn" data-do="draw">Slumpa igen</button><button class="btn p" data-do="choose" disabled id="cho">Välj stället</button></div>`);
    await new Promise((r) => setTimeout(r, calm ? 50 : 1100)); if (me !== run || !$("#scene")) return;
    $("#scene").className = "scene open"; $("#rev").innerHTML = `<h3>${esc(P[drawn].n)}</h3><p class="sm" style="font-size:14px;margin-top:6px">${[CAT[P[drawn].t], ...P[drawn].tags].map(esc).join(" · ")}</p>`; $("#cho").disabled = false;
  };
  const pick = () => {
    const p = P[st.place], c = st.con, auto = resolve(p.t, [...p.tags, ...(p.raw || [])]), o = { ...own(p), main: auto.main, side: auto.side, plain: false, emoji: today(p.t, p.tags) };
    const ks = Object.keys(MOTIF).filter((k) => !PAUSED.includes(k)).filter((k) => (c === "idag" ? MOTIF_EMOJI : c === "a" ? ART_A : c === "b" ? ART_B : ART_C)[k]);
    openSheet(`<div class="row"><h2 id="sht" tabindex="-1">Välj symbol</h2><button class="x" data-do="close" aria-label="Stäng">${ico("x")}</button></div><button class="auto" data-pick="" aria-pressed="${!st.over[p.id]}">${sym(c, o, 48)}<span><b>Automatisk</b><br><span class="sm">Utifrån typ, kök och inriktning</span></span></button><div class="grid"><button class="pick" data-pick="bestick" aria-label="Tallrik och bestick" title="Tallrik och bestick" aria-pressed="${st.over[p.id] === "bestick"}">${sym(c, { ...o, main: null, side: null, plain: true, emoji: "🍽️" }, 48)}</button>${ks.map((k) => `<button class="pick" data-pick="${k}" aria-label="${MOTIF[k]}" title="${MOTIF[k]}" aria-pressed="${st.over[p.id] === k}">${c === "c" ? renderC({ type: p.t, food: k, decor: o.decor }, 50).replace(/^/, "") : sym(c, { ...o, main: k, side: null, emoji: MOTIF_EMOJI[k] }, 48)}</button>`).join("")}</div>${c === "c" ? '<p class="sm" style="margin-top:14px">Gruppen väljer maten. Tallriken är alltid ställets egen.</p>' : ""}`);
  };

  // ---- Rita och lyssna ----
  function render(top) {
    $("#concepts").innerHTML = Object.entries(CON).map(([k, c]) => `<button role="radio" aria-checked="${st.con === k}" data-con="${k}" aria-label="${c.h}">${c.l && innerWidth > 420 ? c.l : c.l ? c.l : c.s}</button>`).join("");
    $("#tabs").innerHTML = TABS.map(([k, l]) => `<a href="#${k}" ${st.tab === k ? 'aria-current="page"' : ""}>${l}</a>`).join("");
    const cur = $("#tabs [aria-current]"); $("#tabs").scrollLeft = cur.offsetLeft - innerWidth / 2 + cur.offsetWidth / 2;
    const sc = $("#screen")?.scrollTop || 0;
    $("#main").innerHTML = { appen: appTab, jamfor: cmpTab, bibliotek: libTab, regler: ruleTab, stader: cityTab, bedomning: verdTab }[st.tab]();
    if (st.tab === "jamfor") drawQuiz();
    if (top) { scrollTo(0, 0); } else if ($("#screen")) $("#screen").scrollTop = sc;
    keep();
  }
  const go = () => { const h = location.hash.slice(1); st.tab = TABS.some(([k]) => k === h) ? h : "appen"; render(true); };
  addEventListener("hashchange", go);
  const refocus = (sel) => $(sel)?.focus({ preventScroll: true });
  document.addEventListener("click", (e) => {
    if (e.target.id === "sheet") return closeSheet();
    const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
    if (d.con) { st.con = d.con; render(); refocus(`[data-con=${d.con}]`); }
    else if (d.view) { st.view = d.view; render(true); refocus(`[data-view=${d.view}]`); }
    else if (d.open) { st.prev = st.view === "detalj" ? st.prev : st.view; st.place = d.open; st.view = "detalj"; render(true); }
    else if (d.list) { st.list = d.list; st.q = ""; render(); refocus(`[data-list=${d.list}]`); }
    else if (d.cmp) { st.cmp = d.cmp; render(); refocus(`[data-cmp=${d.cmp}]`); }
    else if (d.size) { st.size = +d.size; render(); refocus(`[data-size="${d.size}"]`); }
    else if (d.lib) { st.libsize = +d.lib; render(); refocus(`[data-lib="${d.lib}"]`); }
    else if (d.t) { st[d.t] = !st[d.t]; render(); refocus(`[data-t=${d.t}]`); }
    else if (d.case) { [, st.type, st.tags] = CASES[+d.case]; st.tags = [...st.tags]; render(); refocus(`[data-case="${d.case}"]`); }
    else if (d.neutral) { st.neutral = d.neutral; render(); refocus(`[data-neutral=${d.neutral}]`); }
    else if (d.type) { st.type = d.type; render(); refocus(`[data-type="${d.type}"]`); }
    else if (d.tag) { st.tags = st.tags.includes(d.tag) ? st.tags.filter((t) => t !== d.tag) : [...st.tags, d.tag]; render(); refocus(`[data-tag="${d.tag}"]`); }
    else if (d.ans) { const c = qCon(), s = (st.score[c] ||= [0, 0]); s[1]++; if (d.ans === st.quiz.k) s[0]++; st.quiz.got = d.ans; drawQuiz(); keep(); refocus("[data-do=nextq]"); }
    else if ("pick" in d) { if (d.pick) st.over[st.place] = d.pick; else delete st.over[st.place]; closeSheet(); render(); refocus("[data-do=pick]"); }
    else if (d.do === "nextq") { newQ(); drawQuiz(); refocus("[data-ans]"); }
    else if (d.do === "draw") draw();
    else if (d.do === "choose") { st.next = drawn; closeSheet(); st.tab = "appen"; st.view = "hem"; render(true); }
    else if (d.do === "next") { st.next = st.place; st.view = "hem"; render(true); }
    else if (d.do === "pick") pick();
    else if (d.do === "close") closeSheet();
    else if (d.do === "back") { st.view = st.prev; render(true); }
  });
  document.addEventListener("input", (e) => { if (e.target.id === "q") { st.q = e.target.value; $("#places").innerHTML = places(); } });
  document.addEventListener("keydown", (e) => {
    const s = $("#sheet"); if (s.hidden) return;
    if (e.key === "Escape") closeSheet();
    if (e.key === "Tab") { const f = [...s.querySelectorAll("button:not(:disabled)")]; if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); } else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); } }
  });
  go();
}
