import { CHANGELOG as CHANGELOG_THROUGH_1_31, type ChangelogEntry } from "./version-through-1-31";

export { APP_NAME, formatRating } from "./version-through-1-31";
export type { ChangelogEntry };

const VERSION_1_51_0_CHANGELOG: ChangelogEntry = {
  version: "1.51.0",
  date: "2026-12-30",
  summary: "Slumpa fram nästa ställe och lägg till besök i fler grupper direkt från kvittot.",
  sections: [
    {
      kind: "Nytt",
      items: [
        "På Hem kan du slumpa fram ett ställe under kupan. Välj typ av upplevelse och om ni vill prova något nytt eller gå tillbaka till en favorit.",
        "Bara du ser resultatet tills du delar det med gruppen. Har ni redan valt nästa ställe kan du föreslå ett till.",
        "När du sparat ett besök kan du lägga till det i fler grupper direkt från kvittot. Du väljer om din kommentar och dina bilder ska följa med.",
      ],
    },
    {
      kind: "Förbättrat",
      items: [
        "Nästa stopp heter nu Nästa ställe och På tur heter Förslag. Du kan välja ställe själv eller låta slumpen avgöra.",
        "När du stänger en dialog kommer du tillbaka till det du höll på med. Besökslistan ligger kvar där du lämnade den.",
        "På bred skärm öppnas filter och dagsvar vid knappen. När du ändrar dag ser du vad som händer med gruppens svar.",
        "Du kan radera ditt konto även om du har kvar innehåll i en arkiverad grupp eller är ensam i en grupp med ställen.",
      ],
    },
  ],
};

const VERSION_1_50_0_CHANGELOG: ChangelogEntry = {
  version: "1.50.0",
  date: "2026-12-26",
  summary: "Besök och ställen blir gemensamma minnen, och det är enklare att registrera besök.",
  sections: [
    {
      kind: "Nytt",
      items: [
        "Besökssidan är ny: bilderna och de som var med syns först, och ett tryck på en person visar personens bild och omdöme.",
        "På besökssidan ser du allas betyg per del, reagerar direkt vid namnet och lägger till besöket i fler grupper vid ditt eget omdöme.",
        "Ställets sida börjar med bilderna från era besök, och karta, webbplats och dagens öppettider ligger på en rad. Har du ett omdöme kvar att lämna står det först.",
        "När du öppnar en bild ser du också vad personen skrev om besöket.",
        "Ställen som har stängt för gott märks på sidan, i listan, på kartan och i Nästa stopp. Era minnen finns kvar, och det går att ångra med Öppet igen.",
      ],
    },
    {
      kind: "Förbättrat",
      items: [
        "Registrera besök har två steg: först vad som hände, sedan hur det var, med betyg, kommentar och bilder.",
        "Att lägga till eller ändra ditt omdöme och att redigera ett besök ser ut och fungerar som när du registrerar besöket.",
        "Bekräftelsen efter ett sparat besök är kort och visar vad som sparades och vilka som kan lägga till sina egna betyg.",
        "Det du har börjat skriva i ett besök eller omdöme försvinner inte av misstag. Appen frågar innan det släpps.",
        "Webbplats och öppettider hålls rätt tillsammans: Matrundan frågar kort om en ny uppgift stämmer, och ett ja räcker.",
        "När du lägger in en webbplats kollar Matrundan att länken fungerar och säger till om den verkar felstavad.",
        "När du delar ett besök följer ställets typ av upplevelse med till grupper som saknar den.",
      ],
    },
  ],
};

const VERSION_1_49_0_CHANGELOG: ChangelogEntry = {
  version: "1.49.0",
  date: "2026-12-22",
  summary: "Tydligare platsdetaljer och smidigare redigering på mobilen.",
  sections: [
    {
      kind: "Förbättrat",
      items: [
        "Att lägga till eller ändra webbplats och öppettider visar nu bara den uppgift du valt, i en lugnare dialog som stannar ovanför mobilens tangentbord.",
        "Felaktiga öppettider visas vid rätt dag, och ett tryck utanför dialogen slänger inte det du skrivit.",
        "Platsdetaljen är lugnare: kök, typ av upplevelse och gruppens anteckning står direkt vid stället, och Ändra ligger överst.",
        "Gruppens betyg har ett eget kort med helheten och betyget per del, och besöken ser ut som på Hem.",
        "Ändra och Rapportera felaktig information är enklare och ryms bättre på mobilen.",
      ],
    },
  ],
};

