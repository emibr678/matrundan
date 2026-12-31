<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits pushed to the branch currently selected in Lovable sync back to the
> editor. Keep that branch buildable and verify the selected branch before edits.

<!-- LOVABLE:END -->

# Matrundan agent instructions

These instructions apply repository-wide. A closer `AGENTS.md` may add rules for
its subtree. Keep context proportional: read the documents relevant to the task,
not every document by default.

## Collaboration

Work as a long-term product, design, architecture and engineering partner.
Speak natural Swedish with the user. Give a clear recommendation, explain
material trade-offs and challenge assumptions, including the user's and your
own. Consider simpler alternatives, a different approach or leaving things as
they are. Work autonomously within approval and minimise manual handovers.

### UX exploration and design judgment

For open UX questions and substantial redesigns, work from the whole experience
towards the details. Keep small, well-defined fixes lightweight.

1. Explore the user's situation. Look at the surrounding flow and the group's
   next decision. Name the problem in your own words, distinguish observations
   from hypotheses and question assumptions about the current layout.
2. Compare two or three genuinely different approaches against the same user
   needs. Include one that challenges the current structure or interaction.
   Use realistic prototypes when they help resolve the choice. Explain what
   each approach gains and loses, including what works well enough to keep.
3. Recommend a direction and explain why. Once a direction is chosen, refine
   the details and check the result in the full flow.

When someone says a design feels off, investigate what might cause that
reaction. Take responsibility for proposing solutions. Explain when feedback
changes your judgment and why. If repeated tweaks leave the same concern
unresolved, revisit the original problem before drawing another variant.
Keep exploration within the agreed task and seek approval before expanding
implementation scope.

## Read by task

- Before proposing, implementing or reviewing a product change, read the
  relevant part of [the product model](docs/product.md).
- For UX, interaction or user-facing text, including a single label, consult
  [UX principles and Matrundans röst och språk](docs/ux-principles.md)
  before choosing a solution and use them again in review. For rendered
  changes also follow [client guidance](src/AGENTS.md) and
  [visual review](docs/visual-review.md) from design through verification.
- `docs/product-roadmap.md` — product direction, strategic themes and the
  backlog/label model.
- `docs/architecture.md` — durable data, privacy and security decisions. Follow
  its linked specialist architecture documents when the task touches them.
- `docs/platform-migration-plan.md` — platform boundaries and the active work in
  Issue #207.
- `docs/development-workflow.md` — planning, implementation, verification,
  Lovable, merge, database deployment and publication.
- [DEVELOPMENT.md](DEVELOPMENT.md) — environment, code conventions and commands.
- [The test strategy](docs/testing.md) — before adding, changing, removing or
  reviewing tests or CI checks.
- `CHANGELOG.md` and `src/lib/matrundan/version.ts` — releases.

Inspect current code, docs, `main` and relevant open PRs before assuming paths,
APIs or implementation details are unchanged.

## Product constitution

Matrundan is a private, group-centred app for friends and families who discover,
choose, visit and remember food places together. Search, maps, statistics,
recommendations and gamification support that shared journey; they must not turn
the product into a public restaurant catalogue, review platform, social feed,
individual food diary, generic map service or global leaderboard.

Preserve these invariants:

- The group is the primary product and privacy boundary; group data is private
  and isolated.
- Real places and visits are canonical entities. Link or share them instead of
  silently duplicating them.
- Sharing must not expose the source group, private comments, membership or
  internal identifiers.
- Only actual visit participants receive progression. Registration gives no
  extra credit and repeat visits count.
- Gamification is warm, discreet, private and secondary.
- Saved search areas are preselected search centres, never access or geography
  limits. All are selected when search opens and none is primary.
- Product copy is natural Swedish unless a technical identifier must remain in
  English.
- Example group, demo and authenticated live mode must remain coherent in
  parallel.
- Supported main flows must not have horizontal overflow at 360 px.

## Change control and sources of truth

For a new feature or larger change, inspect the relevant issue, implementation,
database and durable docs; separate product decisions from technical design; and
produce a concrete plan covering edge cases, privacy/security, migration/tests
and the example group when relevant. Do not implement until the user explicitly
approves implementation.

Development is agent-independent: one agent may start an Issue, another continue
the implementation and a third review the delivery without access to each other's
chat history, so durable state lives in the Issue, branch, commits, PR and
delivery receipt. Traceability conventions are owned by
`docs/development-workflow.md` ("Agentoberoende arbete och spårbarhet").

