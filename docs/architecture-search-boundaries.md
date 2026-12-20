# Sökområden: punkt och verifierad gräns

Detta dokument beskriver arkitekturbeslutet för Issue #149 – **Stöd geografiska boundaries och visualisera sökområden på kartan**. Det kompletterar den kanoniska arkitekturen i `docs/architecture.md` och ska hållas förenligt med dess permanenta principer för sökområden och providerdata.

## Produktinvariant

Gruppens sparade sökområden är fortfarande bara förval för en ny söksession. De är aldrig behörighetsgränser, alla är valda när sökningen öppnas och inget område är primärt.

Vid första sparandet kontrollerar servern medlemskap före en ny Geoapify-uppslagning och verifierar platsens identitet och söksätt. Bara servern får anropa `save_first_search_area_v1`. Söktext och polygon sparas inte i gruppens förval. Funktionen låser gruppraden, kontrollerar medlemskap, gruppstatus, äldre hemuppgifter, sparade områden och förväntad radie. En punkt sätter gruppens radie medan en gräns lämnar den orörd.

Adminvyn använder `replace_group_search_settings_checked` med samma grupplås och jämför sparade plats-ID:n i ordning samt radien innan befintliga förval ersätts. Den äldre ersättningsfunktionen är intern för dessa skrivningar och gruppskapande.

En söksession får kombinera upp till fem områden av två uttryckliga slag:

- `point`: ett verifierat punktcentrum som använder gruppens/den aktuella sökningens avstånd;
- `boundary`: ett provideridentifierat område som söks inom den verifierade providergränsen.

Avståndet påverkar bara `point`. Ett `boundary`-område får aldrig reduceras till en godtycklig cirkel för att förenkla implementationen.

## Beständig modell

`group_search_areas` bär:

- provideridentiteten (`provider`, `provider_place_id`);
- presentationsetikett och verifierat centrum (`label`, `lat`, `lng`);
- `search_mode` (`point` eller `boundary`);
- normaliserad `result_type` när den finns.

Själva Polygon/MultiPolygon-geometrin lagras inte som gruppdata. Den är providerhärledd sessions-/cachedata för kartpresentation och kan hämtas på nytt från provideridentiteten.

Befintliga rader migreras inte geografiskt. `search_mode` har default `point`, vilket gör att alla historiska punktområden behåller exakt sin tidigare betydelse. Ett äldre område blir `boundary` först efter ett nytt uttryckligt användarval där providern verifierar en gräns.

## Server- och providergräns

Geoapify-anrop sker server-side med serverhemligheten. Klienten skickar användarens val och den redan verifierade provideridentiteten men avgör inte själv vilken matplats som ligger inom en kommun eller annan boundary.

För `point` används providerfiltrering med cirkel runt centrum och vald radie.

För `boundary` används provideridentiteten som sökfilter för externa träffar. Providerresultatet avgör deras områdesmedlemskap. Interna kanoniska kandidater saknar provideridentitet; för dem verifierar servern medlemskap mot den hämtade Polygon/MultiPolygon-gränsen, inklusive hål och öar. Klientens kartpolygon avgör aldrig live-resultatens medlemskap eller behörighet.

Vid val av en boundary-kandidat skiljer resolverflödet på bred administrativ geografi och övriga boundary-kandidater. Kommuner, län, regioner och andra tydligt breda administrativa val går direkt till Boundaries API `part-of` med administrativ boundary och `geometry_1000`, eftersom Geoapifys autocomplete kan representera sådana namn med en punkt/node även när en separat administrativ boundary finns. Det undviker onödiga Place Details-anrop för exempelvis `Nacka kommun`. Om den direkta Boundaries-vägen inte ger en namnmatchad polygon får Place Details fortfarande fungera som robust fallback. För övriga boundary-kandidater verifieras kandidatens eget Geoapify-`place_id` först via Place Details; `details` är förstahandsval och `details.full_geometry` används bara som tillägg när standarddetaljerna saknar polygon, varefter Boundaries API är fallback. Boundaries-svar får endast accepteras när en Polygon/MultiPolygon har ett namn som motsvarar användarens valda områdesetikett; orten `Nacka` får exempelvis inte automatiskt bli `Nacka kommun`.