const VERSION_1_48_0_CHANGELOG: ChangelogEntry = {
  version: "1.48.0",
  date: "2026-12-21",
  summary: "Bättre platsuppgifter, enklare platsunderhåll och färre dubbletter.",
  sections: [
    {
      kind: "Nytt",
      items: [
        "Webbplats och öppettider kan delas med andra grupper som har samma matställe. Du ser var uppgifterna kommer ifrån.",
        "Föreslå att två matställen är samma ställe. Gruppens administratörer kan granska skillnader och slå ihop ställena med besök och omdömen kvar.",
      ],
    },
    {
      kind: "Förbättrat",
      items: [
        "Platsuppgifter kan kontrolleras regelbundet mot kartkällan, med skydd för tidigare uppgifter.",
        "Rapporter om fel går till Matrundans platsunderhåll, som har fått en enklare arbetslista per ställe.",
        "Senaste besöken på Hem visar betyg och vilka som var med även för de två äldre besöken.",
      ],
    },
  ],
};

const VERSION_1_47_0_CHANGELOG: ChangelogEntry = {
  version: "1.47.0",
  date: "2026-12-18",
  summary: "Enklare besöksregistrering, fler bilder och en bättre överblick över gruppens matresa.",
  sections: [
    {
      kind: "Nytt",
      items: [
        "Spara besöket direkt, med eller utan kommentar och bild. Du kan sätta betyg senare utan att förlora din kommentar.",
        "Spara upp till tre bilder per person och besök, med individuellt bildbyte, borttagning och uttrycklig delning.",
        "Ni kan spara gruppens första sökområde direkt när ni söker och ändra sökradien från sökraden.",
      ],
    },
    {
      kind: "Förbättrat",
      items: [
        "Nya besök sparas som standard bara i aktuell grupp. Du väljer själv om besöket, din kommentar eller din bild också ska delas med andra grupper.",
        "Nya besöksbilder får högre maximal upplösning med effektivare adaptiv komprimering.",
        "Hem visar gruppens senaste besök med bilder och kommentarer och ger mer plats åt upplevelserna när nästa stopp är öppet.",
        "Sökkartan visar kategoriikoner, zoomar in på kluster och behåller listans ställen med kartposition även efter Visa fler.",
        "Sökkartan kan visa fler matställen i hela sökområdet utan att du behöver bläddra i listan. Vid stora sökningar kan du zooma in för att se fler ställen.",
      ],
    },
  ],
};

const VERSION_1_46_0_CHANGELOG: ChangelogEntry = {
  version: "1.46.0",
  date: "2026-12-13",
  summary: "Fler relevanta matställen och ett enklare sökflöde för gruppens nästa matupplevelse.",
  sections: [
    {
      kind: "Nytt",
      items: [
        "Sökningen kombinerar Geoapify och OpenStreetMap i samma lista och karta så att gruppen kan upptäcka fler relevanta matställen.",
      ],
    },
    {
      kind: "Förbättrat",
      items: [
        "Sökning efter kök, inriktningar och typer av matställen ger fler relevanta förslag och träffar i valda sökområden.",
        "Valda sökfilter börjar söka direkt och visar tydligare status när svaret dröjer. Redan hämtade träffar finns kvar vid delfel och du kan försöka hämta fler igen.",
        "Det är enklare att välja ett matställe med ett tryck eller lägga till det manuellt från snabbförslagen. Tillbaka bevarar sökningen och om kartan inte kan visas går det att fortsätta i listan.",
        "Sökträffar har enhetliga svenska köksetiketter, tydligare platsinformation och gemensamma källhänvisningar.",
      ],
    },
  ],
};

const VERSION_1_45_2_CHANGELOG: ChangelogEntry = {
  version: "1.45.2",
  date: "2026-10-18",
  summary: "Stabilare sökning och tydligare navigation när du lägger till matställen på mobilen.",
  sections: [
    {
      kind: "Förbättrat",
      items: [
        "När du öppnar ett matställe från sökningen kan du gå tillbaka till samma resultat utan att förlora dina sökval. Tillbakapilen går tillbaka och krysset stänger hela flödet.",
      ],
    },
    {
      kind: "Rättat",
      items: [
        "Sökdialogen och platsinformationen behåller samma placering på mobilen, även när sökresultat och platsuppgifter laddas.",
      ],
    },
  ],
};

const VERSION_1_45_1_CHANGELOG: ChangelogEntry = {
  version: "1.45.1",
  date: "2026-10-17",
  summary: "Tidigare gäster kan kopplas till medlemmar i samma grupp.",
  sections: [
    {
      kind: "Rättat",
      items: [
        "En tidigare gäst kan kopplas till en person som senare gått med i samma grupp, även för äldre besök.",
        "Gästkoppling hoppar över onödigt gruppval när bara en grupp är aktuell. Personen bekräftar själv.",
      ],
    },
  ],
};

