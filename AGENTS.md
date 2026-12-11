<!-- APP_STANDARDS:START -->
# Bkper App Standards

This section contains reusable architecture and quality guidance. It is editable, but preserve it by default and change it only when explicitly requested. Never replace this file wholesale merely to specialize the app. Preserve both guidance marker pairs and maintain the app-specific section as the app evolves.

Follow the Bkper App Quality Guidelines (`node_modules/bkper/lib/docs/apps/quality.md`) when implementing, refactoring, or reviewing this app.

## Read first

The app is written in Effect: an Effect `HttpApi` contract shared by an Effect Worker and an Effect UI client. Before writing code, read completely:

- `node_modules/effect/AGENTS.md`, including the HttpApi examples it links.
- For client work, the Effect UI guides that file links under "Building user interfaces with `effect/ui`": `node_modules/effect/ai-docs/src/90_ui/01_basics/LLMS.md` first, then each guide for the task at hand (`node_modules/effect/ai-docs/src/90_ui/*/LLMS.md`) and the examples it links.
- For UI work, `.agents/skills/webawesome/SKILL.md` and `.agents/skills/webawesome-design/SKILL.md`, synced from the installed Web Awesome by `bun run agent:skills`.

Follow upstream Effect and Effect UI conventions: name a file after its main export (PascalCase for classes, services, Schemas and components, such as `AppApi.ts` and `BooksPage.ts`; lowercase for plain modules, such as `routes.ts` and `main.ts`), let the folder show its role, and name Effect UI messages as its guide does.

## Architecture principles

Treat the app API as a first-class product surface:

- Expose reusable app behavior through typed `/api/v1/*` routes whenever it may be used by more than one caller. The shipped web client is only one consumer; scripts, external clients, and agents call the same routes.
- Design API operations around the app's domain behavior, not around the current UI.
- Keep business behavior in server services and expose it through thin HttpApi handlers. Keep components focused on rendering and user intent; do not hide app behavior only in the UI.
- The client reads Bkper directly only for what the signed-in person can already see; every write and app behavior goes through `/api/v1`.
- Prefer adding meaning with Schemas and Bkper properties before adding new structural layers.

## Layer map

Three Bun workspaces:

```text
shared/src/          — the contract both sides import
├── api/             — AppApi (HttpApi) and its error responses
└── domain/          — Schemas and pure functions of the contract
server/src/          — Worker: index.ts (entry), routes.ts (every route)
├── api/             — HttpApiBuilder handlers for AppApi, /openapi.json, API error mapping
├── events/          — /events: Schema-validated Bkper events dispatched to services
├── services/        — app behavior
└── connectors/      — one service per external system (BkperApi wraps bkper-js), Fake* test Layers beside it
client/src/          — Effect UI: main.ts (entry), App.ts (root, owns the route), routes.ts (AppRoute)
├── pages/           — one per route, composed by App
├── components/      — view code shared by pages
├── queries/         — one Query per file
├── domain/          — client-only Schemas, errors, pure functions
├── connectors/      — Auth (@bkper/web-auth), BkperApi (bkper-js), AppApiClient (HttpApiClient of AppApi)
└── kit/               — Web Awesome elements bound with Html.customElement: web-awesome.ts, plus a file for those only lazily loaded screens use
```

Imports flow one way: client and server import `shared/` and never each other; `shared/` imports only `effect`; pages compose components and queries; queries use connectors and domain Schemas; only App imports pages. Only connectors reach the network. Tests sit beside the code they test (`BooksPage.scene.test.ts`, `Balances.test.ts`), use fake Layers, and never read from or write to live Books.

## Enforced checks

`bun run check` is the single gate. It runs:

- `bun run check:agent-guidance` — both marker pairs of this file, once each, in order.
- `bun run agent:skills` — Web Awesome agent skills synced from the installed package.
- `bun run check:generate` and `bun run check:generated` — `bkper app build` output: committed `env.d.ts` and `.dev.vars.example` are current.
- `bun run check:format` — oxfmt (`.oxfmtrc.json`); fix with `bun run format`.
- `bun run check:lint` — oxlint with the Cloudflare and Effect strict presets, type-checked on tsrs, warnings denied (`oxlint.config.ts`, `tsconfig.base.json`).
- Module boundaries in `oxlint.config.ts` — `no-restricted-imports` and `no-restricted-globals` per folder; each message says what to do instead.
- `no-await-in-loop` in `oxlint.config.ts` — batch requests or run them in parallel; a loop that must stay sequential disables it on that line with the reason.
- `bun run check:test-presence` — each component, query, and HttpApi group handler has a test beside it.
- `bun run check:test` — Vitest in every workspace, including the OpenAPI snapshot `server/src/api/openapi.snapshot.json`.
- `bun run check:build` — client production build.
- `bun run check:bundle` — the JavaScript the first screen loads stays under its brotli budget in `scripts/check-bundle-budget.ts`; load later screens lazily instead of raising it.
- `bun run check:ui` — UI baseline: Web Awesome, `@bkper/web-design` and `@bkper/web-components` dependencies, theme CSS, the theme script before the app entry (inlined by `client/vite.config.ts`), a static shell in `#app` of `client/index.html`, `client/src/kit/web-awesome.ts`, and a built `index.html` that loads only Vite's `/assets/` scripts.

Never loosen a lint rule, tsconfig flag, or test to get green. A lint exception needs its reason written next to it in `oxlint.config.ts`.

## Bkper modeling

Think in resources, movements, and balances. Represent business reality with Accounts, Groups, Transactions, and properties before adding app storage. Prefer drafts that a person reviews and posts over posting movements automatically, and ignore events the app itself produced. Design workflows around the Book: processes change its state, and its state changes start processes.

Storage order: settings and meaning go in properties of Books, Accounts, Groups, and Transactions. `KV` holds only technical state, such as caches of outside data and deduplication, keyed with the Book ID and used only after checking access to that Book. Credentials for outside services are secrets (`bkper app secrets put`), never app data. Use the `DB` service (D1) for records with no place in a Book, when the app must query many of them or keep a rule across several writes. The Book is the source of truth: app storage complements it and never replaces it. Declaring a storage service is a deliberate change.

Bkper payloads keep their canonical `bkper.*` types: bridge them with `Schema.declare` and the `x-typescript-type` annotation, as `shared/src/domain/BkperBook.ts` does; never recreate Bkper API interfaces. The bridge only types the payload, so request bodies still need concrete Schemas.

## API contract

`shared/src/api/AppApi.ts` is the contract: the server implements it with `HttpApiBuilder`, the client calls it with `HttpApiClient`, and `/openapi.json` is generated from it. Errors use the body `{ success: false, error: { code, message } }` from `shared/src/api/ApiError.ts`.

API evolution rules:

- `/openapi.json` is the single canonical public contract. It may contain multiple API versions over time.
- Keep `/api/v1/*` and its existing schema names stable once clients may depend on them.
- Do not rename or version schemas just for additive changes. Old clients should keep working until they explicitly upgrade.
- Safe changes are additive: new routes, new optional request fields, and new optional response fields.
- Breaking changes include removing or renaming fields, changing field types or meaning, changing route semantics, narrowing accepted input, or making optional inputs required.
- Put breaking changes in a new group such as `/api/v2/*`; do not mutate existing `v1` contracts. Keep the old handlers and Schemas for existing clients.
- Mark old endpoints deprecated in OpenAPI only after a migration path exists.

Agent API change checklist:

1. Classify the requested change before editing code: additive or breaking.
2. Change `AppApi` and its Schemas in `shared/`, the handler and service in `server/`, their tests, and the client if it uses the route.
3. Review the OpenAPI snapshot diff and update it intentionally.
4. Never remove, rename, or tighten a published `v1` field or route unless the user explicitly asks to break compatibility.

## Authentication

Do not implement custom OAuth flows, redirect handling, or token refresh.

