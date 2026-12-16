import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import * as fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import fc from 'fast-check'
import { bytesToHex, zeroAddress } from 'viem'
import { readIntentFile, selectFixtures } from '../src/cli.js'
import { type Fixture, isExecutionIntent, type Token } from '../src/types.js'

const version = fc.constantFrom('v1' as const, 'v2' as const)
const address = fc
  .uint8Array({ minLength: 20, maxLength: 20 })
  .map((bytes) => bytesToHex(bytes))
const chain = fc.constantFrom('Base', 'ArbitrumOne')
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
          token: fc.constantFrom('USDC', 'WETH', 'ETH'),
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
  const to = `0x${'11'.repeat(20)}`
  for (const invalid of [
    { to, data: '0x0' },
    { to, data: '0x', value: '1' },
    { to, data: '0x', transfer: { token: 'USDC', to, amount: '1' } },
  ]) {
    fs.writeFileSync(file, JSON.stringify({ chain: 'Base', calls: [invalid] }))
    assert.throws(() => readIntentFile(file), /\[0\]\.calls\[0\]/)
  }
})

test('replay refuses or skips what v2 cannot run, without prompts or credentials', (t) => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-'))
  t.after(() => fs.rmSync(cwd, { recursive: true }))
  fs.mkdirSync(path.join(cwd, 'intents'))
  const to = `0x${'11'.repeat(20)}`
  fs.writeFileSync(
    path.join(cwd, 'intents', 'routes.json'),
    JSON.stringify({
      intentList: [
        { targetChain: 'Base' },
        { targetChain: 'Base', orch: 'v1' },
        {
          chain: 'BaseSepolia',
          calls: [{ transfer: { token: 'ETH', to, amount: '0.001' } }],
        },
        {
          chain: 'BaseSepolia',
          calls: [{ transfer: { token: zeroAddress, to, amount: '1' } }],
        },
      ],
    }),
  )
  const replay = (...args: string[]) =>
    spawnSync(
      process.execPath,
      [
        '--import',
        import.meta.resolve('tsx'),
        fileURLToPath(new URL('../src/existing-intent.ts', import.meta.url)),
        '--env',
        'dev',
        '--orch',
        'v2',
        ...args,
      ],
      { cwd, env: {}, encoding: 'utf8', timeout: 10_000 },
    )
  const named = replay('routes')
  assert.equal(named.status, 1, named.stderr)
  assert.match(named.stderr, /routes\.json\[0\]: orchestrator v2 has no quotes/)
  assert.match(named.stderr, /routes\.json\[1\]: pinned to --orch v1/)
  for (const i of [2, 3]) {
    assert.match(
      named.stderr,
      new RegExp(
        `routes\\.json\\[${i}\\]: orchestrator v2 executions cannot send native value`,
      ),
    )
  }
  const all = replay('--all')
  assert.equal(all.status, 0, all.stderr)
  assert.match(all.stdout, /ran 0, skipped 4\s*$/)
  fs.writeFileSync(
    path.join(cwd, 'intents', 'usdc.json'),
    JSON.stringify({
      chain: 'BaseSepolia',
      calls: [{ transfer: { token: 'USDC', to, amount: '0.001' } }],
    }),
  )
  const route = replay('usdc', '--mode', 'route')
  assert.equal(route.status, 1, route.stderr)
  assert.match(route.stderr, /only run with --mode execute/)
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
        isExecutionIntent(f) === (orchestrator === 'v2') &&
        !(
          isExecutionIntent(f) &&
          f.calls.some((c) => 'transfer' in c && c.transfer.token === 'ETH')
        )
      assert.deepEqual([...intents, ...executions], fixtures.filter(runs))
      assert.deepEqual(
        refusals.map((r) => r.slice(0, r.indexOf(':'))),
        loaded.filter(({ fixture: f }) => !runs(f)).map((l) => l.source),
      )
    }),
  )
})