När Boundaries API identifierar en separat boundary används boundaryns eget returnerade `place_id` som den kanoniska provideridentiteten för sökområdet. Samma identitet används senare i `filter=place:<place_id>` och för att hämta kartgeometrin igen. Autocomplete-punktens `place_id` får alltså inte sparas som boundaryidentitet när providern har löst den till en annan administrativ boundary. Bred administrativ geografi får inte sparas eller användas som ny punkt om ingen namnmatchad boundary kan verifieras. Mindre lokal geografi kan behålla punktbeteende när ingen gräns finns, eftersom den redan är säker i punkt + radie-modellen.

Geoapifys proximity-bias får användas för stabil intern rangordning även när `filter=place:<place_id>` avgränsar en boundary. Ett sådant bias-avstånd är däremot avståndet till områdets representativa punkt, inte avståndet till kommunen eller dess gräns, och får därför aldrig presenteras som `km från <boundary>`. Användarsynligt avstånd hör bara till en faktisk `point`-match. Om samma matställe matchar både boundary och punkt ska punktmatchningens riktiga avstånd vinna för avståndspresentationen; en boundary-only-träff får i stället bära neutral områdeskontext.

## Specifik namnsökning

Att **skriva** ett ord i sökfältet väljer inte automatiskt kök, inriktning
eller platstyp, även när texten exakt matchar exempelvis `Pizza`. Då används
fri namnsökning och namnförslag. Ett **aktivt val** av kök, inriktning eller
typ representeras däremot med sin verifierade filteridentitet, visar filtret
tydligt i gränssnittet och tar användaren direkt till den paginerade
resultatlistan (med kartan som alternativ). Filtret kan tas bort utan att
ändra sökområdena. Servern avvisar filter-ID:n som inte motsvarar den valda
etiketten, och demo/exempelgrupp använder samma distinktion.

I det **fokuserade namnförslagsläget** hämtar den autentiserade servern
Geoapifys **Autocomplete** för namn på matverksamheter, parallellt med
gruppbehörighetskontrollerade kanoniska Matrundan-kandidater. Autocomplete
används bara för kandidatupptäckt medan man skriver; den skapar ingen
platsidentitet eller rätt att dela privata uppgifter. Förslagen rangordnas
med de valda sökområdena som utgångspunkter (Geoapify proximity-bias).
Geoapifys eget `filter=circle` på **100 km från varje valt sökcentrum**
avgränsar de automatiska namnförslagen (inte den valda list-/kartradien).
Användaren kan uttryckligen välja **Sök längre bort**, vilket gör en ny
autocomplete-hämtning med proximity-bias men utan cirkelfilter för samma text.
Det är en synlig, borttagbar förslagsbegränsning och **inte** en begränsning av
sparade sökområden, fullresultatlistan eller vilka ställen gruppen får lägga
till. En ny söktext eller ändrat sökområde återställer standardhorisonten.
Matrundan presenterar träffar inom unionen av valda punkt-/boundary-områden
före en separat sektion för träffar utanför, utan egen namnpoängsättning
eller ändring av Geoapifys inbördes förslagsrankning. Boundarygeometri används bara för korrekt gruppering av
namnförslag; Places för geografisk upptäckt fortsätter använda sina riktiga
områdesfilter. Servern begränsar anrop och krediter över alla valda områden. Fel skiljs från nollträffar och gamla förslag får inte
visas för en ny söktext.

När användaren väljer ett externt förslag hämtar servern först **Place
Details** och kräver ett trovärdigt matställe med matchande namn och position.
En närliggande Places-kandidat måste dessutom styrkas med **exakt samma
OSM-typ och OSM-id** innan den kan nå Matrundans befintliga
gruppscopade identitetsgranskning. Geoapifys Geocoding-`place_id` är
aldrig samma sak som en verifierad Places-identitet; det kan skilja sig
även för samma OSM-objekt. Saknas verifierbar OSM-identitet eller bryts
kontrollerna ska användaren få ett tydligt fel, aldrig en automatisk
fuzzy-koppling.

