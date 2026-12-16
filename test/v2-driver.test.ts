import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ExecutionExpiredError,
  IntentIdConflictError,
  IntentRejectedError,
  IntentSubmissionFailedError,
  InternalServerError,
  WaitForExecutionTimeoutError,
} from '@rhinestone/sdk-v4/errors'
import { createV1Driver } from '../src/drivers/v1.js'
import { createV2Driver, failureCode } from '../src/drivers/v2.js'

test('v2 failures name the orchestrator-v2 outcome', () => {
  const params = { message: 'fake', traceId: 'trace' }
  const execution = { chainId: 84532, intentId: 1n }
  for (const [error, code] of [
    [
      new IntentRejectedError({ ...params, reason: 'unsupported_chain' }),
      'unsupported_chain',
    ],
    [new IntentIdConflictError(params), 'intent_id_conflict'],
    [new IntentSubmissionFailedError(params), 'submission_failed'],
    [new ExecutionExpiredError({ ...execution, expires: 2n }), 'expired'],
    [new WaitForExecutionTimeoutError({ ...execution, timeout: 1 }), 'timeout'],
    [new InternalServerError(params), undefined],
    [new Error('fetch failed'), undefined],
  ] as const) {
    assert.equal(failureCode(error), code)
  }
})

test('v1 and v2 derive the same account offline for the same owner', async (t) => {
  t.mock.property(process, 'env', {
    DEV_API_KEY: 'offline',
    OWNER_PRIVATE_KEY: `0x${'01'.repeat(32)}`,
  })
  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('offline')
  })
  for (const accountType of ['smart', 'eoa'] as const) {
    const v1 = await createV1Driver('dev', accountType)
    const v2 = await createV2Driver('dev', accountType)
    assert.equal(v2.address(), v1.address(), accountType)
  }
})
