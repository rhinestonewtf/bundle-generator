# bundle-generator — Claude Instructions

An interactive CLI that builds, saves and replays intents against a real
Rhinestone Orchestrator. It is the tool people reach for when they need to ask
"does this route actually work end to end", against `dev`, a local
orchestrator — or **prod**.

**Read the safety section before running anything.** `pnpm replay --env prod
--mode execute` signs and submits real intents from a real funded account on
mainnet. There is no dry-run default and no confirmation gate.

## Why it exists / what breaks without it

The orchestrator's happy path spans quoting, route planning, settlement-layer
selection, signing, submission and fill. Reproducing one specific shape of that
— a given source/target pair, a given settlement layer, a sponsored intent, two
intents racing — is tedious to do by hand and impossible to do repeatably.

This repo makes an intent a **JSON file you can re-run**. That's what makes it
useful for reproducing a bug, bisecting a regression, or generating load against
dev.

Nothing in production depends on it. If it breaks, engineers lose their fastest
way to exercise the orchestrator, not a customer-facing capability.

## Where it sits in the intent lifecycle

At the very front, standing in for an integrator's app:

```
intents/*.json ──▶ bundle-generator ──▶ @rhinestone/sdk ──▶ orchestrator
                     (signs with            (prepare /        dev | prod | local
                      OWNER_PRIVATE_KEY)     sign / submit)
                          │
                          └──▶ viem public clients, direct to chain RPCs
                               (balances, app-fee reads, local-fork funding)
```

It is a client, not a service: nothing calls it, it listens on no port, and it
has no deployment. There is no ArgoCD Application and no image.

## Ownership

No `CODEOWNERS`. Contributors by commit volume: **Konrad Kopp** (by a wide
margin), **Diego Braga**, **Aman Raj**, **Kai Aldag**, **Tadas Valiukas**,
**Timur Badretdinov**.

## Running it

```sh
pnpm i
cp .env.example .env      # fill the API key for the env you're targeting

pnpm address              # smart account address
pnpm balance              # balances across supported chains
pnpm new                  # interactive: build, save and run a new intent
pnpm replay               # replay saved intents from intents/
pnpm app-fee-balance

pnpm typecheck            # tsc --noEmit
pnpm check                # biome lint + format
pnpm check:fix
```

Every command except `pnpm new` takes `--env <prod|dev|local>` and prompts if
omitted; `pnpm new` always prompts.

Every command, `pnpm new` included, takes `--orch <v1|v2>`, falling back to
`ORCH_VERSION`, then `v1`; it never prompts. Each run prints the version and
host. v2 is dev only: `--env prod` (not public, RHI-9712) and `--env local`
(its `POST /intents` only runs in the cluster) are refused, as are `balance`
and `app-fee-balance`, which read v1-only endpoints.

## Key files

| path | what |
|---|---|
| `src/cli.ts` | Prompts, argument parsing, and **intent-file validation** |
| `src/main.ts` | The actual run: route → sign → submit → execute → index, with timing |
| `src/drivers/` | The orchestrator behind a `Driver` (`types.ts`) for `new`/`replay`/`address`, picked by `--orch` in `index.ts`; `v1.ts` wraps `@rhinestone/sdk`, `v2.ts` is a stub until RHI-9729 |
| `src/new-intent.ts`, `src/existing-intent.ts` | Entry points for `pnpm new` / `pnpm replay` |
| `src/types.ts` | The intent file schema — the authoritative shape |
| `src/utils/environments.ts` | The three environments, which API key each needs, and the orchestrator host per version |
| `src/funding.ts` | `LOCAL_TESTNET` anvil funding via storage-slot writes |
| `intents/` | Saved intents — **gitignored**, so they are yours alone |

## Gotchas

- **`--mode execute` against `--env prod` spends real money on mainnet.** It
  signs with `OWNER_PRIVATE_KEY` and submits. Use `--mode route` when you only
  want to see what the orchestrator would do — `--mode simulate` submits a dry
  run, which the orchestrator 403s unless the API key has the relayer scope —
  and double-check `--env` before every prod run: `pnpm replay` skips the env
  prompt whenever `--env` is passed.
