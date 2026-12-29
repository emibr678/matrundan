# Utvecklings- och leveransflöde

Det här dokumentet äger Matrundans arbets- och leveransprocess. Miljösetup och
exakta kommandon finns i [DEVELOPMENT.md](../DEVELOPMENT.md), strategisk produktriktning och backlogmodell i
[product-roadmap.md](./product-roadmap.md), aktuell arbetsordning i GitHub Issues,
arkitekturregler i
[architecture.md](./architecture.md) och renderad UX-granskning i
[visual-review.md](./visual-review.md).

Målet är spårbarhet och säkra gränser utan att varje uppgift behöver bära hela
processen som checklista.

## 1. Faser och godkännanden

Skilj alltid mellan:

1. **Produktdiskussion** — mål, användarbehov och avgränsning.
2. **Planering** — konkret teknisk/UX-lösning, risker och verifiering.
3. **Godkänd implementation** — ändringar inom uttryckligen godkänt scope.
4. **Verifiering** — tester, CI och manuell/renderad kontroll.
5. **Merge** — verifierad PR förs in i `main` efter separat godkännande.
6. **Lovable-synk och preview** — endast när användaren uttryckligen har begärt
   Lovable; vald branch/head synkas och granskas då separat.
7. **Databasdriftsättning** — godkända migrationer eller produktionsskrivningar
   genomförs separat.
8. **Publicering** — verifierad version görs publik separat.

Cloudflare branch-/PR-preview är normal verifieringsinfrastruktur och ska inte
blandas ihop med fas 6 ovan. En Cloudflare-preview är inte Lovable-synk och är
aldrig i sig en publicering.

En ny funktion eller större förändring får inte implementeras före uttryckligt
implementationsgodkännande. Implementation innebär inte godkännande för merge,
databas eller publicering. Bredda inte scope tyst.

Efter uttryckligt implementationsgodkännande ska agenten normalt fortsätta genom
allt agentägt arbete inom scopet tills en verklig användargrind nås. En push,
pågående CI, kvarvarande UX-review, väntande preview eller annan verifiering som
agenten själv kan utföra är inte en handoff. Verkliga användargrindar är främst
scopeutvidgning eller produktbeslut, uttryckligt användartest/val, merge,
databasdriftsättning, publicering eller en blockerare som agenten faktiskt inte
kan lösa med tillgängliga verktyg.

Korrigerande dokumentation och små maintenanceändringar får göras inom ett
uttryckligt granskningsuppdrag om de inte skapar nytt produktbeteende.

## 2. Innan arbete påbörjas

För en icke-trivial uppgift:

- kontrollera aktuell `main` och relevanta öppna PR:er för fil- och
  semantikkonflikter;
- läs relaterat Issue och endast de specialistdokument som uppgiften kräver;
- inspektera aktuell kod och berörda databasobjekt i stället för att anta att en
  äldre plan fortfarande beskriver implementationen;
- formulera mål, icke-mål, edge cases, integritets-/säkerhetsrisker och hur
  kandidaten ska falsifieras;
- bedöm exempelgrupp/demo/live när produktflöden påverkas;
- invänta implementationsgodkännande när det krävs.

GitHub Issues + labels är den operativa backloggen. Detaljerade definitioner av
`status:*`, `priority:*` och `order:*` finns i roadmapen och ska inte dupliceras
här. `status:ready` betyder att aktuell plan och implementation är godkända.

När implementation uttryckligen godkänns ska relevant Issue sättas till
`status:ready` i samma arbetsmoment, före eller samtidigt som
implementationsbranch/PR skapas. Om PR:n redan finns när godkännandet ges ska
statusen synkas innan implementationen fortsätter. En normal implementerande PR
ska alltså inte lämna sitt Issue i `status:inbox` eller `status:agreed`.

En implementerande PR ska referera eller stänga sitt Issue. I mänsklig
statusrapportering används **Issue #NNN — full titel** respektive
**PR #NNN — full titel** när numren annars kan blandas ihop.

Issue-titeln ska normalt beskriva användarutfallet eller det konkreta
underhållsresultatet så att värdet går att förstå direkt i backloggen. Interna
fasnamn, historiska versionsetiketter och implementationsteknik hör normalt i
Issue-bodyn när utfallet kan uttryckas tydligare. Tekniska termer är fortsatt
rimliga när de faktiskt är själva maintenanceutfallet. När scopet ändras
materiellt ska även titeln bedömas och vid behov uppdateras.

