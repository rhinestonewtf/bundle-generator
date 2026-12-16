import { spyOn, test } from 'bun:test'
import assert from 'node:assert/strict'
import {
  ExecutionExpiredError,
  IntentIdConflictError,
  IntentRejectedError,
  IntentSubmissionFailedError,
  InternalServerError,
  WaitForExecutionTimeoutError,
} from '@rhinestone/sdk-v4/errors'
import { createV1Driver } from '../src/drivers/v1'
import { createV2Driver } from '../src/drivers/v2'
import { processExecution } from '../src/main'
import { useTestOwner } from './owner'

test('a failed v2 execution prints the orchestrator-v2 outcome and fails', async () => {
  useTestOwner()
  using _log = spyOn(console, 'log').mockImplementation(() => {})
  const driver = await createV2Driver('dev')
  const params = { message: 'fake', traceId: 'trace' }
  const execution = { chainId: 84532, intentId: 1n }
  for (const [error, outcome] of [
    [
      new IntentRejectedError({ ...params, reason: 'unsupported_chain' }),
      'failed with unsupported_chain: fake (trace trace)',
    ],
    [
      new IntentIdConflictError(params),
      'failed with intent_id_conflict: fake (trace trace)',
    ],
    [
      new IntentSubmissionFailedError(params),
      'failed with submission_failed: fake (trace trace)',
    ],
    [
      new ExecutionExpiredError({ ...execution, expires: 2n }),
      'failed with expired: ',
    ],
    [
      new WaitForExecutionTimeoutError({ ...execution, timeout: 1 }),
      'failed with timeout: ',
    ],
    [new InternalServerError(params), 'failed: fake (trace trace)'],
  ] as const) {
    using printed = spyOn(console, 'error').mockImplementation(() => {})
    const succeeded = await processExecution(
      {
        chain: 'BaseSepolia',
        calls: [{ to: `0x${'cd'.repeat(20)}`, data: '0x' }],
      },
      {
        ...driver,
        prepare: async () => ({ intentId: 1n }) as never,
        sign: async () => ({}) as never,
        submit: async () => {
          throw error
        },
      },
    )
    assert.equal(succeeded, false)
    assert.ok(String(printed.mock.calls[0][0]).includes(outcome), outcome)
  }
})

test('v1 and v2 derive the same account offline for the same owner', async () => {
  useTestOwner()
  using _fetch = spyOn(globalThis, 'fetch').mockRejectedValue(
    new Error('offline'),
  )
  for (const accountType of ['smart', 'eoa'] as const) {
    const v1 = await createV1Driver('dev', accountType)
    const v2 = await createV2Driver('dev', accountType)
    assert.equal(v2.address(), v1.address(), accountType)
  }
})
