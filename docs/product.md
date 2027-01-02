# Produktmodell

Det här dokumentet beskriver **hur Matrundan fungerar som produkt i dag**: vilka
problem appen löser, vilka centrala begrepp den använder och vilket ansvar de
viktigaste ytorna har.

Det är inte en roadmap, featurekatalog eller teknisk specifikation.

- [product-roadmap.md](./product-roadmap.md) beskriver riktning, strategiska teman
  och backlogmodell.
- [ux-principles.md](./ux-principles.md) beskriver hur UX och copy ska utformas.
- [architecture.md](./architecture.md) beskriver varaktiga data-, integritets- och
  säkerhetsgränser.
- GitHub Issues äger detaljerat scope, beslutshistorik och operativ status.

När en leverans **materiellt ändrar den bestående produktmodellen** ska den
destillerade nulägessanningen uppdateras här. En copyjustering, implementationsteknisk
förändring eller kortlivad leveransstatus är däremot normalt inte skäl att ändra
det här dokumentet.

## Matrundan i korthet

Matrundan är en privat, gruppcentrerad app för vänner och familjer som vill
upptäcka, välja, besöka och minnas matställen tillsammans.

Kärnresan är:

1. **samla** ställen gruppen är nyfiken på;
2. **välja** vart gruppen ska härnäst;
3. **besöka** ett verkligt ställe och registrera vilka som faktiskt var med;
4. **minnas** genom historik, omdömen, bilder och favoriter;
5. använda minnet för att **välja igen**.

Sökning, karta, statistik, rekommendationer, personliga sammanställningar och
gamification ska stödja den här gemensamma resan. De ska inte göra Matrundan till
en offentlig restaurangkatalog, publik recensionsplattform, individuell
matdagbok, social feed, global ranking eller generell karttjänst.

## Produktens grundmodell

### Gruppen är huvudkontexten

En **grupp** motsvarar ett verkligt sammanhang, exempelvis familjen,
kompisgänget eller en plats som några vill utforska tillsammans.

Varje grupp har sin egen:

- samling av matställen;
- planering;
- historik;
- medlemskrets;
- gruppspecifika favoriter och platsuppgifter.

En användare kan tillhöra flera grupper. Grupper är inte tekniska mappar eller en
hierarki och en bred grupp är inte automatiskt förälder till smalare grupper.
Den aktiva gruppen är därför fortfarande Matrundans primära arbetskontext.

### Matstället är ett verkligt ställe

Ett **matställe** representerar ett verkligt ställe som kan återanvändas mellan
grupper. Samma verkliga plats ska inte dupliceras bara för att flera grupper är
intresserade av den.

Gruppens relation till platsen är däremot gruppspecifik. Där kan exempelvis
gruppens klassificering, favoritstatus, planering och andra egna uppgifter skilja
sig från en annan grupps.

Gruppens samling innehåller både ställen gruppen vill prova och ställen den redan
har besökt. Samlingen är alltså inte en att-göra-lista som töms efter ett besök.

### Nästa ställe är ett planeringsstöd

**Nästa ställe** är gruppens tydligaste planerade kandidat. Övriga är **förslag
på nästa ställe** och ligger i en mjuk kö, där det äldsta tar över.

Att föreslå tar ett tryck. Förslagsgivaren kan sedan lägga till, ändra
eller ta bort en kort kommentar till gruppen. Kommentaren följer förslaget
även när det blir Nästa ställe och försvinner med det. Gruppens anteckning
på ställets sida är separat.

Planeringen ska hjälpa gruppen att komma vidare utan att bli ett formellt
boknings- eller röstningssystem. Ett spontant besök ska inte flytta planeringen.
Kön går vidare när det aktuella planerade stället registreras från
planeringsflödet.

### Besöket är det som faktiskt hände

Ett **besök** representerar ett verkligt tillfälle på ett matställe. Besöket är
kanoniskt även om det senare visas i flera grupper.

Det är alltid de **faktiska deltagarna** som räknas. Den som registrerar besöket
får ingen extra progression om personen inte var med. Återbesök är nya verkliga
besök och räknas därför igen.