**Places är fortfarande primär sökväg för geografisk upptäckt,
kategori-/köksfilter, paginerad helresultatlista och karta.**
I den separata fullresultatsökningen kan en enda begränsad
kandidatradie användas redan i primärhämtningen, med tydlig märkning av
träffar utanför valt avstånd. Vid utebliven stark träff provas först en
kort, geografiskt begränsad namnankarsökning via Places. Först om den
saknar rimliga namn- eller stavfelskandidater får servern använda Geocoding
för högst tio namnfrön och prova högst tre unika matverksamhetspositioner. Första positionen som verifieras
genom Places väljer en enda paginerad sökström. Geocoding används bara som
bias-ankare; både Geocoding och Places behåller ursprungligt circle-/place-filter.
Resultat, identitet och matmetadata kommer alltid från Places.

Valet cacheas kortlivat per ursprunglig namn-/områdesrequest utan offset eller
API-nyckel. En fortsättningssida väljer samma ström från första sidan även om
cachen saknas. En full primärsida utan relevanta träffar behåller ordinarie
paginering. Avstånd för ankrade Places-träffar räknas från ursprungligt centrum;
boundary-only-träffar visar fortsatt inget punktavstånd. Sökområdet flyttas eller
utökas aldrig av namnankaret.

## Gemensam resultatpool, radie och stavfel

Listan behåller 20 handlingsbara träffar per steg. Kartan visar fler av redan
hämtade kandidater och får fyllas på utan att flytta användarens viewport.
Providerpaginering förs separat per sökområde så att fel och uttömda sidor
inte förskjuter andra områden. En automatisk sökomgång begränsas till totalt
25 cachemiss-anrop och en konservativ reservation på 40 krediter; uttrycklig
**Visa fler** är en ny användarhandling med egen liten budget. Budgeten är
inte ett påstående om faktisk providerdebitering.

För ett specifikt verksamhetsnamn utan stark primärträff får ett enda
begränsat kompletteringssteg söka utanför aktiva punktområdens radie:
`min(50 km, vald radie + min(vald radie, 2 km))`.
Namnträffar utanför radien visas separat och ändrar aldrig sparade områden.
Generiska kategori-/köksfrågor expanderar inte. Boundaries förblir oförändrade
och blandad punkt/boundary-sökning utökar inte geografin utan verifierat
medlemskap i hela sökområdesunionen.

Den befintliga **starka kanoniska 50-kilometersregeln** är separat och
behålls bara för strikt matchade specifika namn. Defensiv stavfelstolerans använder samma begränsade närliggande kandidatgeografi
som specifik namnsökning för punktområden. En tolerant kandidat utanför vald radie
visas separat; den blir aldrig en stark kanonisk identitet och ger inte automatisk
länkning eller sammanslagning. Primär namnfråga får söka inom denna begränsade
kandidatradie men ska märka de träffar som ligger utanför den valda radien tydligt. Den nya kanoniska
kandidatfunktionen är en gruppbehörighetskontrollerad read-only-RPC;
toleranta namn får aldrig påverka identitet, källkoppling eller merge.

## Sökkatalog och källstöd

Sökavsikter ägs av `search-catalogue.ts`, separat från sparade `FOOD_TAGS`.
Registret driver huvudval, kompletterande begrepp, alias och aktiva relaterade
förslag. Inskriven text är fortsatt namnsökning tills användaren väljer ett
begrepp. Ett relaterat förslag väljer målets ID/etikett; det klassificerar inte
platsen. Bowl/Poké har inget automatiskt Sallad-förslag.

Geoapify-adaptern kombinerar riktade kategorier/uttalade familjer med en gemensam,
typstyrd råmetadataström. Positiva källfält granskas före normalisering; namn och
associationer mellan nationellt kök och maträtt ger inga nya fakta. De två
renodlade profilerna kräver explicit `vegetarian.only`/`vegan.only` eller `diet:* = only`,
inte alternativ, historiska samlingsetiketter eller antaganden om menyinnehåll.
Danskt tolkas inte längre som Wienerbröd vid ny källnormalisering. Sparade
etiketter och historiska ID:n skrivs inte om.