### Materiella beslut i Issues

När ett Issue blir ett implementationsuppdrag ska det gå att ta vid utan
chatthistorik. Skilj beslutade krav och deras motiv från exempel och öppna
lösningsfrågor. Beskriv hur resultatet kan prövas. Länka till relevanta
principer vid behov. Använd befintlig beskrivning utan extra mall.

Exempel: Om behovet är att känna igen vilka som deltog i ett besök, ange
vad som måste framgå även vid långa namn. En skiss med avatarer lämnar valet
av presentation öppet om inget annat beslutats.

När en produkt-/UX-diskussion materiellt ändrar scope, mental modell,
informationshierarki, copyprincip, integritet eller huvudflöde ska relevant
Issue-body uppdateras till aktuell sanning. Lägg dessutom en kort daterad
beslutskommentar när varför, ett ersatt antagande eller ett viktigt fynd har
framtida värde. Pixel- och spacingmikrobeslut behöver inte loggas.

Om beslutet uppstår i chatten ska den varaktiga sanningen synkas till GitHub;
chatthistoriken får inte vara enda permanenta källan. Återkommande UX- och
copylärdomar promoveras enligt [ux-principles.md](./ux-principles.md).

Roadmapen uppdateras när den långsiktiga produktinriktningen, ett strategiskt
tema eller själva backlog-/labelmodellen ändras. Vanlig Issue-prioritering,
`order:*`, status, merge och leveranshistorik hålls i GitHub och ska inte speglas
i roadmapen.

## 3. Branch, Git och PR

Arbeta normalt i en dedikerad branch från verifierad aktuell `main` och håll en
sammanhängande uppgift i en PR. Pusha granskbara checkpoints, inte varje lokal
iteration.

PR:n är draft medan implementation, diagnostik eller visuell iteration pågår.
Flytta tillbaka till draft om en kandidat behöver en ny större loop.

Pushed historik som kan ha synkats till Lovable får inte skrivas om med
force-push, rebase eller amend. GitHub Actions används för verifiering, inte för
att patcha, committa eller pusha produktkod tillbaka till en branch.

PR-mallen är ett evidenskvitto. Den ska beskriva vad som faktiskt ändrades,
vilken riskprofil som gäller, vad som verifierats och vad som återstår; den ska
inte återberätta hela detta dokument.

### Agentoberoende arbete och spårbarhet

Utvecklingen ska vara agentoberoende: en agent ska kunna påbörja ett Issue, en
annan fortsätta implementationen och en tredje granska leveransen utan tillgång
till varandras chatthistorik. Allt som en efterträdare behöver finns därför i
Issue, branch, commits, PR-beskrivning, PR-kommentarer och leveranskvitto, inte i
en chatt. Avsluta ett pass med att uppdatera PR:ns verifierings- och
leveransstatus så att nästa agent kan återanvända tidigare verifiering mot samma
head-SHA och miljö, med angivet ursprung, och bara komplettera det som saknas.

Spårbarheten har två skilda lager som inte får blandas ihop:

- **GitHubs autentiserade identitet** — PR-öppnare, `merged_by`, workflowns
  `actor`, kommentarsförfattare. Agenterna använder i dag repoägarens konto, så
  detta lager visar vilket konto som agerade och skiljer inte mellan människa och
  agent.
- **Självrapporterad agentidentitet och chattgodkännanden** — vilken agent eller
  människa som faktiskt gjorde respektive steg, och att användaren godkände något i
  chatten. Det är agentens egen uppgift och ingen kryptografisk eller
  GitHub-verifierad identitet. Committen är osignerad och en e-postadress i en
  trailer bevisar ingenting.

**Commits.** En commit som en agent skrivit eller väsentligt ändrat får den
maskinläsbara trailern `Agent:` med verktygsnamnet, utan modellversion och utan
sessions-URL:

```text
Agent: Claude Code
```