**Registrera besök** har två steg i ett eget lager: först det som hände (dag,
tillfälle, Hämtmat och vilka som var med), sedan hur det var (betyg, kommentar
och bilder). Förklaringen inför det första betyget och valet av Typ av
upplevelse visas mellan stegen när de behövs. Efter sparandet visar ett kvitto
vad som sparades och vilka andra deltagare som kan lägga till sina egna betyg
eller kommentarer. Den som har fler grupper får sist på kvittot frågan om
besöket ska läggas till i dem. Ett påbörjat utkast släpps aldrig utan en fråga.

**Lägg till ditt omdöme**, **Redigera omdöme** och **Redigera besök** använder
samma lager och samma steg. Omdömet och besöket ändras var för sig: omdömet är
deltagarens eget, medan ändringar av besöket gäller alla grupper där det finns.
Den som stänger omdömet kommer tillbaka dit det öppnades, till exempel Hem eller
Min matresa.

Gäster kan förekomma utan konto. När en gäst senare kopplas till en medlem ska
identiteten hanteras uttryckligt och inte antas utifrån namn.

### Omdömen beskriver upplevelsen i rätt sammanhang

Ett omdöme hör till en faktisk deltagares erfarenhet av ett verkligt besök.
Besöket kan sparas utan betyg, kommentar och bild. Ett undantag gäller Typ av
upplevelse: registreras ett besök på plats (inte Hämtmat eller Ett glas) på ett
ställe som saknar typ, väljer den som registrerar typ innan besöket sparas.
Valet gäller stället i gruppen och kan ändras senare. Kommentar och bild är
frivilliga och kräver inget betyg. Den som börjar betygsätta fyller i alla
tillämpliga aspekter eller rensar betygen. En deltagare som väntar med betyget
kan komplettera senare, även om personen själv registrerade besöket. Den egna
kommentaren och dess synlighet i varje grupp bevaras då.

**Typ av upplevelse** beskriver matstället i gruppens kontext och hjälper
omdömet att tolkas i rätt sammanhang:

- **Snabbt & enkelt**
- **Avslappnat**
- **Något extra**

Ett ställe kan beskrivas med en eller två typer. Klassificeringen gäller
matstället, inte det enskilda besöket.

**Tillfälle** är ett separat begrepp för exempelvis Lunch, Middag, Fika och
Något att dricka. Hämtmat är också en separat egenskap när den är relevant.

### Favoriter och progression är stöd

Favoriter hjälper gruppen och individen att hitta tillbaka till ställen som varit
betydelsefulla. De är gruppscopade; favorit i en grupp betyder inte automatiskt
favorit i alla grupper.

Progression och annan gamification bygger på verkligt deltagande och återbesök.
Den ska vara varm, privat och sekundär till matupplevelsen, aldrig bli appens
huvudsyfte.

## Huvudytorna

### Hem — gruppens nuläge och nästa steg

**Hem** svarar främst på: _Vad har gruppen på gång och var har vi varit på sistone?_

Ytan sammanfattar det som är mest relevant i den aktiva gruppen, framför allt:

- Nästa ställe och gruppens förslag;
- gruppens senaste besök med det senaste i fokus och en väg till hela historiken;
- aktuella inbjudningar och påminnelser när de behövs.

Även besök utan bild, kommentar eller betyg får ta plats. Bara innehåll
som är synligt i den aktiva gruppen visas.

När nästa ställe saknas bjuder Hem in till att slumpa fram ett av gruppens egna
ställen. Det är privat tills någon gör det till gruppens nästa ställe.
Alla ställen i urvalet har lika stor chans och visas en gång innan något kommer
igen. Det framslumpade finns kvar när man läser om stället och går tillbaka, men byte av
flik eller omladdning börjar om. Kortet är så lågt att besöken fortfarande syns
direkt. Har gruppen redan ett nästa ställe slumpar man på samma sätt i ett ark,
och stället blir ett förslag först när någon föreslår det för gruppen.

Hem ska vara en lugn överblick, inte den primära platsen för att bygga eller
administrera gruppens matställen. Insamling och utforskning ägs av Matställen.

