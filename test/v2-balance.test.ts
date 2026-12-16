import { onTestFinished, spyOn, test } from 'bun:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import * as fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import fc from 'fast-check'
import {
  type Address,
  type Chain,
  createPublicClient,
  custom,
  decodeFunctionData,
  encodeFunctionResult,
  erc20Abi,
  type Hex,
  isAddressEqual,
  toHex,
  zeroAddress,
} from 'viem'
import { getRpcPortfolio } from '../src/utils/balances'
import { artifact, type Holding, known } from './chain-facts'

const account: Address = `0x${'ab'.repeat(20)}`

const byLocation = (a: Holding, b: Holding) =>
  a.chain - b.chain || a.address.localeCompare(b.address)

test('v2 balance reads native and known ERC-20 balances over RPC', async () => {
  using _fetch = spyOn(globalThis, 'fetch').mockResolvedValue(
    Response.json(artifact),
  )
  await fc.assert(
    fc.asyncProperty(
      fc.array(
        fc.oneof(fc.constant(0n), fc.bigInt({ min: 1n, max: 2n ** 128n })),
        { minLength: known.length, maxLength: known.length },
      ),
      fc.boolean(),
      fc.subarray([8453, 42161, 42220, 84532]),
      async (amounts, testnet, down) => {
        const balanceOf = (chain: number, token: Address) =>
          amounts[
            known.findIndex(
              (k) => k.chain === chain && isAddressEqual(k.address, token),
            )
          ]
        const client = (chain: Chain) =>
          createPublicClient({
            chain,
            transport: custom(
              {
                async request({ method, params }) {
                  if (down.includes(chain.id)) throw new Error('rpc down')
                  if (method === 'eth_getBalance') {
                    assert.ok(isAddressEqual(params[0], account))
                    return toHex(balanceOf(chain.id, zeroAddress))
                  }
                  assert.equal(method, 'eth_call')
                  const { to, data } = params[0] as { to: Address; data: Hex }
                  const { args } = decodeFunctionData({ abi: erc20Abi, data })
                  assert.ok(isAddressEqual(args[0] as Address, account))
                  return encodeFunctionResult({
                    abi: erc20Abi,
                    functionName: 'balanceOf',
                    result: balanceOf(chain.id, to),
                  })
                },
              },
              { retryCount: 0 },
            ),
          })

        const { portfolio, failures } = await getRpcPortfolio(
          account,
          testnet,
          client,
        )

        const chains = testnet ? [84532] : [8453, 42161, 42220, 99901]
        const readable = chains.filter(
          (chain) => chain !== 99901 && !down.includes(chain),
        )
        assert.deepEqual(
          failures.map((failure) => failure.chainId),
          chains.filter((chain) => !readable.includes(chain)),
        )
        assert.equal(
          new Set(portfolio.map((token) => token.symbol)).size,
          portfolio.length,
        )
        assert.deepEqual(
          portfolio
            .flatMap(({ symbol, chains }) =>
              chains.map((holding) => ({ symbol, ...holding })),
            )
            .sort(byLocation),
          known
            .map((holding, i) => ({ ...holding, amount: amounts[i] }))
            .filter(
              ({ chain, amount }) => readable.includes(chain) && amount > 0n,
            )
            .sort(byLocation),
        )
      },
    ),
  )
})

test('app-fee-balance still refuses --orch v2 before reading credentials', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'app-fee-'))
  onTestFinished(() => fs.rmSync(cwd, { recursive: true }))
  const result = spawnSync(
    process.execPath,
    [
      fileURLToPath(new URL('../src/get-app-fee-balance.ts', import.meta.url)),
      '--env',
      'dev',
      '--orch',
      'v2',
    ],
    { cwd, env: {}, encoding: 'utf8', timeout: 10_000 },
  )
  assert.equal(result.status, 1, result.stderr)
  assert.match(result.stderr, /v2 has no app-fee endpoint/)
})
