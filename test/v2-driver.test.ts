import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createV1Driver } from '../src/drivers/v1.js'
import { createV2Driver } from '../src/drivers/v2.js'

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