const VERSION_1_45_0_CHANGELOG: ChangelogEntry = {
  version: "1.45.0",
  date: "2026-10-15",
  summary: "Min matresa och sökningen gör det lättare att upptäcka och minnas ställen tillsammans.",
  sections: [
    {
      kind: "Nytt",
      items: [
        "Min matresa samlar din topplista, statistik och besök över grupperna utan att ersätta gruppens privata sammanhang.",
        "Personlig statistik kan visa diskreta jämförelser med personer du delar en aktiv grupp med, utan att visa deras privata grupphistorik.",
        "Matställen som redan finns i Matrundan kan hittas och återanvändas vid sökning; osäkra platsmatchningar behöver bekräftas.",
        "Profilen kan få en lokalt genererad personlig avatar, och grupper kan välja en egen symbol för ett matställe.",
      ],
    },
    {
      kind: "Förbättrat",
      items: [
        "Sökningen ger tydligare namnförslag och hittar fler relevanta matställen även nära eller utanför valda sökradier. Kartan kan visa fler träffar utan att göra resultatlistan onödigt lång.",
        "Delning av besök mellan grupper har tydligare val för egen kommentar, bild och Typ av upplevelse; återförsök bevarar redan gjorda val.",
        "Min matresa introduceras när flera grupper gör den relevant, och profil- och gruppväljaren visar diskret när omdömen väntar.",
        "Inloggning och gruppbyte upplevs snabbare. Gruppsymboler, matställessymboler och användarspråk är mer konsekventa.",
        "Sökområden skiljer tydligare på sökning runt en punkt och inom ett område.",
        "Dina grupper går att bläddra hela vägen ned även på mobil och dialogen har samma rundade hörn som övriga appen.",
        "Min matresa visar bara statistik, besök, favoriter och topplista från aktiva grupper. Arkiverade gruppers bidrag visas igen när gruppen återaktiveras.",
        "Sökområden kan ändras med en tydlig väg tillbaka till resultaten utan att förlora vald inriktning eller list-/kartläge. Resultatlistan visar tydligare vilka träffar som är kända och när fler kan hämtas.",
      ],
    },
    {
      kind: "Rättat",
      items: [
        "Verifierade externa matställen kan läggas till även när kartleverantören har förnyat ett plats-ID.",
        "Knappen Lägg till i gruppen förblir synlig även när bekräftelsedialogen behöver scrollas.",
        "Registrering och redigering av delade besök hanterar gruppval, deltagande och Nästa stopp mer konsekvent.",
        "Staging identifierar saknad serverkonfiguration i hälsokontrollen i stället för att felaktigt se frisk ut.",
      ],
    },
  ],
};

const VERSION_1_44_0_CHANGELOG: ChangelogEntry = {
  version: "1.44.0",
  date: "2026-09-28",
  summary: "Kärnflödet är lättare att förstå och Hem tydligare fokuserat på gruppens nuläge.",
  sections: [
    {
      kind: "Nytt",
      items: [
        "Alla användare får lanseringsversionen av en kort rundtur genom Matrundan, Matställen, Hem och Gruppen en gång och kan alltid öppna hjälpen igen via Så funkar Matrundan.",
        "Typ av upplevelse förklaras första gången den blir relevant och sätter sammanhanget för omdömen genom Snabbt & enkelt, Avslappnat och Något extra.",
      ],
    },
    {
      kind: "Förbättrat",
      items: [
        "Hem fokuserar tydligare på gruppens nuläge medan Matställen samlar bläddring och lägg-till-flödet.",
        "När gruppen saknar ställen leder Hem vidare till Matställen och öppnar rätt lägg-till-flöde där.",
        "Gruppspråket och hjälpen kring matupplevelser är mer konsekventa och använder Typ av upplevelse som gemensamt begrepp.",
      ],
    },
  ],
};

const VERSION_1_43_1_CHANGELOG: ChangelogEntry = {
  version: "1.43.1",
  date: "2026-09-27",
  summary: "Gruppinbjudningar och Hem gör det enklare att agera på det som är relevant.",
  sections: [
    {
      kind: "Nytt",
      items: [
        "Gruppmedlemmar kan bjuda in personer direkt från gruppvyn och välja personer de redan delar andra Matrundan-grupper med.",
        "Mottagare kan acceptera eller avböja interna gruppinbjudningar direkt i gruppväljaren.",
      ],
    },
    {
      kind: "Förbättrat",
      items: [
        "Hem samlar personliga saker som behöver din uppmärksamhet högst upp och prioriterar gruppinbjudningar före väntande omdömen och frivilliga app-tips.",
        "När flera besök väntar på ditt omdöme kan du välja vilket du vill börja med.",
        "Inbjudningsflödet är lättare att hitta; längre kandidatlistor går att söka och expandera, gruppens beskrivning visas i gruppvyn och vägen till att lämna eller hantera gruppen är tydligare.",
        "Databasens behörighetsbaslinje är stramare och kontoborttagning rensar även privata push-endpoints, notispreferenser och köad notistext.",
        "Kartmotorn MapLibre har säkerhetsuppgraderats utan avsedd förändring av kartflödet.",
      ],
    },
    {
      kind: "Rättat",
      items: [
        "Äldre omdömen med endast helhetsbetyg kan nu rättas direkt utan att omvandlas till dagens betygsmodell.",
        "Platsmetadata i produktion har återställts till den aktuella modellen, och produktionskontrollerna följer nu dagens läsmodell.",
      ],
    },
  ],
};

