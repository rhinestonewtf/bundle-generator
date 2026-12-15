import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import fc from 'fast-check'
import { bytesToHex } from 'viem'
import { readIntentFile, selectFixtures } from '../src/cli.js'
import { type Fixture, isExecutionIntent, type Token } from '../src/types.js'

const version = fc.constantFrom('v1' as const, 'v2' as const)
const address = fc
  .uint8Array({ minLength: 20, maxLength: 20 })
  .map((bytes) => bytesToHex(bytes))
const chain = fc.constantFrom('Base', 'ArbitrumOne')
// JSON.parse never yields null-prototype objects, which fc.record can.
const plain = { noNullPrototype: true } as const
const call = fc.oneof(
  fc.record(
    { to: address, data: fc.uint8Array().map((b) => bytesToHex(b)) },
    plain,
  ),
  fc.record(
    {
      transfer: fc.record(
        {
          token: fc.constantFrom('USDC', 'WETH'),
          to: address,
          amount: fc.tuple(fc.nat(), fc.nat()).map(([a, b]) => `${a}.${b}`),
        },
        plain,
      ),
    },
    plain,
  ),
)
const fixture: fc.Arbitrary<Fixture> = fc.oneof(
  fc.record(
    {
      chain,
      calls: fc.array(call, { minLength: 1, maxLength: 3 }),
      orch: version,
    },
    { ...plain, requiredKeys: ['chain', 'calls'] },
  ),
  fc.record(
    {
      targetChain: chain,
      targetTokens: fc.constant<Token[]>([{ symbol: 'USDC', amount: '1' }]),
      sourceChains: fc.constant<string[]>([]),
      sourceTokens: fc.constant<string[]>([]),
      tokenRecipient: address,
      sponsored: fc.boolean(),
      orch: version,
    },
    {
      ...plain,
      requiredKeys: [
        'targetChain',
        'targetTokens',
        'sourceChains',
        'sourceTokens',
        'tokenRecipient',
        'sponsored',
      ],
    },
  ),
)

test('both fixture kinds load from one file, and a bad call is rejected', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fixtures-'))
  t.after(() => fs.rmSync(dir, { recursive: true }))
  const file = path.join(dir, 'intents.json')
  fc.assert(
    fc.property(fc.array(fixture, { maxLength: 6 }), (fixtures) => {
      fs.writeFileSync(file, JSON.stringify({ intentList: fixtures }))
      assert.deepEqual(
        readIntentFile(file),
        fixtures.map((f, i) => ({ fixture: f, source: `${file}[${i}]` })),
      )
    }),
  )
  fs.writeFileSync(
    file,
    JSON.stringify({ chain: 'Base', calls: [{ to: '0x1234', data: '0x' }] }),
  )
  assert.throws(() => readIntentFile(file), /\[0\]\.calls\[0\]: `to`/)
})

test('a fixture runs only where its kind and pin allow', () => {
  fc.assert(
    fc.property(fc.array(fixture), version, (fixtures, orchestrator) => {
      const loaded = fixtures.map((f, i) => ({ fixture: f, source: `f[${i}]` }))
      const { intents, executions, refusals } = selectFixtures(
        loaded,
        orchestrator,
      )
      const runs = (f: Fixture) =>
        (f.orch ?? orchestrator) === orchestrator &&
        isExecutionIntent(f) === (orchestrator === 'v2')
      assert.deepEqual([...intents, ...executions], fixtures.filter(runs))
      assert.deepEqual(
        refusals.map((r) => r.slice(0, r.indexOf(':'))),
        loaded.filter(({ fixture: f }) => !runs(f)).map((l) => l.source),
      )
    }),
  )
})
