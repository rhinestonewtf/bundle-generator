import { spyOn, test } from 'bun:test'
import assert from 'node:assert/strict'
import fc from 'fast-check'
import {
  bytesToHex,
  decodeFunctionData,
  erc20Abi,
  formatUnits,
  getAddress,
  type Hex,
} from 'viem'
import type { Call, ExecutionDriver } from '../src/drivers/types'
import { processExecution } from '../src/main'
import type { ExecutionCall } from '../src/types'
import { artifact, usdcAddress as usdc } from './chain-facts'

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

test('a v2 execution sends transfers as ERC-20 calldata and prints its intent and transaction', async () => {
  using _fetch = spyOn(globalThis, 'fetch').mockResolvedValue(
    Response.json(artifact),
  )
  using log = spyOn(console, 'log').mockImplementation(() => {})
  await fc.assert(
    fc.asyncProperty(
      fc.array(fc.oneof(transfer, raw), { minLength: 1, maxLength: 4 }),
      fc.bigInt({ min: 0n, max: 2n ** 256n - 1n }),
      bytes(32),
      async (calls, intentId, transactionHash) => {
        log.mockClear()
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
        const output = log.mock.calls.map(([line]) => line).join('\n')
        assert.match(output, new RegExp(`Prepared intent ${intentId} `))
        assert.match(
          output,
          new RegExp(`IntentExecuted in ${transactionHash} `),
        )
      },
    ),
  )
})

test('a failed v2 submission prints the orchestrator code and trace ID', async () => {
  using _log = spyOn(console, 'log').mockImplementation(() => {})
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
    using printed = spyOn(console, 'error').mockImplementation(() => {})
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
    assert.equal(printed.mock.calls.length, 1)
    assert.match(printed.mock.calls[0][0], line)
  }
})