const VERSION_1_42_0_CHANGELOG: ChangelogEntry = {
  version: "1.42.0",
  date: "2026-09-24",
  summary: "Besöksdelning och Nästa stopp är tydligare i gruppens gemensamma matresa.",
  sections: [
    {
      kind: "Nytt",
      items: [
        "Den egna besöksbilden kan nu följa med uttryckligen till valda grupper när samma verkliga besök delas, utan att bilden kopieras eller byter ägare.",
        "Nästa stopp fungerar nu som en mjuk kö: ett ställe ligger först och fler idéer väntar På tur i stället för att bli en omröstning.",
      ],
    },
    {
      kind: "Förbättrat",
      items: [
        "Ställen som står på tur visas i en kompakt mobilkarusell och kan uttryckligen flyttas fram till Nästa stopp utan att resten av kön tappas bort.",
        "Gruppens planerade dag kan ändras med en tydlig bekräftelse; tidigare dagsvar ersätts först när bytet bekräftas så att gruppen kan svara på nytt.",
        "Kön går vidare först när det aktuella Nästa stoppet registreras som genomfört från planeringsflödet. Vanliga spontana besök påverkar inte planeringen.",
        "Delade besöksbilder behåller individuellt ägarskap och exponeras inte automatiskt mellan grupper.",
      ],
    },
  ],
};

const VERSION_1_41_0_CHANGELOG: ChangelogEntry = {
  version: "1.41.0",
  date: "2026-09-22",
  summary: "Besök samlar fler gemensamma minnen och omdömen är tydligare över tid.",
  sections: [
    {
      kind: "Nytt",
      items: [
        "Flera faktiska deltagare kan bidra med varsin privat bild till samma gemensamma besök.",
        "Ägare till äldre kompletta tredelade omdömen kan frivilligt lägga till Atmosfär när den senare blir relevant, efter en tydlig bekräftelse.",
      ],
    },
    {
      kind: "Förbättrat",
      items: [
        "Gemensam besöksdata, personliga omdömen och personliga bilder har tydligare separata redigeringsvägar, och Atmosfärens beteende för Hämtmat och Snabbt & enkelt förklaras där konsekvensen är relevant.",
        "Historiska omdömen behåller den betygsmodell de skapades med; äldre omdömen med bara helhetsbetyg bevaras utan fabricerade detaljbetyg.",
        "Gruppens samlade betyg och deltagarnas omdömen har fått en tydligare mobilhierarki, och reaktioner väljs i en liten förankrad meny nära kommentaren.",
        "Passar för använder nu Snabbt & enkelt konsekvent, medan dryckesbesök visas som Ett glas med tydligare förklaring om att besöket sparas utan betyg.",
      ],
    },
    {
      kind: "Rättat",
      items: [
        "Texten för äldre omdömen med endast helhetsbetyg visas inte längre dubbelt i redigeringsdialogen.",
      ],
    },
  ],
};

const VERSION_1_40_0_CHANGELOG: ChangelogEntry = {
  version: "1.40.0",
  date: "2026-09-19",
  summary: "Besök går att rätta och topplistor speglar verkliga besök tydligare.",
  sections: [
    {
      kind: "Nytt",
      items: [
        "Den som registrerade ett besök kan nu korrigera datum, tillfälle, Hämtmat och faktiska deltagare i efterhand utan att skapa ett nytt besök.",
        "Topplistan kan filtreras på verkliga besökstillfällen som Lunch, Middag och Fika och kombineras med Passar för och Hämtmat. Det visade betyget bygger bara på relevanta besök och visar hur många besök och omdömen som ligger bakom.",
      ],
    },
    {
      kind: "Förbättrat",
      items: [
        "När ett besök rättas behålls befintliga omdömen, gäster och delningar på samma gemensamma besök.",
        "Platsmetadata använder tydligare begrepp: Typ av ställe, Kök och inriktning samt Passar för. Interna begrepp om grundtyp och gruppoverride hålls under huven.",
      ],
    },
  ],
};

