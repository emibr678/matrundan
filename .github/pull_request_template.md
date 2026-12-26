## Relaterat arbete

- Issue: `Closes #...` / `Refs #...`
- Godkänt scope/status:

## Scope och motivering

Vad ändras, varför behövs det och vilka uttryckliga icke-mål gäller?

## Ändringar

-

## Risk och villkorade grindar

Fyll bara i det som faktiskt är relevant.

- Produkt-/roadmappåverkan: uppdaterad / inte relevant
- Exempelgrupp/demo: uppdaterad / befintligt scenario räcker / inte relevant
- Arkitektur/integritet: uppdaterad / inte relevant
- Databas/migration: nej / ja, beskriv nedan
- Releaseunderlag/version: releaseunderlag nedan / releasekandidat / inte relevant

### Releaseunderlag

För användarsynlig kod eller migration: skriv 1–3 korta svenska releasepunkter
mellan markörerna. En normal feature-PR ska inte höja appversionen eller
materialisera en daterad release; releaseunderlaget samlas i stället upp av en
separat releasekandidat.

<!-- MATRUNDAN_RELEASE_NOTE_BEGIN -->
<!-- Skriv 1–3 korta punkter här. -->
<!-- MATRUNDAN_RELEASE_NOTE_END -->

För dokumentations-, test- eller verktygsändringar utan användarsynlig kod eller
migration:

- [ ] Version: inte relevant

CI läser releaseunderlagsmarkörerna för feature-PR:er och den exakta
`Version: inte relevant`-markeringen för maintenance-PR:er. Redan pågående
versionerade feature-PR:er kan under övergången fortsatt följa det äldre
kontraktet, men nya features ska normalt använda releaseunderlag ovan.

Motivering eller särskild risk:

### Renderad UX och Lovable

- Reviewnivå: `1` / `2` / `3` / inte relevant
- Granskade routes/states:
- Viewportar:
- Konkreta UX-/persona-fynd och korrigeringar:
- Screenshots/artifact: temporära / GitHub-artifact / inga
- Full nivå 3-grind: krävs / inte relevant
- Lovable uttryckligen begärt: ja / nej
- Lovable-konsultation/implementation: genomförd / inte begärd / blockerad

Om nivå 3-grind krävs:

- PR-branch + head-SHA:
- Demo/exempel/live jämförda:
- Användarens gransknings-/mergebesked:

Om Lovable uttryckligen har begärts:

- Verifierad Lovable-branch/synk:
- Previewlänk:

Se `docs/visual-review.md` för nivåer och exakta krav. Beskriv inte hela processen
på nytt här.

### Databas

Om databasen påverkas:

- Migration/objekt:
- Bakåtkompatibilitet och databevarande:
- Preflight/kontraktskontroll:
- Applicerad i produktion: ja / nej
- Autentiserad smoke/schema-cache när relevant:

Merge är inte databasdriftsättning.

## Verifiering

Lista endast kontroller som faktiskt har körts och deras resultat.

```text

```

- Tester: tillagda / ändrade / borttagna; för borttagen täckning, vilket test som täcker beteendet eller varför ingen täckning försvinner (se `docs/testing.md`)
- CI: grön / röd / väntar / ej körd
- CI-runner: hosted / self-hosted / ej relevant
- Ej verifierat eller kvarvarande begränsning:

## Utförare och godkännanden

Självrapporterat av agenten; se `docs/development-workflow.md`. GitHubs
autentiserade identitet (PR-öppnare, `merged_by`, workflow-`actor`) är ett separat
lager och skiljer inte mellan människa och agent. Skriv `ej tillämpligt` eller
`återstår` för steg som inte är gjorda.

- Implementation: utförd av … · godkänd av …
- Verifiering: utförd av … mot head … (återanvänd från … / ny)
- Granskning: utförd av … mot head …
- Merge: utförd av … · godkänd av … (chatt / GitHub)
- Databasdriftsättning: utförd av … · godkänd av … (chatt / GitHub)
- Publicering: utförd av … · godkänd av … (chatt / GitHub)

Utförare: människa, `ChatGPT`, `Codex`, `Claude Code`, `Lovable` eller workflow.

Raderna inför inga nya godkännandegrindar. Verifiering och granskning är normalt
agentägt arbete utan separat användargodkännande. **Godkänd av** fylls bara i för
de steg där en befintlig grind redan kräver det (implementation, merge,
databasdriftsättning, publicering), med var godkännandet gavs.

## Leveransstatus

- Branch:
- Commit/head:
- PR:
- Issue:
- Mergegodkännande: ja / nej
- Lovable-synk/preview: klart / inte begärt / återstår
- Databasdriftsättning: klart / inte relevant / återstår
- Publicering: klart / inte relevant / återstår

PR:n hålls draft medan implementation, diagnostik eller större visuell iteration
pågår. Merge, databasdriftsättning och publicering kräver de separata
godkännanden som beskrivs i `docs/development-workflow.md`.