Varje område har en scope-bunden cursor för direktström och metadata, inklusive
metadatans verksamhetstyp. Råströmmen hämtar högst en 50-sida per område och
handling; fortsatt skanning kräver Visa fler. Vid ett aktivt område hämtas direkt-
och metadatasidan parallellt inom samma samtidighetsgräns på två. Vid flera
områden startar primära områdesfrågor före komplettering. Resultaten sammanförs
alltid med direktströmmen först, oberoende av svarens ankomstordning.
Budget, cache och samtidighetsgräns delas; `budgetUsage.requests`
räknar cachemissar och `reservedCredits` är reservation, aldrig verifierad debitering.
Ett fel flyttar inte den felande strömmens cursor. Tom första sida med fortsatt
cursor erbjuder Sök vidare; ofullständiga urval får inte visas som uttömmande.

Kanonisk sökning översätter sök-ID till lagrade etiketter i den befintliga,
gruppkontrollerade RPC:n. Bred historisk metadata styrker inte nya smala avsikter.
Providerträffar kan återanvända samma kanoniska plats genom befintlig säker
källgranskning. Sökdeduplicering får använda exakt verifierad OSM-typ + OSM-id;
namn/avstånd ger ingen automatisk sammanslagning. Råmetadata stannar på servern;
klienten får minimalt temporärt sökbevis som aldrig sparas som ny klassificering.

## OSM-indexets käll- och licensgräns

Det isolerade OSM-indexet innehåller OSM-typ/id, namn, verksamhetstyp,
kökstaggar, diet-/källtaggar och härledd geometri. Sökningen använder dessa
uppgifter som temporärt sökbevis, inte som en alternativ platsmaster.
En fristående OSM-träff måste återfinnas via Geoapify Places med exakt samma
OSM-typ och id; Place Details verifierar samma identitet före kanoniskt tillägg.

Fältvis proveniens i den verifierade skrivvägen:

- `places`: namn, kategori, kök, adress, område, stad och koordinater kommer
  från serververifierad Geoapify Place Details för providerplatser; manuella
  platser kommer från den validerade manuella vägen. Indexets kökstaggar
  skrivs inte direkt till platsen. Normaliseringen av Geoapify-data kan i sin
  tur använda `datasource.raw.cuisine` och andra OSM-härledda källfält.
- `place_sources`: verifierad Geoapify-identitet och OSM-typ/id är verkliga
  källkopplingar. De är inte ett bevis för licensmässigt oberoende data.
- `place_external_info_snapshots`: praktisk information som webbplats,
  öppettider och tidszon hämtas och verifieras via Place Details; geografisk
  uppdatering går genom sin särskilda verifierade server-/RPC-väg. Den
  automatiska återverifieringen använder samma Place Details-väg; sökindexets
  värden används aldrig för att skriva kanoniska fakta.
- `group_places`, medlemskap, besök, deltagare, kommentarer, omdömen och
  bilder är privata produktrelationer. Ingen sådan data eller intern identitet
  får ingå i en OSM-distribution.