Använd verktygsnamnen `ChatGPT`, `Codex`, `Claude Code` och `Lovable`. En
människas commits får ingen trailer. `Co-authored-by:` är valfri och används bara
när verktyget själv lägger till den, med verktygets egen standardadress; hitta
inte på adresser. `Agent:` är den standard som gäller. Sammanställ historiken med
till exempel `git log --format='%h %(trailers:key=Agent,valueonly)'` eller
`git log --grep='^Agent: Codex'`. Eftersom PR:er mergas med mergecommit följer
trailers på PR-branchens commits med in i `main`. Om en plattform lägger till
extra metadata automatiskt är det inte värt arbete att ta bort den. Lovable styr
sina egna commitmeddelanden; där trailern inte kan sättas räcker PR-mallens rad
**Implementation** (se nedan). Publicerad historik skrivs inte om i efterhand.

**Vem gjorde vad?** Märk egna Issue- och PR-kommentarer med verktygsnamnet.
Ange utförare även för push och merge i PR:ns befintliga utföraravsnitt när
de skiljer sig från kodförfattaren. Använd samma trailer på agentens mergecommit
när verktyget tillåter det. Om verktyget styr meddelandet räcker PR-kvittot.
Vid oklarhet skriv ”okänt”. En commit visar inte vem som pushade den.

Dokumentera godkännandets datum och omfattning tillsammans med kanal och
godkännare, utan privata chattutdrag. Ett driftkommando från repoägarens
konto är inte i sig ett godkännande.

**Leveransstatus i PR:n.** PR-mallens avsnitt **Utförare och godkännanden** anger
för varje tillämpligt steg — implementation, verifiering, granskning, merge,
databasdriftsättning och publicering — **vem som faktiskt utförde steget**. För de
steg där en befintlig grind kräver användarens godkännande (implementation, merge,
databasdriftsättning, publicering) anges även **vem som godkände** och var
(chatt eller GitHub). Utförare och godkännare är olika fält, och fälten inför inga
nya grindar: verifiering och kodgranskning är normalt agentägt arbete utan separat
användargodkännande. När användaren godkänner merge,
databasdriftsättning eller publicering i chatten och agenten genomför steget är
det agenten som är utförare och användaren som är godkännare; PR:n uppdateras när
steget är genomfört.

Användarvänd historik påverkas inte. Agent- och godkännandeinformation hör hemma i
commits och PR:er, aldrig i `CHANGELOG.md`, appens versionshistorik eller
releaseunderlaget.

### Rollval och granskning

Huvudagenten gör en egen första bedömning, väger fynd och ansvarar för syntesen.
Välj en skrivande utförare efter uppgift, verifierad åtkomst och kapacitet.
Använd relevanta metoder själv och ge separata läsuppdrag efter behov.

- **Trivialt arbete** kräver bara egenkontroll och riktade prov.
- **Icke-triviala vägval** motiverar normalt en samlad oberoende remiss före
  låst lösning och en separat slutgranskning av kandidaten.
- **Gruppsekretess, delning, RLS/RPC, historik, radering, migration, samtidighet
  eller skillnader mellan visat och sparat** kräver negativa fall före kod och
  uttrycklig oberoende granskning. Vid större huvudflöden eller otillräcklig
  UX-evidens behövs en separat UX-bedömning. Motivera ytterligare uppdrag med
  en konkret kvarstående fråga, exempelvis om säkerhet.

**Gemensamma metoder.** Läs valda filer direkt i rätt repoversion även när
miljön saknar automatisk upptäckt. Kombinera
[produkt](../.agents/skills/matrundan-product-challenge/SKILL.md),
[UX](../.agents/skills/matrundan-ux-design-review/SKILL.md) och
[arkitektur](../.agents/skills/matrundan-architecture-review/SKILL.md)
efter risk i remissen. Använd
[leveransgranskning](../.agents/skills/matrundan-delivery-review/SKILL.md)
och vid behov UX för kandidaten. I Claude Code finns rollerna
[förhandsremiss](../.claude/agents/matrundan-preflight.md) och
[slutgranskning](../.claude/agents/matrundan-delivery.md). Ge inbyggda
underagenter i Work motsvarande läsuppdrag.

