# Teststrategi

Det här dokumentet äger Matrundans teststrategi: vilken sorts test som hör hemma
var, hur mycket som ska testas och vad som gör ett test värt att behålla. Exakta
kommandon och CI-jobb finns i [DEVELOPMENT.md](../DEVELOPMENT.md), och när
verifiering sker i leveransflödet beskrivs i
[development-workflow.md](./development-workflow.md#6-verifiering-och-ci).
Renderad UX-granskning ägs av [visual-review.md](./visual-review.md).

Koden skrivs och granskas till stor del av agenter. Testerna ska därför vara
den del som säger emot: de ska falla när beteendet går sönder och annars vara
tysta, snabba och billiga att underhålla. Ett test som bara bekräftar att koden
ser ut som den gör är kostnad utan skydd.

## Välj lägsta nivå som kan fånga felet

| Vad som ändras                                                                    | Testnivå                                                       | Verktyg                                         |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------------- |
| Ren domän-, presentations- och sökningslogik                                      | Enhetstest via modulens publika funktioner                     | `bun test`                                      |
| Provider- och serveradaptrar (Geoapify, OSM, push)                                | Enhetstest med fake vid systemgränsen, aldrig riktiga nätanrop | `bun test`                                      |
| RLS, RPC-behörighet, grants, gruppisolering, minimering, constraints och triggers | Beteendetest mot den migrationsbyggda lokala databasen         | pgTAP i `supabase/tests`                        |
| Att låtsasbackendens svar har samma format som databasens läsmodeller             | Kontraktstest mot den migrationsbyggda lokala databasen        | `bun test` i `tests/contract`                   |
| Samtidighet i databasen                                                           | Racetest i separata sessioner                                  | `scripts/*-race.sh`                             |
| OSM-indexets underhåll och sökfunktioner                                          | Kontrakt mot engångs-PostGIS                                   | `scripts/osm-index-*-test.py` och röktest i SQL |
| Användarflöden över routing och flera komponenter                                 | Browsertest i exempelgrupp, demo och mockat live-läge          | Playwright i `tests/e2e`                        |
| Hur en vy ser ut                                                                  | Granskning, inte regressionsgrind                              | `tests/visual-review` enligt `visual-review.md` |
| Workflows och CI                                                                  | Statisk kontroll och ett fåtal invariantvakter                 | se nedan                                        |

Två katalogtester täcker nya funktioner utan att något behöver läggas till:
`security-definer-functions.test.sql` för databasens funktioner och
`server-functions-auth.test.ts`, som anropar varje serverfunktion utan
inloggning. En serverfunktion som avsiktligt är öppen listas där med motivering.
Arbetsflödenas invariantvakter finns i `workflow-invariants.test.ts`.

Lägg presentationslogik i rena funktioner och håll komponenterna tunna, som i
`location-presentation.ts` och `place-data-report-view.ts`. Då testas varianter
av ett tillstånd snabbt med enhetstester, och e2e behövs bara för själva flödet.

Ett e2e-test ska motivera sig som ett användarflöde. Om samma sak kan bevisas
med ett enhetstest eller pgTAP ska den bevisas där.

## Testa beteende, inte källtext

- Testa det som går att observera: returvärden, renderat innehåll via roller och
  namn, databasens svar och fel för en viss användare.
- Mocka bara vid systemgränser: nätverk, klocka, slump och externa tjänster.
  Mocka inte modulens egna delar.
- **Inga nya källtextkontroller utanför undantagen nedan.** Ett test får inte
  läsa kod, SQL eller YAML med `readFileSync` eller `Bun.file` och kontrollera
  innehållet med `toContain`, `toMatch` eller liknande. Sådana tester faller vid formatering
  och omskrivning men missar fel i beteendet. För SQL är de dessutom
  vilseledande: en migration är frusen när den har mergats, och en senare
  `CREATE OR REPLACE` ändrar funktionen utan att det gamla testet märker något.
- Undantagen är invariantvakter där ett beteendetest inte är praktiskt möjligt
  och där en tyst ändring vore en säkerhetsrisk:
  - att CSRF-middlewaren finns kvar i rätt ordning. Säkerhetsdokumentet
    [server-functions-and-csrf.md](./security/server-functions-and-csrf.md)
    äger dessutom kravet på riktade cross-origin-tester när origins, proxy eller
    autentisering ändras;
  - att actions är pinnade till commit-SHA och att jobb kör på GitHub-hostad
    `ubuntu-24.04`;
  - grindar i workflows som rör staging- eller produktionshemligheter:
    bekräftelseinput, exakt SHA, environment och att migrationer inte
    appliceras utanför det godkända flödet.

  En workflowkontroll avser den verksamma konfigurationen i det berörda jobbet,
  helst via parsad YAML. Den visar att villkoret faktiskt styr körningen; att en
  bekräftelseinput bara deklareras räcker inte. Ett nytt undantag läggs till i
  listan i samma PR, med motivering.

- Inga DOM-snapshots eller stora objekt-snapshots. De uppdateras slentrianmässigt
  och skyddar ingenting.
- Inga pixelbaslinjer för skärmbilder. Visuell granskning sker enligt
  `visual-review.md`.

## Omfattning

Varje ändrat beteende ska ha minst ett test på den lägsta nivå som kan
falsifiera det.

- **Buggfix:** när felet går att observera automatiskt skrivs först ett test
  som faller och reproducerar felet, på lägsta nivå som fångar det. Sedan rättas
  koden. Ett fel i ren söklogik testas via modulens publika funktion. Om ett sent
  svar skriver över en nyare sökning styrs svarsordningen vid systemgränsen och
  testet ligger där tillståndet hanteras. Playwright behövs först när felet
  uppstår i samspelet mellan komponenter. En rent visuell avvikelse utan stabilt
  mätbart villkor kräver i stället en dokumenterad reproduktion före rättningen
  och en renderad kontroll efter, enligt `visual-review.md`.
- **Ny eller ändrad RPC, policy, grant eller trigger:** pgTAP med det positiva
  fallet och negativa fall för de gränser ändringen berör. För gruppbunden data
  försöker en inloggad användare med åtkomst till grupp A nå ett befintligt
  objekt i grupp B. En läsning ska då inte ge något data, och en nekad skrivning
  ska lämna tillståndet oförändrat. Gäller ändringen en roll prövas även fel roll
  i rätt grupp. `anon` räcker inte som enda negativa fall, eftersom grants kan
  stoppa anropet innan behörighetskontrollen nås. Ingen full kombinationsmatris
  behövs.
- **Ändrat användarflöde:** e2e för huvudvägen och den viktigaste felvägen. Testa
  både exempelgrupp och live-läge när beteendet skiljer sig.
- **Copy eller styling utan beteendeändring:** inget nytt test. Uppdatera
  berörda locators och granska renderat i telefonvy enligt
  `visual-review.md`. Mätbara krav, som 360 px utan horisontell overflow,
  fortsätter att testas.
- **Ändrat beteende uppdaterar befintliga tester** i stället för att lägga till
  parallella. Borttaget beteende tar bort sina tester i samma PR.
- **Ett test som tas bort av annat skäl:** PR:en anger för varje beteende som
  testet skyddade vilket nytt eller befintligt test som täcker det, eller varför
  ingen relevant täckning försvinner, till exempel en dubblett eller en
  textkontroll som inte prövade nuvarande kod. Skriv inte ett nytt test bara för
  att ersätta ett meningslöst. Säkerhet och gruppisolering är undantaget: där ska
  ett beteende- eller katalogtest finnas senast i samma PR som kontrollen tas
  bort. Att kontrollen läser en inaktuell migration räcker inte som motivering.

Det finns ingen täckningsprocent som grind. En sådan är lätt att uppfylla med
tester som inte prövar något. Granskningen frågar i stället om testet faller
när koden går sönder.

## Struktur och återanvändning

- **Namnge efter produktyta och flöde**, inte efter Issue, paket eller version.
  E2e-filerna ligger i `tests/e2e/<yta>/`: `hem`, `matstallen`, `stalle`,
  `besok`, `min-matresa`, `grupp`, `konto`, `platsunderhall`, `gemensamt` för
  beteenden som gäller hela appen och `verktyg`, med filnamn efter flödet. Lägg nya tester i den befintliga filen för flödet när en
  sådan finns. Ett Issue-nummer får stå i testtiteln när det hjälper
  spårbarheten.
- **Märk tester med taggar i stället för att lista filer.** `@karta` märker de
  e2e-tester som kör kartan i WebKit och desktop när kartkod ändras
  (`bun run test:map:cross-browser`).
- **Kopiera inte hjälpfunktioner mellan specar.** Delade e2e-hjälpare ligger i
  `tests/e2e/helpers/`. Behövs en hjälpare i en andra fil flyttas den dit.
- **Mocka live-läget med `mockLiveBackend`** i `tests/e2e/helpers/live-backend.ts`
  och bygg svaren med `groupState`, `groupPlace` och de andra byggarna där. De
  använder samma typer som appen tolkar svaren med, så ett ändrat RPC-svar blir
  ett typfel i `typecheck:e2e` i stället för ett test som fortsätter mot ett
  gammalt format. Sessionen läggs med `seedLiveSession`. Testspecifika svar, till
  exempel på en mutation, skickas som `rpc`-handlers.
- **Typerna för läsmodellernas svar härleds från zod-schemana** i
  `src/lib/matrundan/read-model-schema.ts` och `practical-info.ts`.
  Kontraktstestet `tests/contract/read-model.test.ts` kör de riktiga
  funktionerna och kräver att svaren följer schemat, att inga okända fält
  skickas och att varje fält förekommer med ett värde. Ändras ett svar läggs
  fältet in i schemat och testdatan i `read-model.sql`. Ett fält som appen inte
  läser, eller som testdatan inte kan ge, listas i testet med motivering.
- **Referera till exempelgruppen via namngivna värden** från exempeldatan när
  sådana finns, i stället för att kopiera namn och texter in i testet.
  Exempelgruppen är ett produktkontrakt, och testerna ska följa det.
- **pgTAP-tester bygger syntetiska användare, grupper och ställen** och får
  aldrig bero på live-data. Använd delade fixturfunktioner när de finns.
- **Använd rollbaserade locators** (`getByRole`, `getByLabel`). Lägg bara
  upprepad navigering i små hjälpfunktioner; ingen full page-object-arkitektur.
- **Kontrollera 360 px utan horisontell overflow** i huvudflöden, eftersom
  regeln är en produktinvariant.

## Snabbhet och determinism

- Enhetstester startar inga servrar och gör inga nätanrop.
- Använd fast klocka och fasta data när resultatet beror på tid eller slump.
- Vänta på tillstånd (`expect(...).toBeVisible()`, `expect.poll`), aldrig på
  fasta tider (`waitForTimeout`, `sleep`).
- Regressionstesterna i `tests/e2e` skriver inga skärmbilder. Riktade bilder
  under fokuserad granskning är tillåtna enligt `visual-review.md`, men de hör
  inte hemma i regressionen.
- **Instabila tester är fel.** CI:s enda retry för browsertester är ett skydd,
  inte en lösning. Ett test som klarar sig först vid retry åtgärdas eller
  rapporteras i ett Issue. Använd aldrig skip, längre timeout eller fasta
  väntetider för att få grönt.

## När verifiering sker

Under iteration körs de riktade kontroller som kan falsifiera ändringen, normalt
`bun run verify:changed` och de berörda e2e-filerna. Ett test skyddar bara
`main` om det körs i kandidat-CI:n som summeras av `CI / required`. Ett nytt
slags test kopplas därför in där i samma PR.

Vilka jobb som körs och när beskrivs i [DEVELOPMENT.md](../DEVELOPMENT.md). Vad
som krävs före merge, utöver grön CI, beskrivs i
[development-workflow.md §6–7](./development-workflow.md#6-verifiering-och-ci).

## Granskning av tester

Den som granskar en PR, människa eller agent, kontrollerar för varje tillagt,
ändrat eller borttaget test:

1. Faller testet om beteendet går sönder? Föreställ dig en rimlig bugg och
   avgör om testet skulle fånga den. För behörighet: skulle testet falla om den
   berörda kontrollen togs bort?
2. Prövar det nuvarande kod, och inte en historisk fil eller en egen kopia av
   logiken?
3. Ligger det på lägsta nivå som kan fånga felet?
4. Finns täckningen redan någon annanstans?
5. Följer namn och placering produktytan, och används delade hjälpare?
6. Omfattas varje ny källtextkontroll av ett namngivet undantag, och varför är
   ett beteendetest opraktiskt? Har snapshots, fasta väntetider eller skip
   tillkommit?
7. Anger PR:en för borttagen täckning vilket test som täcker beteendet, eller
   varför ingen relevant täckning försvinner?

Befintliga tester som bryter mot reglerna ovan är inte förebilder. Rätta dem när
de berörs, eller ersätt dem med ett starkare test.
