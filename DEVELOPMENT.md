# Matrundan – reproducerbar utvecklingsmiljö

Det här dokumentet är den kanoniska startpunkten för lokal utveckling, Codex och andra beständiga agentmiljöer.

## Runtime

`package.json` anger den exakta Bun-versionen i fältet `packageManager`. Samma version används av GitHub Actions och bootstrap-scriptet. Byt inte package manager och skapa inte en alternativ lockfil.

## Första start

Linux och macOS:

```bash
bash scripts/bootstrap-agent.sh
```

För en miljö som även ska köra mobila Playwright-kontroller:

```bash
bash scripts/bootstrap-agent.sh --with-chromium
```

I ChatGPT Work kan systempaket och Playwrights browser-CDN vara blockerade trots
att checkout, Bun och appserver fungerar. Använd då den opt-in portabla
Work-browsern för en riktad visuell loop:

```bash
bun run test:visual-smoke:work -- /?demo=1
```

Kommandot hämtar Chromium från en versions- och SHA-256-låst GitHub-release till
användarens cache, startar Vite och Playwright i samma exekveringssession och
skriver screenshots till den git-ignorerade katalogen `visual-review/`. Lägg
till `--desktop` efter routen när layouten även behöver granskas vid 1280 px.
Nedladdningen sker endast första gången versionen används och påverkar inte
projektets vanliga dependencies eller GitHub Actions. Den portabla browsern kör
utan browser-sandbox i den isolerade Work-containern och ska endast användas mot
den lokala Matrundan-appen, aldrig för godtyckliga externa webbplatser. Flera
routes körs sekventiellt eftersom Work-browserns enkelprocessläge inte kan
återanvändas säkert mellan parallella testkontexter.

Scriptet är idempotent och gör endast följande:

1. läser den låsta Bun-versionen från `package.json`;
2. installerar eller aktiverar exakt den versionen vid behov;
3. kör `bun install --frozen-lockfile`;
4. installerar Chromium endast när `--with-chromium` används;
5. kör miljökontrollen.

Det ändrar inte `package.json`, `bun.lock`, produktkod eller Git-historik.

## Interaktiv UX-granskning i Work

Öppna `/ux-granskning` direkt på den stabila branchpreview som ska granskas,
eller välj **Testverktyg → UX-granskning** i staging (öppnas i separat flik).
Kontrollera `/api/health` separat mot PR-head före kandidatgranskning.