const VERSION_1_39_1_CHANGELOG: ChangelogEntry = {
  version: "1.39.1",
  date: "2026-09-19",
  summary: "Gruppbyte och Matställen är tydligare i vardagen.",
  sections: [
    {
      kind: "Förbättrat",
      items: [
        "Det är enklare att skilja på och växla mellan flera grupper med korta gruppbeskrivningar, senaste grupper och en samlad vy för alla grupper.",
        "Matställen visar nu topplistans ledare direkt och skiljer tydligare på gruppens lista och nya ställen.",
        "En sökning utan träff kan fortsätta till tilläggsflödet utan att söktexten behöver skrivas om.",
        "Sökträffar blandar inte längre ihop en vald utgångspunkt med matställets faktiska plats.",
      ],
    },
  ],
};

const VERSION_1_39_0_CHANGELOG: ChangelogEntry = {
  version: "1.39.0",
  date: "2026-09-12",
  summary: "Helhetsbetyget speglar nu de delar av matupplevelsen som faktiskt bedöms.",
  sections: [
    {
      kind: "Nytt",
      items: [
        "Nya omdömen bygger på Smak, Service och Prisvärdhet samt Atmosfär när vistelsen på plats är en relevant del av upplevelsen. Helhetsbetyget räknas automatiskt som ett transparent medelvärde.",
      ],
    },
    {
      kind: "Förbättrat",
      items: [
        "Hämtmat och ställen som endast passar för Snabbt och enkelt bedöms utan Atmosfär, medan decimalbetyg visas med motsvarande delvis fyllda stjärnor.",
        "Äldre omdömen behåller sin tidigare betygsmodell och verkliga besök kan fortfarande sparas även om Passar för behöver kompletteras innan ett nytt omdöme lämnas.",
      ],
    },
  ],
};

const VERSION_1_38_12_CHANGELOG: ChangelogEntry = {
  version: "1.38.12",
  date: "2026-09-11",
  summary: "Besök kan beskrivas tydligare med Något att dricka och Hämtmat.",
  sections: [
    {
      kind: "Nytt",
      items: [
        "Tillfället Något att dricka kan väljas för besök där gruppen främst gick ut för dryck, och Hämtmat kan markeras separat när maten inte åts på plats.",
      ],
    },
    {
      kind: "Förbättrat",
      items: [
        "På plats förblir normalfallet utan extra etikett, medan Hämtmat visas tillsammans med tillfället i besökshistoriken. Äldre besök med tillfället Kväll förblir läsbara men Kväll kan inte längre väljas för nya besök.",
      ],
    },
  ],
};

const VERSION_1_38_11_CHANGELOG: ChangelogEntry = {
  version: "1.38.11",
  date: "2026-09-10",
  summary: "Delade besök kan få rätt deltagare utan att öppna gruppgränserna.",
  sections: [
    {
      kind: "Nytt",
      items: [
        "En namngiven gäst på ett delat besök kan kopplas till en medlem i en grupp där besöket redan finns. Den utpekade medlemmen bekräftar själv innan deltagandet räknas.",
        "När ett besök registreras och delas samtidigt kan gästkopplingen fortsätta direkt efter sparandet utan att besöket behöver letas upp igen.",
      ],
    },
    {
      kind: "Förbättrat",
      items: [
        "Gästnamn stannar i originalgruppen. Mottagaren ser bara sin egen bekräftelsefråga, och bekräftat deltagande kopplas till samma besök utan dubbelräkning.",
      ],
    },
  ],
};

const VERSION_1_38_10_CHANGELOG: ChangelogEntry = {
  version: "1.38.10",
  date: "2026-09-08",
  summary: "Dubblettskydd hjälper gruppen återanvända samma verkliga besök.",
  sections: [
    {
      kind: "Nytt",
      items: [
        "Vid registrering och delning varnar Matrundan när samma matställe, datum och tillfälle ser ut att vara samma verkliga besök. Du kan återanvända det befintliga besöket eller uttryckligen ange att det var ett annat besök.",
      ],
    },
    {
      kind: "Förbättrat",
      items: [
        "Dubblettkontrollen återanvänder kanoniska besök utan att exponera ursprungsgrupp, andra medlemskap eller privata kommentarer.",
      ],
    },
  ],
};

const VERSION_1_38_9_CHANGELOG: ChangelogEntry = {
  version: "1.38.9",
  date: "2026-09-08",
  summary: "Kommentarer som läggs till i efterhand blir reagerbara i rätt grupp.",
  sections: [
    {
      kind: "Rättat",
      items: [
        "En första kommentar som läggs till när ett befintligt deltagaromdöme redigeras blir synlig och reagerbar i den aktuella gruppen utan att synliggöras i andra grupper eller återöppna en redan explicit dold kommentar.",
      ],
    },
  ],
};