### Matställen — gruppens samling och utforskning

**Matställen** är gruppens huvudyta för att samla, hitta, förstå och återupptäcka
ställen.

Här hör bland annat hemma:

- gruppens samling;
- sökning och tillägg av ställen;
- lista och karta;
- relevanta filter;
- gruppens Topplista;
- platsdetalj och gruppspecifika uppgifter om stället.

Vid en konkret sökning söker Matrundan samtidigt i kartan och bland relevanta
Matrundan-ställen. På mobil prioriteras en sammanhållen sökyta med förslag direkt
under sökfältet medan användaren skriver; sökområden sammanfattas kompakt och
lista/karta tar över när sökfältet lämnas. Den fokuserade sökningen erbjuder också
**Lägg till ett ställe som saknas**. Tillbaka från formuläret bevarar sökningen.
Befintliga ställen visas under **Finns i Matrundan** med neutral
platsidentitet. Ett tidigare besök krävs inte. När kartträffen säkert motsvarar
ett befintligt ställe presenteras en rad; osäkra träffar hålls isär.

Användaren väljer ett verkligt matställe. Jämförelsen **Är det samma ställe?** visas
först vid osäkerhet. Vanliga medlemmar kan återanvända stället utan att ändra dess
kartkoppling. Ägare/admin kan samtidigt bekräfta kartträffen om servern verifierar
en enda stark kandidat utan konkurrent. Plats-ID och historik bevaras; andra
gruppers privata uppgifter följer inte med.

Ett specifikt exakt eller nära exakt namn kan hitta ett befintligt ställe inom
50 km från ett punktval även när den valda radien är snävare. Adress och ort visas
alltid. Generiska sökningar respekterar valda områden och tom sökning öppnar ingen
global katalog. Listan visar 20 handlingsbara träffar åt gången med **Visa fler**,
medan kartan kan visa ett större underlag från samma sökning. Synliga listträffar
med koordinater ingår i kartunderlaget när samma synlighetsfilter gäller, även
efter **Visa fler**. För katalogfilter och bläddring kan kartan läsa det svenska
indexet oberoende av listans sidor. Punktval använder radie, verifierade områden
hela sin gräns. Zoom ändrar detaljnivån inom sökningen. När hela underlaget är
för stort för en hämtning visar kartan att användaren behöver zooma in. Vid fel
behålls tillgängliga resultat och möjlighet till omförsök. En tydlig specifik
namnsökning utan stark primärträff kan visa några relevanta ställen strax utanför
ett valt punktområde i en separat sektion. Mindre stavfel får ge namnförslag,
men aldrig automatiskt koppla ihop två verkliga ställen.

En verifierad adress i manuell fallback får en sista kartkontroll
nära den valda positionen. Kartfel eller utebliven träff blockerar inte fallbacken.

På kartan väljer ett punkttryck stället och visar dess bottenkort. Tillägg eller
granskning öppnas först genom kortets uttryckliga knapp. Ingen punkt är vald innan
användaren väljer den.

Topplistan är ett stöd för återupptäckt och val utifrån gruppens faktiska
erfarenheter, inte ett offentligt eller globalt Matrundan-betyg.

#### Ställets symbol

Varje ställe har en ritad symbol som ser likadan ut på alla ytor. Den besvarar
två frågor: vad äter man där, och vilket av ställena är det?

- **Maten** visar vad stället serverar, **underlaget** typen av ställe (tallrik,
  bricka, duk på tallrik eller kapsyl) och **dekoren** hör till just det stället. Dekoren
  räknas fram ur ställets id, så den ändras aldrig. Den som inte har lagt till
  stället än ser en omålad tallrik.
- Det som väger tyngst går först: gruppens eget val, en känd rätt, köket, ord från
  menyn och sist namnet. Är maten okänd visas bestick i stället för en gissning.
  Kafé, bageri och pub visar sin typ.
- Namnet används bara när uppgift om maten saknas och säger bara något om symbolen.
  Det sparas inte och visas aldrig som kök.
- En ny rätt ska gå att känna igen utan text. Ett nytt kök ska kännas rätt med
  namnet bredvid och får aldrig leda fel.
