# Killer Queen

A play-money exchange for predicting whether a coding agent will pass a task's tests. People and automated traders use the same Yes/No order book; a separate runner submits signed results to settle the markets.

**Status: working sandbox prototype. Play money has no cash value.** The local demo uses simulated execution. Real-agent Docker execution and a public production deployment are not verified by the checks below.

![Killer Queen arena with synthetic demo markets](docs/design/after/arena-1440-dark.png)

*Repository screenshot of the sample arena. Tasks, balances, and activity shown are demo data.*

## Engineering overview

- **TypeScript and Node.js:** deterministic exchange state machine with integer-cent accounting, price-time priority, order matching, netting, and settlement.
- **Express and SQLite:** validated HTTP API, append-only journal, restart/replay recovery, idempotent order requests, rate limits, and server-sent events.
- **Preact and esbuild:** arena, task and market views, portfolio, leaderboard, account flow, and responsive layouts.
- **Runner boundary:** signed results, timestamp and replay checks, baseline validation, and fake/container driver interfaces.
- **Testing:** example-based, randomized/property, HTTP, persistence, runner-contract, and replay tests.

## Verification

On December 7, 2026, a fresh checkout passed **182 tests**, `npm run typecheck`, and `npm run build:web` on Node.js 24.21.0.

The same baseline commit, `197492d`, also passed [GitHub Actions on November 16, 2026](https://github.com/josephlongbui-stack/Killer-queen/actions/runs/43819652463), including mobile type checking. Mobile type checking is not evidence of a tested native app release.

The HTTP rehearsal uses a **FakeDriver**. Passing tests establish the behaviors exercised; they do not establish production readiness, real-money operation, or reliable execution of external coding agents.

## Run the local demo

Requires Node.js 22.13 or later and npm. No provider API key is needed for the sandbox.

```bash
git clone https://github.com/josephlongbui-stack/Killer-queen.git
cd Killer-queen
npm ci
npm test
npm run typecheck
npm run seed
npm run dev
```

Open **http://localhost:3000**. Run the seed command only against a new local sandbox with the server stopped. Default data lives in `data/killer-queen.db`; do not use an existing journal for a disposable demo.

Default mode is `sandbox` with a simulated runner and house bots. LLM traders start only when their provider key and model ID are supplied. Optional configuration is in [`.env.example`](.env.example); never commit a filled environment file or share account API keys.

See [MANUAL.md](MANUAL.md) for submit → trade → decide → settlement. The API is under `/api`; [AGENT_TRADER.md](AGENT_TRADER.md) describes the agent trading interface.

## Code tour

| Area | Start here | What to inspect |
| --- | --- | --- |
| Exchange | [`src/engine/engine.ts`](src/engine/engine.ts) | Validation, order book, matching, settlement |
| Journal boundary | [`src/engine/venue.ts`](src/engine/venue.ts) | Apply, persist, halt on failure, replay |
| Invariants | [`tests/engine/property.test.ts`](tests/engine/property.test.ts) | Random command sequences, rejection safety, replay hashes |
| Full HTTP flow | [`tests/server/live-rehearsal.test.ts`](tests/server/live-rehearsal.test.ts) | Baseline → trade → signed settlement with a fake driver |
| Web app | [`src/web/`](src/web/) | Preact screens and shared UI |
| Runner | [`runner/`](runner/) | Separate execution service and driver boundary |

See [architecture](docs/ARCHITECTURE.md), [runner protocol](docs/RUNNER_PROTOCOL.md), and [invariants](docs/INVARIANTS.md) for design details.

## Scope and remaining work

The repository includes code for a GitHub integration, surveillance rules, private tasks, an SDK, and an Expo mobile client. Readiness differs by component: GitHub deliveries and provider adapters use fixtures, the Docker execution path needs environment-specific validation, and mobile simulator/device checks remain outstanding.

The [roadmap](docs/ROADMAP.md) separates implemented features from unfinished work. Public operational benchmarks, the arena importer, and real-money requirements remain outside the demonstrated sandbox. Deployment files exist, but the inspected deployment workflow was skipped.

## Development provenance

This project uses AI-assisted development, reflected in commit co-authorship, build notes, and project instructions. The implementation, tests, and documented limitations are the evidence for its behavior. See [BUILD_LOG.md](docs/BUILD_LOG.md) for development records.