- **This repo is also cloned as `simulation-tests`.** There is no
  `rhinestonewtf/simulation-tests` repo; local checkouts and notes calling it
  "sim-tests" or "simulation-tests" point at *this* remote. Confirm with
  `git remote -v` before concluding a change is missing.
- **`settlementLayers` is `{ include: [...] }` or `{ exclude: [...] }`, never a
  bare array.** The SDK's `SettlementLayerFilter` has no array form, so
  `cli.ts` rejects one outright. Exactly one of `include`/`exclude`, non-empty.
- **`KNOWN_SETTLEMENT_LAYERS` in `cli.ts` is a hand-maintained mirror** of the
  SDK's list, which isn't exported as a runtime value. A layer added to
  `@rhinestone/sdk` is rejected here until this array is updated.
- **There is no CI.** The repo has no `.github/` directory at all — no build, no
  typecheck, no test on a pull request. `pnpm check` + `pnpm typecheck` locally
  are the entire quality gate, and `tsx` transpiles without type-checking, so a
  type error can be merged and only surfaces at runtime.
- **The account address derives from the account descriptor, so the SDK's
  default account version is load-bearing.** `createRhinestoneAccount`
  (`src/drivers/v1.ts`) pins `nexus 1.2.1`; SDK v2 moved that default up from
  1.2.0 and silently re-derived every account to a new address, which surfaces
  as `No balances available` on an account that is provably funded on-chain.
  Changing it means migrating the float first — and the *old* account has to
  sign that, so the pin moves last.
- **SDK v2 rejects token symbols** (`normalizeTokenAddress` wants a hex address
  on every EVM chain) and `GET /chains` can't fill the gap — it reports
  `supportedTokens: 'all'` for most chains. Intent files stay symbol-based;
  `src/utils/registry.ts` resolves them from the chain-facts artifact at
  runtime, deliberately unpinned so a new chain needs no dependency bump.
- **Neither "it errored" nor "it submitted" tells you whether an intent
  settled.** Receipt enrichment runs after `waitForExecution` on viem's default
  public RPC, so a lagging RPC throws `BlockNotFoundError` on a completed
  intent; conversely a submitted intent can still end `FAILED`/`EXPIRED`. Read
  `sdk.getIntentStatus(intentId)`, or the chain.
- **`intents/` is gitignored.** Saved intents never leave your machine, so
  "replay the intent from that bug" means someone has to paste the JSON. Keep
  reproductions in the ticket, not just on disk.
- **`--async` is incompatible with `--quote interactive`** — you can't be
  prompted per intent while they run in parallel. `--async` is how you produce
  the overlapping-intent cases that only show up under a tight race.
- **`sourceAssets` overrides `sourceTokens` for routing**, and its three accepted
  shapes are not interchangeable: a plain list applies the same tokens to every
  source chain, a per-chain map differs per chain, and the exact-inputs form
  pins amounts. Getting a thin single-chain source is the usual cause of an
  `INSUFFICIENT_BALANCE` quote — pool with `sourceChains: []` plus
  `sourceAssets`.
- **`auxiliaryFunds` token keys must be addresses, not symbols** — the SDK
  requires addresses there, and decimals are read from the chain.
- **`LOCAL_TESTNET=true` funding is a hardcoded table** of token addresses and
  ERC-20 balance storage slots in `src/funding.ts`, covering a few tokens on
  mainnet/base/arbitrum only. Tokens outside it are skipped with a warning, not
  an error — so a local run can proceed with an unfunded account and fail later
  for an unrelated-looking reason.
- **`useDevContracts` is `true` for both `dev` and `local`, `false` for `prod`.**
  It's derived from the env name in `src/utils/environments.ts`, not
  configurable — pointing `local` at a prod-contracts orchestrator needs a code
  change.