- Gruppen kan välja alla symboler som appen kan visa. Valet gäller bara i gruppen och
  avser maten. Den lilla andra symbolen, som visas där det finns plats, väljer appen.
- Min matresa blandar grupper och utgår därför från ställets gemensamma kök och
  inriktning, aldrig från en grupps egna val.

Symbolen är inte en bild av maten på stället och ersätter aldrig text. Grupper,
profiler, utmärkelser och tillfällen har fortsatt emoji.

### Gruppen — människorna bakom rundan

**Gruppen** svarar främst på: _Vilka gör den här resan tillsammans och vad har
gruppen byggt upp?_

Här hör bland annat hemma:

- medlemmar och deras profiler;
- inbjudningar och grupphantering;
- individuell progression i gruppkontext;
- gruppens höjdpunkter och gemensamma favoriter;
- aktivitet och väg vidare till besökshistorik.

Gruppen är inte en social feed. Aktivitet och gamification ska hjälpa igenkänning
och gemenskap utan att konkurrera med matresan.

### Ställets sida — gruppens minne av stället

**Ställets sida** svarar främst på: _Vad har vi upplevt här, och vill vi gå hit
igen?_

- Bilderna från gruppens besök kommer först, sedan namnet med typ och ort,
  betyget och besöken. Utan bilder visas ställets symbol.
- **Karta**, **Webbplats** och dagens öppettider ligger på en rad. Tiden fäller
  ut hela veckan. Gatuadressen står längst ner.
- Pennan på raden ändrar bara webbplats och öppettider. **Ändra** högst upp
  gäller gruppens egna uppgifter om stället.
- Väntar det egna omdömet är det huvudhandlingen. Att registrera ett nytt besök
  går fortfarande, men förslaget på nästa ställe visas först när omdömet är
  lämnat. Utan omdömen tappar gruppens minne sitt värde.
- **Rapportera fel** längst ner är för sådant gruppen inte kan ändra själv. Texten
  lovar inte att någon rättar snart.
- Behöver en uppgift kollas visas högst en ja- och nej-fråga åt gången på raden,
  aldrig som popup eller notis. För öppettider är det en prick, och frågan ligger
  i den utfällda veckan.
- **Stängt för gott** är ett märke på ställets sida, i listor, på kartan och i
  Nästa ställe. Minnena finns kvar, öppettiderna försvinner och alla medlemmar kan
  välja **Öppet igen**. Ett stängt ställe slumpas aldrig fram som nästa ställe men
  tas inte bort ur en plan automatiskt.

### Besökssidan — ett gemensamt minne

**Besökssidan** svarar främst på: _Vad gjorde vi tillsammans och vad tyckte var
och en?_

- **Besökskortet** visar stället, dagen, bilderna och de som var med. Sedan
  följer **Gruppens betyg** och ett omdöme per person, det egna först.
- Bilder, ansikten och omdömen hör ihop. Den som trycker på ett ansikte eller
  sveper till en bild ser vems den är och vad personen tyckte. Sidan scrollar
  inte av sig själv, utom när en länk leder till ett visst omdöme.
- Det egna innehållet sköts från det egna omdömet: **Ändra** och **Fler
  grupper**. Handlingar som rör hela besöket eller det egna deltagandet ligger i
  menyn.
- Den stora bildvisningen visar under bilden vad personen som tog den skrev om
  besöket. Där delas och tas enskilda bilder också bort.
- Ett besök på egen hand visar **Ditt betyg** och ingen personlista. **Ett glas**
  har kommentarer men inga betyg.
- Att föreslå nästa ställe hör till ställets sida, inte till besöket.

### Lägg till ett besök i fler grupper

