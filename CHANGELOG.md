# Changelog

Alla noterbara ändringar i Matrundan listas här. Formatet är inspirerat av
[Keep a Changelog](https://keepachangelog.com/sv/1.1.0/) och versionerna
följer [semantisk versionshantering](https://semver.org/lang/sv/).

Tidigare historik är bevarad i:

- [v1.16.0–v1.26.1](./docs/archive/changelog-v1.16-through-v1.26.1.md)
- [v1.6.1–v1.15.0](./docs/archive/changelog-v1.6.1-through-v1.15.md)
- [historiken till och med v1.6.0](./docs/archive/changelog-through-v1.6.md)

## [Unreleased]

Inga ändringar ännu.

## [1.51.0] – 2026-12-30

### Nytt

- På Hem kan du slumpa fram ett ställe under kupan. Välj typ av upplevelse och om ni vill prova något nytt eller gå tillbaka till en favorit.
- Bara du ser resultatet tills du delar det med gruppen. Har ni redan valt nästa ställe kan du föreslå ett till.
- När du sparat ett besök kan du lägga till det i fler grupper direkt från kvittot. Du väljer om din kommentar och dina bilder ska följa med.

### Förbättrat

- Nästa stopp heter nu Nästa ställe och På tur heter Förslag. Du kan välja ställe själv eller låta slumpen avgöra.
- När du stänger en dialog kommer du tillbaka till det du höll på med. Besökslistan ligger kvar där du lämnade den.
- På bred skärm öppnas filter och dagsvar vid knappen. När du ändrar dag ser du vad som händer med gruppens svar.
- Du kan radera ditt konto även om du har kvar innehåll i en arkiverad grupp eller är ensam i en grupp med ställen.

## [1.50.0] – 2026-12-26

### Nytt

- Besökssidan är ny: bilderna och de som var med syns först, och ett tryck på en person visar personens bild och omdöme.
- På besökssidan ser du allas betyg per del, reagerar direkt vid namnet och lägger till besöket i fler grupper vid ditt eget omdöme.
- Ställets sida börjar med bilderna från era besök, och karta, webbplats och dagens öppettider ligger på en rad. Har du ett omdöme kvar att lämna står det först.
- När du öppnar en bild ser du också vad personen skrev om besöket.
- Ställen som har stängt för gott märks på sidan, i listan, på kartan och i Nästa stopp. Era minnen finns kvar, och det går att ångra med Öppet igen.

### Förbättrat

- Registrera besök har två steg: först vad som hände, sedan hur det var, med betyg, kommentar och bilder.
- Att lägga till eller ändra ditt omdöme och att redigera ett besök ser ut och fungerar som när du registrerar besöket.
- Bekräftelsen efter ett sparat besök är kort och visar vad som sparades och vilka som kan lägga till sina egna betyg.
- Det du har börjat skriva i ett besök eller omdöme försvinner inte av misstag. Appen frågar innan det släpps.
- Webbplats och öppettider hålls rätt tillsammans: Matrundan frågar kort om en ny uppgift stämmer, och ett ja räcker.
- När du lägger in en webbplats kollar Matrundan att länken fungerar och säger till om den verkar felstavad.
- När du delar ett besök följer ställets typ av upplevelse med till grupper som saknar den.

## [1.49.0] – 2026-12-22

### Förbättrat

- Att lägga till eller ändra webbplats och öppettider visar nu bara den uppgift du valt, i en lugnare dialog som stannar ovanför mobilens tangentbord.
- Felaktiga öppettider visas vid rätt dag, och ett tryck utanför dialogen slänger inte det du skrivit.
- Platsdetaljen är lugnare: kök, typ av upplevelse och gruppens anteckning står direkt vid stället, och Ändra ligger överst.
- Gruppens betyg har ett eget kort med helheten och betyget per del, och besöken ser ut som på Hem.
- Ändra och Rapportera felaktig information är enklare och ryms bättre på mobilen.

## [1.48.0] – 2026-12-21

### Nytt

- Webbplats och öppettider kan delas med andra grupper som har samma matställe. Du ser var uppgifterna kommer ifrån.
- Föreslå att två matställen är samma ställe. Gruppens administratörer kan granska skillnader och slå ihop ställena med besök och omdömen kvar.

### Förbättrat

- Platsuppgifter kan kontrolleras regelbundet mot kartkällan, med skydd för tidigare uppgifter.
- Rapporter om fel går till Matrundans platsunderhåll, som har fått en enklare arbetslista per ställe.
- Senaste besöken på Hem visar betyg och vilka som var med även för de två äldre besöken.

## [1.47.0] – 2026-12-18

### Nytt

- Spara besöket direkt, med eller utan kommentar och bild. Du kan sätta betyg senare utan att förlora din kommentar.
- Spara upp till tre bilder per person och besök, med individuellt bildbyte, borttagning och uttrycklig delning.
- Ni kan spara gruppens första sökområde direkt när ni söker och ändra sökradien från sökraden.

### Förbättrat

- Nya besök sparas som standard bara i aktuell grupp. Du väljer själv om besöket, din kommentar eller din bild också ska delas med andra grupper.
- Nya besöksbilder får högre maximal upplösning med effektivare adaptiv komprimering.
- Hem visar gruppens senaste besök med bilder och kommentarer och ger mer plats åt upplevelserna när nästa stopp är öppet.
- Sökkartan visar kategoriikoner, zoomar in på kluster och behåller listans ställen med kartposition även efter Visa fler.
- Sökkartan kan visa fler matställen i hela sökområdet utan att du behöver bläddra i listan. Vid stora sökningar kan du zooma in för att se fler ställen.

## [1.46.0] – 2026-12-13

### Nytt

- Sökningen kombinerar Geoapify och OpenStreetMap i samma lista och karta så att gruppen kan upptäcka fler relevanta matställen.

### Förbättrat

- Sökning efter kök, inriktningar och typer av matställen ger fler relevanta förslag och träffar i valda sökområden.
- Valda sökfilter börjar söka direkt och visar tydligare status när svaret dröjer. Redan hämtade träffar finns kvar vid delfel och du kan försöka hämta fler igen.
- Det är enklare att välja ett matställe med ett tryck eller lägga till det manuellt från snabbförslagen. Tillbaka bevarar sökningen och om kartan inte kan visas går det att fortsätta i listan.
- Sökträffar har enhetliga svenska köksetiketter, tydligare platsinformation och gemensamma källhänvisningar.

## [1.45.2] – 2026-10-18

### Förbättrat

- När du öppnar ett matställe från sökningen kan du gå tillbaka till samma resultat utan att förlora dina sökval. Tillbakapilen går tillbaka och krysset stänger hela flödet.

### Rättat

- Sökdialogen och platsinformationen behåller samma placering på mobilen, även när sökresultat och platsuppgifter laddas.

## [1.45.1] – 2026-10-17

### Rättat

- En tidigare gäst kan kopplas till en person som senare gått med i samma grupp, även för äldre besök.
- Gästkoppling hoppar över onödigt gruppval när bara en grupp är aktuell. Personen bekräftar själv.

## [1.45.0] – 2026-10-15

### Nytt

- Min matresa samlar din topplista, statistik och besök över grupperna utan att ersätta gruppens privata sammanhang.
- Personlig statistik kan visa diskreta jämförelser med personer du delar en aktiv grupp med, utan att visa deras privata grupphistorik.
- Matställen som redan finns i Matrundan kan hittas och återanvändas vid sökning; osäkra platsmatchningar behöver bekräftas.
- Profilen kan få en lokalt genererad personlig avatar, och grupper kan välja en egen symbol för ett matställe.

### Förbättrat

- Sökningen ger tydligare namnförslag och hittar fler relevanta matställen även nära eller utanför valda sökradier. Kartan kan visa fler träffar utan att göra resultatlistan onödigt lång.
- Delning av besök mellan grupper har tydligare val för egen kommentar, bild och Typ av upplevelse; återförsök bevarar redan gjorda val.
- Min matresa introduceras när flera grupper gör den relevant, och profil- och gruppväljaren visar diskret när omdömen väntar.
- Inloggning och gruppbyte upplevs snabbare. Gruppsymboler, matställessymboler och användarspråk är mer konsekventa.
- Sökområden skiljer tydligare på sökning runt en punkt och inom ett område.
- Dina grupper går att bläddra hela vägen ned även på mobil och dialogen har samma rundade hörn som övriga appen.
- Min matresa visar bara statistik, besök, favoriter och topplista från aktiva grupper. Arkiverade gruppers bidrag visas igen när gruppen återaktiveras.
- Sökområden kan ändras med en tydlig väg tillbaka till resultaten utan att förlora vald inriktning eller list-/kartläge. Resultatlistan visar tydligare vilka träffar som är kända och när fler kan hämtas.

### Rättat

- Verifierade externa matställen kan läggas till även när kartleverantören har förnyat ett plats-ID.
- Knappen Lägg till i gruppen förblir synlig även när bekräftelsedialogen behöver scrollas.
- Registrering och redigering av delade besök hanterar gruppval, deltagande och Nästa stopp mer konsekvent.
- Staging identifierar saknad serverkonfiguration i hälsokontrollen i stället för att felaktigt se frisk ut.

## [1.44.0] – 2026-09-28

### Nytt

- Alla användare får lanseringsversionen av en kort rundtur genom Matrundan,
  Matställen, Hem och Gruppen en gång och kan alltid öppna hjälpen igen via
  **Så funkar Matrundan**.
- **Typ av upplevelse** förklaras första gången den blir relevant och sätter
  sammanhanget för omdömen genom **Snabbt & enkelt**, **Avslappnat** och
  **Något extra**.

### Förbättrat

- Hem fokuserar tydligare på gruppens nuläge medan Matställen samlar bläddring
  och lägg-till-flödet.
- När gruppen saknar ställen leder Hem vidare till Matställen och öppnar rätt
  lägg-till-flöde där.
- Gruppspråket och hjälpen kring matupplevelser är mer konsekventa och använder
  **Typ av upplevelse** som gemensamt begrepp.

## [1.43.1] – 2026-09-27

### Nytt

- Gruppmedlemmar kan bjuda in personer direkt från gruppvyn och välja personer
  de redan delar andra Matrundan-grupper med.
- Mottagare kan acceptera eller avböja interna gruppinbjudningar direkt i
  gruppväljaren.

### Förbättrat

- Hem samlar personliga saker som behöver din uppmärksamhet högst upp och
  prioriterar gruppinbjudningar före väntande omdömen och frivilliga app-tips.
- När flera besök väntar på ditt omdöme kan du välja vilket du vill börja med.
- Inbjudningsflödet är lättare att hitta; längre kandidatlistor går att söka och
  expandera, gruppens beskrivning visas i gruppvyn och vägen till att lämna
  eller hantera gruppen är tydligare.
- Databasens behörighetsbaslinje är stramare och kontoborttagning rensar även
  privata push-endpoints, notispreferenser och köad notistext.
- Kartmotorn MapLibre har säkerhetsuppgraderats utan avsedd förändring av
  kartflödet.

### Rättat

- Äldre omdömen med endast helhetsbetyg kan nu rättas direkt utan att omvandlas
  till dagens betygsmodell.
- Platsmetadata i produktion har återställts till den aktuella modellen, och
  produktionskontrollerna följer nu dagens läsmodell.

## [1.42.0] – 2026-09-24

### Nytt

- Den egna besöksbilden kan nu följa med uttryckligen till valda grupper när samma
  verkliga besök delas, utan att bilden kopieras eller byter ägare.
- **Nästa stopp** fungerar nu som en mjuk kö: ett ställe ligger först och fler
  idéer väntar **På tur** i stället för att bli en omröstning.

### Förbättrat

- Ställen som står på tur visas i en kompakt mobilkarusell och kan uttryckligen
  flyttas fram till Nästa stopp utan att resten av kön tappas bort.
- Gruppens planerade dag kan ändras med en tydlig bekräftelse; tidigare dagsvar
  ersätts först när bytet bekräftas så att gruppen kan svara på nytt.
- Kön går vidare först när det aktuella Nästa stoppet registreras som genomfört
  från planeringsflödet. Vanliga spontana besök påverkar inte planeringen.
- Delade besöksbilder behåller individuellt ägarskap och exponeras inte
  automatiskt mellan grupper.


## [1.41.0] – 2026-09-22

### Nytt

- Flera faktiska deltagare kan bidra med varsin privat bild till samma gemensamma
  besök.
- Ägare till äldre kompletta tredelade omdömen kan frivilligt lägga till
  **Atmosfär** när den senare blir relevant, efter en tydlig bekräftelse.

### Förbättrat

- Gemensam besöksdata, personliga omdömen och personliga bilder har tydligare
  separata redigeringsvägar. Atmosfärens beteende för **Hämtmat** och
  **Snabbt & enkelt** förklaras där konsekvensen är relevant.
- Historiska omdömen behåller den betygsmodell de skapades med. Äldre omdömen
  med bara helhetsbetyg bevaras utan fabricerade detaljbetyg.
- Gruppens samlade betyg och deltagarnas omdömen har fått en tydligare
  mobilhierarki, och reaktioner väljs i en liten förankrad meny nära kommentaren.
- **Passar för** använder nu **Snabbt & enkelt** konsekvent, medan dryckesbesök
  visas som **Ett glas** med tydligare förklaring om att besöket sparas utan
  betyg.

### Rättat

- Texten för äldre omdömen med endast helhetsbetyg visas inte längre dubbelt i
  redigeringsdialogen.

## [1.40.0] – 2026-09-19

### Nytt

- Den som registrerade ett besök kan nu korrigera datum, tillfälle, Hämtmat och
  faktiska deltagare i efterhand utan att skapa ett nytt besök.
- Topplistan kan filtreras på verkliga besökstillfällen som Lunch, Middag och
  Fika och kombineras med Passar för och Hämtmat. Det visade betyget bygger bara
  på relevanta besök och visar hur många besök och omdömen som ligger bakom.

### Förbättrat

- När ett besök rättas behålls befintliga omdömen, gäster och delningar på samma
  gemensamma besök.
- Platsmetadata använder tydligare begrepp: Typ av ställe, Kök och inriktning
  samt Passar för. Interna begrepp om grundtyp och gruppoverride hålls under
  huven.

## [1.39.1] – 2026-09-19

### Förbättrat

- Det är enklare att skilja på och växla mellan flera grupper med korta
  gruppbeskrivningar, senaste grupper och en samlad vy för alla grupper.
- Matställen visar nu topplistans ledare direkt och skiljer tydligare på gruppens
  lista och nya ställen.
- En sökning utan träff kan fortsätta till tilläggsflödet utan att söktexten
  behöver skrivas om.
- Sökträffar blandar inte längre ihop en vald utgångspunkt med matställets
  faktiska plats.

## [1.39.0] – 2026-09-12

### Nytt

- Nya omdömen bygger på **Smak**, **Service** och **Prisvärdhet** samt
  **Atmosfär** när vistelsen på plats är en relevant del av upplevelsen.
  Helhetsbetyget räknas automatiskt som ett transparent medelvärde i stället
  för att sättas separat.

### Förbättrat

- Hämtmat och ställen som endast passar för **Snabbt och enkelt** bedöms utan
  Atmosfär. Decimalbetyg visas med motsvarande delvis fyllda stjärnor.
- Äldre omdömen behåller sin tidigare betygsmodell, och verkliga besök kan
  fortfarande sparas även om **Passar för** behöver kompletteras innan ett nytt
  omdöme lämnas.

## [1.38.12] – 2026-09-11

### Nytt

- **Något att dricka** kan väljas som tillfälle för besök där gruppen främst gick
  ut för dryck, och **Hämtmat** kan markeras separat när maten inte åts på plats.

### Förbättrat

- På plats förblir normalfallet utan extra etikett, medan Hämtmat visas tillsammans
  med tillfället i besökshistoriken. Äldre besök med tillfället **Kväll** förblir
  läsbara men Kväll kan inte längre väljas för nya besök.

## [1.38.11] – 2026-09-10

### Nytt

- En namngiven gäst på ett delat besök kan kopplas till en medlem i en grupp där
  besöket redan finns. Den utpekade medlemmen bekräftar själv innan deltagandet
  räknas.
- När ett besök registreras och delas samtidigt kan gästkopplingen fortsätta
  direkt efter sparandet utan att besöket behöver letas upp igen.

### Förbättrat

- Gästnamn stannar i originalgruppen. Mottagaren ser bara sin egen
  bekräftelsefråga, och bekräftat deltagande kopplas till samma besök utan
  dubbelräkning.

## [1.38.10] – 2026-09-08

### Nytt

- Vid registrering och delning varnar Matrundan när samma matställe, datum och
  tillfälle ser ut att vara samma verkliga besök. Användaren kan återanvända det
  befintliga besöket eller uttryckligen ange att det var ett annat besök.

### Förbättrat

- Dubblettkontrollen återanvänder kanoniska besök utan att exponera
  ursprungsgrupp, andra medlemskap eller privata kommentarer.

## [1.38.9] – 2026-09-08

### Rättat

- En första kommentar som läggs till när ett befintligt deltagaromdöme redigeras
  blir synlig och reagerbar i den aktuella gruppen utan att synliggöras i andra
  grupper eller återöppna en redan explicit dold kommentar.

## [1.38.8] – 2026-09-08

### Förbättrat

- Aktiva interna komponentnamn, testhygien och plattformsdokumentation har
  städats efter migrationen utan att ändra produktflöden, gruppdata eller
  användarsynlig UX.

## [1.38.7] – 2026-09-06

### Förbättrat

- Kartkomponenten städar sina interna klustermarkörer mot samma
  livscykelinstans och dokumenterar när kameran medvetet följer
  koordinatinnehåll i stället för objektreferenser. Kartflöde och interaktioner
  är oförändrade.

## [1.38.6] – 2026-09-06

### Förbättrat

- Serverfunktioner använder TanStack Starts aktuella validator-API och
  byggkonfigurationen använder Vites inbyggda TypeScript-sökvägsstöd. Det
  minskar tekniskt byggbrus utan att ändra användarflöden eller dataregler.

## [1.38.5] – 2026-09-06

### Förbättrat

- Lösenordsåterställningen använder nu samma interna konto- och authgräns som
  övriga kontoflöden utan att ändra lösenordspolicy eller hur sidan används.

## [1.38.4] – 2026-09-04

### Rättat

- OpenStreetMap-anrop identifierar nu Matrundan med den aktiva
  Cloudflare-produktionsadressen i stället för den tidigare Lovable-adressen.

## [1.38.3] – 2026-09-03

### Förbättrat

- Produktionsdriften får en liten automatisk health-vakt tre gånger per dygn som
  verifierar Cloudflare-runtime, Supabase Auth och en datalös Postgres-förfrågan
  utan att läsa privat grupp- eller användardata.

## [1.38.2] – 2026-08-22

### Förbättrat

- Google-inloggningen går direkt via Supabase Auth och appens byggkedja använder
  TanStack Start, Vite och Nitro utan Lovable-specifik auth- eller build-wrapper.
  Det ändrar inte gruppdata eller hur appen används.

## [1.38.1] – 2026-08-20

### Förbättrat

- Smak, prisvärdhet och service visas direkt i deltagarens omdöme i stället för
  bakom en generell **Detaljer**-kontroll; bara längre kommentarer behöver
  expanderas.
- Reaktionsvalet samlas under en enda **Reagera**-handling och befintliga
  reaktioner visar första reagerande personens namn direkt, med hela listan kvar
  på tryck.
- Det egna omdömet har tydliga, lågmälda handlingar för **Redigera** och
  kommentarens synlighet i stället för en ensam pennikon och en stor
  inställningsrad.

## [1.38.0] – 2026-08-19

### Nytt

- Gruppmedlemmar kan reagera med **❤️, 🤤, 🙌 eller 😂** på en deltagares
  synliga omdömeskommentar utan separat kommentarstråd eller social feed.
- När en annan deltagare senare lämnar sitt första omdöme på ett befintligt
  besök kan gruppen få en pushnotis som öppnar rätt grupp, besök och omdöme.

### Förbättrat

- Reaktioner är privata per grupp även när samma kanoniska besök och omdöme
  visas i flera grupper, och påverkar aldrig betyg, progression eller ranking.
- Besöksdetaljen visar bara befintliga reaktioner med positiva antal och en
  kompakt **Reagera**-kontroll. Vilka som reagerat visas först när ett
  reaktionschip öppnas.

## [1.37.0] – 2026-08-16

### Nytt

- Gruppen kan ha flera enkla matställesförslag samtidigt. Det första blir
  **Nästa stopp** och senare idéer bevaras under **Andra förslag** utan overwrite.
- Medlemmar kan markera **Jag vill hit** på ett eller flera ställen och se vem
  som föreslog varje alternativ utan att systemet automatiskt utser en vinnare.
- **Nästa stopp** kan bära en gemensam dag utan klockslag. På dagen kan
  medlemmarna svara **Jag kan** eller **Jag kan inte**; uteblivet svar betyder
  bara att personen inte har svarat.
- En passerad planerad dag följs upp med **Blev det av?** så ett verkligt besök
  registreras uttryckligen i stället för att historik gissas fram.

### Förbättrat

- Gruppen kan välja ett bevarat alternativ uttryckligen medan platsintresse,
  gemensam dag och dagsvar hålls separata och begripliga.
- Hem fokuserar på ett enda nästa stopp i en kompakt färgad hero, medan övriga
  förslag ligger i en lågmäld accordion tills gruppen vill titta på dem.

## [1.36.0] – 2026-08-16

### Nytt

- Hem visar en diskret signal för aktuella deltagarbesök där ditt eget omdöme
  saknas och länkar direkt till samma gemensamma besök.
- Besök markerar samma aktuella besök med **Ditt omdöme saknas**, medan äldre
  obesvarade besök ligger kvar i historiken utan framträdande påminnelse.

### Förbättrat

- Påminnelsen följer faktisk deltagarstatus och existensen av ditt kanoniska
  omdöme, så den försvinner när du lämnar omdöme eller korrigerar att du inte
  var med.

## [1.35.1] – 2026-08-16

### Rättat

- Versionshistoriken i appen beskriver nu korrekt att den som registrerar ett
  nytt besök alltid räknas som faktisk deltagare och lämnar sitt eget omdöme.

## [1.35.0] – 2026-08-15

### Förbättrat

- Besöksdetaljen samlar gruppens betygssammanfattning och deltagarnas egna
  omdömen i samma **Gängets omdömen**-yta i stället för flera konkurrerande
  sektioner.
- Ditt omdöme ligger tillsammans med övriga deltagares omdömen, med en enda
  tydlig kompletteringsknapp när du ännu inte har svarat och kompakt redigering
  när omdömet finns.
- Flera omdömen visas kompakt med valfria detaljer. Normal
  deltagarkorrigering ligger sekundärt medan ett tidigare **Jag var inte med**
  fortfarande får ett tydligt återställningsläge.
- Ett befintligt besöksfoto kan inte längre ersättas av en annan deltagare.
  Uppladdaren behåller rätten att byta sin bild medan ägare och admin bara kan
  ta bort någon annans foto som modereringsåtgärd i väntan på flerfotostödet.
- Exempelgruppen innehåller ett 3-av-4-scenario och ett besök utan aktiva
  omdömen så flerpersons- och tomlägen kan granskas utan externa anrop.

## [1.34.0] – 2026-08-14

### Nytt

- Faktiska deltagare som saknar eget omdöme kan komplettera samma kanoniska
  besök med helhetsbetyg, smak, service, prisvärdhet och valfri kommentar utan
  att ett nytt besök skapas.
- En medlem som felaktigt lagts till som deltagare kan välja **Jag var inte med**
  och senare återställa **Jag var med**. Progression och synliga
  deltagaromdömen följer den korrigerade deltagarsanningen.

### Förbättrat

- Den som registrerar ett nytt besök räknas alltid som faktisk deltagare och
  lämnar sitt eget omdöme i samma flöde. Andra deltagare kan fortfarande
  korrigera sin närvaro utan att ett nytt besök skapas.

## [1.33.0] – 2026-08-13

### Ändrat

- Matrundans egna varumärkesytor använder samma transparenta markering och
  ordmärke i landning, exempelgrupp och inloggat läge i stället för en generisk
  tallriksemoji.
- **Om Matrundan** återanvänder samma dialog och varumärkesmarkering oavsett var
  den öppnas.
- Installeringsikoner för PWA och favicon ligger kvar separat och används inte
  som inline-märke i appens gränssnitt.
- Grupp- och matställeemojis behåller sin innehållsbetydelse och påverkas inte av
  varumärkesändringen.

## [1.32.0] – 2026-08-13

### Ändrat

- Gruppinställningarna är uppdelade efter tydliga uppgifter: **Gruppen**,
  **Sökområden**, **Medlemmar och inbjudningar**, **Matställen**, **Besök och
  progression** samt **Gruppstatus**.
- Gruppnamn och symbol sparas separat från sökområden och sökavstånd så en
  ändring inte behöver skriva om den andra delen.
- Dolda sökträffar ligger kvar som gruppspecifikt matställeunderhåll. Den gamla
  informationsrutan om den flyttade rapportkön har tagits bort eftersom
  handläggningen sker i globala **Platsunderhåll**.
- **Om Matrundan** och versionshistoriken nås från profil- och gruppmenyn i
  stället för Gruppinställningar.

## [1.31.0] – 2026-08-11

### Ändrat

- Kommuner och annan verifierad geografi kan användas som sökområden inom sin
  faktiska providergräns i stället för att behandlas som en godtycklig punkt och
  radie.
- Samma sökning kan kombinera boundaryområden med adresser, orter och andra
  punktval. Sökavståndet påverkar bara punktvalen och samma providerställe
  dedupliceras om det matchar flera valda områden.
- Kartan visar verifierade Polygon/MultiPolygon-gränser tillsammans med
  punktområdenas radier, matställespins och befintlig klustring.
- Befintliga sparade sökområden behåller sin tidigare punktsemantik tills ett
  område uttryckligen väljs om och får en verifierad gräns.
- Exempel- och demoläget kan verifiera samma boundary- och punktflöden med lokal
  geometri och fiktiva matställen utan externa provideranrop.

## [1.30.1] – 2026-08-11

### Rättat

- Behöriga deltagare, gruppägare och administratörer kan åter ladda upp och byta
  privata besöksfoton utan `permission denied` från Storage-policyn.
- Storage-policyn använder en smal kontroll för den aktuella användaren medan
  den interna hjälpfunktionen med valfritt användar-ID fortsatt är spärrad för
  direkta klientanrop.

## [1.30.0] – 2026-08-08

### Ändrat

- **Platsunderhåll** samlar rapporterade platsfel och neutrala
  förbättringskandidater i en gemensam global arbetskö för särskilt behöriga
  platsunderhållare.
- Backendkällorna förblir separata men projiceras genom ett minimerat
  serverkontrakt med strukturerad feltyp och neutral platsinformation. Den
  globala kön får inte exponera ursprungsgrupp, medlemskap, rapportör eller
  historisk privat rapporttext.
- Extern matchning kontrolleras server-side och en verifierad provideridentitet
  länkas till samma kanoniska matställe utan att besök eller grupprelationer
  flyttas.
- Ärenden kan markeras som **OSM-åtgärd** för manuellt arbete i OpenStreetMap.
  Matrundan gör ingen automatisk extern OSM-skrivning i detta steg och befintlig
  offentlig OSM Note-historik bevaras.
- Strukturerat avfärdande och privata auditloggar bevarar
  underhållshistoriken utan att kopiera privat rapporttext.
- Den tidigare separata gruppkön **Rapporterade fel** är reducerad. Vanliga
  användare kan fortsatt rapportera fel från matställen och sökträffar, medan
  handläggningen sker centralt i Platsunderhåll.
- En lokal, tydligt märkt fiktiv demo visar både rapporterade fel och
  förbättringskandidater, karta och åtgärder utan provider-, databas- eller
  OSM-skrivningar.

## [1.29.1] – 2026-08-08

### Rättat

- En webbplats som anges när **Lägg till ett ställe som saknas** används sparas
  nu med stället i gruppen i stället för att försvinna efter att stället skapats.
- Webbplatsens egen URL används som källänk när ingen separat källänk eller
  observation har angetts, utan att försvaga serverns källkrav för andra
  praktiska uppgifter.

## [1.29.0] – 2026-08-08

### Ändrat

- **Lägg till ställen** behåller sökningen som huvudväg och visar **Lägg till ett
  ställe som saknas** först i anslutning till autocomplete, sökresultat eller
  ett tomt resultat när den faktiskt behövs.
- Fallbackformuläret prioriterar namn, kategori, kök/inriktning och ett
  sammanhållet verifierat platsval utan att användaren behöver förstå eller
  bedöma OpenStreetMap.
- Webbplats kan anges frivilligt tillsammans med **Passar för** och anteckning
  under **Fler uppgifter**. Symbol väljs automatiskt utifrån ställets kategori i
  stället för manuellt i fallbacken.
- Verifierat namn och plats kan matchas konservativt mot redan kända kanoniska
  Matrundan-ställen utan att ursprungsgrupp, medlemskap, gruppanteckningar,
  antal grupper eller andra privata uppgifter lämnar servern.
- När användaren väljer en befintlig kandidat återanvänds samma `place_id` och
  endast målgruppens relation skapas eller återaktiveras. Osäkra kandidater
  slås aldrig ihop automatiskt och kan uttryckligen avböjas.
- Ett nytt verifierat manuellt ställe utan aktiv extern källa skapar ett privat
  systeminternt förbättringsunderlag för senare källmatchning. Det betyder inte
  att stället saknas i OpenStreetMap och publicerar inget externt.
- Exempelgruppen kan återaktivera det arkiverade **Brödverket 47** från
  fallbackflödet med samma lokala platsidentitet och utan externa anrop.

## [1.28.0] – 2026-08-07

### Ändrat

- Lägg till ställen etablerar sökområdet före matställessökningen: geografifältet
  visas före valda områdes-pills och avståndet beskrivs som `Sök inom X km`.
- Kända kök, inriktningar och typer som sushi, pasta och café tolkas semantiskt
  i stället för att enbart matchas mot verksamhetsnamn.
- Matställessökningen skiljer generella köks- och typförslag från specifika
  verksamheter utan att ett verksamhetsval ändrar sökområde eller avstånd.
- En ny sökning behåller redan visade träffar under omladdningen och visar en
  diskret `Söker…`-status i stället för att tömma resultatytan.
- Sökresultat visas i mindre omgångar och varje listsida fylls med upp till 20
  faktiskt visningsbara träffar när providern har fler. **Visa fler** ger upp
  till nästa 20 visningsbara träffar och lägger dem sist utan att kasta om
  redan visade resultat.
- Att ta bort det sista sökområdet på mobil lämnar kvar fliken **Sök**, utan att
  formuläret för manuellt tillägg blinkar fram.
- Identiska Geoapify-sökningar och autocompleteanrop kan återanvända en
  kortlivad servercache för att minska onödiga provideranrop.
- Exempel- och demoläget använder samma sökintent med deterministiska lokala
  matställen och utan externa Geoapify-anrop.

## [1.27.1] – 2026-08-07

### Rättat

- Geografisk autocomplete visar kort platsnamn med svensk resulttyp och relevant
  ort, kommun eller län i stället för rå providertext som `Stavsnäs, AB`.
- Breda kommun-, läns- och regionträffar förklaras tydligt men förblir ovalbara
  så länge sökområden använder punkt och radie.
- Exempel- och demoläget använder samma autocompletepresentation utan externa
  Geoapify-anrop.

## [1.27.0] – 2026-08-07

### Ändrat

- Detaljen **Lägg till i gruppen** och detaljsidan för ett redan tillagt
  matställe använder samma visuella språk för platsidentitet och praktisk
  information.
- Adressen i förhandsdetaljen fungerar som kartlänk och webbplats samt
  öppettidsdata följer samma kompakta panelmönster som på den tillagda sidan.
- Sökresultatlistan behåller sin tidigare kompakta utformning; den nya
  detaljidentiteten används först när en träff öppnas för granskning.
- Ett ännu inte tillagt ställe får inga handlingar för besök, favorit eller
  nästa stopp. Kök och inriktning, Passar för, gruppanteckning och rapportering
  ligger kvar i förhandsflödet.

## [1.26.5] – 2026-08-06

### Rättat

- Nya öppna inbjudningslänkar kan användas av flera personer tills länken
  återkallas eller går ut.
- E-postbundna inbjudningar förblir engångslänkar för den angivna adressen.
- Aktiva medlemmar kan öppna länken igen utan dubbelt medlemskap eller en ny
  anslutningshändelse.
- Tidigare använda, återkallade eller utgångna äldre länkar återaktiveras inte
  av migrationen.

## [1.26.4] – 2026-08-06

### Rättat

- Nya breda kommun-, län-, region- och landsområden blockeras åter av
  servern innan gruppens befintliga sökområden ersätts.
- Befintliga breda sökområden kan ligga kvar oförändrade tills gruppen väljer
  ett mer precist område.
- Den privata bucketen för besöksfoton begränsas åter till högst 1,5 MB och
  endast JPEG.
- Korrigeringen använder en ny framåtriktad migration och spelar inte om eller
  fabricerar historiskt saknade migrationsversioner.

## [1.26.3] – 2026-08-06

### Ändrat

- Exempelgruppen täcker återbesök, besöksfoto, gäst, tidigare medlem, delat
  besök, arkiverat ställe och flera synliga omdömen i samma produktkomponenter
  som demo- och live-läge.
- Providerställe, begränsad platsinformation och ett långt mobilscenario gör
  fler verkliga produktfall möjliga att granska utan externa anrop.
- Exempeldata byggs från en uttrycklig referenstid och använder en ny
  sessionsversion så gammal flikdata inte döljer det aktuella scenariokontraktet.
- Kontraktstester och riktade mobilflöden verifierar referensintegritet,
  deltagarregler, delningsintegritet och 360 px utan horisontell overflow.

## [1.26.2] – 2026-08-06

### Ändrat

- Adress visas över en kompakt delad rad för webbplats och öppettider, med
  vertikalt centrerade tryckytor.
- En gemensam kontroll jämför adress och kartposition, webbplats och öppettider
  utan att lägga till en permanent fjärde rad på kortet.
- Gruppens manuella uppgifter behandlas som avsiktliga val; en varm diskret
  markering visas endast när nya uppgifter behöver granskas.
- Exempelgruppen använder samma kontrollflöde med lokala, deterministiska
  uppgifter och utan externa Geoapify- eller OpenStreetMap-anrop.
- Den klippta röda markeringen bakom kortets överkant visas inte längre när ett
  ställe är nästa stopp.
