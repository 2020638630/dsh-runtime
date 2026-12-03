import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setImmediate } from 'node:timers/promises'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
const client = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const end = "    return {\n      inject: ['slots'],"
assert.equal(client.split(end).length, 2)
const id = '11111111-2222-4333-8444-555555555555'
const newer = '22222222-3333-4444-8555-666666666666'
const now = Date.now()
function internals(overrides = {}) {
  let exposed
  runInNewContext(client.replace(end, "    expose({ dockReceipt, firstViewLabel, watchRuntimeEvidence });\n" + end), {
    expose: value => { exposed = value },
    window: { __ModuleLoader__: { load: plugin => plugin.factory(() => ({})) } },
    URLSearchParams, AbortController, AbortSignal, Date, setTimeout, clearTimeout, ...overrides,
  })
  return exposed
}
const result = (seq, uuid, extra = {}) => ({
  kind: 'tool-result', name: 'dsh_runtime', seq, isError: false,
  content: [{ type: 'text', text: 'started governed DSH Runtime task ' + uuid }], ...extra,
})
test('first-view selection uses the latest valid root or nested Runtime receipt, not generic text', () => {
  const { dockReceipt } = internals()
  assert.equal(dockReceipt([{ root: result(1, id) }, { root: { subCalls: [
    result(5, newer), result(6, id, { name: 'read' }), result(7, id, { isError: true }),
  ] } }]), newer)
  assert.equal(dockReceipt([{ root: result(1, 'fake') }]), null)
})
test('first view drops stale/unread roles and requires bound PASS for a normal completion', () => {
  const { firstViewLabel } = internals()
  const live = { progress: { phase: { role: 'reviewer', adapter: 'codex', atMs: now - 10 } },
    lastReadAt: now }
  assert.match(firstViewLabel('waiting', live), /^审查阶段/)
  assert.equal(firstViewLabel('waiting', { ...live, hostUnconfirmed: true }), '状态暂未确认 · 仅有历史记录')
  assert.equal(firstViewLabel('waiting', { ...live, readFailed: true }), '状态暂未确认')
  assert.equal(firstViewLabel('waiting', { ...live, lastReadAt: now - 15001 }), '状态暂未确认')
  assert.match(firstViewLabel('error', live), /结果暂未确认/)
  const manifest = { status: 'completed', task_kind: 'repository_change', verification: { verdict: 'PASS' } }
  assert.doesNotMatch(firstViewLabel({ manifest }, null), /无需操作/)
  manifest.verification.invocation_binding = 'matched'
  assert.match(firstViewLabel({ manifest }, null), /无需操作/)
})
test('tool card and dock share one reader; only the last close aborts and late data is ignored', async () => {
  const pending = []
  const observed = []
  const { watchRuntimeEvidence } = internals({
    fetch: (url, options) => new Promise(resolve => pending.push({ url, signal: options.signal, resolve })),
  })
  const card = watchRuntimeEvidence('A', id, () => observed.push('card'))
  const dock = watchRuntimeEvidence('A', id, () => observed.push('dock'))
  assert.equal(pending.length, 1)
  card.close()
  assert.equal(pending[0].signal.aborted, false)
  dock.close()
  assert.equal(pending[0].signal.aborted, true)
  const fresh = watchRuntimeEvidence('A', id, () => observed.push('fresh'))
  const other = watchRuntimeEvidence('B', id, () => observed.push('other'))
  assert.equal(pending.length, 3)
  assert.match(pending[2].url, /sessionId=B/)
  pending[0].resolve(Response.json({ state: { phase: 'running' } }, { status: 202 }))
  await setImmediate()
  assert.deepEqual(observed, ['dock']) // initial snapshot delivered to the second observer only
  fresh.close()
  other.close()
})