Efterhandsdelning utgår från **Lägg i grupp** vid det egna omdömet på
besökssidan. Den som ännu inte lämnat något omdöme hittar **Lägg till i fler
grupper** i menyn. **Redigera besök** korrigerar händelsen och deltagandet. Ett eller
flera mål kan väljas i samma lista med kryssrutor som på kvittot efter en
registrering. En vald grupp visar bara det som inte är självklart: vilka andra
deltagare som syns med namn och hur många som visas anonymt. **Dela min
kommentar** och **Dela mina bilder** är förvalda när eget innehåll finns. Varje deltagare kan spara upp till tre bilder per besök.
Vid efterhandsdelning väljer deltagaren vilka egna bilder som följer med till
de valda grupperna. Ett nytt foto ärver aldrig en annan bilds delning. Tidigare besök som
erbjuds när ett ställe läggs till börjar däremot ovalda.

Vid nyregistrering sparas besöket alltid först bara i aktuell grupp. Kvittot
frågar sedan **Lägg till i fler grupper?** med personens andra behöriga grupper
som kryssrutor. De börjar ovalda, även där stället redan finns, och grupper där
stället finns visas först. Med många grupper visas de tre första och resten
bakom **Visa alla**. När en grupp väljs kan deltagaren välja om den egna
kommentaren och de sparade bilderna följer med. Kvittots knapp heter då
**Lägg till i** följt av gruppen eller antalet grupper i stället för **Klar**,
så inget skrivs förrän valet är bekräftat. Lyckas tillägget stängs flödet med
en kort bekräftelse. Om någon grupp inte fick besöket stannar kvittot med
**Försök igen**. Frågan visas bara inloggat och för den som själv var med på
besöket.

En befintlig besökslänk kan kompletteras med deltagarens eget innehåll. Den
skapar ingen ny händelse. Ändrad kommentar eller utbytt/borttagen bild påverkar
alla grupper där innehållet redan visas; konsekvensen förklaras vid ändringen.

## Min matresa — personlig lins över riktiga grupper

**Min matresa** är en sekundär personlig sammanställning av sådant användaren
redan legitimt får se genom sina grupper. Den är **inte en egen grupp**, supergrupp
eller ny global huvudkontext.

Den verkliga aktiva gruppen finns kvar även när Min matresa är öppen.
Gruppspecifika handlingar lämnas därför vidare till en riktig grupp när det
behövs.

Min matresa hjälper användaren att gå från utspridd historik till personlig
orientering och återupptäckt över sina **aktiva grupper**. Arkiverade grupper är
fortfarande läsbara var för sig men bidrar inte till Min matresas översikt,
topplista, besökshistorik, favoriter eller personstatistik. Återaktivering
återför historiken och samma kanoniska besök räknas högst en gång. Ytan kan användas även när
användaren bara har en läsbar grupp; värdet blir tydligare när flera grupper
bidrar.

### Översikt

**Översikt** ska vara kort och lugn. Den lyfter det som är mest relevant för
användaren just nu, exempelvis:

- egna omdömen som behöver kompletteras;
- en kompakt Topplista;
- sammanfattad personlig statistik;
- senaste egna faktiska besök.

Översikten ska inte växa till en dashboard med många likvärdiga block.

### Topplista

**Topplista** är den fulla rankade vyn över kanoniska ställen där användaren har
legitimt synligt betygsunderlag genom sina grupper.

Samma verkliga ställe och samma synliga omdöme ska inte räknas flera gånger bara
för att de förekommer i flera grupper. Relevanta filter verkar på den
cross-group-mängden, men gruppspecifik metadata får aldrig slås ihop till en
falsk global sanning.

Topplistan är privat och stödjande. Den är inte ett offentligt Matrundan-betyg
eller en global rekommendationsranking.

### Statistik

**Statistik** ger mening åt användarens personliga historik över grupperna.

Ytan innehåller:

- egen samlad statistik från faktiska deltaganden;
- lågmäld jämförelse med personer som användaren delar minst en aktiv grupp med;
- den fulla personliga besökshistoriken.

Samma kanoniska besök räknas högst en gång även om det är synligt genom flera
grupper. Återbesök räknas däremot som nya besök.

Den sociala jämförelsen är varm och privat. Den får visa lågupplösta
sammanställningar, men ska inte exponera andra privata gruppers namn, medlemskap,
ställen eller besöksdetaljer.

## Delning mellan grupper

Matrundan ska återanvända samma verkliga objekt i stället för att skapa kopior.