| Context | Pattern | Location |
| ------- | ------- | -------- |
| Web client | The Auth service wraps `@bkper/web-auth`; BkperApi and AppApiClient take its token and refresh once on 401 | `client/src/connectors/` |
| Other API callers | Send `Authorization: Bearer <bkper-oauth-token>` to `/api/v1/*` | — |
| Server API and events | The platform validates bearer auth and injects outbound auth into server-side `new Bkper()`; never read or forward the token | `server/src/connectors/BkperApi.ts` |
| Local dev | Vite client auth and local outbound use your CLI credentials (`bkper auth login`) | `client/vite.config.ts`, `bkper app dev` |

## Client

- Effect UI owns components, state, Commands, Queries, routing, and tests; use its patterns, not ad-hoc state or listeners.
- Pages do not know the URL: they emit events, and App changes the route through `client/src/routes.ts`.
- Give each query a typed error whose message is safe to show; a defect blanks the component.
- Render the first paint before authentication finishes, and keep login and load failures to a safe message.
- Keep the static shell in `#app` of `client/index.html` matching the app's first screen, in plain HTML and CSS without `wa-*` elements; `main.ts` replaces it when the App mounts.
- Keep the `BKPER_LIVE_HOST` branch in `client/vite.config.ts`: the Bkper Agent's sandbox shows the app live through it. Effect UI DevTools runs in the local dev server only.

## UI grounding

- Use Web Awesome components for every visible control; bind each new one in `client/src/kit/web-awesome.ts`, or in a kit file of its own when only lazily loaded screens use it, so the first screen stays within its budget.
- Style with `@bkper/web-design` tokens in `client/src/styles.css` instead of ad-hoc design constants.
- Keep the look consistent with Bkper: light and dark themes, sidebar width when embedded in a Book, phone width.

## README

Keep `README.md` focused on end users: it appears on the app listing. Include concise API access details when relevant; keep development setup, architecture, and compatibility rules here.

## Development

Requires Node.js (`.nvmrc`) and Bun (`npm install -g bun`): Bun installs dependencies and runs scripts; Vite, Vitest, and the `bkper` CLI run on Node.

```bash
bkper auth login
bun install
bun run dev
```

This runs `vite dev` (client with HMR and Effect UI DevTools) and `bkper app dev` (one Miniflare Worker, plus an event tunnel when events are configured).

## Verification

Before considering a code change complete:

1. Review the changed code against the Bkper App Quality Guidelines and the judgment rules above.
2. Run `bun run check`.
3. For UI changes, look at the running app in light and dark themes.

## Build and deploy

```bash
bun run deploy:preview # check, local build + explicit preview deployment
bun run deploy         # check, local build + explicit production deployment
```

Git push never deploys. Each environment holds one deployment, so for managed source the Platform deploys only the latest commit on `main`. Keep unfinished work on `main` too, gated in code to the preview environment. Managed sync/deploy safely push a clean committed attached branch and deployment verifies that exact remote commit before uploading the existing local build. This is best-effort source provenance, not reproducible remote CI. External and monorepo workflows retain direct upload behavior.

Before any deploy:

1. Run `git switch main && git pull --ff-only`; `git status` shows a clean tree.
2. In `bkper app status`, the commit live in the target environment is part of `main` (`git merge-base --is-ancestor <sha> main`). If it is not, stop and ask the person: the deploy would drop someone's work.
3. Review new migrations: add first, remove in a later deploy, never a breaking change in one step.

After deploying to preview:

4. The deploy output's `Verified SHA` is your `HEAD`.
5. `bkper app logs --preview --since 10m --level warn` shows no new errors.
6. Call each changed route with `bkper app api request <appId> <path> --preview`, and open each changed screen on the preview in light and dark themes.
7. Report what changed, the preview URL, and what you checked. Deploy to production only after the person explicitly approves.

In production, deploy the commit that passed preview (its preview SHA is your `HEAD`), then repeat steps 4 and 5 without `--preview`.

To return to earlier code, revert it on `main` and deploy it like any change. To clone managed source, run `bkper app clone <appId> [path]`, enter the clone, and run `bun install`; clone never executes repository lifecycle scripts.

Build output: client → `dist/client/`, Worker bundle → `dist/server/`.
<!-- APP_STANDARDS:END -->

<!-- APP_SPECIFICS:START -->
# My Bkper App

## Overview

A Bkper app on the single Worker platform model:

- **Client**: Effect UI app where the signed-in user picks an accessible Book and sees its Accounts' balances, with Web Awesome controls.
- **Server**: Effect Worker serving `AppApi` under `/api/v1/*`, `/openapi.json`, `/events`, and the client's static assets.
- **Events**: Creates a draft of the Book's `draft_percentage` (20% by default) on `TRANSACTION_CHECKED`.
- **State**: No app storage: the setting lives in a Book property and retry safety in a Bkper remote id.

## Starter behavior and domain flow

The starter demonstrates one balanced resource movement without changing balances until a person posts the resulting draft:

1. Bkper sends a `TRANSACTION_CHECKED` event to `/events`.
2. The handler ignores events produced by this app and events without a posted transaction, transaction id, nonzero amount, date, source Account, and destination Account.
3. The handler reads the percentage from the event Book's `draft_percentage` property, a percent as people type it (`20`, `12.5`); missing or blank means 20. A value that is not a number above 0 and up to 100 creates nothing and answers the event with `error`, shown in the Book's activity.
4. The service calculates that percentage of the checked amount and creates a draft moving it from the original source Account to the original destination Account on the same date, with the remote id `<app id>-<checked transaction id>`. Bkper keeps one transaction per remote id in a Book, so a repeated or replayed event returns the existing draft instead of creating another, and the answer (`Draft: 20% of Sale - 20.00`) reports the draft Bkper returned.
5. The draft remains available for human review and does not affect Book balances until posted.

`bkper.yaml` suggests `draft_percentage` through `propertiesSchema`. The app declares no storage service.

The client lists the user's Books directly with `bkper-js` and loads the selected Book's balances from `GET /api/v1/books/{bookId}/balances`, which requires view permission. `?bookId=` in the URL selects a Book: standalone, each selection is a history entry; embedded in a Book, it only replaces the URL.

## Resources and routes

| Resource or behavior | Route or implementation |
| -------------------- | ----------------------- |
| Health check | `GET /health` |
| API ping | `GET /api/v1/ping` |
| Account balances for a Book | `GET /api/v1/books/{bookId}/balances` |
| Unknown API route | `/api/*` → 404 error body |
| OpenAPI contract | `GET /openapi.json` |
| Checked transaction events | `POST /events` |
| Static client | Worker fallback backed by the `ASSETS` binding |
| Draft percentage setting | Book property `draft_percentage` |

## Configuration

```yaml
propertiesSchema:
    book:
        keys:
            - draft_percentage

deployment:
    server: server/src/index.ts
    client: client
    services: []
    secrets: []
    compatibility_date: "2026-01-28"
```

## Key files

| Task | File |
| ---- | ---- |
| Change the API contract | `shared/src/api/AppApi.ts` |
| Add contract Schemas | `shared/src/domain/` |
| Implement API endpoints | `server/src/api/ApiV1Handlers.ts` |
| Add server behavior | `server/src/services/` |
| Handle events | `server/src/events/EventRoutes.ts` |
| Call Bkper from the server | `server/src/connectors/BkperApi.ts` |
| Add Worker routes | `server/src/routes.ts` |
| Change what the URL holds | `client/src/routes.ts` |
| Change the root and navigation | `client/src/App.ts` |
| Add a page | `client/src/pages/` |
| Load data in the client | `client/src/queries/` |
| Call Bkper or the app API from the client | `client/src/connectors/` |
| Use a new Web Awesome component | `client/src/kit/web-awesome.ts` |
| Add styles | `client/src/styles.css` |
| Configure client dev/build | `client/vite.config.ts` |
| Configure lint and module boundaries | `oxlint.config.ts` |
| Configure the app | `bkper.yaml` |

## Commands

| Command | Does |
| ------- | ---- |
| `bun run dev` | Client and Worker locally |
| `bun run check` | Every check (the gate) |
| `bun run test` | Tests of every workspace (`bun test` is Bun's own runner, not this script) |
| `bun run lint` | oxlint with type-check |
| `bun run typecheck` | tsrs type-check only |
| `bun run format` | Format with oxfmt |
| `bun run build` | Type-check and build client and Worker |
<!-- APP_SPECIFICS:END -->