**Neutral uppgift.** Ge en separat kontext behov, beslutade krav, avgränsning,
källor och vid granskning exakt bas, head och diff. Utelämna egen slutsats och
utförarens kvitto tills granskaren gjort sin bedömning. Granskaren väljer
eget motexempel vid väsentlig risk. Läsrollen lämnar råd och belägg, skriver
ingen kod eller data och övertar varken PR, behörigheter, merge eller drift.
Rollinstruktioner ger ingen teknisk isolering.

**Från mobilen.** Använd gärna en annan modellfamilj när perspektivet tillför
värde. Lägg ett komplett uppdrag i GitHub, låt vid behov användaren starta
sessionen med ”Läs uppdraget i [länk]” och läs själv svaret där. Om miljön
kräver en uttrycklig begäran kan användaren lägga till ”delegera enligt
AGENTS.md”. Respektera plattformens begränsningar. Använd annars en separat
läskontext i samma familj och ange det. Redovisa särskilt utebliven andra
familj vid delning eller gruppisolering. Om bara egenkontroll går att göra,
ange varför och vilken oberoende kontroll som saknas. Ingen viss leverantör
är ett godkännandekrav.

**Beslut och uppföljning.** Visa vad remissen ändrade och vad som avvisades
med skäl. Sammanfatta behov, alternativ, rekommendation, risk och testbara
kriterier i Issue före första commit för icke-trivialt arbete. Lämna nästa
lägesrapport efter första testbara del eller före ett riskmoment. Fortsätt
inom mandatet utan extra godkännandestopp.

Utföraren eller huvudagenten kör riktade prov och följer ordinarie CI.
Komplettera själv saknad browserkontroll och ange vem som såg vad. Jämför
faktiskt beteende med kraven även när CI är grön. Samla normalt återkopplingen
i en runda, pröva fynden, rätta och kontrollera berörda fall igen. Ompröva
hypotesen om felet kvarstår. Belagd kvarstående risk stoppar GO. Ange roll,
modellfamilj, läst underlag, metod, SHA, miljö och begränsningar i kvittot.
Återanvänd giltiga resultat enligt reglerna för överlämning.

### Överlämning mellan agenter

Ange ansvarig överst i PR-beskrivningen. Bara en agent i taget skriver på
branchen. Ett granskningsuppdrag överför inte ansvaret. Vid beslutat byte
uppdaterar den nya agenten ansvarig och anger när, varför och på vems beslut
bytet skedde i en märkt kommentar. Den tidigare agenten behöver inte svara.

Vid återkomst, kontrollera ansvarig, senaste byte, head och giltiga beslut
innan du skriver, mergar eller utför en driftåtgärd. Har ansvaret gått vidare,
avstå även om du tidigare fått ett godkännande. Vid oklart ansvar eller tecken
på samtidiga skrivningar, pausa skrivandet och red ut läget. Vid avvisad push,
läs om läget utan att skriva över historiken.

Vid en granskbar checkpoint, ett byte eller ett stopp, lämna en kort märkt
lägesrapport i PR-tråden. Uppdatera bara den senaste egna rapporten om
samma agent och head fortfarande gäller. Skriv annars en ny rapport.
Ange head-SHA, vad som är klart med länkar till belägg, kvarvarande risker,
granskningsläge och nästa handling eller beslut. En testbar preview innebär
inte att slutgranskningen är klar. Fortsätt själv när inget beslut behövs.

Vid återstart, jämför senaste lägesrapport från ansvarig med faktisk head,
Issue, diff och CI. Jämför instruktioner på `main` och branchen. Vid skillnad
styr aktuell `main` det gemensamma arbetsflödet, med fortsatt respekt för
närmare `AGENTS.md` och uppdragets uttryckliga villkor. Om rapporten saknas
eller är äldre, rekonstruera vad som kan styrkas. Redovisa
utförarbyten och vilka granskningar och godkännanden som gäller aktuell version.
Återanvänd giltiga resultat enligt §3. Be bara om uppgifter som saknas och
påverkar nästa steg. Vid avslut, stäm av PR-kvittot och följ §7 vid merge.

### Releaseunderlag och staging-first

En normal feature-PR med användarsynlig kod eller migration ska bära kort svensk
releasecopy i PR-mallens markerade **Releaseunderlag**, men ska normalt inte höja
appversionen eller materialisera en daterad post i `CHANGELOG.md`. Det minskar
konflikter mellan parallella features och speglar att flera ändringar kan mergas
och testas tillsammans i staging innan en faktisk release beslutas.