ODbL 1.0 gäller OSM-data. Det isolerade indexet filtrerar, formatkonverterar
och indexerar Geofabriks OSM-extrakt med algoritmiska geometri- och
tokenbearbetningar utan externa fakta eller användardata. Beslut 12 december
2026: för denna rena källbearbetning följer vi OSMF:s
[Trivial Transformations-vägledning](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Trivial_Transformations_-_Guideline),
som [styrelsen antog 6 juni 2014](https://osmfoundation.org/wiki/Board_Meeting_Minutes_2014-08-05)
(trots äldre förslagstext på wiki-sidan). Hänvisa till motsvarande
[svenska OSM-källdata](https://download.geofabrik.de/europe/sweden.html) och
licens/attribution i appen; ingen separat distributionsrepo, exporttjänst
eller manuell utlämningsprocess för indexet. Manifestets källtid, källhash,
parserfingerprint, CSV-hash, antal och licensnotis behålls för driftspårbarhet
och säker återupptagning, inte som en publik distributionsgrind.

Detta är en proportionerlig tolkning av riktlinjen, inte bindande juridisk
rådgivning eller ett generellt undantag för blandad data. Den aktuella hybridlistan är ett temporärt söksvar, inte en beständig nationell
blanddatabas. Exakt källidentitet deduplicerar kandidater utan att kopiera
indexets sökklassificering till kanoniska platser. Kanoniska platser läggs till
individuellt genom användarens val och den ordinarie verifierade Geoapify-vägen,
inte genom systematisk import av sammanslagna kataloger. Ingen ny publik
platskatalog införs. Denna avgränsning är inte ett bevis för att Geoapify-fält
är oberoende av OSM eller för att alla framtida uttag är oväsentliga. Om en
beständig blanddatabas, systematiska uttag, bulkimport eller publik katalog
införs krävs en ny bedömning av den ändrade användningen;
se [ODbL §4.6](https://opendatacommons.org/licenses/odbl/1-0/),
[OSMF:s collective database-vägledning](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Collective_Database_Guideline_Guideline)
och [Geoapifys villkor](https://www.geoapify.com/terms-and-conditions/).
Inga interna plats-ID:n, användarstyrda platsurval, grupprelationer eller
användaruppgifter får exporteras. Om källbearbetningen ändras till att
tillföra externa fakta eller materiell licensosäkerhet kvarstår ska frågan
omprövas innan berörd aktivering.

## Blandade områden och deduplicering

En och samma sökning får innehålla exempelvis:

- `Värmdö kommun` som `boundary`;
- `Skärgårdsvägen 8` som `point`.

Varje område söks enligt sitt eget läge. Svaren sammanförs och dedupliceras på provider + provideridentitet så att samma verkliga matställe bara visas en gång även om det matchar både kommunen och adressradien. Matchande områdesetiketter får följa med som presentationsmetadata, men de ändrar inte platsens kanoniska identitet.

## Karta

MapLibre har separata lager för:

- Polygon/MultiPolygon för verifierade boundaries;
- cirklar och centrum för punktområden;
- matställespins och klustring ovanpå båda.

Kartans viewport inkluderar boundarygeometrins koordinater. Om en redan sparad boundary kan användas för providersökning men dess kartgeometri tillfälligt inte kan hämtas, ska sökningen fortsatt fungera och UI:t får visa en neutral varning om att gränsen inte kunde ritas.

## Read-model och säker rullning

`get_group_app_state_v5i(uuid)` kompletterar gruppens `searchAreas` med `searchMode` och `resultType`. Klienten får falla tillbaka till `get_group_app_state_v5h(uuid)` endast när v5i uttryckligen saknas; äldre payloads normaliseras till `point`.

`replace_group_search_settings(uuid,jsonb,integer)` behåller sin publika signatur och servervaliderar medlemskap, owner/admin-roll, aktiv grupp, max fem områden, provideridentitet, koordinater, `searchMode` och tillåtna resulttyper.

## Demo och exempelgrupp

Demo använder lokal deterministisk Polygon/MultiPolygon och point-in-polygon endast för att efterlikna samma produktflöde utan externa anrop. Detta är test-/presentationslogik och får inte flyttas till live-klienten som auktoritativ geografifiltrering.

Exempelgruppen ska innehålla både ett kommunboundary och en adresspunkt så 360 px, desktop, mixed-mode-resultat, deduplicering och kartlager kan granskas utan live-provider eller databasändring.

## Drift

Migrationen är separat från merge och publicering. Efter separat godkänd databasdriftsättning ska:

1. `supabase/production-preflight.sql` och `supabase/production-preflight-search-boundaries.sql` köras skrivskyddat;
2. PostgREST schema-cache laddas om;
3. autentiserad live-läsning verifiera v5i;
4. live-smoke täcka minst boundary, point och en blandad sökning;
5. ett befintligt historiskt sökområde verifieras fortsatt vara `point`.

### Gemensam presentation av hybrida sökträffar (#529)

Fristående OSM-träffar och Geoapify-träffar använder samma produktetiketter,
symbolregler och platsrad. Okända externa kökstaggar visas inte som råtext;
sökbeviset behålls separat och får inte skapa påståenden om menyn eller nya
sparade platsfakta. Direkta träffar har ingen källspecifik förklaringsrad.
Indirekt relevans kan förklaras med en neutral, källoberoende hjälprad.
Källhänvisning ligger kvar på gemensam yta. Kartan använder fortsatt sina
gemensamma typmarkörer. Verifiering vid val och det kanoniska skrivflödet
är oförändrade.
