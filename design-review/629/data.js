// Påhittade ställen. Taggarna följer hur svenska ställen faktiskt är taggade i OpenStreetMap.
// raw = uppgift som leverantören har men som dagens normalisering tappar.
window.PLACES = [
  { id: "p01", n: "Trattoria Linden", t: "restaurang", tags: ["Italienskt", "Pizza", "Pasta"], a: "Lindgatan 12, Göteborg", r: 4.5, c: 4 },
  { id: "p02", n: "Saffran & Sumak", t: "restaurang", tags: ["Persiskt", "Grillat"], a: "Kvarngatan 8, Malmö", r: 4.2, c: 3 },
  { id: "p03", n: "Krona Burgare", t: "snabbmat", tags: ["Burgare"], a: "Södra vägen 41, Göteborg", r: 3.9, c: 5 },
  { id: "p04", n: "Ban Thai Kök", t: "restaurang", tags: ["Thailändskt"], a: "Hantverkargatan 3, Stockholm", r: 4.1, c: 2 },
  { id: "p05", n: "Lyktan", t: "restaurang", tags: [], a: "Brogatan 19, Lund", r: 4.4, c: 3 },
  { id: "p06", n: "Kafé Magnolia", t: "café", tags: ["Fika", "Bakverk"], a: "Parkgatan 5, Göteborg", r: 4.7, c: 6 },
  { id: "p07", n: "Masala Huset", t: "restaurang", tags: ["Indiskt"], a: "Storgatan 27, Uppsala", r: 4.0, c: 2 },
  { id: "p08", n: "Umi Sushi", t: "restaurang", tags: ["Japanskt", "Sushi"], a: "Hamngatan 14, Malmö", r: 4.3, c: 4 },
  { id: "p09", n: "Kvarterspuben Ankaret", t: "pub", tags: ["Burgare", "Pubmat"], a: "Sjögatan 2, Göteborg", r: 3.8, c: 3 },
  { id: "p10", n: "Pizzeria Solsidan", t: "restaurang", tags: ["Pizza"], raw: ["Kebab"], a: "Torggatan 6, Borås", r: 3.7, c: 4 },
  { id: "p11", n: "Hanoi Kök", t: "restaurang", tags: ["Vietnamesiskt"], a: "Vasagatan 33, Stockholm", r: null, c: 0 },
  { id: "p12", n: "Bröd & Salt Bageri", t: "bageri", tags: ["Surdeg", "Bakverk", "Wienerbröd"], a: "Kungsgatan 9, Örebro", r: 4.8, c: 5 },
  { id: "p13", n: "Seoul Garden", t: "restaurang", tags: ["Koreanskt"], a: "Bergsgatan 17, Malmö", r: 4.4, c: 2 },
  { id: "p14", n: "Nattugglan", t: "snabbmat", tags: [], a: "Stationsplan 1, Linköping", r: 3.2, c: 2 },

  { id: "p15", n: "Da Marco", t: "restaurang", tags: ["Italienskt", "Pizza"], a: "Nygatan 4, Göteborg", r: 4.2, c: 3 },
  { id: "p16", n: "Pizzeria Venezia", t: "restaurang", tags: ["Pizza"], a: "Skolgatan 11, Borås", r: 3.8, c: 2 },
  { id: "p17", n: "Forno Rosso", t: "restaurang", tags: ["Italienskt", "Pizza"], a: "Övre gatan 22, Malmö", r: 4.6, c: 5 },
  { id: "p18", n: "Osteria Nonna", t: "restaurang", tags: ["Italienskt"], a: "Kyrkogatan 7, Lund", r: 4.3, c: 3 },
  { id: "p19", n: "Pizzeria Kolibri", t: "restaurang", tags: ["Pizza"], a: "Industrigatan 3, Göteborg", r: 3.5, c: 2 },
  { id: "p20", n: "Vesuvio", t: "restaurang", tags: ["Pizza"], raw: ["Kebab"], a: "Bangatan 15, Uppsala", r: null, c: 0 },
  { id: "p21", n: "Sapore", t: "restaurang", tags: ["Italienskt", "Pasta"], a: "Linnégatan 40, Stockholm", r: 4.5, c: 4 },
  { id: "p22", n: "Pizzahörnan", t: "snabbmat", tags: ["Pizza"], a: "Hörngatan 1, Västerås", r: 3.6, c: 2 },

  { id: "p23", n: "Stora Kajen", t: "restaurang", tags: ["Italienskt", "Pizza", "Pasta", "Fisk och skaldjur"], a: "Kajpromenaden 8, Göteborg", r: 4.0, c: 3 },
  { id: "p24", n: "Grillköket Oasen", t: "snabbmat", tags: ["Pizza", "Burgare", "Falafel"], raw: ["Kebab"], a: "Oasvägen 2, Malmö", r: 3.9, c: 4 },
  { id: "p25", n: "Kumo", t: "restaurang", tags: ["Japanskt", "Ramen"], a: "Norra gatan 18, Stockholm", r: 4.6, c: 3 },
  { id: "p26", n: "Hoshi Matsal", t: "restaurang", tags: ["Japanskt", "Sushi", "Ramen"], a: "Östra gatan 31, Göteborg", r: 4.1, c: 2 },
  { id: "p27", n: "Lotus Wok & Sushi", t: "restaurang", tags: ["Thailändskt", "Sushi"], a: "Centrumvägen 10, Uppsala", r: 3.7, c: 2 },
  { id: "p28", n: "Izakaya Mori", t: "restaurang", tags: ["Japanskt", "Smårätter"], a: "Mäster gränd 4, Malmö", r: 4.7, c: 3 },
  { id: "p29", n: "Café Petit Pont", t: "café", tags: ["Franskt", "Kaffe", "Bakverk"], a: "Brunnsgatan 12, Lund", r: 4.4, c: 2 },
  { id: "p30", n: "Jadeköket", t: "restaurang", tags: ["Kinesiskt", "Thailändskt"], a: "Ågatan 20, Linköping", r: 3.6, c: 2 },

  { id: "p31", n: "Norrsken", t: "restaurang", tags: [], a: "Bryggaregatan 5, Umeå", r: 4.6, c: 4 },
  { id: "p32", n: "Gröna Dörren", t: "restaurang", tags: ["Internationellt"], a: "Smedjegatan 16, Örebro", r: 3.9, c: 2 },
  { id: "p33", n: "Matsal 22", t: "restaurang", tags: [], a: "Fabriksgatan 22, Göteborg", r: null, c: 0 },
  { id: "p34", n: "Hos Berit", t: "café", tags: [], a: "Byvägen 3, Alingsås", r: 4.5, c: 3 },
  { id: "p35", n: "Ekens Krog", t: "restaurang", tags: [], a: "Ekallén 1, Kalmar", r: 4.1, c: 2 },
  { id: "p36", n: "Bryggan", t: "pub", tags: [], a: "Hamnplan 7, Varberg", r: 4.0, c: 3 },
  { id: "p37", n: "Gatans Bästa", t: "matvagn", tags: [], a: "Järntorget, Göteborg", r: 4.3, c: 2 },
  { id: "p38", n: "Viola", t: "restaurang", tags: ["Franskt"], a: "Slottsgatan 9, Malmö", r: 4.4, c: 2 },

  { id: "p39", n: "Skärgårdsköket", t: "restaurang", tags: ["Svenskt/nordiskt", "Fisk och skaldjur"], a: "Strandvägen 30, Marstrand", r: 4.5, c: 3 },
  { id: "p40", n: "Levant", t: "restaurang", tags: ["Mellanöstern"], a: "Möllegatan 13, Malmö", r: 4.6, c: 4 },
  { id: "p41", n: "Lunchköket Hemma", t: "restaurang", tags: ["Husmanskost"], a: "Verkstadsgatan 2, Borås", r: 4.0, c: 2 },
  { id: "p42", n: "Glasskiosken", t: "café", tags: [], raw: ["Glass"], a: "Badvägen 1, Halmstad", r: 4.8, c: 5 },
];
window.LISTS = {
  blandat: { l: "Blandat", ids: ["p01", "p04", "p07", "p05", "p06", "p02", "p03", "p08", "p09", "p13", "p10", "p11", "p12", "p14", "p40", "p39"] },
  lika: { l: "Många lika", ids: ["p15", "p16", "p17", "p18", "p19", "p20", "p21", "p22", "p01", "p10"] },
  flera: { l: "Flera kök", ids: ["p01", "p23", "p24", "p27", "p26", "p25", "p28", "p29", "p30", "p12", "p09"] },
  lite: { l: "Lite information", ids: ["p31", "p33", "p05", "p32", "p35", "p38", "p34", "p36", "p14", "p37", "p42"] },
};
window.CASES = [
  ["Italienskt", "restaurang", ["Italienskt"]], ["Italienskt + pizza", "restaurang", ["Italienskt", "Pizza"]], ["Italienskt + pizza + pasta", "restaurang", ["Italienskt", "Pizza", "Pasta"]], ["… + fisk", "restaurang", ["Italienskt", "Pizza", "Pasta", "Fisk och skaldjur"]],
  ["Pizza + kebab", "restaurang", ["Pizza", "Kebab"]], ["Japanskt + sushi", "restaurang", ["Japanskt", "Sushi"]], ["Japanskt + ramen", "restaurang", ["Japanskt", "Ramen"]], ["Japanskt + smårätter", "restaurang", ["Japanskt", "Smårätter"]],
  ["Thailändskt", "restaurang", ["Thailändskt"]], ["Indiskt", "restaurang", ["Indiskt"]], ["Vietnamesiskt", "restaurang", ["Vietnamesiskt"]], ["Kinesiskt", "restaurang", ["Kinesiskt"]], ["Koreanskt", "restaurang", ["Koreanskt"]], ["Svenskt/nordiskt", "restaurang", ["Svenskt/nordiskt"]], ["Mellanöstern", "restaurang", ["Mellanöstern"]], ["Persiskt", "restaurang", ["Persiskt"]],
  ["Franskt café", "café", ["Franskt"]], ["Bageri, flera", "bageri", ["Surdeg", "Bakverk", "Wienerbröd"]], ["Pub med burgare", "pub", ["Burgare"]], ["Snabbmat", "snabbmat", []], ["Restaurang", "restaurang", []], ["Thai + sushi", "restaurang", ["Thailändskt", "Sushi"]],
];
// Hela Sverige, OSM-index i staging, namngivna ställen. Andel i procent.
window.STATS = [
  { l: "Restauranger", n: "11 507", v: [28.4, 14.5, 4.4, 7.3, 45.4] },
  { l: "Snabbmat", n: "4 043", v: [54.2, 8.9, 12.7, 2.3, 21.9] },
];
