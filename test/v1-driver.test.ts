import assert from 'node:assert/strict'
import { test } from 'node:test'
import { RhinestoneSDK } from '@rhinestone/sdk'
import fc from 'fast-check'
import { generatePrivateKey } from 'viem/accounts'
import { base } from 'viem/chains'
import { createV1Driver } from '../src/drivers/v1.js'

const usd = fc.double({ min: 0, max: 1_000_000, noNaN: true })
const quote = fc.record({
  intentId: fc.bigInt({ min: 0n, max: 2n ** 256n - 1n }).map(String),
  settlementLayer: fc.constantFrom('ECO', 'ACROSS', 'SAME_CHAIN'),
  estimatedFillTime: fc.record({ seconds: fc.nat() }),
  cost: fc.record({
    fees: fc.record({
      total: fc.record({ usd }),
      breakdown: fc.record({ app: fc.record({ usd }) }, { requiredKeys: [] }),
    }),
  }),
})

test('v1 preserves each quote’s identity and fees through selection and signing', async (t) => {
  const environment = process.env
  t.after(() => {
    process.env = environment
  })
  process.env = {
    DEV_API_KEY: 'offline',
    OWNER_PRIVATE_KEY: generatePrivateKey(),
  }
  await fc.assert(
    fc.asyncProperty(
      fc.uniqueArray(quote, {
        selector: (q) => q.intentId,
        minLength: 2,
        maxLength: 8,
      }),
      fc.nat(),
      async (all, index) => {
        const best = index % all.length
        const transaction = { quotes: { best: all[best], all } }
        const signed: string[] = []
        const stub = t.mock.method(
          RhinestoneSDK.prototype,
          'createAccount',
          async () => ({
            prepareTransaction: async () => transaction,
            signTransaction: async (
              input: unknown,
              choice: { intentId: string },
            ) => {
              assert.equal(input, transaction)
              signed.push(choice.intentId)
            },
          }),
        )
        const driver = await createV1Driver('dev')
        stub.mock.restore()
        const prepared = await driver.prepare({
          targetChain: base,
          calls: [],
          tokenRequests: [],
          sponsored: true,
        })
        assert.equal(prepared.routes.length, all.length)
        assert.deepEqual(prepared.best, prepared.routes[best])
        for (const [i, route] of prepared.routes.entries()) {
          const original = all[i]
          assert.equal(route.intentId, original.intentId)
          assert.equal(route.settlementLayer, original.settlementLayer)
          assert.equal(
            route.fillTimeSeconds,
            original.estimatedFillTime.seconds,
          )
          assert.equal(route.feesUsd, original.cost.fees.total.usd)
          assert.equal(
            route.appFeeUsd,
            original.cost.fees.breakdown.app?.usd ?? 0,
          )
          await driver.sign(prepared, route)
        }
        assert.deepEqual(
          signed,
          all.map((q) => q.intentId),
        )
      },
    ),
  )
})