När ett besök läggs till i ytterligare en grupp är det fortfarande samma
kanoniska besök. Delningen får aldrig implicit avslöja:

- ursprungsgrupp;
- privata medlemskap;
- interna identifierare;
- kommentarer eller bilder som inte uttryckligen får visas i målgruppen.

En användares egen kommentar eller bild kan följa med till valda grupper när
personen uttryckligen delar den. Ägarskap flyttas inte och andra deltagares
innehåll följer inte med automatiskt.

Gruppspecifika saker som favoriter, nästa ställe, reaktioner, anteckningar och
platsmetadata förblir gruppspecifika. Samma ställe får ha olika Typ av upplevelse
i olika grupper. När ett besök läggs till i fler grupper följer typen i gruppen
det delas från med till mål som saknar typ, utan någon fråga. Befintliga typer i
målgruppen lämnas alltid orörda, och saknar gruppen det delas från typ sätts
ingen. Typen kan ändras i målgruppen via Ändra stället, och historiska omdömen
ändras inte.

## Sökning, geografi och platsdata

Om ett manuellt ställe i gruppen har en entydig motsvarighet med kartkälla
kan en medlem jämföra ställena i sökningen eller på detaljsidan och lämna
ett förslag. En ägare eller administratör måste bekräfta att det är samma
verksamhet. Varje grupp avgör själv vilka av sina motstridiga uppgifter den
vill behålla. Övriga grupper får bara veta att förslaget behöver granskas.

Två verkliga besök förblir två besök även när platsen blir gemensam.
Deltagare kan rättas vid en befintlig kollision från sammanföringen.
Nya kollisioner blockeras. Exempelgruppen visar stegen utan att spara.

Sökning och karta ska hjälpa gruppen att hitta verkliga ställen utan att bli en
egen katalogprodukt.

**Sparade sökområden** är förvalda sökcentrum. De är aldrig geografiska
begränsningar och inget område är primärt framför de andra. Alla sparade områden
är valda när sökningen öppnas. När gruppen saknar sökområde kan en medlem
uttryckligen spara ett valt område för alla direkt i sökningen. För en punkt
sparas även radien. Övriga val och senare radieändringar är tillfälliga.
Ägare och administratörer hanterar befintliga förval i gruppinställningarna.

Externa källor som Geoapify och OpenStreetMap hjälper platsidentifiering och
datakvalitet, men deras tekniska modell ska inte bli användarens produktmodell.

**Webbplats och öppettider** är gemensamma sakuppgifter för samma verkliga
ställe. Gruppen ser den bästa tillgängliga uppgiften med en kort, ärlig
ursprungsrad (gruppens uppgift, angiven i Matrundan eller enligt
OpenStreetMap, med månad). Grupperna håller uppgifterna rätt åt varandra, utan
att någon central person behöver godkänna:

- Saknas uppgiften, eller finns den bara från kartkällan, gäller det en medlem
  lägger in direkt för alla grupper med stället.
- Har en grupp redan något annat får den en fråga. Ett ja från någon annan än den
  som lade in uppgiften räcker. Ett nej behåller gruppens uppgift. Svarar ingen
  inom en månad gäller den nya.
- Stängt för gott och Öppet igen syns direkt i den egna gruppen men kräver alltid
  ett ja från någon annan innan det syns i andra grupper.
- En ny webbplats provas när den sparas. Verkar länken inte fungera får man veta
  det i rutan och kan spara ändå, men då visas den bara för gruppen. Går det inte
  att avgöra sparas den som vanligt, eftersom många restauranger stoppar
  automatiska besök.
- Frågan säger aldrig att den kommer från en annan grupp, och varken person,
  grupp eller antal går att utläsa.

Avvikelser mot kartkällan, rapporter om fel och uppgifter som ändras fram och
tillbaka går till Matrundans centrala **Platsunderhåll**, som är en reserv och
inget steg som måste göras. Uppgifterna kontrolleras regelbundet mot kartkällan i
bakgrunden.