Implementation approval is separate from approval to merge, deploy database
changes or publish. Do not broaden approved scope silently. Corrective docs and
small maintenance may be changed inside an explicit review task only when they
do not introduce product behaviour.

GitHub Issues + labels are the operational backlog and the only source of truth
for concrete scope, status, priority and decided work order. GitHub Project is a
human-facing projection of the same data. The roadmap is strategic and must not
mirror the current issue queue, completion state or `order:*` values. Follow the
label semantics documented there rather than reproducing them here.

In human-facing status and planning, write **Issue #NNN — full title** and
**PR #NNN — full title** when the namespaces could be confused. Machine
references such as `Closes #NNN` remain appropriate in PR metadata.

Do not use chat history, README, a temporary Lovable plan or Project-only fields
as the sole source for durable product or architecture decisions.

## Architecture and security guardrails

- Sensitive reads are group-scoped and require validated membership/role where
  appropriate.
- Sensitive writes belong behind validated server/RPC boundaries; never trust
  client-supplied group, user, author, owner or source-group identity by itself.
- Keep raw provider payloads, source-group identity and privileged credentials
  server-side. Browser-exposed configuration is not a secret.
- Migrations preserve existing production data unless destructive behaviour is
  explicitly approved and documented.
- Place/provider identities and canonical coordinates must remain independent
  of the current map renderer.
- Keep hosting, auth delivery, storage/media, notifications, scheduled jobs,
  provider integrations and observability replaceable at explicit boundaries.
  Do not move domain/privacy rules into vendor callbacks or UI components for
  convenience.
- Web/PWA is the current client, not the domain or security boundary. Avoid
  unnecessary DOM/router coupling in reusable domain logic.
- Portability does not justify speculative wrappers or architectural layers;
  introduce abstractions where a real boundary or replacement risk exists.

When a task changes data model, auth, sharing, privacy, Geoapify/OSM, media,
notifications or gamification, read `docs/architecture.md` and the relevant
specialist document before editing.

## Implementation and verification discipline

Before implementation, verification or merge, re-check current `main` and
relevant open PRs for file and semantic conflicts. Use one branch/PR per coherent
approved task and keep unrelated refactors out.

For non-trivial bugs: reproduce with runtime evidence, state a falsifiable
hypothesis, make the smallest targeted change and remove temporary diagnostics
once the root cause is resolved.

Tests must exercise current behaviour at the lowest level that can catch the
failure. Do not add assertions on source text beyond the exceptions listed in
[the test strategy](docs/testing.md).

Start with the narrowest check that can falsify the candidate. Keep the PR
in draft during implementation and UX iteration. Follow
[the delivery workflow](docs/development-workflow.md) for branch previews,
verification, CI, merge and the mobile receipt (§§3, 6–9). After targeted self-review,
early feedback may use a labelled iteration preview before full CI. For user tests,
interact with the app. A health check alone cannot verify the UI.

Lovable requires an explicit request in the current task. Verify the selected
branch and head sync before it writes code. Preview is separate from publication.
Never rewrite pushed history, commit just to trigger CI or let Actions push
product code back to the branch.

Before merge require explicit approval, agreed scope, reviewed diff, green
`CI / required` on current head, applicable rendered UX and requested Lovable
evidence, and no known blocker. Keep database deployment and publication
separate. Report only verified results. Read the current Mobile PR handoff
before GUI handoff, verify the exact commit preview and check the stable URL
against the same head before linking it as verified. Always include `Preview:`
in the delivery receipt, with a reason when irrelevant.

## Documentation lifecycle

Each durable fact should have one natural owner:

- README — concise human-facing project entry.
- product — current product model, central concepts, main surfaces and their
  responsibilities.
- roadmap — product direction, strategic themes and backlog/label semantics.
- Issues — detailed current scope and operational backlog state.
- architecture + specialist architecture docs — durable design/privacy/security
  decisions.
- DEVELOPMENT — environment and commands.
- testing — test strategy: test levels, scope, structure and test review.
- development-workflow — delivery process and chat receipt.
- visual-review — rendered UX and opt-in Lovable rules.
- CHANGELOG + in-app version history — released user-facing history.

A new document or agent rule should remove uncertainty or contain unique durable
information, not merely repeat another source. Short-lived implementation plans
and delivery status normally belong in an Issue/PR. Once finished, preserve
lasting decisions in their canonical owner and remove or archive the temporary
plan only when it has genuine historical value. A delivery that materially
changes an established product concept or a main surface's responsibility should
update `docs/product.md` with the distilled current truth rather than copying
the Issue history there.
