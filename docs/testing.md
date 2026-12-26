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
| Samtidighet i databasen                                                           | Racetest i separata sessioner                                  | `scripts/*-race.sh`                             |
| OSM-indexets underhåll och sökfunktioner                                          | Kontrakt mot engångs-PostGIS                                   | `scripts/osm-index-*-test.py` och röktest i SQL |
| Användarflöden över routing och flera komponenter                                 | Browsertest i exempelgrupp, demo och mockat live-läge          | Playwright i `tests/e2e`                        |
| Hur en vy ser ut                                                                  | Granskning, inte regressionsgrind                              | `tests/visual-review` enligt `visual-review.md` |
| Workflows och CI                                                                  | Statisk kontroll och ett fåtal invariantvakter                 | se nedan                                        |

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
- **Inga nya källtextkontroller.** Ett test får inte läsa kod, SQL eller YAML
  med `readFileSync` eller `Bun.file` och kontrollera innehållet med
  `toContain`, `toMatch` eller liknande. Sådana tester faller vid formatering
  och omskrivning men missar fel i beteendet. För SQL är de dessutom
  vilseledande: en migration är frusen när den har mergats, och en senare
  `CREATE OR REPLACE` ändrar funktionen utan att det gamla testet märker något.
- Undantag gäller bara invariantvakter där ett beteendetest inte är praktiskt
  möjligt och där en tyst ändring vore en säkerhetsrisk:
  - att CSRF-middlewaren finns kvar i rätt ordning
    (se [server-functions-and-csrf.md](./security/server-functions-and-csrf.md));
  - att actions är pinnade till commit-SHA och att jobb kör på GitHub-hostad
    `ubuntu-24.04`;
  - grindar i workflows som rör staging- eller produktionshemligheter:
    bekräftelseinput, exakt SHA, environment och att migrationer inte
    appliceras utanför det godkända flödet.

  Ett nytt undantag läggs till i listan i samma PR, med motivering.

- Inga DOM-snapshots eller stora objekt-snapshots. De uppdateras slentrianmässigt
  och skyddar ingenting.
- Inga pixelbaslinjer för skärmbilder. Visuell granskning sker enligt
  `visual-review.md`.

## Omfattning

Varje ändrat beteende ska ha minst ett test på den lägsta nivå som kan
falsifiera det.

- **Buggfix:** skriv först ett test som faller och reproducerar felet, och
  rätta sedan koden.
- **Ny eller ändrad RPC, policy, grant eller trigger:** pgTAP med det positiva
  fallet och minst ett negativt fall (fel grupp, inte medlem, inaktivt
  medlemskap, `anon`).
- **Ändrat användarflöde:** e2e för huvudvägen och den viktigaste felvägen. Testa
  både exempelgrupp och live-läge när beteendet skiljer sig.
- **Copy eller styling utan beteendeändring:** inget nytt test. Granska renderat
  enligt `visual-review.md`.
- **Ändrat beteende uppdaterar befintliga tester** i stället för att lägga till
  parallella. Borttaget beteende tar bort sina tester i samma PR.
- **Ett test som tas bort av annat skäl** kräver att PR:en anger vad som
  ersätter täckningen.

Det finns ingen täckningsprocent som grind. En sådan är lätt att uppfylla med
tester som inte prövar något. Granskningen frågar i stället om testet faller
när koden går sönder.

## Struktur och återanvändning

- **Namnge efter produktyta och flöde**, till exempel Hem, Matställen, Ställe,
  Besök, Min matresa, Grupp, Konto och Platsunderhåll, inte efter Issue, paket
  eller version. Lägg nya tester i den befintliga filen för ytan när en sådan
  finns. Ett Issue-nummer får stå i testtiteln när det hjälper spårbarheten.
- **Kopiera inte hjälpfunktioner mellan specar.** Delade e2e-hjälpare ligger i
  `tests/e2e/helpers/`. Behövs en hjälpare i en andra fil flyttas den dit.
- **Typa live-mockar** mot de genererade Supabase-typerna eller domäntyperna, så
  att ett ändrat RPC-svar blir ett typfel i `typecheck:e2e` i stället för ett
  test som fortsätter mot ett gammalt format.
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
- Skriv inga skärmbilder från e2e-regressionen. Bilder för granskning hör hemma
  i visual review.
- **Instabila tester är fel.** CI:s enda retry för browsertester är ett skydd,
  inte en lösning. Ett test som klarar sig först vid retry åtgärdas eller
  rapporteras i ett Issue. Använd aldrig skip, längre timeout eller fasta
  väntetider för att få grönt.

## När körs vad

- **Under iteration:** riktade kontroller lokalt, normalt
  `bun run verify:changed` och för UI de berörda e2e-filerna.
- **Draft-PR:** ingen kandidat-CI.
- **Redo PR:** hela kandidat-DAG:en enligt filklassificeringen i
  `scripts/repo-tools.mjs`. Kontrakt som rör en ändrad del körs alltid, och
  `CI / required` är den enda mergegrinden. Ett test som inte ingår i den
  grinden skyddar inte `main`.
- **`main`:** statisk gate och staging-deploy.

Detaljerna och de exakta jobben finns i `DEVELOPMENT.md`.

## Granskning av tester

Den som granskar en PR, människa eller agent, kontrollerar för varje tillagt,
ändrat eller borttaget test:

1. Faller testet om beteendet går sönder? Föreställ dig en rimlig bugg och
   avgör om testet skulle fånga den.
2. Prövar det nuvarande kod, och inte en historisk fil eller en egen kopia av
   logiken?
3. Ligger det på lägsta nivå som kan fånga felet?
4. Finns täckningen redan någon annanstans?
5. Följer namn och placering produktytan, och används delade hjälpare?
6. Har nya källtextkontroller, snapshots, fasta väntetider eller skip tillkommit?
7. Anger PR:en vad som ersätter borttagen täckning?

Befintliga tester som bryter mot reglerna ovan är inte förebilder. Rätta dem när
de berörs, eller ersätt dem med ett starkare test.
