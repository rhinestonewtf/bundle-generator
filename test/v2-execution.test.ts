import assert from 'node:assert/strict'
import { test } from 'node:test'
import fc from 'fast-check'
import {
  type Address,
  bytesToHex,
  decodeFunctionData,
  erc20Abi,
  formatUnits,
  getAddress,
  type Hex,
} from 'viem'
import type { Call, ExecutionDriver } from '../src/drivers/types.js'
import { processExecution } from '../src/main.js'
import type { ExecutionCall } from '../src/types.js'

const usdc: Address = '0x036cbd53842c5426634e7929541ec2318f3dcf7e'
const artifact = {
  version: 'test',
  chains: {
    84532: {
      caip2: 'eip155:84532',
      name: 'Base Sepolia',
      vmType: 'evm',
      network: 'testnet',
      tokens: [{ symbol: 'USDC', address: getAddress(usdc), decimals: 6 }],
    },
  },
}

const bytes = (length: number) =>
  fc.uint8Array({ minLength: length, maxLength: length }).map(bytesToHex)
const address = bytes(20)
const transfer = fc.record({
  to: address,
  amount: fc.bigInt({ min: 0n, max: 2n ** 96n }),
})
const raw = fc.record({ to: address, data: fc.uint8Array().map(bytesToHex) })

const fakeDriver = (
  intentId: bigint,
  transactionHash: Hex,
  prepared: Call[][] = [],
  submit: ExecutionDriver['submit'] = async () => 'submitted',
): ExecutionDriver => ({
  address: () => `0x${'ab'.repeat(20)}`,
  prepare: async ({ calls }) => {
    prepared.push(calls)
    return { intentId }
  },
  sign: async () => 'signed',
  submit,
  wait: async () => ({ transactionHash }),
  failure: (error) => (error as { code?: string }).code,
})

test('a v2 execution sends transfers as ERC-20 calldata and prints its intent and transaction', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json(artifact))
  const log = t.mock.method(console, 'log', () => {})
  await fc.assert(
    fc.asyncProperty(
      fc.array(fc.oneof(transfer, raw), { minLength: 1, maxLength: 4 }),
      fc.bigInt({ min: 0n, max: 2n ** 256n - 1n }),
      bytes(32),
      async (calls, intentId, transactionHash) => {
        log.mock.resetCalls()
        const prepared: Call[][] = []
        const succeeded = await processExecution(
          {
            chain: 'BaseSepolia',
            calls: calls.map(
              (call): ExecutionCall =>
                'amount' in call
                  ? {
                      transfer: {
                        token: 'USDC',
                        to: call.to,
                        amount: formatUnits(call.amount, 6),
                      },
                    }
                  : call,
            ),
          },
          fakeDriver(intentId, transactionHash, prepared),
        )

        assert.equal(succeeded, true)
        assert.equal(prepared.length, 1)
        assert.equal(prepared[0].length, calls.length)
        for (const [i, call] of calls.entries()) {
          const sent = prepared[0][i]
          if (!('amount' in call)) {
            assert.deepEqual(sent, call)
            continue
          }
          assert.equal(sent.to, usdc)
          assert.equal(sent.value, undefined)
          assert.deepEqual(
            decodeFunctionData({ abi: erc20Abi, data: sent.data }),
            {
              functionName: 'transfer',
              args: [getAddress(call.to), call.amount],
            },
          )
        }
        const output = log.mock.calls
          .map(({ arguments: [line] }) => line)
          .join('\n')
        assert.match(output, new RegExp(`Prepared intent ${intentId} `))
        assert.match(
          output,
          new RegExp(`IntentExecuted in ${transactionHash} `),
        )
      },
    ),
  )
})

test('a failed v2 submission prints the orchestrator code and trace ID', async (t) => {
  t.mock.method(console, 'log', () => {})
  const failures = [
    {
      error: Object.assign(new Error('chain 84532 is not enabled'), {
        code: 'unsupported_chain',
        traceId: 'trace-1',
      }),
      line: /failed with unsupported_chain: chain 84532 is not enabled \(trace trace-1\)$/,
    },
    {
      error: Object.assign(new Error('fetch failed'), { traceId: '' }),
      line: /failed: fetch failed$/,
    },
  ]
  for (const { error, line } of failures) {
    const printed = t.mock.method(console, 'error', () => {})
    const succeeded = await processExecution(
      {
        chain: 'BaseSepolia',
        calls: [{ to: usdc, data: '0x' }],
      },
      fakeDriver(1n, '0x', [], async () => {
        throw error
      }),
    )
    assert.equal(succeeded, false)
    assert.equal(printed.mock.callCount(), 1)
    assert.match(printed.mock.calls[0].arguments[0], line)
    printed.mock.restore()
  }
})
