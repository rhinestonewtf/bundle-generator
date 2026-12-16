import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import * as fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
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
import { getRpcPortfolio } from '../src/utils/balances.js'

type Holding = {
  chain: number
  symbol: string
  address: Address
  decimals: number
}

const account: Address = `0x${'ab'.repeat(20)}`
const eth = (chain: number): Holding => ({
  chain,
  symbol: 'ETH',
  address: zeroAddress,
  decimals: 18,
})
const usdc = (chain: number, address: Address): Holding => ({
  chain,
  symbol: 'USDC',
  address,
  decimals: 6,
})
const known = [
  eth(8453),
  usdc(8453, '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913'),
  {
    chain: 8453,
    symbol: 'WETH',
    address: '0x4200000000000000000000000000000000000006',
    decimals: 18,
  },
  eth(42161),
  usdc(42161, '0xaf88d065e77c8cc2239327c5edb3a432268e5831'),
  eth(84532),
  usdc(84532, '0x036cbd53842c5426634e7929541ec2318f3dcf7e'),
  {
    chain: 42220,
    symbol: 'CELO',
    address: '0x471ece3750da237f93b8e339c536989b8978a438',
    decimals: 18,
  },
] satisfies Holding[]
const [baseEth, baseUsdc, baseWeth, , arbitrumUsdc, , sepoliaUsdc, celo] = known

const evm = (chainId: number, network: string, tokens: Holding[]) => ({
  caip2: `eip155:${chainId}`,
  name: `Chain ${chainId}`,
  vmType: 'evm',
  network,
  tokens: tokens.map(({ symbol, address, decimals }) => ({
    symbol,
    address,
    decimals,
  })),
})
const artifact = {
  version: 'test',
  chains: {
    8453: evm(8453, 'mainnet', [baseEth, baseUsdc, baseWeth]),
    42161: evm(42161, 'mainnet', [arbitrumUsdc]),
    84532: evm(84532, 'testnet', [sepoliaUsdc]),
    42220: evm(42220, 'mainnet', [celo]),
    99901: evm(99901, 'mainnet', []),
    792703809: {
      caip2: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
      name: 'Solana',
      vmType: 'svm',
      network: 'mainnet',
      tokens: [
        {
          symbol: 'USDC',
          address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
          decimals: 6,
        },
      ],
    },
  },
}

const byLocation = (a: Holding, b: Holding) =>
  a.chain - b.chain || a.address.localeCompare(b.address)

test('v2 balance reads native and known ERC-20 balances over RPC', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json(artifact))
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

test('app-fee-balance still refuses --orch v2 before reading credentials', (t) => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'app-fee-'))
  t.after(() => fs.rmSync(cwd, { recursive: true }))
  const result = spawnSync(
    process.execPath,
    [
      '--import',
      import.meta.resolve('tsx'),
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