const VERSION_1_38_8_CHANGELOG: ChangelogEntry = {
  version: "1.38.8",
  date: "2026-09-08",
  summary: "Repo- och testunderhåll är tydligare utan att ändra appens användarflöden.",
  sections: [
    {
      kind: "Förbättrat",
      items: [
        "Aktiva interna komponentnamn, testhygien och plattformsdokumentation har städats efter migrationen utan att ändra produktflöden, gruppdata eller användarsynlig UX.",
      ],
    },
  ],
};

const VERSION_1_38_7_CHANGELOG: ChangelogEntry = {
  version: "1.38.7",
  date: "2026-09-06",
  summary: "Kartans interna livscykel är tydligare utan att ändra hur kartan används.",
  sections: [
    {
      kind: "Förbättrat",
      items: [
        "Kartkomponenten städar sina interna klustermarkörer mot samma livscykelinstans och dokumenterar när kameran medvetet följer koordinatinnehåll i stället för objektreferenser. Kartflöde och interaktioner är oförändrade.",
      ],
    },
  ],
};

const VERSION_1_38_6_CHANGELOG: ChangelogEntry = {
  version: "1.38.6",
  date: "2026-09-06",
  summary: "Tekniskt underhåll minskar byggvarningar utan att ändra appens flöden.",
  sections: [
    {
      kind: "Förbättrat",
      items: [
        "Serverfunktioner använder TanStack Starts aktuella validator-API och byggkonfigurationen använder Vites inbyggda TypeScript-sökvägsstöd. Det minskar tekniskt byggbrus utan att ändra användarflöden eller dataregler.",
      ],
    },
  ],
};

const VERSION_1_38_5_CHANGELOG: ChangelogEntry = {
  version: "1.38.5",
  date: "2026-09-06",
  summary: "Lösenordsåterställningen har fått en stabilare teknisk grund.",
  sections: [
    {
      kind: "Förbättrat",
      items: [
        "Lösenordsåterställningen använder nu samma interna konto- och authgräns som övriga kontoflöden utan att ändra lösenordspolicy eller hur sidan används.",
      ],
    },
  ],
};

const VERSION_1_38_4_CHANGELOG: ChangelogEntry = {
  version: "1.38.4",
  date: "2026-09-04",
  summary: "Driftidentiteten pekar konsekvent på den nya produktionsmiljön.",
  sections: [
    {
      kind: "Rättat",
      items: [
        "OpenStreetMap-anrop identifierar nu Matrundan med den aktiva Cloudflare-produktionsadressen i stället för den tidigare Lovable-adressen.",
      ],
    },
  ],
};

const VERSION_1_38_3_CHANGELOG: ChangelogEntry = {
  version: "1.38.3",
  date: "2026-09-03",
  summary: "Driften övervakas automatiskt så större avbrott kan upptäckas tidigare.",
  sections: [
    {
      kind: "Förbättrat",
      items: [
        "Produktionsmiljön får en liten automatisk hälsokontroll som verifierar appens drift och databasanslutning utan att läsa privat grupp- eller användardata.",
      ],
    },
  ],
};

const VERSION_1_38_2_CHANGELOG: ChangelogEntry = {
  version: "1.38.2",
  date: "2026-08-22",
  summary: "Inloggning och drift har flyttats till en portablare teknisk grund.",
  sections: [
    {
      kind: "Förbättrat",
      items: [
        "Google-inloggningen går direkt via Supabase Auth och appens byggkedja använder TanStack Start, Vite och Nitro utan Lovable-specifik auth- eller build-wrapper. Det ändrar inte gruppdata eller hur appen används.",
      ],
    },
  ],
};

const VERSION_1_38_1_CHANGELOG: ChangelogEntry = {
  version: "1.38.1",
  date: "2026-08-20",
  summary: "Omdömeskorten är lugnare och reaktionerna mer mänskliga.",
  sections: [
    {
      kind: "Förbättrat",
      items: [
        "Smak, prisvärdhet och service visas direkt i deltagarens omdöme i stället för bakom en generell Detaljer-kontroll; bara längre kommentarer behöver expanderas.",
        "Reaktionsvalet samlas under en enda Reagera-handling och befintliga reaktioner visar första reagerande personens namn direkt, med hela listan kvar på tryck.",
        "Det egna omdömet har tydliga, lågmälda handlingar för Redigera och kommentarens synlighet i stället för en ensam pennikon och en stor inställningsrad.",
      ],
    },
  ],
};

