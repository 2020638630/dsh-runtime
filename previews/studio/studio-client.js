// Visual review excerpt of the verified rc.5 candidate. Settings and live supplemental review omitted.
window.__ModuleLoader__.load({
  id: '@dsh-runtime/harness-plugin',
  factory(require) {
    const React = require('react')
    const { createPortal } = require('react-dom')
    const h = React.createElement
    const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
    const RUN_ID = /^dsh-runtime-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
    const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:/+-]{0,127}$/
    const labels = { trajectory: '执行过程', changes: '文件变更', audit: '审查与证据' }
    const cliRoles = { worker: '执行', reviewer: '审查', inspector: '只读检查' }
    const cliNames = { codex: 'Codex', codebuddy: 'CodeBuddy' }
    const progressAdapters = { ...cliNames, api_agent: 'API Agent' }
    const progressTools = {
      Read: '读取文件', Edit: '编辑文件', Write: '写入文件', Bash: '命令',
      commandExecution: '命令执行', fileChange: '文件变更', list_files: '列出文件',
      read_file: '读取文件', search_text: '搜索文件',
    }
    function startedChild(props) {
      if (props.phase !== 'result') return null
      const text = (props.block?.content ?? []).filter(item => item.type === 'text')
        .map(item => item.text).join('\n').trim()
      const match = /^(?:started subagent |started governed DSH Runtime task )([0-9a-f-]+)$/.exec(text)
      return match && UUID.test(match[1]) ? match[1] : null
    }

    function validEvidence(value) {
      const manifest = value?.manifest
      const changes = manifest?.workspace_changes
      const trajectory = manifest?.execution_trajectory
      const audit = manifest?.audit
      const verification = manifest?.verification
      return typeof manifest?.status === 'string'
        && Number.isFinite(manifest.duration_ms) && manifest.duration_ms >= 0
        && Array.isArray(changes?.added_files) && changes.added_files.every(file => typeof file === 'string')
        && Array.isArray(changes?.modified_files) && changes.modified_files.every(file => typeof file === 'string')
        && Array.isArray(changes?.deleted_files) && changes.deleted_files.every(file => typeof file === 'string')
        && typeof trajectory?.status === 'string'
        && (trajectory.turns_used === null || Number.isSafeInteger(trajectory.turns_used))
        && typeof audit?.status === 'string'
        && typeof verification?.verdict === 'string'
        && typeof value.diff === 'string'
        && (value.relocation === undefined || (value.relocation?.status === 'verified_copy'
          && typeof value.relocation?.createdAt === 'string'))
    }

    const runButton = {
      border: '1px solid var(--dsw-alias-border-l3, currentColor)', borderRadius: 8,
      background: 'transparent', color: 'inherit', cursor: 'pointer', padding: '5px 10px',
    }
    const runStatuses = {
      completed: '已完成', failed: '运行失败', timed_out: '运行超时', max_iterations: '已达运行轮次上限',
    }
    const evidenceStatuses = {
      available: '可用', unavailable: '不可用', incomplete: '不完整', unknown: '未知',
      not_applicable: '不适用', settled: '已结算', invalid: '校验失败',
    }
    const labelFor = (labels, value) => Object.hasOwn(labels, value) ? labels[value] : '未知'
    const line = (label, value) => h('p', { key: label }, `${label}：${value ?? '未知'}`)
    const disclosure = (title, ...children) =>
      h('details', { key: title }, h('summary', null, title), ...children)
    const evidenceCss = `
      .dsh-runtime-evidence {
        --rt-surface: var(--dsw-alias-bg-base, Canvas);
        --rt-muted: var(--dsw-alias-label-secondary, CanvasText);
        --rt-line: var(--dsw-alias-border-l3, color-mix(in srgb, CanvasText 24%, transparent));
        --rt-focus: var(--dsw-alias-link, Highlight);
        box-sizing: border-box; position: fixed; inset: 0 0 0 auto; margin: 0;
        width: min(560px, 100%); height: 100%; max-width: 100%; max-height: 100%;
        padding: 0; border: 0; border-inline-start: 1px solid var(--rt-line);
        color: var(--dsw-alias-label-primary, CanvasText); background: var(--rt-surface);
        line-height: 1.45; overflow: hidden; overflow-wrap: anywhere;
      }
      .dsh-runtime-evidence[open] { display: flex; flex-direction: column; }
      .dsh-runtime-evidence::backdrop { background: rgb(0 0 0 / 42%); }
      .dsh-runtime-evidence :where(p, h2, dt, dd) { margin: 0; }
      .dsh-runtime-evidence :where(button, summary, .rt-evidence-body, .rt-evidence-content):focus-visible {
        outline: 2px solid var(--rt-focus); outline-offset: -2px;
      }
      .dsh-runtime-evidence .rt-evidence-head {
        display: flex; align-items: center; gap: 12px; justify-content: space-between;
        padding: 38px 16px 12px; flex: none; border-bottom: 1px solid var(--rt-line);
      }
      .dsh-runtime-evidence h2 { font-size: 17px; font-weight: 650; }
      .dsh-runtime-evidence .rt-evidence-body { min-height: 0; overflow: auto; padding: 16px; }
      .dsh-runtime-evidence .rt-evidence-summary {
        margin: 0 0 16px; display: grid; gap: 0;
        border: 1px solid var(--rt-line); border-radius: 10px; overflow: hidden;
      }
      .dsh-runtime-evidence details, .dsh-runtime-evidence .rt-evidence-note {
        min-width: 0; padding: 8px 10px; border: 1px solid var(--rt-line); border-radius: 8px;
      }
      .dsh-runtime-evidence .rt-result-row {
        display: grid; grid-template-columns: 100px minmax(0, 1fr); gap: 12px; padding: 12px;
      }
      .dsh-runtime-evidence .rt-result-row + .rt-result-row { border-top: 1px solid var(--rt-line); }
      .dsh-runtime-evidence .rt-result-row dt { display: flex; align-items: start; gap: 6px; padding-top: 2px; }
      .dsh-runtime-evidence .rt-result-row svg { width: 16px; height: 16px; flex: none; }
      .dsh-runtime-evidence .rt-result-row dd { margin: 0; font-size: 14px; }
      .dsh-runtime-evidence .rt-result-row p { margin-top: 4px; color: var(--rt-muted); font-size: 12px; font-weight: 400; }
      .dsh-runtime-evidence .rt-result-row button { margin-top: 6px; font-size: 12px; font-weight: 400; }
      .dsh-runtime-evidence h3 { margin: 4px 0; font-size: 14px; }
      .dsh-runtime-evidence .rt-evidence-content section { display: grid; gap: 8px; }
      .dsh-runtime-evidence .rt-evidence-content [hidden] { display: none; }
      .dsh-runtime-evidence .rt-handoff { border-top: 1px solid var(--rt-line); padding-top: 14px; margin-top: 16px; }
      .dsh-runtime-evidence dt { color: var(--rt-muted); font-size: 12px; }
      .dsh-runtime-evidence dd { margin-top: 3px; font-weight: 650; }
      .dsh-runtime-evidence .rt-evidence-note { margin: 0 0 10px; font-size: 13px; }
      .dsh-runtime-evidence nav {
        display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px;
        padding-block: 6px; border-bottom: 1px solid var(--rt-line);
      }
      .dsh-runtime-evidence nav [aria-current="page"] {
        border-color: currentColor; font-weight: 650;
        background: color-mix(in srgb, currentColor 9%, transparent);
      }
      .dsh-runtime-evidence .rt-evidence-content { display: grid; gap: 8px; font-size: 13px; }
      .dsh-runtime-evidence summary { cursor: pointer; }
      .dsh-runtime-evidence details p { margin-top: 8px; }
      .dsh-runtime-evidence pre { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12px; }
      .dsh-runtime-evidence .rt-review-summary { margin-bottom: 10px; }
      .dsh-runtime-evidence .rt-review-summary textarea {
        display: block; box-sizing: border-box; width: 100%; min-height: 9rem; margin: 8px 0;
        padding: 8px; border: 1px solid var(--rt-line); border-radius: 6px; resize: vertical;
        background: var(--rt-surface); color: inherit; font: inherit; font-size: 12px;
      }
      .dsh-runtime-evidence .rt-review-summary textarea:focus-visible { outline: 2px solid var(--rt-focus); }
      @media (max-width: 360px) {
        .dsh-runtime-evidence .rt-result-row { grid-template-columns: 1fr; gap: 6px; }
      }
    `
    function reviewExecutionStatus(manifest) {
      if (manifest?.task_kind === 'repository_inspection') return 'not_applicable'
      const execution = manifest?.review_execution
      if (manifest?.task_kind !== 'repository_change' || manifest.audit?.status !== 'settled'
        || execution?.version !== 1 || execution.source !== 'runtime_invocation_evidence') return 'unknown'
      if (execution.status === 'not_started' && execution.reason === 'worker_terminated_before_review'
        && ['failed', 'timed_out'].includes(manifest.status)
        && manifest.verification?.verdict === 'UNAVAILABLE'
        && manifest.verification.invocation_binding !== 'matched') return 'not_started'
      if (execution.status === 'invoked' && execution.reason === 'reviewer_invocation_recorded') return 'invoked'
      return 'unknown'
    }

    function reviewExecutionLabel(manifest) {
      return { not_applicable: '不适用', not_started: '未执行：Worker 阶段终止',
        invoked: '已发起审查调用；不代表 CLI 已成功启动或审查已完成',
        unknown: '执行情况未记录，无法仅据此判断是否发起审查' }[reviewExecutionStatus(manifest)]
    }

    function reviewBindingLabel(manifest) {
      const execution = reviewExecutionStatus(manifest)
      if (execution === 'not_applicable') return '不适用'
      if (execution === 'not_started') return '未建立（没有 Reviewer 调用）'
      const binding = manifest.verification?.invocation_binding
      if (binding === 'invalid') return execution === 'invoked'
        ? '证据不匹配或校验失败' : '校验未通过；无法区分未执行与绑定不匹配'
      return labelFor({ matched: '已匹配', missing: '缺少调用证据', not_applicable: '不适用' }, binding)
    }

    function failureGuidance(state, manifest) {
      if (!manifest) {
        return ['aborted', 'error', 'ended'].includes(state)
          ? '缺少终态证据，无法确认文件是否发生变动。请先手动核对工作区。' : null
      }
      if (manifest.task_kind !== 'repository_change') return null
      const { verdict, invocation_binding: binding } = manifest.verification
      if (verdict === 'FAIL' && manifest.status === 'failed') {
        return '模型审查未通过。请先查看「审查与证据」中的审查原文，并核对「文件变更」。'
      }
      if (verdict !== 'UNAVAILABLE') return null
      const execution = reviewExecutionStatus(manifest)
      if (execution === 'not_started') {
        return '原始审查未执行：Worker 阶段终止，没有形成审查判决。请先查看任务失败信息并核对「文件变更」。'
      }
      const reason = binding === 'missing' ? '缺少审查调用记录'
        : binding === 'invalid' ? '审查调用证据未通过绑定校验' : '现有证据无法形成有效的审查判决'
      const context = execution === 'invoked' ? '原始审查已发起，结果未确认。'
        : '执行情况未记录，无法区分未执行与绑定不匹配。'
      return `${context}${reason}。请查看「审查与证据」和「文件变更」，必要时手动核对工作区。`
    }

    function observedModels(manifest) {
      const models = manifest.model_observations
      const legacy = models?.version === 1 && models.source === 'codex_thread_start'
      const entries = (legacy || models?.version === 2)
        && Array.isArray(models.entries) && models.entries.length <= 2 ? models.entries : []
      const validId = value => value === null || (typeof value === 'string' && MODEL_ID.test(value))
      const roles = manifest.task_kind === 'repository_inspection' ? ['inspector'] : ['worker', 'reviewer']
      return roles.map((role, index) => {
        const matches = entries.filter(entry => entry?.role === role)
        const entry = matches[0]
        if (matches.length !== 1 || entry.invocation_index !== index + 1
          || !validId(entry.requested_model) || !validId(entry.reported_model)) return null
        const source = legacy ? models.source : entry.source
        const codex = entry.adapter === 'codex' && source === 'codex_thread_start'
        const codebuddy = role === 'worker' && entry.adapter === 'codebuddy' && source ===
          (entry.reported_model === null ? 'unobserved' : 'codebuddy_json_assistant')
        if (!codex && !codebuddy) return null
        const adapter = codex ? 'Codex' : 'CodeBuddy'
        const reportLabel = codex ? 'CLI 启动返回'
          : source === 'codebuddy_json_assistant' ? 'CLI JSON 报告' : 'CLI 报告'
        return { adapter, reportLabel, requested: entry.requested_model, reported: entry.reported_model }
      })
    }

    function modelLines(manifest) {
      const inspection = manifest.task_kind === 'repository_inspection'
      if (!inspection && manifest.task_kind !== 'repository_change') return []
      return observedModels(manifest).map((entry, index) => {
        const title = inspection ? '只读检查模型' : index === 0 ? '执行阶段模型' : '审查阶段模型'
        if (!entry) return line(title, '未记录；实际模型尚未核实')
        const { adapter, reportLabel } = entry
        const requested = entry.requested ?? 'CLI 默认'
        const reported = entry.reported ?? '未知（实际模型尚未核实）'
        const mismatch = entry.requested !== null && entry.reported !== null
          && entry.requested !== entry.reported ? '（与请求不同）' : ''
        return line(title, `${adapter} · 请求 ${requested} · ${reportLabel} ${reported}${mismatch}`)
      })
    }

    function supplementalSummary(observation, eligible) {
      if (!eligible) return ['不适用', '此记录不提供追加复核入口；不表示已有历史报告已被核查。']
      if (!observation) return ['尚未读取', '请先核对并预览材料；打开抽屉不会自动核对当前目标。']
      const { result, review } = observation
      if (result?.status === 'loading' || review?.status === 'reading') return ['正在核对', '正在读取本机材料与追加复核记录。']
      if (review?.status === 'completed') {
        const verdict = labelFor({ PASS: 'PASS', FAIL: 'FAIL', INCONCLUSIVE: 'INCONCLUSIVE' }, review.verdict)
        const freshness = review.freshness === 'matched' ? '本次核对一致'
          : review.freshness === 'stale' ? '历史结果 · 当前目标已变化' : '历史结果 · 当前目标尚未核实'
        return [verdict, `${freshness}；仅审已保存的文本补丁，不替代原始判决。`]
      }
      if (review?.status === 'read_failed') return ['读取失败', '未能读取追加报告；不能据此判断没有历史结果。']
      if (review?.status === 'ready') return ['尚未发起', '本次材料核对完成；须另行确认发送补丁。']
      if (review?.status === 'running' || review?.status === 'sending') return ['进行中', '追加复核尚无正式判决。']
      if (review?.status) return [labelFor(previewMessages, review.status), '追加复核的状态与原始任务结果分别记录。']
      return ['未发现追加记录', result?.status === 'ready' ? '本次核对一致；尚未发起追加复核。'
        : `材料核对未通过：${labelFor(previewMessages, result?.status)} 未将历史结果视为当前有效。`]
    }

    function evidenceGaps(manifest, observed) {
      const gaps = []
      if (!['available', 'not_applicable'].includes(manifest.execution_trajectory.status)) gaps.push('执行过程统计不完整或不可用')
      if (manifest.audit.status !== 'settled') gaps.push('调用审计未确认结算')
      if (!observed) gaps.push('缺少可比较的文件快照，文件变化无法确认')
      else {
        if (manifest.workspace_changes.patch_complete !== true) gaps.push('补丁完整性未确认')
        gaps.push('文件变动归属未建立；快照观察不证明变动归属')
      }
      if (observedModels(manifest).some(model => !model?.reported)) gaps.push('部分实际模型尚未核实')
      if (manifest.task_kind !== 'repository_inspection') {
        gaps.push('原始审查的受审快照绑定未记录')
        if (reviewExecutionStatus(manifest) === 'not_started') gaps.push('Worker 阶段终止，原始审查未执行')
        else if (manifest.verification.invocation_binding !== 'matched') gaps.push('原始审查调用绑定未确认')
        if (!manifest.verification.evidence_text) gaps.push('缺少原始审查原文')
        if (manifest.verification.evidence_truncated === true) gaps.push('原始审查原文仅保留部分')
      }
      if (!manifest.task_state) gaps.push('清单未记录 TaskState 引用（旧记录可能缺少）')
      return gaps
    }

    function formatReviewSummary(manifest, runId, stats, observed, relocated) {
      const inspection = manifest.task_kind === 'repository_inspection'
      const change = manifest.task_kind === 'repository_change'
      const parts = ['DSH Runtime 交接摘要（原始运行清单）',
        `本机证据引用：原会话 → 查看证据 → ${runId}`,
        `任务类型：${inspection ? '仓库只读检查' : change ? '仓库修改' : '未知'}`,
        `任务约束：${inspection ? '只读' : change ? '执行后须经独立只读复核' : '未记录'}；具体目标请核对原会话。`,
        ...stats.map(([label, value]) => `${label}：${value}`)]
      if (change) parts.push(`原始审查执行情况：${reviewExecutionLabel(manifest)}`)
      if (change || inspection) {
        for (const [index, model] of observedModels(manifest).entries()) {
          const source = model ? `${model.adapter} · ${model.reportLabel} · ${model.reported ? '已记录' : '未知'}` : '未记录'
          const title = inspection ? '只读检查' : index === 0 ? '执行阶段' : '审查阶段'
          parts.push(`${title}模型来源：${source}`)
        }
      } else {
        parts.push('模型来源：未记录')
      }
      const changes = manifest.workspace_changes
      if (observed) {
        parts.push(`运行前后观察：新增 ${changes.added_files.length}，修改 ${changes.modified_files.length}，删除 ${changes.deleted_files.length}；变动归属未证明。`)
        parts.push(`补丁完整性：${changes.patch_complete === true ? '完整' : changes.patch_complete === false ? '不完整' : '未记录'}`)
      } else {
        parts.push('运行前后观察：缺少可比较的快照')
      }
      const target = manifest.target_observation
      if (target?.version === 1 && target.source === 'post_run_worktree_observation'
        && target.scope === 'dsh_controlled_snapshot_v1'
        && Number.isSafeInteger(target.file_count) && target.file_count >= 0 && target.file_count <= 20000) {
        const head = typeof target.base_commit === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u.test(target.base_commit)
          ? target.base_commit : '未记录'
        parts.push(`Git 基准：${head}`)
        if (typeof target.content_sha256 === 'string' && /^[0-9a-f]{64}$/u.test(target.content_sha256)) {
          parts.push(`运行后工作树观察：${target.file_count} 个文件 · ${target.scope}`,
            `内容摘要 SHA-256：${target.content_sha256}`)
        } else {
          parts.push('运行后工作树观察：覆盖不完整，内容摘要不可用')
        }
      } else {
        parts.push('运行后工作树观察：未记录')
      }
      parts.push('实际受审快照：未绑定。当前工作区尚未重新核对。')
      if (manifest.verification.evidence_truncated === true) parts.push('审查原文：证据内仅保留部分。')
      if (relocated) parts.push('证据来源：历史副本。')
      return parts.join('\n')
    }

    function ReviewSummary({ summary }) {
      const [copyStatus, setCopyStatus] = React.useState('')
      const previewRef = React.useRef(null)
      async function copy() {
        try {
          await navigator.clipboard.writeText(summary)
          setCopyStatus('已复制交接摘要。')
        } catch {
          previewRef.current?.focus()
          previewRef.current?.select()
          setCopyStatus('自动复制不可用，已选中摘要。请按 Ctrl+C 或使用系统复制。')
        }
      }
      return h('details', { className: 'rt-review-summary' },
        h('summary', null, '交接摘要'),
        h('p', null, '基于原始运行清单，不包含追加复核报告；追加判决和目标匹配状态请单独核对。'),
        h('p', null, '可复制本机证据引用和摘要。任务原文、模型 ID、文件路径、源码和日志保留在原处。'),
        h('textarea', { 'aria-label': '交接摘要预览', ref: previewRef, readOnly: true, value: summary }),
        h('button', { type: 'button', style: runButton, onClick: copy }, '复制交接摘要'),
        copyStatus && h('p', { role: 'status' }, copyStatus))
    }

    function ReviewMaterial() {
      return h('p', null, '演示模式：不连接真实运行，也不会发起追加复核。')
    }

    const activityCss = `
      .dsh-runtime-card {
        --run-bg: var(--dsw-alias-bg-base, Canvas);
        --run-text: var(--dsw-alias-label-primary, CanvasText);
        --run-surface: var(--dsw-alias-bg-layer-2, var(--run-bg));
        --run-muted: var(--dsw-alias-label-secondary, CanvasText);
        --run-line: var(--dsw-alias-border-l3, color-mix(in srgb, CanvasText 24%, transparent));
        --run-accent: var(--dsw-alias-link, LinkText);
        --run-tint: color-mix(in srgb, var(--run-text) 5%, transparent);
        min-width: 0;
        overflow-wrap: anywhere;
      }
      .dsh-runtime-card .run-head, .dsh-runtime-card .run-phase,
      .dsh-runtime-card .run-status, .dsh-runtime-card .run-observation {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 4px 9px;
      }
      .dsh-runtime-card .run-head { min-height: 32px; justify-content: space-between; padding-inline-end: 52px; }
      .dsh-runtime-card .run-status {
        padding: 2px 7px;
        border-radius: 5px;
        background: var(--run-tint);
        font-size: 0.92em;
      }
      .dsh-runtime-card .run-phase {
        margin-top: 4px;
        padding: 6px 8px;
        border-radius: 6px;
        background: var(--run-tint);
      }
      .dsh-runtime-card .run-phase-text, .dsh-runtime-card .run-observation-text {
        min-width: 0;
        flex: 1 1 10em;
      }
      .dsh-runtime-card .run-meta { color: var(--run-muted); font-size: 0.92em; }
      .dsh-runtime-card .run-observation { margin: 6px 0; padding-inline-start: 7px; }
      .dsh-runtime-card .run-observation[data-recent] { border-inline-start: 2px solid var(--run-accent); }
      .dsh-runtime-card svg.run-icon { flex: 0 0 15px; }
      .dsh-runtime-card .run-detail {
        margin-top: 4px;
        border-top: 1px solid var(--run-line);
      }
      .dsh-runtime-card .run-detail summary {
        padding: 5px 3px;
        width: fit-content;
        max-width: 100%;
        cursor: pointer;
      }
      .dsh-runtime-card .run-detail:not([open]) .run-collapse,
      .dsh-runtime-card .run-detail[open] .run-expand { display: none; }
      .dsh-runtime-card .run-detail summary:focus-visible,
      .dsh-runtime-card button:focus-visible { outline: 2px solid var(--run-accent); outline-offset: 2px; }
      .dsh-runtime-card .run-detail p { margin: 3px 0 5px; }
      .dsh-runtime-card .run-history { max-height: 22rem; overflow: auto; margin-block: 8px; padding-inline-start: 24px; }
      .dsh-runtime-card .run-history li { padding: 6px 0; border-bottom: 1px solid var(--run-line); }
      .dsh-runtime-card .run-history small { display: block; color: var(--run-muted); overflow-wrap: anywhere; }
      .dsh-runtime-card time { font-variant-numeric: tabular-nums; }
      .dsh-runtime-card .run-studio { container-type: inline-size; margin-block: 10px; border: 1px solid var(--run-line); border-radius: 16px; overflow: clip; background: var(--run-bg); }
      .dsh-runtime-card .run-studio > summary { position: sticky; top: 0; z-index: 2; background: var(--run-bg); cursor: pointer; padding: 14px; display: flex; align-items: center; gap: 10px; list-style: none; }
      .dsh-runtime-card .run-studio > summary::-webkit-details-marker { display: none; }
      .dsh-runtime-card .run-studio > summary::after { content: '展开 ▾'; margin-left: auto; flex-shrink: 0; font-size: 12px; color: var(--run-muted); }
      .dsh-runtime-card .run-studio[open] > summary::after { content: '收起 ▴'; }
      .dsh-runtime-card .run-studio[open] .run-studio-folded { display: none; }
      .dsh-runtime-card .run-studio-primary { padding: 12px 16px; border-block: 1px solid var(--run-line); }
      .dsh-runtime-card .run-studio-primary p { margin: 6px 0 0; }
      .dsh-runtime-card .run-studio-footer { padding: 10px 60px 14px 12px; border-top: 1px solid var(--run-line); }
      @container (max-width: 440px) {
        .dsh-runtime-card .run-studio > summary { padding: 12px 10px; gap: 7px; }
        .dsh-runtime-card .run-studio .run-studio-station { flex-basis: 100px; }
        .dsh-runtime-card .run-studio-stage { height: 110px; }
        .dsh-runtime-card .run-studio-room img { height: 100px; width: 100px; }
      }
      .dsh-runtime-card .run-studio-summary { min-width: 0; overflow-wrap: anywhere; }
      .dsh-runtime-card .run-studio-summary strong, .dsh-runtime-card .run-studio-summary small { display: block; }
      .dsh-runtime-card .run-studio-summary small { margin-top: 4px; font-size: 12px; color: var(--run-muted); }
      .dsh-runtime-card .run-studio-summary .run-studio-current { color: var(--run-text); }
      .dsh-runtime-card .run-studio-mini { flex: 0 0 30px; height: 30px; display: grid; place-items: center; border-radius: 10px; background: var(--run-tint); color: var(--run-text); }
      .dsh-runtime-card .run-studio[data-active=true] > summary .run-studio-mini { animation: rt-studio-breathe 2s ease-in-out infinite; }
      @keyframes rt-studio-breathe { 50% { transform: translateY(-3px); } }
      @media (prefers-reduced-motion: reduce) { .dsh-runtime-card .run-studio-mini { animation: none !important; } }
      .dsh-runtime-card .run-studio-room { background: linear-gradient(180deg, var(--run-surface) 70%, var(--run-tint) 70%); color: var(--run-text); text-align: center; padding: 18px 12px 12px; position: relative; }
      .dsh-runtime-card .run-studio-window { margin: 0 auto 10px; width: 76px; height: 40px; border: 4px solid var(--run-line); border-radius: 12px 12px 3px 3px; background: linear-gradient(135deg,var(--run-tint),var(--run-bg)); box-shadow: inset 2px 0 var(--run-line); }
      .dsh-runtime-card .run-studio-room img { display: block; margin: 0; width: 130px; max-width: 100%; height: 130px; object-fit: contain; }
      .dsh-runtime-card .run-studio nav { display: flex; justify-content: center; flex-wrap: wrap; gap: 10px; }
      .dsh-runtime-card .run-studio button { cursor: pointer; margin: 4px; font: inherit; color: var(--run-text); background: var(--run-surface); border: 1px solid var(--run-line); border-radius: 6px; padding: 4px 8px; }
      .dsh-runtime-card .run-studio .run-studio-station { flex: 1 1 110px; min-width: 0; max-width: 240px; margin: 0; padding: 10px 6px; border-radius: 14px; border: 1px solid var(--run-line); background: var(--run-bg); color: var(--run-text); }
      .dsh-runtime-card .run-studio .run-studio-station small { display: block; font-size: 11px; margin-top: 5px; }
      .dsh-runtime-card .run-studio button[aria-pressed=true] { outline: 2px solid var(--run-accent); outline-offset: 2px; }
      .dsh-runtime-card .run-studio-desk { display: block; margin: 0 auto 12px; width: 60px; height: 42px; border: 4px solid var(--run-muted); border-bottom-width: 8px; border-radius: 7px; background: var(--run-tint); position: relative; }
      .dsh-runtime-card .run-studio-desk::after { content: ''; position: absolute; width: 76px; height: 6px; background: var(--run-muted); left: -12px; bottom: -18px; border-radius: 3px; }
      .dsh-runtime-card .run-studio-station[data-current=true] .run-studio-desk { background: color-mix(in srgb, var(--run-accent) 20%, var(--run-bg)); }
      .dsh-runtime-card .run-studio-info { padding: 12px 16px; font-size: 13px; }
      .dsh-runtime-card .run-studio-info p { margin: 6px 0; overflow-wrap: anywhere; }
      .dsh-runtime-card .run-studio-options { padding: 0 16px 14px; font-size: 12px; }
      .dsh-runtime-card .run-studio-options summary { cursor: pointer; }
      .dsh-runtime-card .run-studio-stage { display: flex; align-items: center; justify-content: center; height: 142px; width: 100%; margin-bottom: 8px; }
      .dsh-runtime-card .run-studio-role-badge { min-height: 30px; color: var(--run-muted); }
      .dsh-runtime-card .run-studio-station[data-current=true] .run-studio-role-badge { color: var(--run-accent); font-weight: 600; }
      .dsh-runtime-card .run-studio-selection { color: var(--run-muted); }
      .dsh-runtime-card .run-studio-controls { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; padding: 0 12px 12px; }
      .dsh-runtime-card .run-studio-controls small { color: var(--run-muted); }
      .dsh-runtime-card .run-studio-result { margin: 0; padding: 16px; text-align: center; background: var(--run-surface); border-block: 1px solid var(--run-line); }
      .dsh-runtime-card .run-studio-result img { display: block; width: 180px; max-width: 100%; height: 180px; object-fit: contain; margin: 0 auto 10px; }
      .dsh-runtime-card .run-studio-result figcaption { font-size: 13px; overflow-wrap: anywhere; }
      .dsh-runtime-card .run-studio-options > div { margin-block: 10px; padding: 10px; border: 1px solid var(--run-line); border-radius: 10px; }
      .dsh-runtime-card .run-studio-options label, .dsh-runtime-card .run-studio-options [role=status] { display: block; overflow-wrap: anywhere; }
      .dsh-runtime-card .run-studio-options input { display: block; margin-top: 6px; width: 100%; min-width: 0; }
      .dsh-runtime-card .run-studio-options input[hidden] { display: none; }
      .dsh-runtime-card .run-studio :is(button, summary, input):focus-visible { outline: 3px solid var(--run-accent); outline-offset: 3px; }
      .dsh-runtime-card .run-studio input { max-width: 100%; color: var(--run-text); }
      .dsh-runtime-card .run-studio input::file-selector-button { color: var(--run-text); background: var(--run-surface); border: 1px solid var(--run-line); border-radius: 6px; padding: 4px 8px; }

    `
    const roleActivity = {
      worker: { label: '执行阶段', name: 'Worker', icon: 'M3 5h12v10H3z M6 8l2 2-2 2 M10 12h2' },
      reviewer: { label: '原始复核阶段', name: 'Reviewer', icon: 'M9 2l6 2v4c0 4-2 6-6 8-4-2-6-4-6-8V4z' },
      inspector: { label: '只读检查阶段', name: 'Inspector', icon: 'M12 7a5 5 0 1 1-10 0 5 5 0 0 1 10 0 M11 11l5 5' },
    }
    const activityIcon = path => h('svg', { className: 'run-icon', width: 15, height: 15, viewBox: '0 0 18 18',
      'aria-hidden': true, focusable: 'false', fill: 'none', stroke: 'currentColor',
      strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: path }))
    const observedAt = value => Number.isSafeInteger(value) && value > 0 && value <= 8.64e15
    const clockTime = value => h('time', { dateTime: new Date(value).toISOString() },
      new Date(value).toLocaleTimeString('zh-CN', { hour12: false }))

    function liveActivity(progress, phase) {
      const item = progress?.activity
      if (!item || !Object.hasOwn(progressAdapters, item.adapter) || !observedAt(item.atMs)
        || (phase && (phase.adapter !== item.adapter || item.atMs <= phase.atMs))) return null
      let message
      if (item.kind === 'tool' && Object.hasOwn(progressTools, item.tool)) {
        const status = { called: '已发起', completed: '已完成', failed: '失败' }
        if (Object.hasOwn(status, item.status)) message = progressTools[item.tool] + ' · ' + status[item.status]
      } else if (item.kind === 'started') message = '执行器已启动'
      else if (item.kind === 'model') message = '收到执行器消息事件'
      else if (item.kind === 'finishing') message = '收到执行器结束事件'
      if (!message) return null
      return { adapter: progressAdapters[item.adapter], message, atMs: item.atMs }
    }

    const historyIssues = {
      window_truncated: '早期记录已移出有限窗口', stream_changed: '活动流已变化，旧游标已重置',
      cursor_ahead: '游标超出当前记录，已重新读取窗口', source_gap: '源事件序号存在缺口',
      source_dropped: '源观察器报告有活动未能记录', invalid_frame: '部分活动帧无效，已丢弃',
      invocation_binding: '部分活动无法绑定到本次调用，已丢弃', conflict: '重复序号内容冲突，已丢弃',
      out_of_order: '收到乱序活动，未重排为执行事实', after_source_end: '源通道关闭后收到迟到活动',
      source_not_started: '未建立源活动通道', drain_timeout: '活动通道未在限定时间内排空',
      missing_source_end: '未收到源关闭帧，末尾记录可能缺失', invocation_unclosed: '未记录到调用返回事件',
    }
    const historyEventFields = ['v', 'type', 'runId', 'workspaceId', 'streamId', 'seq', 'invocationId', 'invocationIndex', 'role', 'adapter', 'atMs', 'kind', 'status', 'tool']
    const historyTools = { codex: ['commandExecution', 'fileChange'], codebuddy: ['Read', 'Edit', 'Write', 'Bash'], api_agent: ['list_files', 'read_file', 'search_text'] }
    function validHistory(value, id, sessionId) {
      if (value?.version !== 1) return false
      if (value.status === 'unavailable') return ['expired', 'evicted', 'not_recorded_in_this_host'].includes(value.reason)
      return value.status === 'available' && value.runId === `dsh-runtime-${id}` && UUID.test(value.streamId ?? '')
        && value.retention === 'host_memory' && [value.earliestSeq, value.lastSeq, value.nextCursor, value.retainedBytes]
          .every(n => Number.isSafeInteger(n) && n >= 0)
        && value.lastSeq === value.nextCursor && value.retainedBytes <= 32768
        && value.limitEvents === 50 && value.limitBytes === 32768
        && ['closed', 'sourceClosed', 'established', 'truncated', 'reset'].every(field => typeof value[field] === 'boolean')
        && Array.isArray(value.gaps) && value.gaps.length <= 16 && value.gaps.every(gap => Object.hasOwn(historyIssues, gap))
        && Array.isArray(value.events) && value.events.length <= 50 && value.events.every((event, index) => {
          if (!event || Object.keys(event).some(field => !historyEventFields.includes(field))
            || event.v !== 1 || event.type !== 'event' || event.runId !== value.runId || event.workspaceId !== sessionId
            || event.streamId !== value.streamId || !UUID.test(event.invocationId ?? '')
            || !Number.isSafeInteger(event.seq) || event.seq < value.earliestSeq || event.seq > value.lastSeq
            || (index > 0 && event.seq <= value.events[index - 1].seq) || !observedAt(event.atMs)
            || !Object.hasOwn(roleActivity, event.role) || !Object.hasOwn(progressAdapters, event.adapter)) return false
          if (event.invocationIndex !== (event.role === 'reviewer' ? 2 : 1)
            || (event.role === 'worker' ? !['codex', 'codebuddy'].includes(event.adapter) : !['codex', 'api_agent'].includes(event.adapter))) return false
          return event.kind === 'phase' && event.status === 'dispatched' && event.tool === undefined
            || event.kind === 'invocation' && ['returned', 'interrupted'].includes(event.status) && event.tool === undefined
            || event.kind === 'message' && event.status === 'observed' && event.tool === undefined
            || event.kind === 'tool' && historyTools[event.adapter].includes(event.tool)
              && ['called', 'completed', 'failed', 'observed'].includes(event.status)
        })
    }
    function historyText(event) {
      if (event.kind === 'phase') return '已派发调用'
      if (event.kind === 'invocation') return event.status === 'returned' ? '调用已返回 · 不表示任务通过' : '调用被中断'
      if (event.kind === 'message') return '收到执行器消息事件 · 未记录正文'
      return progressTools[event.tool] + ' · ' + { called: '已发起', completed: '已完成', failed: '失败', observed: '结果状态未记录' }[event.status]
    }

    function ActivityHistory({ sessionId, childId, enabled, ended }) {
      const [view, setView] = React.useState(null)
      const cache = React.useRef({ stream: undefined, seq: 0, events: [] })
      const retry = React.useRef(null)
      React.useEffect(() => {
        if (!enabled) return
        const life = new AbortController()
        let pending = false, timer, terminalReads = 0, failures = 0, retryNotBefore = 0
        const schedule = delay => { timer = setTimeout(() => { void load() }, delay) }
        async function load() {
          if (pending || life.signal.aborted) return
          pending = true
          let retryable = true, delay = 3000
          try {
            const query = new URLSearchParams({ sessionId, childId, view: 'activity', after: String(cache.current.seq) })
            if (cache.current.stream) query.set('stream', cache.current.stream)
            const signal = AbortSignal.any([life.signal, AbortSignal.timeout(10000)])
            const response = await fetch(`api/dsh-runtime.evidence?${query}`, { signal })
            if (!response.ok) {
              retryable = response.status >= 500 || response.status === 429
              const header = response.headers.get('retry-after')
              const retryAt = header && /^\d+$/.test(header) ? Date.now() + Number(header) * 1000 : Date.parse(header ?? '')
              if (Number.isFinite(retryAt)) delay = Math.max(delay, retryAt - Date.now())
              retryNotBefore = Date.now() + delay
              throw new Error('Activity read failed')
            }
            const data = await response.json()
            if (life.signal.aborted) return
            signal.throwIfAborted()
            if (!validHistory(data, childId, sessionId)) throw new Error('Invalid activity window')
            let events = []
            if (data.status === 'available') {
              if (!data.reset && cache.current.stream === data.streamId && data.nextCursor < cache.current.seq) throw new Error('Stale activity cursor')
              const retained = data.reset || cache.current.stream !== data.streamId ? [] : cache.current.events.filter(event => event.seq >= data.earliestSeq)
              const merged = new Map(retained.map(event => [event.seq, event]))
              for (const event of data.events) {
                const previous = merged.get(event.seq)
                if (previous && historyEventFields.some(field => previous[field] !== event[field])) throw new Error('Conflicting activity response')
                merged.set(event.seq, event)
              }
              events = [...merged.values()].sort((a, b) => a.seq - b.seq).slice(-50)
              cache.current = { stream: data.streamId, seq: data.nextCursor, events }
            } else cache.current = { stream: undefined, seq: 0, events: [] }
            setView({ data, events, lastReadAt: Date.now(), readFailed: false })
            failures = 0
            if (data.status === 'available' && !data.closed && (!ended || ++terminalReads < 3)) schedule(ended ? 750 : 3000)
          } catch {
            if (!life.signal.aborted) {
              setView(previous => ({ ...previous, readFailed: true }))
              if (retryable && ++failures < 3 && delay <= 60_000) schedule(Math.max(delay, 3000 * 2 ** (failures - 1)))
            }
          } finally { pending = false }
        }
        retry.current = () => {
          clearTimeout(timer); failures = 0
          if (retryNotBefore > Date.now()) schedule(retryNotBefore - Date.now())
          else void load()
        }
        void load()
        return () => { life.abort(); clearTimeout(timer); retry.current = null }
      }, [sessionId, childId, enabled, ended])
      if (!enabled) return null
      const data = view?.data
      const unavailable = data?.status === 'unavailable'
      return h('div', { className: 'run-history-panel', 'aria-label': '有限活动记录' },
        h('p', { className: 'run-meta' }, '有限活动记录 · 最近最多 50 条 / 32 KiB（序列化事件）。不等于完整执行日志，也不替代最终结论和证据。'),
        h('button', { type: 'button', style: runButton, onClick: () => retry.current?.() }, '重新读取活动'),
        !view && h('p', { role: 'status' }, '正在读取活动记录…'),
        view?.readFailed && h('p', { role: 'status' }, '活动读取失败；', data ? '以下为上次记录，当前状态未更新。' : '尚未取得活动记录。'),
        unavailable && h('p', { role: 'status' }, data.reason === 'expired' ? '活动记录已过期；本轮保留期已结束。'
          : data.reason === 'evicted' ? '活动窗口已被淘汰，无法恢复。' : '本 Host 无可恢复的活动记录，可能来自旧版或 Host 重启。'),
        unavailable && h('p', { className: 'run-meta' }, '本版不从磁盘重建历史；这不表示任务没有活动。'),
        data?.status === 'available' && h(React.Fragment, null,
          data.truncated && h('p', null, '窗口已截断，早期活动不在当前记录中。'),
          data.gaps.length > 0 && h('div', { role: 'note' }, h('strong', null, '记录存在缺口'),
            h('ul', null, data.gaps.map(gap => h('li', { key: gap }, historyIssues[gap])))),
          !data.established ? h('p', null, '尚未确认源活动通道；不能据此判断任务没有推进。')
            : !view.events.length && h('p', null, data.truncated || data.gaps.length ? '当前窗口没有可显示的活动；请留意上方缺口。' : '当前窗口暂无已记录的安全活动；不表示任务卡死。'),
          view.events.length > 0 && h('ol', { className: 'run-history', 'aria-label': '最近活动，按源序号倒序，最近在上' }, [...view.events].reverse().map(event =>
            h('li', { key: `${event.streamId}:${event.seq}` },
              h('strong', null, `#${event.seq} · ${roleActivity[event.role].name} · ${progressAdapters[event.adapter]}`),
              h('div', null, historyText(event)),
              h('small', null, `执行器调用 ${event.invocationIndex} · ${event.invocationId} · 观测于 `, clockTime(event.atMs))))),
          h('p', { className: 'run-meta' }, data.closed ? '活动窗口已封存，仅在当前 Host 内有限保留。'
            : ended ? '任务已到终态，活动窗口尚未确认封存；记录可能不完整。' : '正在读取有限窗口；重连只能补回窗口内仍保留的记录。')),
        view?.lastReadAt && h('p', { className: 'run-meta' }, '活动最后成功读取时间 ', clockTime(view.lastReadAt)))
    }

    function EvidenceRow(props) {
      const id = typeof props.sessionId === 'string' && props.sessionId ? startedChild(props) : null
      return h(RuntimeRunCard, { key: JSON.stringify([props.sessionId, id]), id, props })
    }

    // Independent C1 window: public completed commentary, never Markdown or evidence.
    const previewBytes = text => [...text].reduce((bytes, char) => {
      const cp = char.codePointAt(0)
      return bytes + (cp < 128 ? 1 : cp < 2048 ? 2 : cp < 65536 ? 3 : 4)
    }, 0)
    const previewUuid = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value)
    const previewExact = (value, fields) => value && typeof value === 'object' && !Array.isArray(value)
      && Object.keys(value).sort().join() === fields.split(' ').sort().join()
    const previewIssues = ['invalid_frame', 'drain_timeout', 'after_source_end', 'source_not_started', 'source_gap',
      'source_dropped', 'conflict', 'source_limit', 'missing_source_end']
    function validPreview(data, childId, sessionId) {
      if (!data || data.version !== 1) return false
      if (data.status === 'unavailable') return previewExact(data, 'version status reason')
        && ['expired', 'evicted', 'not_recorded_in_this_host'].includes(data.reason)
      if (!previewExact(data, 'version status runId workspaceId streamId retention limitMessages limitBytes limitTextBytes retainedBytes lastSeq closed established sourceClosed truncated issues messages')
        || data.status !== 'available' || data.runId !== `dsh-runtime-${childId}` || data.workspaceId !== sessionId
        || !previewUuid(data.streamId) || data.retention !== 'host_memory' || data.limitMessages !== 8 || data.limitBytes !== 16384
        || data.limitTextBytes !== 1024 || !Number.isSafeInteger(data.retainedBytes) || data.retainedBytes < 0 || data.retainedBytes > 16384
        || !Number.isSafeInteger(data.lastSeq) || data.lastSeq < 0
        || !['closed', 'sourceClosed', 'established', 'truncated'].every(key => typeof data[key] === 'boolean')
        || !Array.isArray(data.issues) || data.issues.length > previewIssues.length || !data.issues.every(issue => previewIssues.includes(issue))
        || new Set(data.issues).size !== data.issues.length
        || !Array.isArray(data.messages) || data.messages.length > 8) return false
      let seq = 0, bytes = 0, invocation
      const itemIds = new Set()
      return data.messages.every(message => {
        if (!previewExact(message, 'v type runId workspaceId streamId seq invocationId invocationIndex role adapter itemId phase atMs text truncated')
          || message.v !== 1 || message.type !== 'message' || message.runId !== data.runId
          || message.workspaceId !== sessionId || message.streamId !== data.streamId || message.role !== 'worker'
          || message.adapter !== 'codex' || message.invocationIndex !== 1 || message.phase !== 'commentary'
          || !previewUuid(message.invocationId) || (invocation !== undefined && invocation !== message.invocationId)
          || typeof message.itemId !== 'string' || !/^[A-Za-z0-9._:-]{1,128}$/.test(message.itemId) || itemIds.has(message.itemId)
          || !Number.isSafeInteger(message.atMs) || message.atMs < 1
          || !Number.isSafeInteger(message.seq) || message.seq <= seq || message.seq > data.lastSeq
          || typeof message.text !== 'string' || previewBytes(message.text) > 1024 || typeof message.truncated !== 'boolean') return false
        seq = message.seq
        invocation = message.invocationId
        itemIds.add(message.itemId)
        bytes += previewBytes(JSON.stringify(message))
        return bytes <= 16384
      }) && bytes === data.retainedBytes
    }
    function PublicPreview({ sessionId, childId, enabled, ended }) {
      const [view, setView] = React.useState(null)
      React.useEffect(() => {
        if (!enabled) return
        const life = new AbortController()
        let timer, reads = 0, failures = 0
        setView(null)
        async function load() {
          try {
            const query = new URLSearchParams({ sessionId, childId, view: 'public-preview' })
            const signal = AbortSignal.any([life.signal, AbortSignal.timeout(10000)])
            const response = await fetch(`api/dsh-runtime.evidence?${query}`, { signal })
            if (!response.ok) throw new Error('Preview unavailable')
            const data = await response.json()
            if (life.signal.aborted) return
            signal.throwIfAborted()
            if (!validPreview(data, childId, sessionId)) throw new Error('Invalid preview window')
            setView({ data, sessionId, childId, failed: false })
            failures = 0
            if (data.status === 'available' && !data.closed && (!ended || ++reads < 3)) timer = setTimeout(load, ended ? 750 : 3000)
          } catch {
            if (life.signal.aborted) return
            setView(previous => ({ ...previous, sessionId, childId, failed: true }))
            if (++failures < 3) timer = setTimeout(load, 3000 * failures)
          }
        }
        void load()
        return () => { life.abort(); clearTimeout(timer) }
      }, [sessionId, childId, enabled, ended])
      if (!enabled) return null
      const current = view?.sessionId === sessionId && view?.childId === childId ? view : null
      const data = current?.data
      return h('div', { 'aria-label': 'Worker 公开消息预览' },
        h('p', { className: 'run-meta' }, '仅 Codex Worker 已完成的公开 commentary 消息。不是内部思考过程、完整日志、最终结果或审查结论。不保证脱敏，可能包含敏感文本。'),
        h('p', { className: 'run-meta' }, '仅当前 Host 内存保留：最近最多 8 条 / 16 KiB，每条最多 1024 UTF-8 字节。'),
        !current && h('p', { role: 'status' }, '正在读取公开消息预览…'),
        current?.failed && h('p', { role: 'status' }, '预览读取失败；以下内容可能不是最新状态。收起后重新展开可重试。'),
        data?.status === 'unavailable' && h('p', { role: 'status' }, data.reason === 'expired' ? '预览已过期。'
          : data.reason === 'evicted' ? '预览窗口已被淘汰。' : '本 Host 未记录可用预览，可能不支持此来源或来自旧版、重启前的运行。'),
        data?.status === 'available' && h(React.Fragment, null,
          !data.established && h('p', null, '尚未确认公开消息通道。'),
          data.truncated && h('p', null, '窗口已截断，仅显示最近保留的消息。'),
          data.issues.length > 0 && h('p', null, '预览可能存在缺口，不代表完整输出。'),
          data.messages.length === 0 && h('p', null, '当前窗口暂无公开消息；不能据此判断任务未执行。'),
          data.messages.map(message => h('div', { key: message.seq },
            h('p', { className: 'run-meta' }, `#${message.seq} · Codex Worker · commentary`, message.truncated ? ' · 正文已截断' : ''),
            h('pre', { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontFamily: 'inherit' } }, message.text)))))
    }

    // Presentation only: local images never enter Profile settings, evidence, or model selection.
    function RuntimeStudio({ status, active, latest, lastReadAt, readingFailed, running, verdict, taskKind, recentRole, terminalStatus, reviewBinding, duration }) {
      const [art, setArt] = React.useState(null)
      const [paused, setPaused] = React.useState(false)
      const [error, setError] = React.useState('')
      const [selected, setSelected] = React.useState(null)
      const [reviewerArt, setReviewerArt] = React.useState(null)
      const [inspectorArt, setInspectorArt] = React.useState(null)
      React.useEffect(() => () => { if (art) URL.revokeObjectURL(art.url) }, [art])
      React.useEffect(() => () => { if (reviewerArt) URL.revokeObjectURL(reviewerArt.url) }, [reviewerArt])
      React.useEffect(() => () => { if (inspectorArt) URL.revokeObjectURL(inspectorArt.url) }, [inspectorArt])
      const [successArt, setSuccessArt] = React.useState(null)
      const [failureArt, setFailureArt] = React.useState(null)
      const staticLoads = React.useRef({ success: 0, failure: 0, worker: 0, reviewer: 0, inspector: 0 })
      React.useEffect(() => () => {
        for (const slot of Object.keys(staticLoads.current)) staticLoads.current[slot]++
      }, [])
      React.useEffect(() => () => { if (successArt) URL.revokeObjectURL(successArt.url) }, [successArt])
      React.useEffect(() => () => { if (failureArt) URL.revokeObjectURL(failureArt.url) }, [failureArt])
      const [workerStill, setWorkerStill] = React.useState(null)
      const [reviewerStill, setReviewerStill] = React.useState(null)
      const [inspectorStill, setInspectorStill] = React.useState(null)
      React.useEffect(() => () => { if (workerStill) URL.revokeObjectURL(workerStill.url) }, [workerStill])
      React.useEffect(() => () => { if (reviewerStill) URL.revokeObjectURL(reviewerStill.url) }, [reviewerStill])
      React.useEffect(() => () => { if (inspectorStill) URL.revokeObjectURL(inspectorStill.url) }, [inspectorStill])
      const motionQuery = '(prefers-reduced-motion: reduce)'
      const [reducedMotion, setReducedMotion] = React.useState(window.matchMedia?.(motionQuery).matches ?? false)
      React.useEffect(() => {
        const preference = window.matchMedia?.(motionQuery)
        if (!preference) return
        const sync = () => setReducedMotion(preference.matches)
        preference.addEventListener?.('change', sync)
        sync()
        return () => preference.removeEventListener?.('change', sync)
      }, [])
      const appearanceControls = React.useRef({})
      const appearanceFocus = React.useRef(null)
      // Request only while the triggering control still owns focus, including
      // after asynchronous PNG validation. A stale read never reaches here.
      const queueAppearanceFocus = (slot, target, source) => {
        if (source && source.ownerDocument?.activeElement === source) appearanceFocus.current = { slot, target, source }
      }
      React.useLayoutEffect(() => {
        const pending = appearanceFocus.current
        appearanceFocus.current = null
        if (!pending) return
        const { source, slot, target } = pending
        const doc = source.ownerDocument
        const control = appearanceControls.current[`${slot}:${target}`]
        if (control?.isConnected && !control.hidden && (doc.activeElement === source || doc.activeElement === doc.body)) control.focus()
      })
      // Only evidence-confirmed failure or completed + bound PASS can select terminal art.
      // Unknown, settled-only, inspection N/A, timeout and review FAIL remain neutral.
      const terminalKind = !running && terminalStatus === 'failed' ? 'failure'
        : !running && terminalStatus === 'completed' && verdict === 'PASS' && reviewBinding === 'matched' ? 'success' : null
      const terminalArt = terminalKind === 'success' ? successArt : terminalKind === 'failure' ? failureArt : null
      const roleStills = { worker: workerStill, reviewer: reviewerStill, inspector: inspectorStill }
      const staticSetters = { success: setSuccessArt, failure: setFailureArt,
        worker: setWorkerStill, reviewer: setReviewerStill, inspector: setInspectorStill }
      const staticFocusSlot = slot => Object.hasOwn(roleStills, slot) ? `${slot}:still` : slot
      const removeStaticArt = slot => { staticLoads.current[slot]++; staticSetters[slot](null) }
      const loadStaticArt = async (slot, event) => {
        const source = event.currentTarget
        const file = source.files?.[0]
        event.currentTarget.value = ''
        if (!file) return
        const request = ++staticLoads.current[slot]
        try {
          if (file.type !== 'image/png' || file.size > 12 * 1024 * 1024) throw new Error('static PNG required')
          const bytes = new Uint8Array(await file.arrayBuffer())
          if (![137,80,78,71,13,10,26,10].every((value, i) => bytes[i] === value)) throw new Error('invalid PNG')
          const view = new DataView(bytes.buffer)
          let offset = 8, ended = false, header = false, data = false
          while (offset + 12 <= bytes.length) {
            const size = view.getUint32(offset)
            if (size > bytes.length - offset - 12) throw new Error('invalid PNG chunk')
            const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8))
            if (!header && (type !== 'IHDR' || size !== 13)) throw new Error('invalid PNG header')
            if (type === 'IHDR') header = true
            if (['acTL', 'fcTL', 'fdAT'].includes(type)) throw new Error('animated PNG rejected')
            if (type === 'IDAT') data = true
            offset += 12 + size
            if (type === 'IEND') { ended = size === 0 && offset === bytes.length; break }
          }
          if (!ended || !header || !data) throw new Error('incomplete PNG')
          if (staticLoads.current[slot] !== request) return
          queueAppearanceFocus(staticFocusSlot(slot), 'remove', source)
          staticSetters[slot]({ url: URL.createObjectURL(file), name: file.name || '本地图片' }); setError('')
        } catch {
          if (staticLoads.current[slot] === request) {
            const label = Object.hasOwn(roleStills, slot) ? '工作静态图' : '终态外观'
            setError(`${label}仅接受不超过 12 MiB 的静态 PNG；不支持 APNG、GIF 或动态 WebP。`)
          }
        }
      }
      const roleArt = { worker: art, reviewer: reviewerArt, inspector: inspectorArt }
      const setRoleArt = { worker: setArt, reviewer: setReviewerArt, inspector: setInspectorArt }
      const readAge = Date.now() - lastReadAt
      const stateReadFresh = running && !readingFailed && observedAt(lastReadAt) && readAge >= 0 && readAge < 15000
      // The parent supplies a validated phase. A retained phase after a failed/stale read is historical only.
      const recordedRole = Object.hasOwn(roleActivity, active?.role) ? active.role
        : Object.hasOwn(roleActivity, recentRole) ? recentRole : null
      const current = stateReadFresh && recordedRole === active?.role && Object.hasOwn(progressAdapters, active?.adapter) ? active : null
      const animated = !!current && !paused && !reducedMotion
      const stageNames = { worker: '执行阶段', reviewer: '原始审查阶段', inspector: '只读检查阶段' }
      const currentLabel = current ? `${stageNames[current.role]} · 已派发 ${roleActivity[current.role].name} · ${progressAdapters[current.adapter]}` : null
      const activityLabel = current && latest ? '已观测到本阶段活动 · 不代表命令仍在执行' : '仅确认派发 · 暂无可显示的新活动；不据此判断卡死'
      const observationLabel = !running ? '已结束 · 无当前执行角色' : readingFailed ? '状态读取失败 · 当前阶段暂未获取'
        : !stateReadFresh ? '当前阶段暂未获取 · 等待新的状态观测' : '当前阶段暂未获取'
      const resultLabel = terminalStatus ? status : status === '已取消' ? '已取消（终态清单不可用）' : '暂未获取（终态清单不可用）'
      // Last observed identity is context only, never a current execution/success claim.
      const knownRole = recordedRole
      const roles = taskKind === 'repository_inspection' ? ['inspector']
        : taskKind === 'repository_change' ? ['worker', 'reviewer']
        : knownRole === 'inspector' ? ['inspector']
        : ['worker', 'reviewer'].includes(knownRole) ? ['worker', 'reviewer'] : []
      const picked = selected && roles.includes(selected) ? selected : current?.role || knownRole
      const isCurrent = !!current && picked === current.role
      const loadArt = (role, event) => {
        const source = event.currentTarget
        const file = source.files?.[0]
        event.currentTarget.value = ''
        if (!file) return
        if (!['image/png', 'image/webp', 'image/gif'].includes(file.type) || file.size > 12 * 1024 * 1024) {
          setError('请选择不超过 12 MiB 的 PNG、WebP 或 GIF。'); return
        }
        setError('')
        queueAppearanceFocus(role, 'remove', source)
        setRoleArt[role]({ url: URL.createObjectURL(file), name: file.name || '本地图片' })
      }
      return h('details', { className: 'run-studio', 'data-active': animated ? 'true' : 'false' },
        h('summary', null, h('span', { className: 'run-studio-mini', 'aria-hidden': true }, '◇'),
          h('span', { className: 'run-studio-summary' }, h('strong', null, 'AI 工作室 · ', status),
            h('small', { className: 'run-studio-current run-studio-folded' }, currentLabel || observationLabel),
            running && current && h('small', { className: 'run-studio-folded' }, latest ? `最近活动 · ${roleActivity[current.role].name}：${latest.message}` : '暂无可显示的新活动；不据此判断卡死'),
            !running && h('small', { className: 'run-studio-folded' }, `任务结果：${resultLabel} · 原始审查：${verdict || '暂未获取'}`),
            animated && h('small', { className: 'run-studio-folded' }, '近期已读取运行状态 · 非活动证明'))),
        h('div', { className: 'run-studio-primary', 'aria-live': 'polite' },
          h('strong', null, currentLabel || observationLabel),
          running && current && h('p', null, activityLabel),
          Number.isFinite(duration) && h('p', { className: 'run-meta' }, `调用用时：${Math.round(duration / 1000)} 秒（不是未收到状态的时长）`)),
        h('div', { className: 'run-studio-room' },
          h('div', { className: 'run-studio-window', 'aria-hidden': true }),
          !roles.length && h('p', { role: 'status' }, '执行角色未知 · 暂无可靠角色记录'),
          h('nav', { 'aria-label': '工作室阶段' }, ...roles.map(name => {
            const showStill = reducedMotion && current?.role === name
            const artwork = showStill ? roleStills[name] : animated && current?.role === name ? roleArt[name] : null
            return h('button', {
              type: 'button', key: name, className: 'run-studio-station', 'aria-pressed': picked === name,
              'data-current': current?.role === name ? 'true' : 'false',
              onClick: () => setSelected(name),
            }, h('span', { className: 'run-studio-stage', 'aria-hidden': true }, artwork
              ? h('img', { key: artwork.url, src: artwork.url, alt: `${roleActivity[name].name} 自选工作室外观`,
                  onError: () => {
                    setError(`${roleActivity[name].name} 素材无法显示，已回退为静态工位。`)
                    if (showStill) removeStaticArt(name)
                    else setRoleArt[name](null)
                  } })
              : h('span', { className: 'run-studio-desk', 'aria-hidden': true })),
              h('strong', null, roleActivity[name].name),
              h('small', { className: 'run-studio-role-badge' }, current?.role === name ? '最近观测阶段' : knownRole === name ? '最近记录角色 · 非当前执行状态' : '未在此视图确认'),
              h('small', { className: 'run-studio-selection' }, picked === name ? '正在查看' : '点击查看'))
          })),
          h('small', null, '选择工位只切换查看对象，不会派发任务')),
        terminalArt && h('figure', { className: 'run-studio-result' },
          h('img', { src: terminalArt.url,
            alt: terminalKind === 'success' ? '任务完成且审查 PASS 的私人静态外观' : '任务失败的私人静态外观',
            onError: () => { removeStaticArt(terminalKind); setError('终态图片无法解码，已回退为文字状态。') } }),
          h('figcaption', null, terminalKind === 'success' ? '任务完成 · 原始审查 PASS（绑定已确认）' : '任务失败 · 不代表模型审查 FAIL')),
        h('div', { className: 'run-studio-info', 'aria-live': 'polite' },
          !isCurrent && h('p', null, '此工位没有当前可展示的观测；不据此推断未执行或已通过。'),
          knownRole && !current && h('p', null, `最近记录角色：${roleActivity[knownRole].name} · 历史记录，非当前执行状态`),
          running && recordedRole && latest && h('p', null, current ? `${roleActivity[recordedRole].name} 最近活动：` : `上次活动 · ${roleActivity[recordedRole].name}：`, latest.message, ' · ', clockTime(latest.atMs)),
          observedAt(lastReadAt) ? h('p', null, readingFailed ? '状态最后成功读取（上次记录）：' : '状态最后成功读取：', clockTime(lastReadAt))
            : h('p', null, '未记录状态最后成功读取时间；无法计算多久未收到状态。'),
          !running && h(React.Fragment, null, h('p', null, '任务结果：', resultLabel), h('p', null, '原始审查：', verdict || '暂未获取'))),
        running && current && h('div', { className: 'run-studio-controls' }, h('button', { type: 'button', onClick: () => setPaused(value => !value), 'aria-pressed': paused }, paused ? '恢复动效' : '暂停动效'), h('small', null, '仅控制外观，不暂停任务')),
        h('details', { className: 'run-studio-options' }, h('summary', null, '状态与动效说明'),
          h('p', null, '角色与外观仅作视觉提示；实际模型身份以证据记录为准，未记录时暂未获取。动效仅表示近期读到运行状态，不证明 CLI 有新活动或任务正常推进。'),
          h('p', null, '完成与失败以任务记录为准；无记录不推断成功。原始活动、审查与证据入口仍保留在任务卡片中。')),
        h('details', { className: 'run-studio-options' }, h('summary', null, '私人外观（可选）'),
          h('p', null, '只在当前卡片使用，不上传、不保存到配置或仓库。当前阶段允许动效时播放工作素材；减少动效时使用另选的工作静态图。未选静态图、其他工位、未知或结束时显示工位图标。'),
          ...roles.map(name => h('div', { key: name },
            h('label', null, `${roleActivity[name].name} 工作外观`,
              h('input', { type: 'file', ref: node => { appearanceControls.current[`${name}:input`] = node }, hidden: !!roleArt[name], accept: 'image/png,image/webp,image/gif', 'aria-label': `选择 ${roleActivity[name].name} 私人工作外观`, onChange: event => loadArt(name, event) })),
            roleArt[name] && h('span', { role: 'status' }, `已载入：${roleArt[name].name || '本地图片'}（仅当前卡片；移除后可重选）`),
            roleArt[name] && h('button', { type: 'button', ref: node => { appearanceControls.current[`${name}:remove`] = node }, onClick: event => { queueAppearanceFocus(name, 'input', event?.currentTarget); setRoleArt[name](null) } }, `移除 ${roleActivity[name].name} 外观`),
            h('label', null, `${roleActivity[name].name} 工作静态图（减少动效）`,
              h('input', { type: 'file', ref: node => { appearanceControls.current[`${name}:still:input`] = node },
                hidden: !!roleStills[name], accept: 'image/png', 'aria-label': `选择 ${roleActivity[name].name} 工作静态图`,
                onChange: event => loadStaticArt(name, event) })),
            roleStills[name] && h('span', { role: 'status' }, `已载入静态图：${roleStills[name].name}（仅当前卡片）`),
            roleStills[name] && h('button', { type: 'button', ref: node => { appearanceControls.current[`${name}:still:remove`] = node },
              onClick: event => { queueAppearanceFocus(staticFocusSlot(name), 'input', event.currentTarget); removeStaticArt(name) },
              }, `移除 ${roleActivity[name].name} 工作静态图`))),
          h('p', null, '终态静图也是临时本地外观。完成图仅在任务完成且原始审查 PASS、绑定匹配时显示；无法确认、仅已结束或审查不适用均不显示完成图。失败图只对应清单中的任务失败，不对应读取失败或审查 FAIL。'),
          ...['success', 'failure'].map(kind => h('div', { key: kind },
            h('label', null, kind === 'success' ? '完成且审查通过静图' : '任务失败静图',
              h('input', { type: 'file', ref: node => { appearanceControls.current[`${kind}:input`] = node }, hidden: !!(kind === 'success' ? successArt : failureArt), accept: 'image/png', 'aria-label': `选择${kind === 'success' ? '完成且审查通过' : '任务失败'}静图`, onChange: event => loadStaticArt(kind, event) })),
            (kind === 'success' ? successArt : failureArt) && h('span', { role: 'status' }, `已载入：${(kind === 'success' ? successArt : failureArt).name || '本地图片'}（仅当前卡片；移除后可重选）`),
            (kind === 'success' ? successArt : failureArt) && h('button', { type: 'button', ref: node => { appearanceControls.current[`${kind}:remove`] = node }, onClick: event => { queueAppearanceFocus(kind, 'input', event?.currentTarget); removeStaticArt(kind) } }, `移除${kind === 'success' ? '完成' : '失败'}静图`))),
          error && h('p', { role: 'alert' }, error)),
        h('footer', { className: 'run-studio-footer' }, h('button', { type: 'button', onClick: event => {
          const detail = event.currentTarget.closest('.run-studio')
          if (detail) {
            detail.open = false
            const summary = detail.querySelector(':scope > summary')
            summary?.focus({ preventScroll: true })
            summary?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
          }
        } }, '收起工作室')))
    }

    function RuntimeRunCard({ id, props }) {
      const [state, setState] = React.useState('waiting')
      const [open, setOpen] = React.useState(false)
      const [tab, setTab] = React.useState('trajectory')
      const [now, setNow] = React.useState(Date.now())
      const [live, setLive] = React.useState(null)
      const [activityFocused, setActivityFocused] = React.useState(false)
      const [supplemental, setSupplemental] = React.useState(null)
      const [historyExpanded, setHistoryExpanded] = React.useState(false)
      const [previewExpanded, setPreviewExpanded] = React.useState(null)
      const dialogRef = React.useRef(null)
      const triggerRef = React.useRef(null)
      const activityRef = React.useRef(null)
      const retryRef = React.useRef(null)
      const contentRef = React.useRef(null)
      const start = props.phase === 'result' ? props.block?.callTime ?? props.block?.time : props.block?.time

      React.useEffect(() => {
        if (!id) return
        const lifetime = new AbortController()
        let pending = false
        let done = false
        let missing = 0
        let failures = 0
        let hasRunningState = false
        let retryNotBefore = 0
        let timer
        const schedule = delay => { timer = setTimeout(() => { void load() }, delay) }
        const readFailed = (retryable, minimumDelay = 0) => {
          failures += 1
          retryNotBefore = Date.now() + minimumDelay
          setLive(previous => ({ ...previous, readFailed: true, canRetry: retryable }))
          if (retryable && failures < 4) schedule(Math.max(3000 * 2 ** (failures - 1), minimumDelay))
        }
        const preserveActivityFocus = () => {
          const detail = activityRef.current
          const summary = detail?.querySelector('summary')
          if (summary && document.activeElement !== summary && detail.contains(document.activeElement)) summary.focus()
        }
        const settle = terminal => {
          done = true
          retryRef.current = null
          preserveActivityFocus()
          setState(terminal)
        }
        async function load() {
          if (pending || done || lifetime.signal.aborted) return
          pending = true
          try {
            const query = new URLSearchParams({ sessionId: props.sessionId, childId: id })
            const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(10_000)])
            const response = await fetch(`api/dsh-runtime.evidence?${query}`, { signal })
            if (lifetime.signal.aborted) return
            if (response.status === 404 && !hasRunningState && missing < 10) {
              missing += 1
              if (missing < 10) schedule(3000)
              else readFailed(false)
              return
            }
            if (!response.ok) {
              const header = response.headers.get('retry-after')
              const retryAt = header && /^\d+$/.test(header) ? Date.now() + Number(header) * 1000 : Date.parse(header ?? '')
              const delay = Number.isFinite(retryAt) ? Math.max(0, retryAt - Date.now()) : 0
              readFailed((response.status === 429 || response.status >= 500) && delay <= 60_000, delay)
              return
            }
            const value = await response.json()
            if (lifetime.signal.aborted) return
            signal.throwIfAborted()
            if (response.status === 200 && validEvidence(value)) {
              settle(value)
            } else if (response.status === 200 && value?.state?.phase === 'settled') {
              setLive(previous => ({ ...previous, manifestAvailable: value.state.manifestAvailable }))
              settle(value.state.stopReason === 'aborted' ? 'aborted'
                : value.state.stopReason === 'error' ? 'error' : 'ended')
            } else if (response.status === 202 && value?.state?.phase === 'running') {
              hasRunningState = true
              preserveActivityFocus()
              failures = 0
              const lastReadAt = Date.now()
              setLive({ progress: value.progress ?? {}, lastReadAt, readFailed: false })
              schedule(3000)
            } else {
              readFailed(true)
            }
          } catch {
            if (!lifetime.signal.aborted) readFailed(true)
          } finally {
            pending = false
          }
        }
        retryRef.current = () => {
          if (pending || done) return
          clearTimeout(timer)
          failures = 0
          const delay = retryNotBefore - Date.now()
          if (delay > 0) schedule(delay)
          else void load()
        }
        void load()
        return () => { lifetime.abort(); clearTimeout(timer); retryRef.current = null }
      }, [id, props.sessionId])

      React.useEffect(() => {
        if (!id || state !== 'waiting' || live?.readFailed) return
        setNow(Date.now())
        const timer = setInterval(() => setNow(Date.now()), 1000)
        return () => clearInterval(timer)
      }, [id, state, live?.readFailed])
      const ready = typeof state === 'object' ? state : null
      const showDrawer = open && !!ready
      React.useEffect(() => {
        if (!showDrawer) return
        const dialog = dialogRef.current
        dialog.showModal()
        return () => dialog.close()
      }, [showDrawer])

      const manifest = ready?.manifest
      const changes = manifest?.workspace_changes
      const count = changes ? changes.added_files.length + changes.modified_files.length + changes.deleted_files.length : 0
      const observed = changes?.source === 'workspace_pre_post_snapshot_delta'
        && changes?.baseline_compared === true
        && changes?.observation_boundary === 'window_observed_changes'
      const scope = manifest?.evidence_scope
      const attributionKnown = scope?.change_attribution === 'not_established_shared_workspace'
      const guidance = failureGuidance(state, manifest)
      const runningCard = state === 'waiting'
      const readingFailed = runningCard && live?.readFailed === true
      const lastReadAt = live?.lastReadAt
      const phase = live?.progress?.phase
      const observedPhase = phase && observedAt(phase.atMs) && Object.hasOwn(roleActivity, phase.role)
        && Object.hasOwn(progressAdapters, phase.adapter) ? phase : null
      const active = runningCard ? observedPhase : null
      const role = active && roleActivity[active.role]
      const latest = runningCard ? liveActivity(live?.progress, active) : null
      const status = ready ? labelFor(runStatuses, manifest.status)
        : runningCard ? readingFailed ? '读取状态失败' : lastReadAt ? '运行中'
          : id ? '等待运行状态' : props.phase === 'result' ? '启动状态未知' : '等待启动确认'
          : labelFor({ aborted: '已取消', error: '运行失败', ended: '已结束' }, state)
      const elapsedTo = readingFailed ? lastReadAt : now
      const duration = ready ? manifest.duration_ms : id && runningCard && Number.isFinite(start) && Number.isFinite(elapsedTo)
        ? Math.max(0, elapsedTo - start) : null
      const showActivity = !!id
      const reviewVerdict = manifest?.task_kind === 'repository_inspection' ? '不适用'
        : reviewExecutionStatus(manifest) === 'not_started' ? '未执行（无审查判决）'
        : labelFor({ PASS: 'PASS', FAIL: 'FAIL', UNAVAILABLE: '无法确认', NOT_APPLICABLE: '不适用' },
          manifest?.verification.verdict)
      const trajectoryStatus = labelFor(evidenceStatuses, manifest?.execution_trajectory.status)
      const auditStatus = labelFor(evidenceStatuses, manifest?.audit.status)
      const mayReview = manifest?.task_kind === 'repository_change' && manifest.status === 'completed'
      const extra = supplementalSummary(supplemental, mayReview)
      const gaps = manifest ? evidenceGaps(manifest, observed) : []
      let body = null
      if (showDrawer && tab === 'trajectory') {
        const trajectory = manifest.execution_trajectory
        body = [h('h3', null, '已记录的执行信息'),
          h('p', null, '以下为终态清单中的角色身份与有限统计，未记录完整阶段历史。'),
          line('调用用时', `${Math.round(manifest.duration_ms / 1000)} 秒`),
          line('执行轨迹状态', trajectoryStatus),
          line('轮次', trajectory.turns_used ?? '未记录'),
          ...modelLines(manifest),
          !Object.keys(trajectory.tool_operations_summary ?? {}).length && line('工具操作统计', '未记录操作项；不能据此还原执行过程'),
          h('ul', { key: 'tools' }, Object.entries(trajectory.tool_operations_summary ?? {})
            .map(([name, count]) => h('li', { key: name }, `${name}：${count}`)))]
      } else if (showDrawer && tab === 'changes') {
        body = [h('h3', null, observed ? `快照范围内观察到 ${count} 个文件变化` : '文件变化无法确认'),
          line('文件范围证据', observed ? '运行前后快照观察' : '不可用：未确认可比的前后快照'),
          line('快照覆盖', observed ? 'Git 已跟踪文件及非忽略的未跟踪文件；受排除策略约束，补丁另有大小上限' : '未知'),
          observed ? line('排除路径', Array.isArray(changes.scope_exclusions)
            ? changes.scope_exclusions.join('、') || '无' : '未记录') : null,
          line('变动归属', observed && attributionKnown ? '未证明；工作区未物理隔离，可能有并发编辑' : '未知'),
          observed ? line('观察到的变化', count === 0 ? '无' : `${count} 项`) : null,
          observed ? line('新增', changes.added_files.join('、') || '无') : null,
          observed ? line('修改', changes.modified_files.join('、') || '无') : null,
          observed ? line('删除', changes.deleted_files.join('、') || '无') : null,
          observed && count ? line('补丁', changes.patch_applicable ? '可应用' : '仅供查看') : null,
          observed ? line('补丁完整性', changes.patch_complete === true ? '完整' : changes.patch_complete === false ? '不完整' : '未记录') : null,
          observed && ready.diff ? disclosure('查看补丁',
            h('pre', null, ready.diff.slice(0, 200000)),
            ready.diff.length > 200000 && h('p', null, '补丁仅展示前 200000 个字符。')) : null]
      } else if (showDrawer) {
        const review = manifest.review_trajectory
        body = [h('h3', null, '原始审查'),
          line('原始判决', reviewVerdict),
          line('原始审查执行情况', reviewExecutionLabel(manifest)),
          line('任务约束', manifest.task_kind === 'repository_inspection' ? '只读检查；任务不要求修改后的独立复核'
            : manifest.task_kind === 'repository_change' ? '仓库修改须执行独立只读复核' : '任务类型未记录，无法确认'),
          line('审查调用绑定', reviewBindingLabel(manifest)),
          line('上下文独立性', manifest.task_kind === 'repository_inspection' ? '不适用' : '此清单未单独记录；调用绑定与上下文独立性分别判断'),
          line('原始材料访问', '此清单未单独记录访问范围；请核对审查原文与任务约束'),
          manifest.task_kind !== 'repository_inspection' && line('原始受审快照绑定', '此清单未记录；运行后工作树观察不构成原始审查的目标绑定'),
          ...modelLines(manifest).slice(manifest.task_kind === 'repository_inspection' ? 0 : 1),
          manifest.task_kind !== 'repository_inspection'
            ? line('判决范围', '模型报告；文件变化由独立快照观察，不能据此认定变动归属') : null,
          manifest.verification.evidence_text
            ? disclosure('模型审查原文', h('pre', null, manifest.verification.evidence_text)) : null,
          h('h3', null, '证据状态与限制'),
          line('轨迹状态', trajectoryStatus), line('审计状态', auditStatus),
          gaps.length ? h('ul', null, gaps.map(gap => h('li', { key: gap }, gap)))
            : h('p', null, '已读取终态清单；这不表示全部原始材料均已独立核验。'),
          disclosure('技术证据与坐标',
          line('运行 ID', RUN_ID.test(manifest.run_id ?? '') ? manifest.run_id : null),
          line('调用 ID', manifest.audit.call_id),
          line('输出摘要', manifest.audit.stdout_sha256),
          line('TaskState 引用', manifest.task_state?.filename ?? '未记录（旧清单可能缺少此字段）'),
          line('TaskState SHA-256', manifest.task_state?.sha256 ?? '未记录'),
          h('p', null, '这里只展示清单记录的引用和哈希，未读取 TaskState 原文。'),
          line('运行后工作树观察', manifest.target_observation?.source === 'post_run_worktree_observation' ? '已记录；不等同于实际受审快照绑定' : '未记录'),
          line('工作树内容摘要', manifest.target_observation?.content_sha256 ?? '未记录'),
          line('补丁 SHA-256', changes.diff_sha256 ?? '未记录')),
          review?.source === 'api_agent_safe_event_trace'
            ? line('API 审查轨迹', review.status) : null,
          review?.source === 'api_agent_safe_event_trace' && review.terminal_reason
            ? line('API 审查终态', review.terminal_reason) : null,
          review?.source === 'api_agent_safe_event_trace' && review.failure_code
            ? line('API 审查失败类别', review.failure_code) : null,
          review?.source === 'api_agent_safe_event_trace' && review.status === 'available'
            ? h('ul', { key: 'review-tools' }, Object.entries(review.tool_operations_summary ?? {})
              .map(([name, count]) => h('li', { key: name }, `${name}：${count}`))) : null]
      }
      const close = () => {
        dialogRef.current?.close()
        triggerRef.current?.focus({ preventScroll: true })
        setOpen(false)
      }
      const stats = [['任务状态', status], ['模型审查判决', reviewVerdict],
        ['轨迹状态', trajectoryStatus], ['审计状态', auditStatus]]
      const overview = [
        ['任务结果', status, observed ? `快照范围内观察到 ${count} 个文件变化；变动归属未建立。` : '文件变化无法确认；缺少可比较的快照。', 'trajectory'],
        ['原始审查', reviewVerdict, manifest?.task_kind === 'repository_inspection' ? '任务类型为只读检查，修改后的独立复核不适用。'
          : '本任务规定的独立复核；具体绑定与材料见详情。', 'audit'],
        ['追加复核', extra[0], extra[1], 'audit'],
        ['证据缺口', gaps.length ? `${gaps.length} 项限制或待核对` : '已读取终态清单', gaps.length ? gaps.slice(0, 2).join('；') : '清单可读不代表全部原始材料已独立核验。', 'audit'],
      ]
      return h('div', { 'data-tool': 'dsh_runtime', className: 'dsh-runtime-card' },
        h('style', null, activityCss),
        h(RuntimeStudio, { key: `${props.sessionId}:${id ?? 'pending'}`, status, active, latest, lastReadAt, readingFailed, running: runningCard, verdict: reviewVerdict, taskKind: manifest?.task_kind, recentRole: observedPhase?.role, terminalStatus: manifest?.status, reviewBinding: manifest?.verification.invocation_binding, duration }),
        h('div', { className: 'run-head' },
          h('strong', null, 'DSH Runtime'),
          h('div', { className: 'run-status' },
            runningCard && (readingFailed
              ? activityIcon('M3 9a8 8 0 0 1 12 0 M6 12a4 4 0 0 1 6 0 M3 3l12 12')
              : lastReadAt && activityIcon('M16 9a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M8 9h2')),
            h('span', { role: 'status' }, status),
            ready && h('span', null, ` · ${Math.round(duration / 1000)} 秒`),
            ready?.relocation && h('span', null, ' · 历史证据副本')),
          ready && h('button', { type: 'button', ref: triggerRef, style: runButton,
            onBlur: event => {
              if (!activityRef.current?.contains(event.relatedTarget)) setActivityFocused(false)
            },
            onClick: () => {
              setActivityFocused(false)
              setSupplemental(null)
              setTab(guidance || manifest.status !== 'completed' ? 'audit' : 'trajectory')
              setOpen(true)
            },
          }, '查看证据')),
        ready && h('p', { style: { fontSize: 12, margin: '4px 0' } }, `模型审查判决：${reviewVerdict}`),
        ready && (manifest.status === 'failed'
          ? h('details', { className: 'run-detail' }, h('summary', null, '查看失败详情'),
              h('p', null, '任务结果：', status), h('p', null, '原始审查：', reviewVerdict), guidance && h('p', null, guidance))
          : guidance && h('p', { style: { fontSize: 12, margin: '4px 0' } }, guidance)),
        showActivity && h('details', { className: 'run-detail', key: 'activity', ref: activityRef,
          onToggle: event => setHistoryExpanded(event.currentTarget.open),
          onFocus: () => setActivityFocused(true),
          onBlur: event => {
            // Keep the layout stable while pointer focus moves to the evidence button before click.
            if (triggerRef.current && event.relatedTarget === triggerRef.current) return
            if (!event.currentTarget.contains(event.relatedTarget)) setActivityFocused(false)
          },
        }, h('summary', null,
          h('span', { className: 'run-expand' }, '查看最近活动'),
          h('span', { className: 'run-collapse' }, '收起活动')),
        runningCard ? h(React.Fragment, null,
          latest && h('p', null, '活动观测时间 ', clockTime(latest.atMs)),
          lastReadAt && h('p', null, '状态最后成功读取时间 ', clockTime(lastReadAt)),
          readingFailed && h('p', null, '状态未更新。重连只能补回活动窗口内仍保留的记录。'),
          readingFailed && live.canRetry && h('button', { type: 'button', style: runButton, onClick: () => retryRef.current?.() }, '重新读取'),
          h('p', { className: 'run-meta' }, '运行中观察 · 正式结论以终态证据为准。'))
          : h('p', null, '活动观察已结束。历史仅在当前 Host 的有限窗口内保留。'),
        h(ActivityHistory, { key: id, sessionId: props.sessionId, childId: id, enabled: historyExpanded, ended: !runningCard })),
        id && h('details', { className: 'run-detail', key: `public-preview-${props.sessionId}-${id}`,
          onToggle: event => setPreviewExpanded(event.currentTarget.open ? `${props.sessionId}:${id}` : null),
        }, h('summary', null, '查看 Worker 公开消息预览'),
        h(PublicPreview, { key: `${props.sessionId}-${id}`, sessionId: props.sessionId, childId: id,
          enabled: previewExpanded === `${props.sessionId}:${id}`, ended: !runningCard })),
        !runningCard && !ready && h('div', null,
          h('div', { className: 'run-observation' }, activityIcon('M4 2h7l3 3v11H4z M11 2v4h3 M7 9h4 M7 12h4'),
            live?.manifestAvailable === false ? '终态清单缺失' : '终态清单不可用'),
          h('details', { className: 'run-detail', key: 'terminal-evidence' },
            h('summary', null, '查看证据状态'), h('p', null, guidance))),
        showDrawer && createPortal(h('dialog', {
          ref: dialogRef, className: 'dsh-runtime-evidence', 'aria-label': 'DSH Runtime 证据',
          onCancel: event => { event.preventDefault(); close() },
          onClick: event => {
            if (event.target !== event.currentTarget) return
            const rect = event.currentTarget.getBoundingClientRect()
            if (event.clientX < rect.left || event.clientX >= rect.right) close()
          },
        }, h('style', null, evidenceCss),
        h('header', { className: 'rt-evidence-head' },
          h('h2', null, 'DSH Runtime 证据'),
          h('button', { type: 'button', style: runButton, autoFocus: true, onClick: close }, '关闭')),
        h('div', { className: 'rt-evidence-body', tabIndex: 0, role: 'region', 'aria-label': '证据详情' },
          h('dl', { className: 'rt-evidence-summary', 'aria-label': '独立结果概览' }, overview.map(([label, value, detail, destination], index) =>
            h('div', { key: label, className: 'rt-result-row' },
              h('dt', null, activityIcon(['M4 2h7l3 3v11H4z M7 9h4 M7 12h4', reviewVerdict === 'PASS' ? 'M3 9l4 4 8-8' : 'M4 2h10v14H4z M7 6h4 M7 10h4', 'M9 2v14 M2 9h14', 'M9 2L1 16h16z M9 7v4 M9 13v1'][index]), label),
              h('dd', null, h('strong', null, value), h('p', null, detail),
                index > 0 && h('button', { type: 'button', style: runButton, onClick: () => {
                  setTab(destination)
                  contentRef.current?.focus({ preventScroll: true })
                  contentRef.current?.scrollIntoView({ block: 'start' })
                },
                  'aria-label': `查看${label}详情` }, '查看详情'))))),
          guidance && h('p', { className: 'rt-evidence-note' }, guidance),
          ready.relocation && h('p', { className: 'rt-evidence-note' },
            `历史证据副本：复制哈希已核对（${ready.relocation.createdAt}）。此校验只证明副本与迁移收据一致，不证明原始任务或审查正确。`),
          h('nav', { 'aria-label': '证据分类' },
            Object.entries(labels).map(([name, label]) => h('button', { key: name, type: 'button', style: runButton,
              'aria-current': tab === name ? 'page' : undefined, onClick: () => setTab(name) }, label))),
          h('div', { className: 'rt-evidence-content', ref: contentRef, tabIndex: -1, role: 'region', 'aria-label': '当前分类详情' },
            h('section', { hidden: tab === 'audit', 'aria-label': labels[tab] }, tab !== 'audit' && body),
            h('section', { hidden: tab !== 'audit', 'aria-label': '审查与证据详情' },
              tab === 'audit' && body,
              mayReview && h(ReviewMaterial, { key: id, sessionId: props.sessionId, childId: id, onObservation: setSupplemental }))),
          h('div', { className: 'rt-handoff' }, h(ReviewSummary, {
            summary: formatReviewSummary(manifest, `dsh-runtime-${id}`, stats, observed, ready.relocation),
          })))), document.body))
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('tool.call.toolview', () => ctx.slots.register(
          { name: 'tool.call.toolview', key: 'dsh_runtime', locale: 'conversation' }, EvidenceRow))
      },
    }
  },
})
