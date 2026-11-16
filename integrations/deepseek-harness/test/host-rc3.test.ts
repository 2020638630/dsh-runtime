import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ownsExternalChild } from '../src/catalog-ownership.ts'
import { startRuntimeActivation } from '../src/activation.ts'
import type { SubagentRuntime } from '@deepseek-ai/dsh-subagent'

const parentId = 'parent', childId = '11111111-2222-3333-4444-555555555555'
const data = { version: 2, mode: 'external', childId, childCreatedAt: 0 }
const snapshot = (value: unknown = data, inheritedEventCount = 0) => ({
  session: { id: parentId }, inheritedEventCount,
  events: [{ type: 'subagent/catalog', seq: 0, data: value }],
})
test('catalog accepts historical v2 and named v3 direct external children only', () => {
  assert.ok(ownsExternalChild(snapshot(), parentId, childId))
  assert.ok(ownsExternalChild(snapshot({ ...data, version: 3, name: 'agent-1' }), parentId, childId))
  for (const invalid of [
    { ...data, version: 3 }, { ...data, version: 4 },
    { ...data, version: 3, name: 'agent-1', mode: 'continuable', label: 'local' },
    ...['lead', '', 'A', 'a/b', 'a'.repeat(33)].map(name => ({ ...data, version: 3, name })),
    { ...data, mode: 'one-shot' }, { ...data, childCreatedAt: -1 },
    { ...data, unexpected: true }, { ...data, childId: 'other' },
  ]) assert.equal(ownsExternalChild(snapshot(invalid), parentId, childId), false)
  assert.equal(ownsExternalChild(snapshot(data, 1), parentId, childId), false)
  assert.equal(ownsExternalChild(snapshot(), 'other-parent', childId), false)
  assert.equal(ownsExternalChild({ events: snapshot().events }, parentId, childId), false)
})

for (const shape of ['request', 'top-level']) test(`activation ${shape}: one call, original identities and disposal`, async () => {
  const parent = {} as Parameters<typeof startRuntimeActivation>[1]['parent']
  const prompt: Parameters<typeof startRuntimeActivation>[1]['prompt'] = [{ type: 'text', text: 'fixture' }]
  const signal = new AbortController().signal
  for (const delivery of ['parent', 'caller'] as const) {
    let calls = 0, disposed = 0
    const result = Promise.resolve({ stopReason: 'completed', output: [] })
    const activation = { childId, result, dispose: async () => { disposed++ } }
    const service = { startActivation: async (spec: any) => {
      calls++
      const request = shape === 'request' ? spec.request : spec
      assert.equal(request.parent, parent); assert.equal(request.prompt, prompt)
      assert.equal(spec.signal, signal); assert.equal(spec.delivery, delivery)
      return activation
    } } as unknown as Pick<SubagentRuntime, 'startActivation'>
    const value = await startRuntimeActivation(service, { provider: 'fixture', label: 'fixture', parent, prompt, signal, delivery })
    assert.equal(value, activation); assert.equal(value.result, result)
    await value.dispose(); assert.equal(disposed, 1); assert.equal(calls, 1)
    service.startActivation = (async () => { calls++; throw Error('accepted then failed') }) as typeof service.startActivation
    await assert.rejects(startRuntimeActivation(service, { provider: 'fixture', label: 'fixture', parent, prompt, signal, delivery }), /accepted then failed/)
    assert.equal(calls, 2)
  }
})

test('installed official activation entry validates the exact live parent before one external start', async () => {
  // Execute the installed service entry only; no service constructor, sandbox or Host is started.
  const { SubagentRuntime: Runtime } = await import('@deepseek-ai/dsh-subagent')
  const parent = { id: 'parent' } as Parameters<typeof startRuntimeActivation>[1]['parent']
  const signal = new AbortController().signal
  let calls = 0
  const receipt = { childId, result: Promise.resolve({ stopReason: 'completed', output: [] }), dispose: async () => {} }
  const provider = { name: 'fixture', capabilities: {}, start: async () => receipt }
  const receiver = {
    expectProvider: () => provider, assertCapabilities: () => {}, assertProviderCurrent: () => {},
    ctx: { get: () => ({ get: () => parent }) },
    requireManager: () => ({ startExternal: async (spec: any) => {
      calls++; assert.equal(spec.parent, parent); assert.equal(spec.request.parent, parent)
      assert.equal(spec.signal, signal); assert.equal(spec.delivery, 'parent'); return receipt
    } }),
  }
  const service = { startActivation: Runtime.prototype.startActivation.bind(receiver as never) }
  const spec = { provider: 'fixture', label: 'fixture', parent, prompt: [], signal, delivery: 'parent' as const }
  assert.equal(await startRuntimeActivation(service, spec), receipt)
  assert.equal(calls, 1)
  await assert.rejects(startRuntimeActivation(service, { ...spec, parent: { ...parent } }), /exact live parent/)
  assert.equal(calls, 1)
})