const VERSION_1_38_0_CHANGELOG: ChangelogEntry = {
  version: "1.38.0",
  date: "2026-08-19",
  summary: "Deltagarnas omdömen får privata, lågmälda reaktioner i gruppen.",
  sections: [
    {
      kind: "Nytt",
      items: [
        "Gruppmedlemmar kan reagera med ❤️, 🤤, 🙌 eller 😂 på en deltagares synliga omdömeskommentar utan att skapa en separat diskussion eller social feed.",
        "När en annan deltagare senare lämnar sitt första omdöme på ett befintligt besök kan gruppen få en pushnotis som öppnar rätt grupp, besök och omdöme direkt.",
      ],
    },
    {
      kind: "Förbättrat",
      items: [
        "Reaktionerna är privata per grupp även när samma kanoniska besök och omdöme visas i flera grupper, och påverkar aldrig betyg, progression eller ranking.",
        "Besöksdetaljen visar bara befintliga reaktioner med positiva antal och en kompakt Reagera-kontroll; vilka som reagerat visas först när ett reaktionschip öppnas.",
      ],
    },
  ],
};

const VERSION_1_37_0_CHANGELOG: ChangelogEntry = {
  version: "1.37.0",
  date: "2026-08-16",
  summary: "Nästa stopp bevarar gruppens alternativ utan att göra valet till en omröstning.",
  sections: [
    {
      kind: "Nytt",
      items: [
        "Det första ställesförslaget blir gruppens nästa stopp direkt, medan senare idéer sparas under Andra förslag utan att skriva över det aktuella stoppet.",
        "Medlemmar kan markera Jag vill hit på både nästa stopp och andra förslag, samtidigt som det framgår vem som föreslog varje ställe.",
        "Nästa stopp kan bära en enkel gemensam dag utan klockslag. På dagen kan medlemmarna svara Jag kan eller Jag kan inte utan att Matrundan blir en full eventplanerare.",
        "En passerad planerad dag följs upp med Blev det av? så ett verkligt besök registreras uttryckligen i stället för att historik gissas fram.",
      ],
    },
    {
      kind: "Förbättrat",
      items: [
        "Ett nytt ställesförslag skriver inte längre över gruppens nästa stopp. Gruppen kan välja ett bevarat alternativ uttryckligen medan platsintresse och dagsvar hålls separata.",
        "Hem fokuserar på ett enda nästa stopp och håller övriga förslag i en lågmäld accordion tills gruppen vill titta på dem.",
      ],
    },
  ],
};

const VERSION_1_36_0_CHANGELOG: ChangelogEntry = {
  version: "1.36.0",
  date: "2026-08-16",
  summary: "Aktuella besök som väntar på ditt omdöme blir synliga utan att ta över flödet.",
  sections: [
    {
      kind: "Nytt",
      items: [
        "Hem visar en diskret signal för aktuella deltagarbesök där ditt eget omdöme saknas och länkar direkt till samma gemensamma besök.",
        "Besök markerar samma aktuella besök med Ditt omdöme saknas, medan äldre obesvarade besök ligger kvar i historiken utan framträdande påminnelse.",
      ],
    },
    {
      kind: "Förbättrat",
      items: [
        "Påminnelsen följer faktisk deltagarstatus och existensen av ditt kanoniska omdöme, så den försvinner när du lämnar omdöme eller korrigerar att du inte var med.",
      ],
    },
  ],
};

const VERSION_1_35_1_CHANGELOG: ChangelogEntry = {
  version: "1.35.1",
  date: "2026-08-16",
  summary: "Versionshistoriken beskriver registrerardeltagandet konsekvent.",
  sections: [
    {
      kind: "Rättat",
      items: [
        "Versionshistoriken beskriver nu korrekt att den som registrerar ett nytt besök alltid räknas som faktisk deltagare och lämnar sitt eget omdöme.",
      ],
    },
  ],
};

const VERSION_1_35_0_CHANGELOG: ChangelogEntry = {
  version: "1.35.0",
  date: "2026-08-15",
  summary: "Gemensamma besök samlar gängets omdömen i en tydlig deltagarvy.",
  sections: [
    {
      kind: "Förbättrat",
      items: [
        "Besöksdetaljen samlar gruppens sammanfattning och individuella deltagaromdömen i en gemensam hierarki och gör deltagarkorrigeringen mer kompakt i normalfallet.",
        "Ditt omdöme ligger tillsammans med övriga deltagares omdömen, med en enda tydlig kompletteringsknapp när du ännu inte har svarat och kompakt redigering när omdömet finns.",
        "Flera omdömen visas kompakt med valfria detaljer, medan deltagarkorrigering är sekundär i normalfallet och tydligare när du markerat att du inte var med.",
      ],
    },
  ],
};

