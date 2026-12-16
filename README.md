# Bundle Generator

CLI tool to generate and replay intents on the Rhinestone Orchestrator.

## Setup

The orchestrator v2 path depends on `@rhinestonewtf/sdk` (aliased as `@rhinestone/sdk-v4`), a private package on GitHub Packages visible only to Rhinestone org members. Set up access once:

```sh
gh auth refresh -h github.com -s read:packages
```

Then add this line to your user `~/.npmrc`:

```
//npm.pkg.github.com/:_authToken=${GITHUB_PACKAGES_TOKEN}
```

pnpm 11 ignores `${…}` in a project `.npmrc`, so the token line lives in the user file. The project `.npmrc` only points the `@rhinestonewtf` scope at GitHub Packages.

```sh
GITHUB_PACKAGES_TOKEN="$(gh auth token)" pnpm install
cp .env.example .env
```

Set the API key for your target environment in `.env`. The owner private key is used for signing and can be any valid private key.

## Environment variables

| Variable | Description |
|---|---|
| `OWNER_PRIVATE_KEY` | Private key for signing intents |
| `PROD_API_KEY` | API key for prod orchestrator |
| `DEV_API_KEY` | API key for dev orchestrator |
| `LOCAL_API_KEY` | API key for local orchestrator |
| `DEFAULT_TOKEN_RECIPIENT` | Default recipient address (falls back to owner) |
| `LOCAL_TESTNET` | Set to `true` to enable local testnet funding |
| `ORCH_VERSION` | Orchestrator version when `--orch` is omitted: `v1` (default) or `v2` |

## Orchestrator versions

Every command takes `--orch <v1|v2>`, falling back to `ORCH_VERSION`, then `v1`. It never prompts. Each run prints the version and host it uses.

| | `v1` | `v2` |
|---|---|---|
| `prod` | `https://v1.orchestrator.rhinestone.dev` | refused: not public yet |
| `dev` | `https://dev.v1.orchestrator.rhinestone.dev` | `https://dev.v2.orchestrator.rhinestone.dev` |
| `local` | `http://localhost:3000` | refused: `POST /intents` only runs in the cluster |