När en releasekandidat skapas materialiseras de relevanta mergade PR:ernas
releaseunderlag i en sammanhängande version: `CHANGELOG.md`,
`src/lib/matrundan/version.ts`, datum och in-app-historik ska då uppdateras och
fortsatt vara konsekventa. Produktionsgrindarna kräver samma strikta
versionskonsistens som tidigare.

Redan pågående feature-PR:er som före detta kontrakt materialiserat en full
version får slutföras enligt det äldre kontraktet så att verifierade kandidater
inte behöver skrivas om enbart av processkäl. Nya features ska normalt inte
kopiera det mönstret.

Dokumentations-, test- och verktygsändringar utan användarsynlig kod eller
migration använder fortsatt den explicita `Version: inte relevant`-markeringen i
PR-mallen. Featuremerge till `main`/staging är inte i sig en release eller
publicering.

### Exekveringslägen

Matrundan stödjer två normala agentlägen och de får inte låtsas ha samma
förmågor:

- **Checkout-läge** — agenten har en verifierad checkout, kan ändra flera filer
  lokalt och köra repots kanoniska kommandon före en sammanhållen push.
- **Connector-läge** — agenten arbetar direkt via GitHub API utan lokal checkout.
  Lokala kommandon får då inte påstås vara körda. Relaterade filändringar ska
  normalt batchas till en sammanhållen commit/ref-uppdatering i stället för en
  commit per fil, och PR:n hålls draft under API-iteration.

När connectorn exponerar Git Data API är normal flerfilsväg
`blobs → tree → commit → ref`. Om en nödvändig connectorförmåga saknas ska
agenten minimera antalet filvisa commits och redovisa begränsningen i PR:n; skapa
inte no-op-commits enbart för att trigga CI. Eftersom GitHub inte kan öppna en PR
utan branchdiff får första draft-PR:n i connector-läge skapas direkt efter den
första sammanhållna checkpointen.

Valet av exekveringsläge ändrar inte godkännandegränserna. Det ändrar endast hur
implementation och verifiering genomförs och vilken evidens agenten faktiskt kan
påstå sig ha.

### Cloudflare branch-preview och staging

När Cloudflare-runtime är aktiv för utvecklingsflödet gäller den låsta
miljömodellen i `docs/platform-migration-plan.md`:

- feature-/PR-brancher får automatiska preview-versioner av Worker `staging`;
- under draft är previewn en **iterationspreview – full CI ej körd** och får
  användas för tidig användarfeedback efter agentens riktade egenkontroll;
- preview använder demo/fixtures eller Supabase **Matrundan Staging** och får
  aldrig produktions-service-role, produktionsdatabasens skrivprivilegier eller
  andra produktionshemligheter;
- `Staging DB readiness` är ett read-only-jobb i kandidatens ordinarie CI-DAG
  och verifierar att repo-migrationerna för exakt PR-head finns i staging;
- migrationshistoriken är append-only relativt `main`;
- om readiness är röd på grund av saknad migration krävs separat uttryckligt
  godkännande för **Staging database apply**. Apply-vägen tillåts endast när
  readiness är den enda egentliga kandidatblockeraren och återkör därefter de
  felade jobben för exakt samma CI-run;
- kandidaten är inte mergeklar förrän **CI / required** är grön;
- efter merge anropar samma main-CI stagingdeployen direkt för exakt main-SHA.
  Deployen verifierar åter migrationskompatibiliteten och `/api/health` som
  defense-in-depth; normal main→staging använder inte `workflow_run`;
- staging är verifieringsmiljö, inte Matrundans publicerade produktion;
- Worker `app` och Wrangler-miljön `prod` auto-promoveras aldrig av main.

Exakta Wrangler-/Cloudflare-kommandon och dashboardinställningar hör hemma i
`DEVELOPMENT.md`, inte här.

### Stabil previewadress under iteration

Använd Cloudflares stabila **Branch Preview URL** på rotadressen (`/`)
för interaktiv browserverifiering och användartest. Återanvänd adressen och den
inloggade sessionen mellan pushar i samma branch.

