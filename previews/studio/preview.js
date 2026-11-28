'use strict'
const runId = '10000000-0000-4000-8000-000000000001'
const sessionId = 'studio-visual-review-fixture'
const nativeFetch = window.fetch.bind(window)
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json' },
})
const unavailable = () => json({ version: 1, status: 'unavailable', reason: 'not_recorded_in_this_host' })
const cases = new Set(['worker', 'reviewer', 'completed', 'failed', 'cancelled', 'waiting', 'inspector'])
const terminal = new Set(['completed', 'failed', 'cancelled'])
let current = 'worker'
let phaseAt = Date.now() - 3200
let start = phaseAt - 13000
let reset = 0
let component, tourAbort, assets, assetsApplied
const mount = () => {
  if (!component) return
  root.render(React.createElement(component, {
    key: reset, sessionId, phase: 'result',
    block: { callTime: start, content: [{ type: 'text', text: 'started governed DSH Runtime task ' + runId }] },
  }))
}
window.fetch = async (request, options = {}) => {
  options.signal?.throwIfAborted()
  const url = new URL(typeof request === 'string' ? request : request.url, location.href)
  const method = options.method || request.method || 'GET'
  if (url.origin !== location.origin || method !== 'GET') return json({}, 403)
  if (url.pathname === '/sample-art.json') return nativeFetch(url, options)
  if (url.pathname !== '/api/dsh-runtime.evidence' || url.searchParams.get('sessionId') !== sessionId
      || url.searchParams.get('childId') !== runId) return json({}, 404)
  if (url.searchParams.has('view')) return unavailable()
  if (current === 'waiting') return json({}, 404)
  if (current === 'cancelled') return json({ state: { phase: 'settled', stopReason: 'aborted', manifestAvailable: false } })
  if (current === 'completed' || current === 'failed') {
    const ok = current === 'completed'
    return json({
      diff: ok ? '--- a/README.md\n+++ b/README.md\n@@ -1 +1,2 @@\n # 预览示例\n+这是模拟验收数据。\n' : '',
      manifest: {
        status: ok ? 'completed' : 'failed', task_kind: 'repository_change', duration_ms: 32000,
        workspace_changes: { added_files: [], modified_files: ok ? ['README.md'] : [], deleted_files: [],
          source: 'workspace_pre_post_snapshot_delta', baseline_compared: true,
          observation_boundary: 'window_observed_changes', patch_applicable: ok, patch_complete: ok },
        execution_trajectory: { status: 'available', turns_used: 1, tool_operations_summary: { Edit: 1 } },
        review_execution: { version: 1, source: 'runtime_invocation_evidence',
          status: ok ? 'invoked' : 'not_started',
          reason: ok ? 'reviewer_invocation_recorded' : 'worker_terminated_before_review' },
        audit: { status: 'settled' },
        verification: { verdict: ok ? 'PASS' : 'UNAVAILABLE', invocation_binding: ok ? 'matched' : 'missing',
          evidence_text: ok ? '模拟审查：只修改了示例 README，未调用真实执行器。' : '' },
      },
    })
  }
  const adapter = current === 'worker' ? 'codebuddy' : 'codex'
  return json({ state: { phase: 'running' }, progress: {
    phase: { role: current, adapter, atMs: phaseAt },
    activity: { kind: 'tool', adapter, tool: current === 'worker' ? 'Edit' : 'commandExecution',
      status: 'completed', atMs: phaseAt + 1 },
  } }, 202)
}
const byId = id => document.getElementById(id)
const root = ReactDOM.createRoot(byId('card'))
const sceneButtons = [...document.querySelectorAll('[data-case]')]
const names = Object.fromEntries(sceneButtons.map(button => [button.dataset.case, button.textContent]))
function setScene(next, restart = false) {
  if (!cases.has(next)) return
  const fromTerminal = terminal.has(current)
  if (restart || fromTerminal || current === 'waiting' || next === 'waiting') {
    ++reset
    start = Date.now() - 15000
  }
  current = next
  phaseAt = Date.now() - 250
  for (const button of sceneButtons) button.setAttribute('aria-pressed', String(button.dataset.case === next))
  byId('shell-status').textContent = '模拟场景：' + names[next] + '；卡片最多约 3 秒更新。'
  mount()
}
for (const button of sceneButtons) button.addEventListener('click', () => {
  tourAbort?.abort()
  setScene(button.dataset.case)
})
byId('theme').addEventListener('change', event => { document.documentElement.dataset.theme = event.target.value })
byId('width').addEventListener('change', event => { byId('frame').dataset.width = event.target.value })
byId('tour').addEventListener('click', () => {
  tourAbort?.abort()
  const tour = new AbortController()
  tourAbort = tour
  setScene('worker', true)
  setTimeout(() => { if (!tour.signal.aborted) setScene('reviewer') }, 6000)
  setTimeout(() => { if (!tour.signal.aborted) setScene('completed') }, 12000)
})
window.__ModuleLoader__ = {
  load({ factory }) {
    const modules = { react: React, 'react-dom': ReactDOM }
    factory(id => modules[id]).apply({
      slots: {
        inject(name, callback) { if (name === 'tool.call.toolview') callback() },
        register(_metadata, renderer) { component = renderer },
      },
    })
    setScene('worker')
  },
}
// Supply original demo-only file bytes via the candidate's existing optional-art controls.
// No file chooser is opened and nothing is uploaded or persisted.
fetch('/sample-art.json').then(response => {
  if (!response.ok) throw new Error('Art unavailable')
  return response.json()
}).then(bundle => { assets = bundle; addArt() }).catch(() => {
  byId('shell-status').textContent += ' 示例图未加载，卡片将显示默认工位。'
})
function addArt() {
  const studio = document.querySelector('.run-studio')
  if (!studio || !assets) return
  if (assetsApplied?.studio !== studio) assetsApplied = { studio, slots: new Set() }
  for (const [label, [name, type, base64]] of Object.entries(assets)) {
    if (assetsApplied.slots.has(label)) continue
    const input = studio.querySelector('input[aria-label="' + label + '"]')
    if (!input) continue
    assetsApplied.slots.add(label)
    const transfer = new DataTransfer()
    transfer.items.add(new File([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], name, { type }))
    input.files = transfer.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }
}
new MutationObserver(addArt).observe(byId('card'), { childList: true, subtree: true })