Under v2, `address` derives the account through SDK v4 and prints the same address as v1 for the same owner. `balance` reads balances from chain RPCs, since orchestrator v2 has no portfolio. `replay` runs [execution fixtures](#execution-fixtures) and prints each intent ID and the transaction that emitted `IntentExecuted`; a failed submission prints the orchestrator's error code and trace ID. `pnpm new` only builds token routes, and `app-fee-balance` reads a v1-only endpoint, so both refuse `--orch v2`.

A v2 execution runs through the account's IntentExecutor. `--account-type smart` needs the Nexus account deployed on the chain; `--account-type eoa` needs the EOA already delegated to Nexus through EIP-7702. The CLI never deploys or delegates an account.

## Commands

### `pnpm address [options]`

Prints the smart account address. `--orch v2` derives it through SDK v4 without calling the orchestrator; the address matches `--orch v1`.

| Option | Description |
|---|---|
| `--env <prod\|dev\|local>` | Set environment (prompts if omitted) |
| `--orch <v1\|v2>` | Set orchestrator version (defaults to `ORCH_VERSION`, then `v1`) |
| `--account-type <smart\|eoa>` | Set account type (defaults to `smart`) |

```sh
pnpm address                                  # interactive
pnpm address --env prod                        # non-interactive
pnpm address --env dev --account-type eoa
pnpm address --env dev --orch v2
```

### `pnpm balance [options]`

Shows token balances across all supported chains. `--orch v1` reads the orchestrator portfolio. `--orch v2` reads each EVM chain in the chain registry for the selected network over viem's default public RPC: the native balance plus every ERC-20 the registry lists for that chain. Chains it cannot read are listed after the balances.

| Option | Description |
|---|---|
| `--env <prod\|dev\|local>` | Set environment (prompts if omitted) |
| `--orch <v1\|v2>` | Set orchestrator version (defaults to `ORCH_VERSION`, then `v1`) |
| `--network <mainnet\|testnet>` | Set network type (prompts if omitted) |
| `--account-type <smart\|eoa>` | Set account type (defaults to `smart`) |

```sh
pnpm balance                                       # interactive
pnpm balance --env prod --network mainnet           # non-interactive
pnpm balance --env dev --network testnet --account-type eoa
pnpm balance --env dev --orch v2 --network mainnet
```

### `pnpm new`

Interactive CLI to create, save, and execute a new intent. `--orch <v1|v2>` applies here too.

### `pnpm replay [filename] [options]`

Replay saved intents from the `intents/` directory.

| Option | Description |
|---|---|
| `filename` | Replay a specific file (`.json` extension optional) |
| `--all` | Replay all intents without prompting |
| `--env <prod\|dev\|local>` | Set environment |
| `--orch <v1\|v2>` | Set orchestrator version (defaults to `ORCH_VERSION`, then `v1`) |
| `--mode <execute\|simulate\|route>` | Set execution mode. `--orch v2` only runs `execute` and does not prompt |
| `--async [delay]` | Run in parallel with optional delay in ms (default: 2500) |
| `--verbose` | Print all returned routes after transaction preparation |
| `--quote <best\|<layer>\|interactive>` | Pick the route to sign. Defaults to `best`. Pass a settlement layer name (e.g. `ECO`, `ACROSS`, `RELAY`) to force that layer, or `interactive` to choose from a list (incompatible with `--async`). |

Examples:

```sh
pnpm replay                                        # interactive
pnpm replay my-intent --env prod --mode execute     # specific file
pnpm replay --all --env dev --async 3000            # all, parallel
pnpm replay my-intent --quote ECO                   # force ECO settlement
pnpm replay my-intent --quote interactive           # pick from a list
pnpm replay my-intent --env dev --orch v2           # against orchestrator v2
```

## Intent JSON format

Intents are stored in `intents/*.json`. A file contains either a single intent object or `{ "intentList": [...] }`.

### Fields

| Field | Type | Required | Description |
|---|---|---|---|
| `targetChain` | `string` | yes | Target chain name (e.g. `"ArbitrumOne"`, `"Base"`) |
| `targetTokens` | `{ symbol, amount? }[]` | yes | Tokens to receive on target chain |
| `sourceChains` | `string[]` | yes | Source chain names (can be empty for auto-routing) |
| `sourceTokens` | `string[] \| object[]` | yes | Source tokens (symbols or `{ chain, address, amount }` objects) |
| `tokenRecipient` | `string` | yes | Address to receive tokens on target chain |
| `settlementLayers` | `{ include: string[] } \| { exclude: string[] }` | no | Restrict the layers considered. Exactly one of `include`/`exclude`, non-empty. Known: `ACROSS`, `ECO`, `RELAY`, `OFT`, `NEAR`, `RHINO`, `CCTP`. Omit for no restriction — a bare array is rejected (see below) |
| `sponsored` | `boolean` | yes | Whether the intent is sponsored |
| `sourceAssets` | see below | no | Source asset configuration (overrides `sourceTokens` for routing) |
| `recipient` | `string` | no | Recipient address for the orchestrator |
| `feeAsset` | `string` | no | Fee token symbol or address (e.g. `"USDC"`) |
| `destinationOps` | `boolean` | no | Whether to include target chain executions (default: `true`) |
| `auxiliaryFunds` | `Record<chain, Record<token, amount>>` | no | Off-chain balances for route-finding |
| `orch` | `"v1" \| "v2"` | no | Pin the intent to one orchestrator version; skipped or refused under the other |

### Execution fixtures

An entry with `calls` instead of `targetChain` executes those calls on `chain` from the account, with no token route. A call is raw calldata or a `transfer` of an ERC-20 token from the account. `orch` works here too.

```json
{
  "chain": "Base",
  "calls": [
    { "transfer": { "token": "USDC", "to": "0x...", "amount": "0.01" } },
    { "to": "0x...", "data": "0x..." }
  ]
}
```

Token routes need quotes, so only `--orch v1` runs them. Only `--orch v2` runs execution fixtures, and only with `--mode execute`. Its calls cannot send native value, so it refuses a `transfer` of the chain's native token; transfer an ERC-20 such as WETH instead. An intent the chosen version cannot run fails a named file with exit 1; under `--all` or a selection it is skipped, and the run ends with `ran N, skipped M`. Both happen before funding or any network call.

### `sourceAssets` formats

Three formats are supported:

**Simple token list** (same tokens across all source chains):
```json
"sourceAssets": ["WETH", "USDC"]
```

**Per-chain token map** (different tokens per chain):
```json
"sourceAssets": { "Base": ["WETH", "USDC"], "ArbitrumOne": ["USDC"] }
```

**Exact inputs with amounts**:
```json
"sourceAssets": [{ "chain": "Base", "token": "WETH", "amount": "0.001" }]
```

### `auxiliaryFunds`

Specifies off-chain balances (e.g. exchange accounts) that the route-finder can consider. Uses human-readable chain names. **Token keys must be addresses** (not symbols) since the SDK requires addresses here; decimals are read from the chain.

```json
"auxiliaryFunds": {
  "ArbitrumOne": { "0xaf88d065e77c8cC2239327C5EDb3A432268e5831": "500" },
  "Base": { "0x4200000000000000000000000000000000000006": "0.5" }
}
```

### Example intent

```json
{
  "intentList": [{
    "targetChain": "ArbitrumOne",
    "targetTokens": [{ "symbol": "WETH", "amount": "0.001" }],
    "sourceChains": ["Base"],
    "sourceTokens": [],
    "sourceAssets": { "Base": ["WETH", "USDC"] },
    "tokenRecipient": "0x...",
    "recipient": "0x...",
    "settlementLayers": { "include": ["ACROSS"] },
    "sponsored": false,
    "feeAsset": "USDC",
    "auxiliaryFunds": { "ArbitrumOne": { "0xaf88d065e77c8cC2239327C5EDb3A432268e5831": "500" } }
  }]
}
```