const VERSION_1_34_0_CHANGELOG: ChangelogEntry = {
  version: "1.34.0",
  date: "2026-08-14",
  summary: "Faktiska deltagare kan komplettera och korrigera samma gemensamma besök.",
  sections: [
    {
      kind: "Nytt",
      items: [
        "En deltagare som saknar eget omdöme kan lägga till helhet, smak, service, prisvärdhet och valfri kommentar på samma kanoniska besök utan att registrera ett nytt besök.",
        "Den som felaktigt lagts till på ett besök kan välja Jag var inte med och senare återställa Jag var med; progression och synliga deltagaromdömen följer den korrigerade deltagarsanningen.",
      ],
    },
    {
      kind: "Förbättrat",
      items: [
        "Den som registrerar ett nytt besök räknas alltid som faktisk deltagare och lämnar sitt eget omdöme i samma flöde. Andra deltagare kan fortfarande korrigera sin närvaro.",
      ],
    },
  ],
};

const VERSION_1_33_0_CHANGELOG: ChangelogEntry = {
  version: "1.33.0",
  date: "2026-08-13",
  summary: "Matrundan har en gemensam varumärkesmarkering och konsekvent identitet i hela appen.",
  sections: [
    {
      kind: "Förbättrat",
      items: [
        "Matrundans egna varumärkesytor använder samma transparenta markering och ordmärke i landning, exempelgrupp och inloggat läge i stället för en generisk tallriksemoji.",
        "Om Matrundan återanvänder samma dialog och varumärkesmarkering oavsett var den öppnas.",
        "Installeringsikoner för PWA och favicon ligger kvar separat och används inte som inline-märke i appens gränssnitt.",
        "Grupp- och matställeemojis behåller sin innehållsbetydelse och påverkas inte av varumärkesändringen.",
      ],
    },
  ],
};

const VERSION_1_32_0_CHANGELOG: ChangelogEntry = {
  version: "1.32.0",
  date: "2026-08-13",
  summary:
    "Gruppinställningarna är ordnade efter tydliga uppgifter och appinformationen ligger separat.",
  sections: [
    {
      kind: "Förbättrat",
      items: [
        "Gruppinställningarna är uppdelade i Gruppen, Sökområden, Medlemmar och inbjudningar, Matställen, Besök och progression samt Gruppstatus.",
        "Gruppnamn och symbol sparas separat från sökområden och sökavstånd, så en ändring inte behöver skriva om den andra delen.",
        "Dolda sökträffar ligger kvar som gruppspecifikt matställeunderhåll, medan den tidigare informationen om en gruppspecifik rapportkö har tagits bort eftersom handläggningen sker globalt i Platsunderhåll.",
        "Sällan använda och destruktiva gruppåtgärder ligger samlade sist under Gruppstatus utan att ändra befintliga roller eller behörigheter.",
        "Om Matrundan med aktuell version och versionshistorik ligger i profil- och inloggningsmenyn i stället för bland gruppens inställningar.",
      ],
    },
  ],
};

export const CHANGELOG: ChangelogEntry[] = [
  VERSION_1_51_0_CHANGELOG,
  VERSION_1_50_0_CHANGELOG,
  VERSION_1_49_0_CHANGELOG,
  VERSION_1_48_0_CHANGELOG,
  VERSION_1_47_0_CHANGELOG,
  VERSION_1_46_0_CHANGELOG,
  VERSION_1_45_2_CHANGELOG,
  VERSION_1_45_1_CHANGELOG,
  VERSION_1_45_0_CHANGELOG,
  VERSION_1_44_0_CHANGELOG,
  VERSION_1_43_1_CHANGELOG,
  VERSION_1_42_0_CHANGELOG,
  VERSION_1_41_0_CHANGELOG,
  VERSION_1_40_0_CHANGELOG,
  VERSION_1_39_1_CHANGELOG,
  VERSION_1_39_0_CHANGELOG,
  VERSION_1_38_12_CHANGELOG,
  VERSION_1_38_11_CHANGELOG,
  VERSION_1_38_10_CHANGELOG,
  VERSION_1_38_9_CHANGELOG,
  VERSION_1_38_8_CHANGELOG,
  VERSION_1_38_7_CHANGELOG,
  VERSION_1_38_6_CHANGELOG,
  VERSION_1_38_5_CHANGELOG,
  VERSION_1_38_4_CHANGELOG,
  VERSION_1_38_3_CHANGELOG,
  VERSION_1_38_2_CHANGELOG,
  VERSION_1_38_1_CHANGELOG,
  VERSION_1_38_0_CHANGELOG,
  VERSION_1_37_0_CHANGELOG,
  VERSION_1_36_0_CHANGELOG,
  VERSION_1_35_1_CHANGELOG,
  VERSION_1_35_0_CHANGELOG,
  VERSION_1_34_0_CHANGELOG,
  VERSION_1_33_0_CHANGELOG,
  VERSION_1_32_0_CHANGELOG,
  ...CHANGELOG_THROUGH_1_31,
];

const currentRelease = CHANGELOG[0];
if (!currentRelease) throw new Error("Matrundans versionshistorik är tom.");

export const APP_VERSION = currentRelease.version;
export const APP_VERSION_DATE = currentRelease.date;
