# Visuell och UX-granskning

Det här dokumentet beskriver hur renderade GUI-ändringar granskas innan de rapporteras som färdiga eller mergas. Det kompletterar `docs/development-workflow.md` och ersätter inte kodgranskning, tester, CI eller användarens granskningsbeslut.

Produktnära UX-, interaktions- och copyprinciper finns i [ux-principles.md](./ux-principles.md) och används som granskningsgrund för besluten som bedöms här.

Målet är att uppenbara problem som dubletter, rörig hierarki, spacing, felplacerade knappar, trunkering och overflow ska upptäckas av agenten **före** användarens manuella granskning, utan att varje liten ändring blir en tung eller dyr testkörning.

## Designutforskning

Vid större UX-förändringar eller öppna frågor om struktur, hierarki, interaktion
och presentation ska agenten utforska alternativen självständigt innan det
första förslaget visas.

- Ange vilka befintliga mönster i Matrundan som passar uppgiften. Utmana dem
  när det finns goda skäl.
- Vid större UX-förändringar, nya designmönster eller återkommande designproblem,
  använd aktiv webbsökning utifrån en konkret fråga. Undersök jämförbara
  produkter, UX-riktlinjer, forskning och copy. Granska visuella referenser
  när det är relevant och möjligt. Hämta inspiration från andra tjänster och
  skriv med Matrundans röst.
- Återanvänd aktuellt underlag från ärendet. Ange kort relevanta källor och
  skilj verifierade observationer från antaganden. Om åtkomsten är begränsad,
  ange vad som saknas så att en annan agent kan komplettera vid behov.
- När flera väsentligt olika lösningar är rimliga, jämför dem med samma
  representativa innehåll. Pröva visuella vägval i tillfälliga renderade
  mobilskisser med de variationer som kan påverka beslutet. Jämför interaktioner
  och flöden steg för steg med en klickbar skiss eller en beskrivning. Ta med
  hur användaren går tillbaka, avbryter och kommer vidare efter fel.
- Bedöm helheten och rekommendera en lösning. När användaren behöver avgöra
  produktinriktning, viktiga avvägningar eller personliga preferenser, visa de
  starkaste alternativen sida vid sida med rekommendationen och motivera valet.

Håll tillfälliga skisser utanför produktkoden. Om lösningen introducerar ett
återanvändbart mönster eller skapar inkonsekvenser mellan vyer, föreslå hur
det kan följas upp utan att bredda uppdraget.

Anpassa insatsen efter uppgiften. Mindre justeringar inom ett etablerat mönster
kräver normalt ingen referensstudie eller alternativa renderingar. Vid rena
copyfrågor kan formuleringar jämföras direkt i text.

## Grundprincip: proportionerlig granskning

Alla ändringar som påverkar renderat GUI ska få någon form av renderad kontroll. Omfattningen beror på ändringens risk.

### Nivå 1 – visuell smoke check

Används för **alla GUI-ändringar**, även små visuella korrigeringar.

Minimikrav:

- rendera den eller de berörda states/routes som faktiskt ändrats;
- kontrollera minst relevant telefonvy (393 × 852, se [Viewportar och skärmbilder](#viewportar-och-skärmbilder));
- lägg till smal 360 px när bredd, radbrytning, avkortning eller tryckytor kan påverkas;
- lägg till desktop när layout, hierarki eller komponentplacering påverkas där;
- bedöm först helhetsintrycket. Vad ser användaren först, vad verkar gå att
  göra och känns vyn sammanhållen och genomarbetad? Granska visuell hierarki,
  typografi, proportioner, linjering, avstånd, upprepningar och konkurrerande
  handlingar med relevanta variationer i innehållet. Kontrollera avkapad text,
  overflow, läsbarhet, kontrast, tryckytor och tillgängliga namn där det är
  relevant. Säkerställ att information går att uppfatta även utan färg.
  Åtgärda tydliga brister inom uppdraget före överlämning och lyft kvarvarande
  relevanta avvägningar.
- **copy:** kontrollera om texten låter som användarens värld eller som den interna modellen, om etablerade produktord är konsekventa och om system- eller administrationsspråk kan ersättas av situation, handling eller konsekvens;
- använd temporära screenshots under iteration i stället för GitHub Actions-artifacts.

Snabbkommandot kör endast den generiska route-capture-specen och hoppar över den extra produktionsbuilden:

```bash
bun run test:visual-smoke -- /matstallen?demo=1
```

Standard är telefonprofilen. Flera berörda routes kan anges. Lägg till smal 360 px och desktop när relevant:

```bash
bun run test:visual-smoke -- /matstallen?demo=1 /matstallen/p7?demo=1 --narrow --desktop
```

`--hd` ger pixeltäthet 2 för bilder som ska visas för en människa och `--full-page` lägger till en helsidesbild för överblick.

Kör inte hela visual-review-matrisen bara för att en enda knapp, rad eller lokal komponent har ändrats.

### Nivå 2 – UX-flödeskontroll

Används när ändringen påverkar **interaktion eller en användarresa**, exempelvis dialoger, sheets, formulär, navigering eller val som ändrar nästa state.

Nivå 2 innehåller nivå 1 och dessutom:

- klicka igenom just det ändrade flödet med Playwright eller motsvarande browserkontroll;
- kontrollera relevanta mellanlägen, öppna/stäng, tillbaka, fokus och viktiga fel-/tomlägen;
- kontrollera att primär och sekundär handling är begriplig och att användaren inte tappar kontext;
- ta riktade screenshots av states där en visuell bedömning behövs;
- kör fokuserade E2E-tester före bred browsermatris.

Riktade screenshots får skapas inne i det fokuserade testet eller med den generiska route-capture-specen när state kan nås direkt. De behöver inte sparas som GitHub-artifact.

### Nivå 3 – full UX-review av större huvudflöde

Används för större ändringar av layout, informationshierarki, responsivitet eller huvudflöde.

Nivå 3 innehåller nivå 1–2 och dessutom:

- telefon, smal 360 px och desktop;
- kort och långt innehåll samt relevanta tom-/fulla states;
- demo/exempelgrupp och autentiserat live-läge när det är tillgängligt och relevant;
- strukturerad persona-/perspektivgranskning;
- tydligt granskningsunderlag i chatten och användarens uttryckliga mergegodkännande;
- Lovable-konsultation, Lovable-synk eller Lovable-preview **endast** när användaren uttryckligen har begärt Lovable.

Nivå 3 är alltså inte ett skäl att använda Lovable. Repots browserkontroller, temporära screenshots och vid behov GitHub-artifacts är standardvägen.

## Persona-/perspektivgranskning

Personor används som ett **analyslager på den valda kandidaten**. Alternativa
lösningar utforskas vid behov tidigare enligt avsnittet om
[designutforskning](#designutforskning). Personorna ska ge konkreta
observationer och konflikter mellan behov.

För större huvudflöden används normalt minst följande perspektiv:

1. **Ny användare** – förstår personen vad vyn handlar om, vad som är viktigast och nästa naturliga handling utan förkunskap?
2. **Van gruppmedlem** – går den vanligaste gemensamma uppgiften snabbt, tydligt och utan onödiga steg, upprepningar eller konkurrerande CTA:er?
3. **Engagerad/power user** – fungerar vyn med mer historik, fler ställen och mer data utan informationsöverlast, ineffektivitet eller tappad överblick?

Persona-review ska avslutas med konkreta fynd, till exempel:

- vad som var självklart respektive oklart;
- var information eller handlingar dubblerades;
- om någon CTA konkurrerade med huvuduppgiften;
- om mer data gjorde vyn rörig;
- vilken korrigering som rekommenderas före användargranskning.

## Kostnad, lagring och körtid

GitHub Free-kvoter, runnerkapacitet och externa verktygskrediter är faktiska projektbegränsningar. Visuell kvalitet ska därför inte lösas genom att lagra varje iterations screenshots, köra hela browsermatrisen efter varje liten ändring eller använda Lovable utan uttrycklig begäran.

Följ dessa principer:

- temporära lokala/Codex-screenshots är förstahandsval under implementation;
- katalogen `visual-review/` är git-ignorerad och fungerar som tillfällig arbetsyta;
- **Visual review artifacts** är opt-in och reserveras främst för färdigare kandidater och större visuella ändringar där beständigt granskningsunderlag ger värde;
- behåll kort artifact-retention;
- spara inte traces eller videos som standard;
- börja med en eller ett fåtal berörda routes/states;
- kör bredare verifiering först när kandidaten stabiliserats;
- använd inte en full cross-browser-matris för en lokal visuell korrigering utan konkret risk;
- använd inte Lovable för konsultation, implementation, synk eller preview om användaren inte uttryckligen har bett om det.

Det snabbaste testet som kan falsifiera den aktuella visuella hypotesen ska köras först. En screenshot som visar att en knapp fortfarande ligger fel är mer värdefull i den iterationen än att först vänta på hela verifieringspaketet.

## När krävs full nivå 3-grind?

Full nivå 3-grind krävs normalt när en ändring påverkar:

- layout, informationshierarki eller responsivitet på en större yta;
- placering eller storlek på återkommande komponenter;
- huvudflöden på mobil eller desktop;
- tomlägen, långa texter eller innehåll som kan orsaka overflow i centrala flöden;
- demo-, exempel- eller livevyer som riskerar att glida isär.

Den krävs normalt inte för ren intern logik, dokumentation, copy utan layoutpåverkan eller osynliga tekniska ändringar. Små GUI-ändringar undantas däremot **inte** från nivå 1.

Nivå 3-grinden är oberoende av Lovable. Om Lovable inte uttryckligen har begärts ska ingen Lovable-kredit förbrukas och ingen Lovable-preview krävas.

## Lovable är opt-in

Lovable får endast användas när användaren uttryckligen ber om Lovable i den aktuella uppgiften. Det gäller samtliga användningssätt: konsultation, Agent mode/implementation, branch-synk och preview.

En formulering som "gör UX-review", "visa mig kandidaten" eller att en ändring råkar vara nivå 3 är inte i sig ett Lovable-godkännande. Använd då repots ordinarie browser-/screenshotflöde.

### Konsultation

När användaren uttryckligen ber att bolla UX med Lovable ska Lovable konsulteras i Plan mode innan den visuella lösningen låses, om verktyget är tillgängligt. Redovisa tydligt om konsultationen inte kunde genomföras.

### Implementation på PR-branchen

När användaren uttryckligen ber Lovable implementera visuell UX:

1. utgå från verifierad aktuell `main` och skapa en dedikerad featurebranch;
2. öppna eller förbered en draft-PR från samma branch;
3. välj exakt PR-branchen i Lovable;
4. verifiera branchens namn och aktuella head-SHA innan Lovable får skriva kod;
5. låt Lovable använda Agent mode endast inom det godkända visuella scopet;
6. granska Lovables diff och för därefter kandidaten genom normal PR- och verifieringsprocess.

Använd inte interna eller odokumenterade variantbegrepp som huvudflöde. Om rätt branch inte kan väljas eller verifieras ska Lovable inte skriva kod. Gå inte tyst över till egen full UX-implementation när användaren uttryckligen bett Lovable implementera.

Samla iterationer till en sammanhållen kandidat och experimentera inte direkt på `main`. En branch innebär inte automatiskt en isolerad databas.

## Nivå 3-grind före merge

För nivå 3/större visuella ändringar är följande mergekrav:

- exakt PR-branch och aktuell head-SHA är dokumenterade;
- telefon, smal 360 px och desktop är granskade;
- relevanta states samt demo/exempelgrupp och live är jämförda när relevant och möjligt;
- persona-/UX-fynd är redovisade;
- användaren har fått ett tydligt granskningsunderlag och konkreta manuella teststeg i chatten;
- användaren har uttryckligen godkänt merge efter granskningen.

När användaren uttryckligen har begärt Lovable tillkommer:

- samma PR-branch vald i Lovable;
- Lovable-synken verifierad mot aktuell PR-head;
- aktuell Lovable-previewlänk lämnad i chatten;
- användaren har fått möjlighet att granska just den previewn före merge.

Om Lovable har begärts men branch, synk eller preview inte kan verifieras ska kandidaten inte markeras redo för merge på basis av Lovable-granskningen. Om Lovable inte har begärts används repots browserkontroller och screenshots/artifacts i stället och Lovable är inte en blockerare.

Preview och screenshots är granskningsunderlag, inte publicering. De ersätter inte diff, tester, browserkontroller eller CI.

## Viewportar och skärmbilder

Samma tre profiler gäller för alla agenter och verktyg. Källan i repot är
`playwright.visual.config.ts`:

| Profil | CSS-viewport | Emulering | Syfte |
| --- | --- | --- | --- |
| `phone` | 393 × 852 | mobil, touch, Android Chrome-UA | Referenstelefon (iPhone 12–16 och Pixel ligger på 390–412 px). Primär mobilvy. |
| `narrow-360` | 360 × 800 | mobil, touch, Android Chrome-UA | Nedre gräns för smala telefoner. Regeln om att inte ha sidledsscroll vid 360 px gäller oförändrat. |
| `desktop-1280` | 1280 × 900 | desktop | Desktopvy. |

**Gå direkt mot appen med profilen** när browsern kan sätta viewport och
enhetsemulering, till exempel Playwrights `browser.newContext({ viewport, isMobile: true, hasTouch: true, userAgent })`
eller `bun run test:visual-smoke`. Då blir media queries som `hover` och
`pointer`, pixeltäthet och user agent rätt. Detta är förstahandsvalet.

**Fånga synligt skärmutsnitt, inte helsida.** En helsidesbild ritar fast UI,
exempelvis nedre navigeringen och toasts, mitt i bilden. Långa bilder skalas
dessutom ned av bildmodeller tills liten text blir svårläst. `tests/visual-review/capture.ts`
tar därför ett skärmutsnitt och, för längre sidor, en kort scrollsekvens
(`<namn>.png`, `<namn>__2.png` …) med cirka en femtedels överlapp. Helsida är
ett uttryckligt tillval för överblick (`--full-page`).

**Pixeltäthet 1** räcker för agentens egna kontroller och håller bildkostnaden
låg. **Pixeltäthet 2** (`--hd`, `VISUAL_REVIEW_SCALE=2`) används för bilder som
visas för en människa och för GitHub-artifacten.

**Reservväg:** kan browsern inte sätta viewport, till exempel en inbyggd
molnbrowser, används `/ux-granskning` med samma tre storlekar. Fotografera då
appramen (`#review-app`) och inte hela sidan. Ramen kan inte emulera touch,
`hover`/`pointer` eller mobil user agent. Pröva sådant beteende med profilerna
ovan eller på en riktig enhet.

Ingen av vägarna ersätter en riktig telefon för skärmtangentbord, touchgester,
mobilbrowserns adressfält och hårdvaru-GPU.

## Browsergranskning och GitHub-artifacts

För interaktiv granskning i en browser som inte kan sätta viewport används det tunna
`/ux-granskning`-skalet på samma stagingpreview som appen. Kort startmetod och
miljögränser finns i [DEVELOPMENT.md](../DEVELOPMENT.md#interaktiv-ux-granskning-i-work).

Repots browserkontroller är standardvägen för renderad granskning. GitHub-workflowen **Visual review artifacts** verifierar först att produktionsbygget lyckas och skapar därefter kompletterande skärmbilder från samma commit i Chromium, i profilerna och formatet under [Viewportar och skärmbilder](#viewportar-och-skärmbilder). Själva bilderna fångas via repots verifierade lokala Vite-server, eftersom Lovables Cloudflare-anpassade produktionsbundle inte är en fristående lokal Node-preview.

Workflowen kan startas på två sätt:

- manuellt med **Run workflow** och valfri branch/ref;
- från en icke-draft PR genom att markera `Skapa visuella granskningsbilder` i PR-mallen.

Den automatiska PR-körningen sker när en PR öppnas, återöppnas eller markeras redo med checkboxen redan markerad, eller när checkboxen ändras från omarkerad till markerad. Vanliga nya pushar till PR-branchen skapar inte en ny screenshot-artifact. Om koden ändras efter den senaste bildkörningen ska en ny artifact begäras uttryckligen med **Run workflow** eller genom att avmarkera och markera checkboxen igen.

Under draft används i första hand `bun run test:visual-smoke -- <routes>` för små iterationer. Den fulla lokala kandidatkontrollen är:

```bash
bun run test:visual-review
```

**Visual review artifacts** kör explicit på GitHub-hostad `ubuntu-24.04` och påverkas inte av den lokala `MATRUNDAN_CI_RUNNER`-override:n. Det håller granskningsgrinden tillgänglig även när den valfria self-hosted-runnern är offline, i linje med ordinarie CI:s runnerkontrakt.

Standardmatrisen fångar följande demosökvägar:

- `/?demo=1`;
- `/matstallen?demo=1`;
- `/matstallen/p7?demo=1`;
- `/min-matresa?demo=1`;
- `/min-matresa/matstallen?demo=1`;
- `/min-matresa/besok?demo=1`;
- `/platsunderhall?demo=1`.

Vid manuell körning kan andra komma- eller radseparerade sökvägar anges. Bilder skapas för telefon 393 × 852, smal 360 × 800 och desktop 1280 × 900 med pixeltäthet 2 och laddas upp som en GitHub Actions-artifact i 5 dagar.

Skärmbilderna är granskningsunderlag, inte golden snapshots. Workflowen gör ingen pixeljämförelse och ska inte användas för att låsa normal responsiv layout.

Om användaren uttryckligen begär Lovable-preview kan den användas som ytterligare manuellt produkt-/UX-underlag enligt opt-in-reglerna ovan. Den ersätter inte browsergranskningen eller CI.

## Manuell och agentbaserad kontroll

För varje GUI-ändring ska reviewkvittot minst ange:

- reviewnivå 1, 2 eller 3;
- vilka routes/states som faktiskt renderades;
- vilka viewportar som granskades;
- om screenshots var temporära eller uppladdade som artifact;
- konkreta visuella/UX-fynd och eventuella korrigeringar;
- vad som inte kunde verifieras.

För nivå 3 läggs även persona-resultat och användarens gransknings-/mergebesked till. Lovable-status, branch/synk och previewlänk läggs endast till när Lovable uttryckligen har begärts; annars anges kort `Lovable: inte begärt`.

Kontrollera att screenshots, artifacts och eventuell Lovable-preview verkligen motsvarar avsedd branch eller commit. Grön CI bekräftar inte visuell kvalitet och ett granskat visuellt underlag bekräftar inte att diffen eller CI är godkänd.

## Leveransgränser

Redovisa separat:

- PR-branch och head-SHA;
- PR och CI samt runnerläge;
- reviewnivå och granskade routes/states/viewportar;
- temporära screenshots respektive GitHub-artifact;
- konkreta UX-fynd och persona-resultat när nivå 3 används;
- Lovable begärt eller inte begärt;
- vald Lovable-branch, verifierad synk och previewlänk endast när Lovable begärts;
- användarens gransknings- och mergegodkännande;
- ej verifierade lägen;
- databas och migration;
- publicering.

`.lovable/plan.md` och tillfällig diagnostik får inte följa med till en färdig PR eller `main` utan uttryckligt godkännande.