Välj **Telefon 393 × 852** (förval), **Smal 360 × 800** eller **Desktop 1280 × 900**
med ett klick. Storlekarna är samma som granskningsprofilerna i
[visuell granskning](docs/visual-review.md#viewportar-och-skärmbilder). Kan browsern
sätta viewport och enhetsemulering själv är den direkta vägen förstahandsval.
Uppmätt viewport visas bredvid. Samma iframe med den riktiga appen behåller
navigation och påbörjad inmatning vid storleksbyte. Verktygsfältet har en egen
rad; appytan scrollas separat om den inte ryms. Ingen skalning används.
**Startvy** öppnar Exempelgruppen eller vanliga appen och startar om appytan.

Vid behov: logga in med befintligt stagingkonto via **Logga in i appen** i den
vanliga top-level-fliken på samma origin. Välj sedan Vanliga appen (eller öppna
om den startvyn efter login). Verktyget hanterar inga lösenord, tokens eller
sessioner. Autentisering och gruppbehörigheter är appens ordinarie.
UI-skrivtester får bara göras i särskilt godkända egna stagingtestgrupper.

Work använder `frameLocator("#review-app")` för appens knappar och formulär;
storleksvalen ligger i föräldradokumentet. Fotografera appramen
(`page.locator("#review-app").screenshot()`), inte hela granskningssidan, som
annars mest blir grå yta och kan klippa ramens nederkant. Bilder behövs inte som
mellanled för navigation. Lokal portabel Work-Chromium och `visual-review/` finns kvar
för reproducerbara Playwright-prov och screenshots enligt kommandot ovan.

Servern kräver både local/staging-bygge och motsvarande känd request-origin
från befintlig miljöklassificering. Produktion, okända och blandade miljöer
svarar 404, även vid direkt URL. Länken visas bara i stagingens Testverktyg.
Detta ger riktiga CSS-viewportar, inte Androidemulering: skärmtangentbord,
touchgester, mobilbrowserns chrome och hårdvaru-GPU kräver en riktig enhet.

Produktionsspärren kan integrationsprovas utan driftsättning eller credentials:

```bash
bun run test:ux-review:production
```

Kommandot bygger Cloudflare-artefakten med `MATRUNDAN_ENVIRONMENT=prod` och
isolerade testvärden för externa tjänster. Därefter kör Bun dess riktiga
Worker-`fetch` och TanStack-routning över lokal HTTP: direkt URL, manipulerade
parametrar/headers och HEAD ska ge 404, medan appens rot ger 200. Byggning och
prov körs i följd; kör inte ett annat bygge samtidigt eftersom `.output/` delas.
Det verifierar den produktionsbyggda serverrouten, inte Cloudflares edge-runtime
eller den faktiskt driftsatta adressen. Dessa kontroller hör till en separat
produktionssmoke; att flytta en uttrycklig acceptansgrind dit kräver beslut.

## Codex Cloud

Skapa eller redigera Codex-miljön för repot `emibr678/matrundan` och använd följande inställningar.

Setup script:

```bash
bash scripts/codex-cloud-setup.sh
```

Maintenance script:

```bash
bash scripts/codex-cloud-maintenance.sh
```

Rekommenderade miljöinställningar:

- agent internet access: **Off**;
- extra environment variables: inga krävs för demo, tester eller build;
- secrets: inga krävs för normal implementation och verifiering;
- package manager: använd endast den Bun-version som `package.json` anger;
- cache: återställ efter första aktiveringen av DX1B eller när verktygskedjan ändras inkompatibelt.

Setup-scriptet körs när en ny container förbereds. Det installerar den låsta Bun-versionen, projektets beroenden och Chromium. Det sparar även Bun-sökvägen i `~/.bashrc`, eftersom Codex kör setup och agentarbete i separata shellsessioner.

Maintenance-scriptet körs när en cachad container återanvänds. Det säkerställer aktuell Bun-version, låsta beroenden och en Chromium-version som matchar installerad Playwright.

Lägg inte produktionshemligheter i repot. Codex environment variables är tillgängliga även under agentfasen, medan Codex secrets endast ska användas för setupbehov och inte kan förutsättas finnas när agenten kör appen. Live-testhemligheter införs endast genom ett separat godkänt säkerhetspaket.

Första rökprovet i en ny Codex-miljö ska vara en läs- och verifieringsuppgift utan filändringar:

```text
Kör bun run doctor och bun run verify:changed. Ändra inga filer. Redovisa exakta kommandon och resultat.
```

## Claude Code (molnsession)

Claude Code i molnet arbetar i checkout-läge och följer samma process, samma
kommandon och samma godkännandegrindar som övriga agenter. `CLAUDE.md` importerar
bara `AGENTS.md`, som fortsatt är enda källan för agentinstruktioner.

Skapa en personlig miljö för `emibr678/matrundan` med följande setup script. Det
återanvänder bootstrap-scriptet och därmed den Bun-version som `package.json`
låser. Claude-miljön har Chromium och Playwright förinstallerade, så
`--with-chromium` behövs inte.

```bash
set -euo pipefail
cd matrundan || { echo "Repokatalogen matrundan saknas – välj emibr678/matrundan i miljön." >&2; exit 1; }
bash scripts/bootstrap-agent.sh
```

Scriptet ska misslyckas tydligt om repot saknas eller bootstrap inte går igenom, i
stället för att tyst hoppa över Bun-versionen och beroendena.

Första rökprovet är detsamma som för Codex: `bun run doctor` och
`bun run verify:changed` utan filändringar.

Om den förinstallerade Chromium inte matchar repots låsta Playwright-version
(`Executable doesn't exist at /opt/pw-browsers/...`) pekar du browserproven mot
den förinstallerade binären i stället för att installera om:

```bash
export MATRUNDAN_WORK_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium
export MATRUNDAN_WORK_CHROMIUM_ARGS='["--headless","--no-sandbox"]'
```

Båda Playwright-konfigurationerna läser variablerna. Den visuella konfigurationen
kör då en worker som standard; ange `--workers=4` för hela den visuella matrisen.

Sessionen tilldelas en egen `claude/…`-branch. Ordinarie CI accepterar den, men
specialiserade workflows kan ha egna branchkrav: i dag gäller det bland annat
OSM-workflows som är bundna till en namngiven branch och workflows som bara körs
från `main`. Om arbetet ska fortsätta på en befintlig, namngiven
branch (till exempel `feature/NNN-…`) anger uppdraget uttryckligen att Claude Code
får pusha dit.

## Exekveringslägen

Repot ska fungera i två agentlägen:

- **Checkout-läge** — lokal utveckling eller Codex med verifierad checkout. Här
  kan de kanoniska kommandona nedan köras före push.
- **Connector-läge** — exempelvis ChatGPT via GitHub-appen utan lokal checkout.
  Här sker läsning och skrivning genom GitHub API och lokala kommandon får inte
  påstås vara körda.

I connector-läge ska relaterade flerfilsändringar normalt batchas genom Git Data
API i en enda checkpoint:

```text
blobs → tree → commit → fast-forward ref
```

Utgå från verifierad aktuell branch/head och dess tree. Skapa inte en commit per
fil när ändringarna hör ihop, och skapa aldrig en no-op-commit enbart för att
starta CI. Håll PR:n draft under API-iteration. Om connectorn saknar en nödvändig
Git Data-operation används minsta möjliga antal filvisa commits och begränsningen
redovisas i PR:n.

Connector-läge ger inte en implicit shellmiljö. GitHub-baserad verifiering används
när repot exponerar en sådan väg; annars ska full CI sparas till en sammanhängande
kandidat i stället för att användas efter varje API-skrivning.

## Kod och namngivning

Följ mönstret i den berörda modulen och återanvänd befintliga domänbegrepp.
Tekniska namn är normalt engelska. Exempel från repot:

- React-komponenter använder PascalCase (`RecentVisits.tsx`), domänmoduler
  kebab-case (`recent-visits.ts`), funktioner camelCase (`recentVisits`)
  och typer PascalCase (`Visit`).
- Databasobjekt använder normalt snake_case (`visit_media.uploaded_by`).
  Nya migrationsfiler följer mönstret `YYYYMMDDHHMMSS_beskrivning.sql`.
  Se [arkitekturen](docs/architecture.md#migrationer) för ändringsregler.

Låt ramverkskrav och lokala konventioner styra undantag. Håll gemensamma
domänregler utanför vyerna och använd befintliga adaptrar. Undvik att skapa
en andra implementation av samma regel eller döpa om orelaterad kod.

## Kanoniska kommandon

Kontrollera miljön:

```bash
bun run doctor
```

Kontrollera alla shellscript:

```bash
bun run check:shell
```

Kontrollera att shadcn/UI-primitiver faktiskt nås från appens entrypoints:

```bash
bun run check:dead-code
```

Kontrollen är avsiktligt smal och snabb. Den fångar oanvända filer under `src/components/ui` utan nätverksåtkomst eller en tung generell analyspipeline.

Formatera endast ändrade filer:

```bash
bun run format:changed
```

Prettier och ESLint är separata kontroller. ESLint analyserar kodregler och arkitekturgränser; Prettier verifierar format utan att köras en andra gång genom ESLint.

Typkontrollera Bun-enhetstesterna och deras importerade produktkod:

```bash
bun run typecheck:unit
```

Typkontrollera Playwright-konfigurationen och browsertesterna:

```bash
bun run typecheck:e2e
```

Verifiera ändrade filer, shellscript, dödkodsskydd, enhetstester, app-, enhetstest- och browsertypning samt produktionsbygge:

```bash
bun run verify:changed
```

Kör den relevanta agentverifieringen, inklusive mobil Chromium när UI har ändrats:

```bash
bun run verify:agent
```

Kör en snabb preliminär mobilkontroll av Playwright-filer som har ändrats eller importerar ändrad kod:

```bash
bun run test:mobile:changed -- --only-changed=origin/main
```

`--only-changed` använder Playwrights beroendegraf och är en snabb heuristik. Den kan missa indirekt berörda E2E-flöden där testet endast navigerar till appen. En färdig UI-kandidat måste därför fortfarande köra hela relevanta mobilsviten.

CI kör browsertesterna mot produktionsbygget i Cloudflares lokala körmiljö
(workerd) i stället för utvecklingsservern. Samma läge kan köras lokalt när ett
test beter sig olika i de två lägena:

```bash
bun run test:mobile:build
```

Kartans WebKit- och desktopmatris körs alltid i redo-CI. Den kan även köras lokalt:

```bash
MATRUNDAN_VERIFY_WEBKIT=1 bun run verify:agent
```

Fulla repoövergripande kontroller finns kvar för releasekandidater:

```bash
bun run verify:full
```

Global skrivande formattering är avsiktligt explicit:

```bash
bun run format:all
```

Cloudflare-artefakten byggs och valideras med:

```bash
bun run cloudflare:build
```

## Serverfunktioner och CSRF

Projektets egen `src/start.ts` ska behålla TanStack Starts CSRF-middleware för alla serverfunktioner. Bearer-token, medlemskap och rollkontroller är separata behörighetsskydd och ersätter inte origin-skyddet.

Det normerande beslutet och verifieringskraven finns i [`docs/security/server-functions-and-csrf.md`](docs/security/server-functions-and-csrf.md).

## Hur ändrade filer bestäms

`scripts/repo-tools.mjs` använder i denna ordning:

1. `MATRUNDAN_BASE_SHA` när det är satt;
2. merge-base mot `origin/main`;
3. föregående commit som reserv.

Dessutom inkluderas staged, unstaged och otrackade filer. Samma klassificering används av lokala kommandon och CI för formattering, lint och val av browsertester.

## CI

Draft-PR använder ingen GitHub-hostad runner för den ordinarie kandidat-DAG:en.
Det översta `classify`-jobbet har draft-/same-repository-grinden och alla övriga
kandidatjobb beror på den. Cloudflare branch-preview är däremot oberoende av
kandidat-CI och kan användas under iteration som **iterationspreview – full CI ej
körd**.

I checkout-läge används under implementation och diagnostik de kanoniska riktade
kontrollerna, normalt `bun run verify:changed` och för UI vid behov
`bun run verify:agent`. I connector-läge hålls PR:n draft och
`/agent fast-verify` används bara när en konkret hypotes eller checkpoint
motiverar GitHub-baserad riktad verifiering; den ska inte köras slentrianmässigt
efter varje push.

När PR:n markeras ready kör **CI** en kandidat-DAG:

- `Quality and contracts`, `Unit tests`, `TypeScript` och `Build` kör
  oberoende och parallellt så flera fel kan synas i samma körning;
- `Supabase type drift` kör när databas-, preflight-, race- eller typfiler
  berörs, även när de bara tas bort, när läsmodellernas schema eller
  kontraktstest i `tests/contract` ändras och när `ci.yml` eller
  klassificeringen i `scripts/repo-tools.mjs` ändras. Jobbet bygger en databas
  från migrationerna och kör typkontrollen, `supabase/tests`,
  produktionspreflighten, kontraktstestet (`bun run test:contract`) och
  race-testerna. `scripts/production-preflight-check.mjs` kör varje del i
  `production-preflight-all.sql` för sig. Varje del måste ge minst en kontroll,
  och varje kontroll måste vara exakt `namn|t`. pgTAP-testerna delar fixturer
  och regler via `\ir helpers/fixtures.psql`;
- `OSM index contracts` kör bara när OSM-indexets underhållskod, röktest eller
  workflows berörs;
- `Staging DB readiness` är read-only och ligger i samma DAG;
- full mobile Chromium körs över två Playwright-shards med oförändrad testsuite; Playwrights ordinarie enda CI-retry behålls för enstaka browserflakiness, medan ett persistent fel fortsatt gör kandidaten röd;
- kartrelaterade kandidater kör dessutom WebKit/iPhone och desktop Chromium;
- **CI / required** summerar alla relevanta resultat och är den kanoniska
  mergekritiska slutsignalen.

På `main` körs samma statiska/kontraktsbaserade gate men den fulla
browserregressionen upprepas inte. När **CI / required** är grön fortsätter samma
workflow direkt till det återanvändbara stagingjobbet för exakt `github.sha`.
Stagingjobbet bygger/deployar exakt aktuell main-SHA och verifierar därefter att
`/api/health` rapporterar samma release-SHA. Normal main→staging använder inte
`workflow_run`.

CI-väntan ska vara state-aware. Följ i första hand **CI / required** för aktuell
head-SHA. Om ett underjobb faller analyseras felet direkt; om PR-head ersätts
slutar den gamla körningen vara beslutsgrund; och om en aktiv körning inte gör
framsteg ska aktuellt jobb/steg diagnostiseras i stället för att fortsätta en
blind sleep/fetch-loop.

Alla normala CI-jobb kör på GitHub-hostad `ubuntu-24.04`. Delad Node/Bun/cache-
setup ligger i `.github/actions/setup-ci`.

`Quality and contracts` kör även actionlint 1.7.12, låst till image-digest, över
alla workflows. Lokalt, med samma digest:

```bash
docker run --rm -e SHELLCHECK_OPTS=--severity=warning -v "$PWD:/repo" -w /repo \
  rhysd/actionlint@sha256:b1934ee5f1c509618f2508e6eb47ee0d3520686341fec936f3b79331f9315667
```

Dependabot följer inte imagen i ett `run`-steg, så den uppdateras manuellt. Byt
version och digest tillsammans i `ci.yml` och här. Kör då också en gång utan
`SHELLCHECK_OPTS` och kontrollera vad varningsnivån döljer; i dag är det bara
SC2016 för Markdown-backticks i stegsammanfattningar.

Databasjobbet kör hela `supabase/tests`, inklusive katalogkontrollen
`security-definer-functions.test.sql` för `SECURITY DEFINER`-funktioner i
`public`, `private`, `osm_search_api` och `osm_staging`:

- `search_path` är uttryckligt satt, saknar `$user` och innehåller bara
  scheman där klientrollerna inte kan skapa objekt (`pg_temp` bara sist);
- ingen funktion kan köras via `PUBLIC`;
- bara funktioner i undantagslistan kan köras av `anon`, angivna med schema,
  namn och argumenttyper.

Ett nytt appschema läggs till i urvalet i samma PR. Kontrollen gäller
funktioner; tabellrättigheter prövas i respektive domäns tester.

### Agent Operations i connector-läge

När GitHub-connectorn inte kan starta `workflow_dispatch` direkt används den
owner-only **Agent Operations**-bryggan via en vanlig Issue-kommentar. Bryggan
accepterar endast en explicit allowlist och tolkar aldrig fri shell- eller
workflowtext.

Tillåtna utvecklings-/verifieringskommandon är:

```text
/agent fast-verify <branch> <40-character-sha> [visual-path]
/agent public-readiness <40-character-main-sha>
/agent staging-db <branch> <40-character-sha> <pr-number> APPLY_STAGING_DB
```

`fast-verify` kräver att angiven branch fortfarande pekar exakt på SHA:n. Den
checkar ut just den kandidaten på GitHub-hostad `ubuntu-24.04`, kör
`verify:changed` och, när UI påverkas, changed mobile Playwright. Om en
`visual-path` anges körs dessutom en riktad visual smoke i telefonprofilen
(393 × 852) för den routen.
Denna väg använder inga produktionshemligheter och har endast `contents: read`.
Full redo-CI och den stabila **CI / required**-gaten krävs fortfarande som mergekvitto för färdig kandidat.

`public-readiness` kräver att SHA:n fortfarande är exakt aktuell `main` och
startar endast repots read-only public-readiness/secret-scan. Den innebär inte
merge-, databas- eller publiceringsgodkännande.

`staging-db` får endast användas efter separat uttryckligt
stagingdatabasgodkännande. Kommandot kräver en öppen PR till `main`, exakt
branch/head-SHA, PR-nummer och den bokstavliga bekräftelsen
`APPLY_STAGING_DB`. Det separata workflowet kräver att alla kandidatkontroller utom
**Staging DB readiness** är gröna för samma PR/SHA. Readiness får vara den enda
blockeraren. Efter den uttryckligt godkända applyn återkörs de felade jobben i
exakt samma CI-run; **CI / required** måste därefter bli grön. Flödet applicerar
endast saknade repomigrationer mot Supabase **Matrundan Staging** och verifierar
migrationshistorik samt den exakta Cloudflare-previewens `/api/health`. Productiondatabas och production-Worker
är inte åtkomliga från den vägen.

GitHub-environmenten `staging` använder samma
`STAGING_SUPABASE_ACCESS_TOKEN` för normal stagingkontroll och den separat
godkända stagingdatabasvägen. Tokenen ska vara projektbegränsad till Matrundan
Staging med **Migrations → Read-write**. Den normala Worker-deployen använder
dock endast tokenen för läsning av migrationshistoriken; skrivning sker endast
i `staging-db`-workflowet efter dess explicita DB-godkännande samt PR-/SHA-/CI-grindar.

Agent Operations-dispatchern själv har `actions: write` enbart för att starta de
tre allowlistade utvecklings-/verifieringsworkflowen. Kommandon accepteras endast
från repositoryägaren på en vanlig Issue, aldrig från PR-kommentarer.

Production ligger fortsatt utanför den generella `/agent`-bryggan. De
kanoniska produktionsgrindarna är i stället de manuella GitHub Actions-workflowen
**Cloudflare prod preflight** och **Cloudflare prod publish** på `main`.

Starta dem via `workflow_dispatch`: direkt genom en connector som uttryckligen
stöder workflow-dispatch, eller via GitHub Actions UI när connectorn saknar den
förmågan. Ingen vanlig Issue används som kommandobrygga, och no-op-commits får
inte skapas för att trigga produktion.

**Cloudflare prod preflight** löser aktuell `main` själv och skapar den inerta
produktionskandidaten. Efter autentiserad smoke och separat uttryckligt
publiceringsgodkännande startas **Cloudflare prod publish** med
`confirmation=PUBLISH_PROD`. SHA och Cloudflare Worker-version kopieras inte
mellan stegen; publish-workflowet löser senaste preflight för exakt aktuell
`main` och verifierar den bundna kandidaten maskinellt. Recoveryoperationer
ingår inte i någon av dessa grindar.

### Releasekontrakt för staging-first

Feature-PR:er ska normalt inte höja `src/lib/matrundan/version.ts` eller skapa en
daterad releasepost i `CHANGELOG.md`. Användarsynlig kod eller migration kräver i
stället en kort svensk releasepunkt i PR-mallens markerade **Releaseunderlag**.
Ordinarie CI läser underlaget från PR-eventet.

När en separat releasekandidat skapas materialiseras valda mergade
releaseunderlag till riktig version, datum, `CHANGELOG.md` och in-app-historik.
Om `version.ts` ändras kräver releasekontrollen en samtidig changeloguppdatering.
En ny release kräver högre semver. En redan materialiserad men **otaggad** kandidat
får kompletteras med oförändrad version endast i sin senaste releasepost; äldre
historik och all annan användarsynlig kod måste vara oförändrade. När versionen
väl fått sin release-tagg får den inte skrivas om. CI behöver full Git-historik
inklusive taggar för den kontrollen. Redan pågående versionerade feature-PR:er
accepteras under övergången men är inte mönstret för nya features.

`Version: inte relevant` används fortsatt endast för dokumentations-, test- och
verktygsändringar utan användarsynlig kod eller migration. Push till `main`
validerar fortsatt den materialiserade releasehistorikens interna konsistens men
kräver inte PR-metadata på nytt.

### Underhåll av det isolerade OSM-indexet (#512)

`scripts/osm-index-maintenance-512.py` förbereder en färsk svensk Geofabrik-PBF
med samma offlineparser som första importen. Utan `--apply` gör den endast en
lokal förberedelse; inget databasanrop. Exempel:

```bash
python3 scripts/osm-index-maintenance-512.py refresh --expected-active 1 --pbf /tmp/sweden.osm.pbf
```

Den manuella workflowen **OSM staging index maintenance** använder samma
skript, exakt angiven checkout-SHA och stagingmiljöns dedikerade
`OSM_STAGING_IMPORT_ACCESS_TOKEN` (projektbegränsad till Matrundan Staging,
SQL-querybehörighet `database_read`/`database_write` enligt aktuell PAT-modell).
Migrationstokenen `STAGING_SUPABASE_ACCESS_TOKEN` får inte återanvändas här:
Management API query gav HTTP 403 i både oktober och november. En skrivskyddad
SQL-preflight körs före nedladdning. En skrivkörning kräver separat uttryckligt
staginggodkännande, motsvarande bekräftelse
(`REFRESH_OSM_STAGING_512`, `ROLLBACK_OSM_STAGING_512`,
`PRUNE_OSM_STAGING_512` eller `DISCARD_OSM_STAGING_512`) och observerad
aktiv generation. Workflowen har även en daglig behovskontroll kl. 03:37 UTC,
men schedule-jobbet är vilande tills separat godkänd stagingaktivering sätter
repo-variabeln `OSM_STAGING_REFRESH_ENABLED=true` på main. Ingen sådan
aktivering ingår i denna PR. Vid lyckad aktivering avvaktar nästa refresh
normalt sju dagar; vid ofärdigt bygge eller gammal snapshot görs ny kontroll
nästa dag. Manuella refreshkörningar kan uttryckligen begära ett tidigare prov.

Hämtning (utan DB-token) och import är separata jobb. Geofabrik har högst tre
försök med backoff/jitter. Range-resume kräver oförändrad stark ETag och längd;
annars hämtas filen om från början. En kontrollerad OSM-only CSV och manifest
med källhash, källtid, antal, parserfingerprint, CSV-hash och ODbL-attribution
sparas som Actions-artifact i högst 14 dagar. En senare körning får återanvända
en matchande artifact från samma workflow/repo/ref; inget privat dataunderlag.
Ett ofärdigt bygge kräver exakt källhash, och saknad/utgången artifact stoppar
jobbet. Importen validerar filen igen innan SQL-anrop. Redan aktiv exakt källa
är no-op. SQL-klienten har högst fem försök för tillfälliga HTTP-/nätfel,
respekterar Retry-After inom retrybudgeten och avbryter vid 401/403. Förlorade
finish-/rollback-svar hanteras under databaslåset genom kontroll av den redan
aktiva kompletta generationen. En verklig sök-RPC kontrolleras i samma
transaktion som pekarbytet; fel gör att bytet rullas tillbaka.
Under PR-iteration kan ett separat godkänt engångsjobb köra exakt granskad
skriptversion med samma miljö och preflight; en sådan trigger är inte produktkod.
Använd kortlivad importtoken och återkalla den när den inte längre behövs.
Förnya den i GitHub Environment `staging`, aldrig i kod eller chatt.

Importen bygger osynligt i en separat generation, i idempotenta batcher om
högst 175 objekt. Samma källhash kan återupptas; en annan källhash får inte
ersätta en ofärdig generation. Före det atomära pekarbytet jämförs antal,
identitetsöverlapp, geografi, kategorier och taggtäckning med aktiv generation.
Fasta referensrestauranger används inte som permanent driftkrav. Gränserna
(18–40 tusen objekt, minst 75 % av föregående antal, max 150 %, minst 65 %
identitetsöverlapp, 350/400 MB databasvakter) är konservativa driftvakter
för dagens svenska index, inte påståenden om naturliga OSM-gränser. Avvikelser
kräver granskning, inte automatisk sänkning av kvalitetskraven.

Behåll aktiv och tidigare versioner; max tre generationer inklusive bygge.
`rollback --expected-active <id> --target <retired-id>` återaktiverar en
komplett tidigare version utan att kopiera eller radera data.
`prune --expected-active <id> --target <oldest-retired-id>` får endast rensa
den äldsta av två pensionerade versioner, tidigast sju dagar efter senaste
pekarbyte. `discard --expected-active <id> --target <building-id>` avlägsnar
en ofärdig import efter separat godkännande. Godkänd automatisk rotation
sker endast efter att nästa färska bundle/PBF är förberedd och validerad.
Om tre generationer finns, varav exakt två pensionerade, och minst sju dagar
har gått sedan senaste pekarbyte, får importen reservera en byggplats genom
att rensa enbart den äldsta pensionerade. SQL kontrollerar källans nyhet,
antal, kapacitet och båda pensionerade versionernas fullständighet först.
Rensning och skapande av bygggeneration sker atomärt under samma lås.
Aktiv och senaste pensionerade bevaras även om den nya importen misslyckas.
En ofärdig generation rensas aldrig automatiskt. Ingen rensning utan ny källa.
En äldre cursor vars generation har rensats behöver starta om sökningen.

CI-jobbet `OSM index contracts` ingår i **CI / required** och körs när
OSM-underhållets skript, röktest eller workflows ändras. Det bygger två
engångsdatabaser i PostGIS från migrationerna och kör sökschemats,
generationernas, cursorns och behörigheternas kontrakt samt offline-felinjektion
och hela underhållstransaktionen inklusive automatisk rotation.
Om retention- eller datakvalitetsvakterna inte håller avbryts uppdateringen;
aktivt index och återställningsversion fortsätter fungera.
Status och färskhet rapporteras i Actions (varning från 14 dagar, kritisk från
21 dagar); faktisk extern notifiering beror på konfigurerade GitHub-notiser.
Ingen skrivning till produktion eller kanoniska plats-/grupptabeller ingår.

### Automatisk återverifiering av platsdata (#557)

Workflowen **Place reverification** (`.github/workflows/place-reverification.yml`)
anropar `POST /api/public/hooks/place-reverification` via
`scripts/place-reverification-run.sh`. Endpointen godtar bara en GitHub
OIDC-token med miljöns audience (`matrundan-place-reverification-staging`
respektive `-production`), rätt GitHub environment, denna workflowfil och för
produktion `refs/heads/main`. Ingen delad hemlighet behövs; jobbet har
`id-token: write` och i övrigt bara `contents: read`.

- `plan` räknar ställen som är förfallna utan att ändra något. `run` reserverar
  högst 10 ställen per batch, hämtar Place Details och avslutar körningen även
  vid fel.
- Schemat (02:41 UTC) är vilande tills repo-variabeln
  `PLACE_REVERIFY_STAGING_ENABLED=true` respektive
  `PLACE_REVERIFY_PROD_ENABLED=true` sätts. Budget per natt styrs av
  `PLACE_REVERIFY_NIGHTLY_BUDGET` (standard 60); servern har dessutom ett
  dagligt tak på 120.
- Före main kan staging provas från en PR genom etiketten
  `place-reverification-test`; då anropas PR:ens förhandsalias, och skriptet
  väntar tills `/api/health` rapporterar PR:ens exakta commit innan något körs.
- Nästa kontroll: 30 dagar efter ett lyckat svar, 90 dagar för OSM-kopplade
  ställen och 7 dagar när källan inte hittar stället. "Förbättrade" räknar
  ställen. En körning där inget ställe, eller de flesta, gick att kontrollera
  får jobbet att misslyckas; enstaka fel ger en varning. Varje omgång loggar
  felkategorier (`failures`, till exempel `identity_mismatch`, `rate_limited`
  eller `timeout`) och `idVariants`, utan platsdata.
- Ett svar för samma OSM-objekt godtas även när koordinatdelen i Geoapifys id
  skiljer sig (`idVariants`). Ett svar för ett annat objekt skriver ingenting
  och räknas som `identity_mismatch`; stället behöver då kopplas om i
  Platsunderhåll.
- Produktionsaktivering är ett eget beslut. Förutsättningar: kvotkontroll för
  Geoapify (högst 120 Place Details-anrop per dygn och miljö utöver vanlig
  användning), Worker-anrop och Actions-minuter, en lyckad torrkörning (`plan`)
  mot produktion och en granskad stagingkörning med rimlig andel fel.

## Cloudflare Workers-miljöer

Den låsta miljömodellen är:

- Wrangler-miljö `staging` → Worker `staging` → `staging.matrundan.workers.dev`;
- Wrangler-miljö `prod` → Worker `app` → `app.matrundan.workers.dev`;
- Supabase **Matrundan Staging** används av staging och PR-previews;
- Supabase **Matrundan Production** används endast av den explicit byggda `prod`-kandidaten och publicerade Worker `app`.

Repoets `wrangler.json` har medvetet Worker `staging` som säker top-level-default.
Det gör att ett oavsiktligt `wrangler deploy` utan `--env` inte kan rikta sig mot
Worker `app`. Normala Cloudflare Builds-kommandon ska ändå vara explicita:

```bash
npx wrangler deploy --env staging
npx wrangler versions upload --env staging
```

Cloudflare Worker `staging` ska ha GitHub-repot anslutet med:

- production branch: `main`;
- builds for non-production branches: på;
- build command: `bun run cloudflare:build`;
- deploy command: `npx wrangler deploy --env staging`;
- non-production branch deploy command: `npx wrangler versions upload --env staging`.

Kartbakgrunden i PR-previews kräver `VITE_GEOAPIFY_MAPS_KEY` i staging-Workerns
**Settings → Build → Build variables and secrets** för branchbyggen. Värdet ska
vara den browser-begränsade Staging-kartnyckeln, samma miljö som GitHub-variabeln
`STAGING_GEOAPIFY_MAPS_KEY`. En Worker-runtime-binding räcker inte för ett värde
som Vite kompilerar in i browserbundlen. Servernyckeln `GEOAPIFY_API_KEY` ska
fortsatt ligga på servern. Kontrollera även att kartnyckelns tillåtna browser-
origins omfattar staging och de faktiska PR-previewdomänerna.

Kontrollen ligger i båda Vite-konfigurationerna så att Cloudflare Builds avbryts
om browserkartnyckeln saknas, även om dashboardens build command använder den
vanliga build-vägen. Vid renderad live-review
måste sökkartans `data-map-tile-status` bli `ready` och faktisk extern kartbakgrund
synas; en beige fallback, enbart overlays eller `data-map-ready` räcker inte.
Lokal/demo får fortsatt använda fallback utan extern nyckel. En exakt preview
kan kontrolleras utan live-skrivningar med:

```bash
bun scripts/live-preview-map-smoke.mjs https://EXAKT-staging.matrundan.workers.dev FULL_HEAD_SHA
```

Kontrollen validerar `/api/health`, 360 px, verkligt renderade externa kartlager
via tile-status och sparar kartbilden för visuell granskning. Den ersätter inte
nivå 3-review av de övriga flödena. [Cloudflares byggkonfiguration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)
beskriver skillnaden mellan build variables och runtime variables.

En feature-/PR-branch laddas då upp som en preview-version av staging-Workern utan
att ersätta dess aktiva deployment. En push till `main` uppdaterar den aktiva
stagingdeploymenten. Worker `app` får inte konfigureras så att merge till `main`
automatiskt promoverar produktion.

### Produktionsdrift av OSM-indexet (#529)

Produktionsvägen återanvänder importens datamodell, verifiering och
generationsunderhåll, men har ett separat main-only workflow och en dedikerad
`OSM_PROD_IMPORT_ACCESS_TOKEN` i GitHub Environment `production`, begränsad
till Matrundan Production (`wsikirbxqejjwtgxcvjl`, SQL-querybehörigheter).
Inga stagingtokens eller migrationstokens får återanvändas. Källpreparation
sker utan DB-token och producerar endast OSM-data. Privata Actions-artifacts
är till för retry, inte publicering.

Efter separat godkänd merge och produktions-DB-driftsättning av de redan
befintliga OSM-migrationerna (tomt index), följ den separata manuella
workflowen **OSM production index maintenance** på exakt aktuell main-SHA:

1. `disable` + `DISABLE_OSM_PROD_529`: stäng samtliga tre sök-RPC-behörigheter
   inklusive den interna v2-funktionen. Inga kanoniska data eller indexrader ändras.
2. `plan` (tom bekräftelse): verifiera tomt index, stängd grind och eventuellt
   exakt ofärdigt bygge. Läs kapacitet, backup och migreringshistorik före skrivning.
3. `bootstrap` + `BOOTSTRAP_OSM_PROD_529`, expected_active=0: separat
   godkänd första import. SQL kräver stängda klient-RPC:er i varje transaktion;
   ägarens atomiska röktest fungerar utan att ge användarna tillgång. Samma
   källhash kan återupptas; saknas artefakten för en ofärdig bootstrap kräver
   `discard-bootstrap` + `DISCARD_BOOTSTRAP_OSM_PROD_529` exakt target-ID
   och källhash, utan aktiv generation, efter explicit godkännande.
4. Läs verifierad aktiv generation/källhash. Efter separat godkänd
   licens-, integritets- och aktiveringsgrind: `enable` +
   `ENABLE_OSM_PROD_529`, expected_active och expected_hash. Endast
   authenticated v2 och dess interna funktion får EXECUTE; v1 förblir stängd.
   SQL verifierar komplett, färsk, exakt aktiv generation och laddar om
   PostgREST schema-cache via NOTIFY. Verifiera riktiga API-behörigheter och
   autentiserad smoke separat.
5. Sätt `OSM_PROD_APP_ENABLED=true` i production-environmenten endast vid
   godkänd OSM-release. Den befintliga prod-preflighten bygger exakt
   produktionskandidat med denna uttryckliga flagga; utan den är klient och
   server avstängda. Separat godkänd publicering efter autentiserad preview.
6. Aktivera därefter schemalagd underhållskontroll med repo-variabel
   `OSM_PROD_REFRESH_ENABLED=true` (default off) efter separat godkännande.
   Daglig behovskontroll 04:17 UTC; samma sju dagars refresh-/retentionregler
   som staging, aldrig schemalagd bootstrap. Kontrollera environment-skydd och
   faktisk automatisk körning; ett no-op är inte en full refresh.

Manuell refresh, rollback, prune och discard kräver motsvarande exakta
`REFRESH_OSM_PROD_529`, `ROLLBACK_OSM_PROD_529`, `PRUNE_OSM_PROD_529`
eller `DISCARD_OSM_PROD_529`, förväntad aktiv generation och target där
relevant. Endast indexet berörs. Vid incident: kör `disable` för att omedelbart
ta bort klienternas RPC-behörighet och pausa schedule-variabeln; Geoapify
fortsätter som ordinarie källa. Vid behov rulla tillbaka till verifierad
retained-generation eller bygg/publicera en kandidat med appflaggan av.
Operativa ACL-grinden är avsiktligt ett explicit, reversibelt driftsteg
eftersom de två redan stagingdriftsatta migrationerna är append-only.
Revidera/återverifiera denna grind om nya OSM-RPC:er tillkommer.

### Produktionskandidat och publicering

Produktion använder två separata manuella GitHub Actions-grindar men
kandidatidentiteten förs mellan dem av GitHub/Cloudflare, inte genom mänsklig
copy-paste:

1. **Cloudflare prod preflight** kör endast från aktuell `main`, verifierar att
   dispatchens SHA fortfarande är current main, validerar hela GitHub
   `production`-konfigurationen och leverantörscredentials, bygger kandidaten,
   laddar upp server-secrets tillsammans med en **inert** Worker-version och
   exponerar den som
   `https://prod-candidate-app.matrundan.workers.dev`. Kandidaten märks med
   exakt preflight-run-ID och release-SHA. Aktiv production-deployment ska vara
   oförändrad och kandidatens `/api/health` ska rapportera exakt release-SHA.
2. Efter separat autentiserad smoke och separat publiceringsgodkännande får
   **Cloudflare prod publish** köras med den enda bekräftelsen `PUBLISH_PROD`.
   Workflowet hittar senaste lyckade prod-preflight för exakt aktuell
   `main`-SHA, löser Worker-versionen från preflight-run-ID + SHA, verifierar
   bindings och kandidatidentitet igen och promoverar exakt den versionen till
   100 % trafik. Om `main` har flyttat eller ingen sådan lyckad preflight finns
   blockeras publiceringen.

Använd därför inte ett manuellt `wrangler deploy --env prod` som normal
publiceringsväg. Det skulle skapa en ny, ej smoke-testad version samtidigt som den
publiceras och bryta kontraktet att exakt verifierad kandidat ska promoveras.

Preflight och publish använder samma concurrency-grupp så en ny kandidat inte kan
laddas upp samtidigt som en tidigare kandidat promoveras. Preflight vägrar också
en appversion vars `vX.Y.Z`-tagg redan finns. Efter grön publik health skapar
publish en oflyttbar releaseidentitet i praktiken: Git-taggen `v<APP_VERSION>`
måste peka exakt på produktions-SHA:n och får aldrig flyttas. Om taggen saknas
skapas den; om den redan pekar på en annan SHA stoppas workflowet. Därefter
skapas motsvarande GitHub Release med notes från den redan materialiserade
`CHANGELOG.md`-sektionen och markeras som latest.

Tag/Release är alltså **kvitto på lyckad publicering**, inte trigger för
publiceringen. Det gör GitHub Releases jämförbara med GitLab Releases samtidigt
som preflight → smoke → explicit publish behålls.

Build-time `VITE_*`-värden hör till respektive byggmiljö. Server-only värden som
`GEOAPIFY_API_KEY`, Supabase secret/service-role och VAPID private key hör till
Worker-runtime secrets och får aldrig checkas in eller göras till `VITE_*`.
Prod-preflight läser produktionshemligheterna från GitHub-environmenten
`production` och skickar dem endast till den inerta kandidatversionen via
Wrangler `--secrets-file`; dashboardens Secret-Deploy eller `wrangler secret put`
ska inte användas som förberedande steg eftersom de kan skapa/aktivera en separat
version utanför kandidatgrinden.

`MATRUNDAN_ENVIRONMENT` är en icke-hemlig runtimevariabel med värdet `staging`
respektive `prod`. Den används som defense-in-depth för att redigera råa
Error-meddelanden/stacks innan de når centrala Workers-loggar. Den får inte
användas som behörighetsbeslut.

### Runnerkontrakt per workflow

Alla GitHub Actions-workflows kör explicit på GitHub-hostad `ubuntu-24.04`.
Repository-variabler får inte styra `runs-on`, och repository-scopade
self-hosted runners ska inte registreras för Matrundan. Det gör verifiering,
backup, recovery och produktionsjobb reproducerbara och isolerade från privata
utvecklingsmaskiner.

Workflows som använder staging- eller produktionshemligheter behåller sina
separata ref-, SHA-, environment- och bekräftelsegrindar. Alternativ lokal
körning görs som ett lokalt kommando, inte genom att registrera utvecklingsdatorn
som GitHub Actions-runner.

## Iterationsdisciplin

- Håll PR:n som draft medan implementation, visuell justering eller diagnostik pågår.
- I checkout-läge: pusha en sammanhängande kandidat efter riktad lokal kontroll, inte varje experiment.
- I connector-läge: batcha relaterade API-skrivningar till sammanhållna commits och undvik att en filändring blir en egen CI-trigger.
- Om en redo-PR behöver flera nya hypoteser eller visuella iterationer ska den flyttas tillbaka till draft innan fler pushar.
- Lovable ska användas på en avgränsad branch eller sandbox. Undvik en serie små direktpushar till `main`.
- Exakta pixelgränser i E2E-test ska endast användas när pixelmåttet är ett avsiktligt stabilt kontrakt. För normal responsiv UX föredras ordning, overflow, minsta tryckyta och robusta relativa relationer.

## Skyddsräcken

- `bun.lock` får inte ändras utan `package.json`.
- Ändrade beroenden i `package.json` kräver motsvarande `bun.lock`.
- Alternativa lockfiler är fel.
- Workflowändringar ska granskas uttryckligen.
- CI får inte patcha, committa eller pusha produktkod.
- Skapa inte commits endast för att trigga CI.
- Använd en branch och en draft-PR per godkänt sammanhängande paket.