En maträttssökning kombinerar uttryckliga träffar med ett fåtal starka, riktade
samband, exempelvis Pasta och italienska restauranger, i en gemensam lista.
Uttryckliga träffar prioriteras före sannolika kandidater, därefter geografisk
närhet. Användaren ska inte behöva välja en separat breddningsstrategi.
Sannolik sökrelevans är aldrig en verifierad uppgift om menyn och får inte
automatiskt bli sparad klassificering. Svaga associationer och renodlade
vegetariska/veganska profiler breddas inte genom antaganden.

## Produktguidning

Matrundan använder sparsam produktguidning för att förklara sådant som förändrar
den mentala modellen eller blir relevant för första gången.

Grundintroduktionen orienterar användaren i:

**Matrundan → Matställen → Hem → Gruppen**

Den ska förklara varför och vad, inte varje knapp.

Viktig engångshjälp ska ha en permanent väg tillbaka, exempelvis **Så funkar
Matrundan**. Kontextuell hjälp visas när ett begrepp faktiskt blir relevant och
ska inte bilda popupkedjor eller återkommande nagging.

## Exempel, demo och live

Matrundan har publik Exempelgrupp, deterministiskt demo/testläge och autentiserat
live-läge. De ska representera **samma produktmodell**.

Exempelgruppen är Matrundan med fiktiv data, inte en separat variant av produkten.
När ett huvudflöde ändras ska exempel/demo därför följa samma komponenter,
begrepp, copy och interaktionsmodell där det är möjligt.

Skillnader ska bara finnas där läget faktiskt kräver det, exempelvis autentisering,
skrivrättigheter, testverktyg eller tydlig exempelmarkering.

## Bestående produktgränser

Följande regler ska behandlas som produktkontrakt när nya funktioner, UX eller
copy utvecklas:

- gruppen är primär produkt- och integritetsgräns;
- verkliga matställen och besök återanvänds kanoniskt i stället för att
  dupliceras i onödan;
- bara faktiska deltagare får progression och återbesök räknas;
- registreraren får ingen särskild kredit;
- spontana besök flyttar inte Nästa ställe;
- privat innehåll får inte läcka mellan grupper bara för att samma kanoniska
  objekt delas;
- Min matresa är ett sekundärt personligt lager, inte en ny individuell
  huvudprodukt;
- gamification är varm, privat och sekundär;
- sparade sökområden är startpunkter, inte begränsningar;
- produktcopy ska vara naturlig svenska;
- huvudflöden ska fungera utan horisontell overflow vid 360 px.

Detaljerade säkerhets- och datakontrakt finns i
[architecture.md](./architecture.md). Återanvändbara UX-/copyregler finns i
[ux-principles.md](./ux-principles.md).

## Utvalda beslutsspår

Det här dokumentet ska kunna läsas utan historiken nedan. Länkarna finns för de
fall där ett framtida arbete behöver förstå **varför** en viktig produktmodell
ser ut som den gör.

- [Issue #318 — Skala gruppbyte, igenkänning och grupphantering när användaren tillhör många grupper](https://github.com/emibr678/matrundan/issues/318)
  — flera grupper utan teknisk grupphierarki och gruppväljaren som riktig
  gruppkontext.
- [Issue #431 — Renodla Hem och låt Matställen äga samla-flödet](https://github.com/emibr678/matrundan/issues/431)
  — ansvarsfördelningen mellan Hem och Matställen.
- [Issue #393 — Gör Nästa stopp självförklarande med en mjuk kö](https://github.com/emibr678/matrundan/issues/393)
  — Nästa ställe, förslagen och relationen mellan planerade och spontana besök.
- [Issue #179 — Dela egen besöksbild uttryckligen tillsammans med delat besök](https://github.com/emibr678/matrundan/issues/179)
  — kanoniska besök och uttrycklig synlighet för eget innehåll mellan grupper.
- [Issue #109 — Min matresa: samlad topplista, statistik och besök från mina grupper](https://github.com/emibr678/matrundan/issues/109)
  — den personliga cross-group-linsen och dess tre delytor.
- [Issue #363 — Introducera nya användare till Matrundans kärnflöde och viktiga begrepp](https://github.com/emibr678/matrundan/issues/363)
  — produktguidning, kärnintroduktion och uppmärksamhetsprinciper.
