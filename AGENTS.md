# Second Bite repository guide

## Where to look

| Need | Read |
| --- | --- |
| System map & module dependency boundaries | [ARCHITECTURE.md](ARCHITECTURE.md) |
| Cross-cutting runtime mechanics & invariants | [docs/internals/runtime-and-invariants.md](docs/internals/runtime-and-invariants.md) |
| Module contracts & test matrices | `docs/specs/<module>.md`, `docs/tests/<module>.md` |
| Engineering rules & topic guidelines | [docs/conventions.md](docs/conventions.md), [docs/guidelines/](docs/guidelines/) |
| Operations & releases | [docs/runbooks/backend.md](docs/runbooks/backend.md), [docs/runbooks/ci-cd.md](docs/runbooks/ci-cd.md) |
| Vision, roadmap & product brief | [docs/vision.md](docs/vision.md), [docs/roadmap.md](docs/roadmap.md), [docs/brief/](docs/brief/second-bite-app-requirements-it.md) |
| Accepted decisions & prior research | `docs/decisions/`, [docs/research/](docs/research/README.md) |

## Area guides

- Backend work in `server/`: follow [docs/guidelines/backend.md](docs/guidelines/backend.md).
- Web work in `web/`: follow [docs/guidelines/web.md](docs/guidelines/web.md) and the checklist in [web/AGENTS.md](web/AGENTS.md).
- Mobile work in `mobile/`: follow [docs/guidelines/mobile.md](docs/guidelines/mobile.md) and the checklist in [mobile/AGENTS.md](mobile/AGENTS.md).

## Operating rules

- Classify knowledge before writing it: what exists in `ARCHITECTURE.md` or `docs/specs/`; product intent in `docs/vision.md`; reusable policy in `docs/conventions.md` or `docs/guidelines/`; change-local reasoning in the active increment; planned work only in the roadmap or an increment, never as a current fact ([operating model](docs/guidelines/operating-model.md)).
- Reuse before building: check the standard library, the installed libraries and the existing code first ([reference-based design and scope control](docs/conventions.md#reference-based-design-and-scope-control)).
- Add no speculative structure: no empty module or package, no single-implementation interface, no temporary runtime mode or convenience endpoint ([change design](docs/conventions.md#change-design)).
- A change that adds or alters a business capability starts with an increment directory holding `design.md` and `plan.md`; a new module starts with [boundary discovery](docs/conventions.md#boundary-discovery).
- Linear is the source of truth for work and progress: every piece of work has an assigned issue, kept current while it moves, with what was researched and what was delivered written on it ([Linear as the record of work](docs/guidelines/operating-model.md#linear-as-the-record-of-work)). Name the branch as the issue suggests (`<user>/sec-<n>-<slug>`) and write commit subjects as `type(scope): summary (SEC-<n>)`.
- A feature or a fix reaches `main` through a pull request, merged once its checks pass. A change that touches only documents (`docs/`, `AGENTS.md` and other Markdown) is the exception: push it to `main` at once.
- The repository is public. Never write a password, token, private key, phone number, personal address or other secret or personal value to Git, documents, Linear, logs or command history; record only where a secret is managed ([data and security](docs/conventions.md#data-and-security)).
- Write repository documents in English, and update them in the change that makes them true. A source kept as received stays in its own language.
- Comments and living docs: default to no comment; write 1–4 line comments only for non-obvious invariants, external quirks, or `From:` references (never restate code, narrate diffs, or cite bare ticket IDs). Keep `ARCHITECTURE.md` as a concise system map and ownership boundary doc; do not append PR summaries, screen/route walkthroughs, or field/endpoint catalogs that can be read from code or `docs/specs/`.
- Record an ADR only after the decision is accepted and implementation has started. ADRs are append-only; supersede one with a new ADR.
- Clone repositories studied for reference into the git-ignored `.tmp/` folder; never commit them.

## Agent skills

Skills live in `.agents/skills/` (read by Codex and OpenCode); `.claude/skills` is a symlink to it for Claude Code, as in MemoryOS and BeyondPilot (a Windows checkout needs `git config core.symlinks true`). Go skills from community collections are vendored there; their sources and what was left out are in [.agents/skills/SOURCES.md](.agents/skills/SOURCES.md). They describe idiomatic Go. Where a skill asks which architecture or layout to use, the answer is already given: [boundary discovery](docs/conventions.md#boundary-discovery) and the [backend guideline](docs/guidelines/backend.md). Where a skill and this repository disagree, this repository wins.

The Figma skills (`figma-build`, `figma-codegen`) are vendored beside them and work through the Figwright server in `.mcp.json`; design rules are in the [Figma guide](docs/guidelines/figma.md). The Flutter team's skills (`flutter-*`, `dart-*`) are vendored for `mobile/`; where they assume a state-management or networking package, the [mobile guideline](docs/guidelines/mobile.md) wins. Only skills from a package's own maintainers and from Very Good Ventures are vendored. Store releases use the `asc-*` skills (App Store Connect, through the `asc` CLI) and the `gplay-*` skills (Google Play, through the `gplay` CLI), each from its CLI's author.

Design exploration uses the [impeccable](https://impeccable.style/) skill, which is not vendored: each person installs it, and it reads [PRODUCT.md](PRODUCT.md) and `.impeccable/` from this repository.