Efter varje nytt branchbygge kontrolleras `/api/health` **separat** som teknisk
versions- och beroendekontroll. För verifiering av exakt kandidat krävs att
svaret är friskt och att `release` matchar aktuell PR-head-SHA. Endpointen testar
inte gränssnittet och ersätter aldrig ett faktiskt webbläsar-/användartest.

Om health misslyckas eller är oåtkomlig ska agenten undersöka felet **och**
försöka öppna appens rotadress separat. Ett healthfel bevisar inte att GUI är
otillgängligt. Fungerar rotadressen får agenten göra en utforskande UX-kontroll:
navigera i appen, logga in via dess ordinarie säkra flöde vid behov, interagera
med berörda flöden och redovisa vad som faktiskt fungerade. Märk då uttryckligen
**versionskontroll ej verifierad** och påstå inte att testet gäller aktuell
PR-head eller att kandidaten är mergeklar. Om health visar en äldre `release`
är tester på den äldre versionen inte evidens för den nya pushen. Om även
rotadressen misslyckas redovisas det som en separat browserblockerare.

Använd den immutabla **Commit Preview URL** endast för slutlig exact-SHA-
verifiering. Läs den verifierade commitadressen från bygg-/handoffkvittot och
behåll den som spårbar evidens i PR/Actions. Interaktiva tester och chattens
previewlänk använder den stabila branchadressen. En formell testhandoff kräver
fortfarande verifierad health/head-SHA och de ordinarie kandidatgrindarna.

## 6. Verifiering och CI

Kanoniska kommandon och aktuell runnerinformation finns i `package.json` och
[DEVELOPMENT.md](../DEVELOPMENT.md). Vilken sorts test som hör hemma var, hur
mycket som ska testas och hur tester granskas ägs av [testing.md](./testing.md).

Verifieringsprincipen är:

1. riktad kontroll under iteration;
2. tidig iterationspreview/renderad kontroll där GUI berörs;
3. full ordinarie kandidat-CI först när PR:n lämnar draft;
4. **CI / required** som enda kanoniska slutsignal för mergekritisk CI.

Draft-iteration ska inte förbruka full regressions-CI utan nytta. GUI-agenten får
iterera autonomt med riktade screenshots/browserkontroller och därefter lämna en
Cloudflare-preview tydligt märkt **iterationspreview – full CI ej körd**. Det är
feedback, inte ett verifierat kandidat-/mergekvitto.

När PR:n görs ready kör de oberoende quality-, unit-, type-, build-, DB- och
browserkontroller som är relevanta parallellt. Ett tidigt formatfel ska därmed
inte dölja ett samtidigt typ- eller unitfel. Full UI-regression behåller hela
testsuiten men shardar mobil Chromium över flera runners.

Agentens väntan ska vara state-aware: följ aktuell head-SHA och den kanoniska
**CI / required**-gaten; analysera ett fel direkt; sluta följa en run som ersatts
av ny head-SHA; och diagnostisera ett jobb som inte gör framsteg i stället för
att fortsätta blind polling. Påstå aldrig att test, preview, deploy eller smoke
är klar utan faktisk evidens.

GUI-kandidater redovisar reviewnivå, states och viewportar enligt
`visual-review.md`. Databas/RPC-kandidater granskar minst autentisering,
medlemskap/roller, `SECURITY DEFINER`/`search_path`, grants, gruppisolering och
databevarande där relevant.

## 7. Merge

Merge får ske först när:

- godkänt scope är uppfyllt och slutdiffen är granskad;
- aktuell `main` och öppna PR:er har kontrollerats igen för konflikt/mergeordning;
- relevant verifiering och CI är grön;
- renderad UX-/nivå-3-grind är uppfylld där den krävs;
- eventuell uttryckligen begärd Lovable-granskning är uppfylld;
- dokumentation, roadmap och releaseunderlag/releasehistorik är konsekventa där
  ändringen kräver det;
- inga kända blockerare återstår;
- användaren har uttryckligen godkänt merge.

Merge betyder inte att databasen är driftsatt, att Lovable visar senaste `main`
eller att den publika appen är publicerad. Om Cloudflare staging följer `main`
kan merge däremot automatiskt uppdatera staging; det räknas fortfarande som
verifieringsmiljö och inte publicering.

Efter merge, bekräfta att rätt Issue stängdes och att stängda issues inte ligger
kvar med operativa `status:ready`/`order:*`-etiketter. För en PR som använder
`Refs #NNN` i stället för `Closes #NNN` krävs dessutom en uttrycklig
**completion sweep** av det refererade Issue: om inget konkret levererbart scope
återstår ska det stängas; om bara ett smalare restarbete återstår ska det brytas
ut till ett tydligt uppföljningsissue och den färdiga parenten stängas. Ett öppet
parent-Issue ska inte användas som historiskt arkiv. Om stängning medvetet skjuts
upp ska Issue-kommentaren ange exakt vilket levererbart arbete och vilken nästa
grind som återstår.

Kontrollera roadmapen endast när den strategiska produktriktningen eller
backlog-/labelmodellen påverkas; vanlig Issue-ordning och stängning kräver ingen
roadmapändring.

## 8. Databasdriftsättning och publicering

Databasdriftsättning och publicering är separata handlingar med separata
uttryckliga godkännanden.

Vid databasarbete ska migrations-/preflightkontraktet i arkitekturen och repots
SQL-/kontraktskontroller följas. Skriv inte att en migration, schema-cache reload
eller autentiserad smoke är genomförd utan faktisk bekräftelse.

För Cloudflare betyder publicering att en uttryckligen godkänd kandidat promoveras
till Worker `app` via Wrangler-miljön `prod`. En PR-preview eller en automatisk
deployment av `main` till Worker `staging` är inte publicering.

Produktionspreflight och publicering är separata grindar men operatören ska inte
kopiera SHA eller Worker-version mellan dem. Preflight binder kandidaten till
exakt aktuell `main`-SHA och sitt GitHub Actions-run-ID. Efter autentiserad smoke
och separat publiceringsgodkännande löser publish-workflowet senaste lyckade
preflight för samma aktuella `main` och verifierar den bundna
Cloudflare-kandidaten igen före promotion. Om `main` har flyttat krävs ny
preflight.

När en faktisk releasekandidat beslutas ska relevanta mergade feature-PR:ers
releaseunderlag materialiseras till en daterad release. Då ska appversion,
in-app-historik och `CHANGELOG.md` vara konsekventa innan produktionspreflight
och publicering. En featuremerge till staging behöver däremot inte låtsas vara en
egen produktionsrelease.

Efter verifierad publik health skapas Git-taggen `v<APP_VERSION>` på exakt den
publicerade SHA:n och motsvarande GitHub Release från den materialiserade
CHANGELOG-posten. GitHub Release-titeln använder den aktuella versionens befintliga
`summary` i `src/lib/matrundan/version.ts` som `Matrundan vX.Y.Z — <summary>`;
ingen separat releasetitel lagras i `CHANGELOG.md`. Taggen är ett releasekvitto och
får aldrig flyttas; en befintlig tagg på annan SHA är en blockerare. GitHub
Release/Tag startar inte produktionsdeployen och ersätter inte det separata
publiceringsgodkännandet.

En dokumentations- eller maintenance-PR behöver inte publiceras bara för att den
mergas.

## 9. Mobil handoff i chatten

Chatten är användarens mobila kontrollpanel, inte den fullständiga revisionsloggen.
PR:n och Actions behåller den tekniska evidensen. Agenten ska därför inte skicka
ett leveranskvitto medan inget krävs från användaren och agentägt arbete kan
fortsätta.

Under draft-/UX-iteration får en användartestpunkt komma tidigare: ange då
**Preview:** med den stabila branchpreviewn och redovisa health-/versionsstatus.
Märk den **iterationspreview – full CI ej körd** och, om health inte kunnat
verifieras mot aktuell head, även **versionskontroll ej verifierad**. Det får
användas för utforskande feedback men inte beskrivas som verifierad kandidat.
Det kanoniska `Mobile PR handoff`-kvittot skapas först efter grön
**CI / required** för aktuell head-SHA.

När en verklig handoff nås:

- använd en tydlig statusrubrik med en konsekvent symbol: **✅ Redo att testa**,
  **✅ Klar för beslut**, **⏳ Väntar** eller **⛔ Blockerad**;
- börja med läget i användarspråk och om användaren behöver göra något;
- visa högst den aktuella blockeraren eller beslutspunkten, inte flera interna
  delsteg som likvärdiga problem;
- visa alltid fältet **Preview:**. För en GUI-kandidat ska det vara den klickbara,
  stabila branchpreviewn vars health verifierats mot exakt kandidat. För en
  kandidat utan relevant renderad yta
  skrivs i stället **Inte relevant** med ett kort skäl;
- gruppera verifiering på en kort rad, exempelvis **CI + mobil browser: ✅**, och
  skilj väntande från godkänt visuellt i stället för att gömma läget i brödtext;
- håll SHA, tree-hash, runnerdetaljer, migrationsfilnamn och rå workflowstatus i
  PR/Actions om de inte behövs för själva beslutet;
- lista inte allt som inte har gjorts om det inte finns konkret risk att blanda
  ihop merge, databas, Lovable eller publicering;
- avsluta med **Nästa från dig: ...** när användarinput faktiskt krävs.

En normal testhandoff återanvänder samma visuella struktur även när innehållet
varierar:

```markdown
## ✅ Redo att testa

**Preview:** [Öppna appen →](https://...)
**Verifierat:** CI ✅ · Mobil browser ✅
**Testa främst:** A, B, C
**Nästa från dig:** säg vad som känns fel eller om kandidaten ser bra ut.
```

En docs/backend-kandidat använder samma fält men skriver exempelvis
**Preview: Inte relevant – endast dokumentation**. En GUI-kandidat får inte
beskrivas som redo för användartest om det maskinella PR-kvittot för aktuell head
saknar en exakt verifierad preview. Efter merge redovisas endast de separata
statusar som är relevanta för att undvika sammanblandning, exempelvis om
databasen fortfarande inte är driftsatt eller publicering inte har skett.

När ordinarie CI blir grön på en redo-PR skapar eller uppdaterar workflowet
`Mobile PR handoff` ett kanoniskt PR-kvitto. GUI-kandidater får en framträdande
länk först efter att Cloudflares commit-preview svarat på `/api/health` med exakt
head-SHA. Kandidater utan GUI-diff får ett uttryckligt **Preview: Inte relevant**.
Agenten ska läsa det aktuella kvittot före handoff i chatten och anpassa
**Testa främst** och **Nästa från dig** till uppgiften; den automatiska kommentaren
är verifierat underlag, inte en ersättning för relevant mänsklig sammanfattning.
Slutlig exact-SHA-verifiering använder kvittots commitpreview; chattens
**Preview:** länkar den stabila branchpreviewn efter en separat health-kontroll
mot samma head enligt previewregeln ovan.

PR-mallen är fortsatt GitHubs fullständigare evidenskvitto. Chattens handoff ska
vara den minsta status användaren behöver för att tryggt granska och fatta nästa
beslut, inte en kopia av PR-mallen.

## 10. Dokumentägarskap

- `README.md` — kort mänsklig projektöversikt.
- `AGENTS.md` — permanent agentkonstitution + router.
- `docs/product-roadmap.md` — strategisk produktriktning, teman och backlogmodell.
- GitHub Issues + labels — konkret scope, operativ status, prioritet och ordning.
- `docs/architecture.md` + specialistdokument — varaktig arkitektur, integritet
  och säkerhet.
- `DEVELOPMENT.md` — miljösetup, tooling och exakta kommandon.
- detta dokument — arbets- och leveransprocess.
- `docs/ux-principles.md` — varaktiga produkt-UX-, interaktions- och
  copyprinciper.
- `docs/testing.md` — teststrategi: testnivåer, omfattning, struktur och
  granskning av tester.
- `docs/visual-review.md` — renderad UX och villkorad Lovable-granskning.
- `CHANGELOG.md` + in-app-version — materialiserad användarsynlig releasehistorik;
  feature-PR:ers tillfälliga releaseunderlag hör hemma i PR-metadata fram till
  releasekandidat.
- `docs/archive/` — historik som fortfarande har ett faktiskt referensvärde.

Skapa inte parallella sanningskällor. Kortlivade implementationsplaner och
leveransstatus hör normalt i Issue/PR; när arbetet är klart flyttas endast
varaktiga beslut till deras naturliga ägare.
