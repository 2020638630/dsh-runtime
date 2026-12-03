/** Browser half of the standalone Runtime plugin. Uses only the official module table. */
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
    const loginLabels = {
      signed_in: '已登录', signed_out: '未登录', unavailable: 'CLI 不可用',
      unknown: '无法确认登录状态', unsupported: '当前宿主不支持', running: '登录窗口已打开',
    }
    const apiProviders = {
      openrouter: { label: 'OpenRouter', url: 'https://openrouter.ai/api/v1' },
      siliconflow: { label: 'SiliconFlow', url: 'https://api.siliconflow.cn/v1' },
    }
    const apiMessages = {
      invalid: '连接信息无效，请检查引用、服务商和密钥格式。',
      conflict: '连接已在别处更新。请重新读取后再编辑。',
      unavailable: '连接配置不可用。请检查 Runtime 版本、连接文件和目录权限。',
      authenticated: 'OpenRouter 鉴权通过。未验证模型调用。',
      model_catalog_readable: 'SiliconFlow 聊天模型目录可读取。未验证模型调用。',
      auth_rejected: '服务商拒绝鉴权，请核对密钥或权限。',
      rate_limited: '服务商限制了请求频率。',
      redirect_rejected: '服务商返回了跳转，请核对地址。',
      http_error: '服务商返回错误，试连未通过。',
      invalid_response: '服务商返回的内容不符合试连接口预期。',
      timeout: '试连超时。',
      network_error: '试连未建立网络连接。',
      client_unavailable: 'Runtime 缺少 API 请求依赖。',
    }
    const modelMessages = {
      signed_out: '请先在插件页登录 Codex。',
      running: 'CLI 登录窗口仍在运行，请关闭后再刷新。',
      unsupported: '当前 CLI 版本未提供可读取的模型列表。',
      missing_connection: '请先保存此角色绑定的 API 连接。',
      conflict: '连接已更新，请先重新读取 API 连接。',
      busy: '正在读取其他模型列表，请稍后刷新。',
      auth_rejected: apiMessages.auth_rejected,
      rate_limited: apiMessages.rate_limited,
      timeout: '读取模型列表超时。',
      network_error: '未能连接服务商读取模型列表。',
    }
    const MODEL_CACHE_MS = 5 * 60 * 1000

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
    const settingsCss = `
      .dsh-runtime-settings {
        --rt-surface: var(--dsw-alias-bg-base, Canvas);
        --rt-subtle: var(--dsw-alias-bg-module-platform, color-mix(in srgb, CanvasText 5%, Canvas));
        --rt-line: var(--dsw-alias-border-l3, color-mix(in srgb, CanvasText 18%, transparent));
        --rt-control-line: color-mix(in srgb, var(--dsw-alias-label-primary, CanvasText) 46%, var(--rt-surface));
        --rt-muted: var(--dsw-alias-label-secondary, CanvasText);
        --rt-fill: var(--dsw-alias-button-primary-fill, CanvasText);
        --rt-on-fill: var(--dsw-alias-label-primary-foreground, Canvas);
        --rt-focus: var(--dsw-alias-link, Highlight);
        container: dsh-runtime-settings / inline-size;
        display: grid; gap: 16px; width: 100%; max-width: 760px; padding-block: 8px 16px;
        line-height: 1.45; overflow-wrap: anywhere;
      }
      .dsh-runtime-settings :where(p, h3, h4) { margin: 0; }
      .dsh-runtime-settings .rt-card {
        min-width: 0; padding: 18px 20px; border: 1px solid var(--rt-line);
        border-radius: 14px; background: var(--rt-surface); display: grid; gap: 14px;
      }
      .dsh-runtime-settings .rt-card h3 { font-size: 16px; font-weight: 650; }
      .dsh-runtime-settings .rt-card h4 { font-size: 14px; font-weight: 650; }
      .dsh-runtime-settings .rt-note { color: var(--rt-muted); font-size: 12px; }
      .dsh-runtime-settings .rt-head { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: 8px 16px; }
      .dsh-runtime-settings .rt-head p { margin-top: 4px; }
      .dsh-runtime-settings .rt-chip {
        display: inline-flex; align-items: center; gap: 6px; width: fit-content;
        max-width: 100%; padding: 3px 8px; border-radius: 7px; font-size: 12px; background: var(--rt-subtle);
      }
      .dsh-runtime-settings .rt-status-dot {
        width: 8px; height: 8px; box-sizing: border-box; border: 1.5px solid currentColor;
        border-radius: 50%; flex: none;
      }
      .dsh-runtime-settings .rt-chip[data-ready] .rt-status-dot {
        color: var(--dsw-alias-state-success-primary, currentColor); background: currentColor;
      }
      .dsh-runtime-settings .rt-role {
        display: grid; grid-template-columns: minmax(120px, .75fr) minmax(0, 1.65fr);
        align-items: start; gap: 12px 20px; padding-block: 13px; border-top: 1px solid var(--rt-line);
      }
      .dsh-runtime-settings .rt-stack { min-width: 0; display: grid; gap: 6px; }
      .dsh-runtime-settings .rt-field { min-width: 0; display: grid; gap: 5px; font-size: 12px; font-weight: 550; }
      .dsh-runtime-settings .rt-control {
        box-sizing: border-box; width: 100%; min-width: 0; min-height: 34px;
        padding: 6px 9px; border: 1px solid var(--rt-control-line); border-radius: 8px;
        background: var(--rt-surface); color: inherit; font: inherit; font-size: 13px; font-weight: 400;
      }
      .dsh-runtime-settings .rt-control[aria-invalid="true"] { border-color: var(--dsw-alias-state-error-primary, currentColor); }
      .dsh-runtime-settings :where(.rt-control, .rt-btn, summary):focus-visible {
        outline: 2px solid var(--rt-focus); outline-offset: 2px;
      }
      .dsh-runtime-settings .rt-control::placeholder { color: var(--rt-muted); opacity: 1; }
      .dsh-runtime-settings .rt-control:disabled {
        opacity: 1; color: var(--rt-muted); -webkit-text-fill-color: var(--rt-muted);
        background: var(--rt-subtle);
      }
      .dsh-runtime-settings .rt-btn {
        min-height: 32px; padding: 5px 11px; border: 1px solid var(--rt-control-line); border-radius: 8px;
        background: var(--rt-surface); color: inherit; font: inherit; font-size: 12px; font-weight: 550;
        cursor: pointer; text-align: center;
      }
      .dsh-runtime-settings .rt-btn-primary {
        border-color: transparent; background: var(--rt-fill); color: var(--rt-on-fill);
      }
      .dsh-runtime-settings .rt-btn-quiet { border-color: transparent; background: transparent; color: var(--rt-muted); }
      .dsh-runtime-settings .rt-btn:hover:not(:disabled) { filter: brightness(.93); }
      .dsh-runtime-settings .rt-btn:disabled { cursor: default; opacity: .55; }
      .dsh-runtime-settings .rt-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; }
      .dsh-runtime-settings .rt-actions-end { justify-content: flex-end; }
      .dsh-runtime-settings .rt-footer { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
      .dsh-runtime-settings .rt-login { padding-block: 10px; border-top: 1px solid var(--rt-line); }
      .dsh-runtime-settings .rt-login-name { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
      .dsh-runtime-settings .rt-grid {
        min-width: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 12px;
      }
      .dsh-runtime-settings .rt-span { grid-column: 1 / -1; }
      .dsh-runtime-settings .rt-directory {
        min-width: 0; border: 1px solid var(--rt-line); border-radius: 8px; background: var(--rt-subtle);
      }
      .dsh-runtime-settings .rt-directory summary { padding: 6px 9px; cursor: pointer; font-size: 12px; }
      .dsh-runtime-settings .rt-directory-body { padding: 3px 9px 9px; }
      .dsh-runtime-settings .rt-notice { padding: 7px 9px; border-radius: 8px; background: var(--rt-subtle); font-size: 12px; }
      .dsh-runtime-settings .rt-notice:empty { display: none; }
      @container dsh-runtime-settings (max-width: 500px) {
        .dsh-runtime-settings .rt-card { padding: 14px; }
        .dsh-runtime-settings .rt-role, .dsh-runtime-settings .rt-grid { grid-template-columns: minmax(0, 1fr); }
      }
    `
    const settingsHeader = (title, help, status) => h('header', { className: 'rt-head' },
      h('div', null, h('h3', null, title), h('p', { className: 'rt-note' }, help)), status)
    const field = (label, control, full = false) =>
      h('label', { className: full ? 'rt-field rt-span' : 'rt-field' }, label, control)

    function CliLogin({ cli, label, invalidateModels }) {
      const [status, setStatus] = React.useState(null)
      const [busy, setBusy] = React.useState(false)
      const [message, setMessage] = React.useState('')

      async function request(operation, signal) {
        try {
          const query = new URLSearchParams({ cli, operation })
          const response = await fetch('api/dsh-runtime.cli-login?' + query, {
            method: 'POST', headers: { 'x-dsh-runtime-cli': '1' }, signal,
          })
          if (response.status === 404) return 'unsupported'
          if (response.status === 409) return 'running'
          if (response.ok) {
            const { status } = await response.json()
            if (Object.hasOwn(loginLabels, status) || status === 'closed') return status
          }
        } catch {
          // A failed check is not proof that the CLI is signed out.
        }
        return 'unknown'
      }

      async function refresh(signal) {
        setStatus(null)
        const value = await request('status', signal)
        if (!signal?.aborted) setStatus(value === 'closed' ? 'unknown' : value)
      }

      React.useEffect(() => {
        const lifetime = new AbortController()
        void refresh(lifetime.signal)
        return () => lifetime.abort()
      }, [cli])

      async function login() {
        invalidateModels()
        setBusy(true)
        setMessage(cli === 'codex' ? '请在打开的窗口中完成 Codex 登录。'
          : '请在打开的 CodeBuddy 窗口中按提示登录，或输入 /login。完成后关闭窗口。')
        const result = await request('login')
        invalidateModels()
        setMessage(result === 'closed' ? '窗口已关闭，正在重新检查登录状态。'
          : result === 'running' ? '已有登录窗口，请在该窗口继续。' : '未能确认登录窗口正常结束，请检查状态后再试。')
        await refresh()
        setBusy(false)
        if (result === 'closed') setMessage('')
      }

      const canLogin = status && !['unavailable', 'unsupported', 'running'].includes(status)
      const loginLabel = status === 'signed_in' ? '管理 ' + label + ' 登录' : '打开 ' + label + ' 登录'
      return h('div', { className: 'rt-login rt-stack' },
        h('div', { className: 'rt-footer' },
          h('div', { className: 'rt-login-name' }, h('h4', null, label),
            h('span', { className: 'rt-chip', role: 'status', 'data-ready': status === 'signed_in' ? '' : undefined },
              h('span', { className: 'rt-status-dot', 'aria-hidden': 'true' }),
              status === null ? '正在检查…' : loginLabels[status])),
          h('div', { className: 'rt-actions' },
            h('button', { type: 'button', className: 'rt-btn', disabled: busy || !canLogin, onClick: login }, loginLabel),
            h('button', { type: 'button', className: 'rt-btn rt-btn-quiet', disabled: busy || status === null,
              'aria-label': '刷新 ' + label + ' 状态',
              onClick: () => { invalidateModels(); setMessage(''); void refresh() } }, '刷新状态'))),
        h('p', { className: 'rt-notice', role: 'status' }, message))
    }

    function ApiConnections({ roles, onRevision }) {
      const [catalog, setCatalog] = React.useState(null)
      const [selected, setSelected] = React.useState('')
      const [draftRef, setDraftRef] = React.useState('')
      const [draftProvider, setDraftProvider] = React.useState('openrouter')
      const [busy, setBusy] = React.useState(false)
      const [stale, setStale] = React.useState(false)
      const [notice, setNotice] = React.useState(null)
      const password = React.useRef(null)
      const existing = catalog?.connections.find(item => item.reference === selected)
      const reference = existing?.reference ?? draftRef
      const provider = existing?.provider ?? draftProvider

      async function send(body, signal) {
        try {
          const response = await fetch('api/dsh-runtime.api-connections', {
            method: 'POST', cache: 'no-store', signal,
            headers: { 'content-type': 'application/json', 'x-dsh-runtime-api': '1' },
            body: JSON.stringify(body),
          })
          return await response.json()
        } catch {
          return { status: 'unavailable' }
        }
      }

      async function refresh({ signal, announce = false } = {}) {
        onRevision(null)
        setBusy(true)
        setNotice(announce ? { section: 'catalog', text: '正在重新读取连接…' } : null)
        const result = await send({ action: 'list' }, signal)
        if (signal?.aborted) return
        setBusy(false)
        if (result?.status !== 'ok') {
          setStale(true)
          setNotice({ section: 'catalog', text: apiMessages.unavailable })
          return
        }
        if (password.current) password.current.value = ''
        setSelected('')
        setDraftRef('')
        setCatalog(result)
        onRevision(result.revision)
        setStale(false)
        setNotice(announce ? { section: 'catalog', text: `已读取 ${result.connections.length} 条连接。` } : null)
      }

      React.useEffect(() => {
        const lifetime = new AbortController()
        void refresh({ signal: lifetime.signal })
        return () => lifetime.abort()
      }, [])

      async function submit(action) {
        const key = password.current?.value || null
        if (!catalog || busy || stale) return
        const report = text => setNotice({ section: 'actions', text })
        if (!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/u.test(reference)
          || (key !== null && !/^[\x21-\x7e]{8,512}$/u.test(key))) {
          report(apiMessages.invalid)
          return
        }
        if (!existing && catalog.connections.some(item => item.reference === reference)) {
          report('该连接引用已存在，请从列表选择它再编辑。')
          return
        }
        if (!existing && key === null) {
          report('新连接需要填写 API Key。')
          return
        }
        setBusy(true)
        report(action === 'test' ? '正在试连…' : '正在保存…')
        const result = await send({ action, reference, provider, key, revision: catalog.revision })
        setBusy(false)
        if (action === 'save' && result?.status === 'ok') {
          if (password.current) password.current.value = ''
          setCatalog(result)
          onRevision(result.revision)
          setSelected(reference)
          setDraftRef('')
          report('连接已保存。新任务会读取更新后的凭据。')
          return
        }
        if (result?.status === 'conflict') {
          setStale(true)
          onRevision(null)
        }
        report(apiMessages[result?.status] ?? apiMessages.unavailable)
      }

      const disabled = !catalog || busy || stale
      const attached = Object.entries(roles)
        .filter(([, role]) => role.adapter === 'api_agent' && role.connection_ref === reference)
        .map(([role, value]) => cliRoles[role] + ' · ' + value.model)
      return h('section', { 'aria-label': 'API 连接', className: 'rt-card' },
        settingsHeader('API 连接', '管理连接与密钥。试连使用当前表单，不会保存或发起推理。',
          h('button', { type: 'button', className: 'rt-btn rt-btn-quiet', disabled: busy,
            onClick: () => void refresh({ announce: true }) }, '重新读取连接')),
        h('p', { className: 'rt-notice', role: 'status' }, notice?.section === 'catalog' ? notice.text
          : !catalog && busy ? '正在读取 API 连接…' : ''),
        h('div', { className: 'rt-grid' },
        field('已保存的 API 连接', h('select', { className: 'rt-control', value: selected,
          disabled, onChange: event => { setSelected(event.target.value); setDraftRef(''); setNotice(null) },
        }, h('option', { value: '' }, '新建 API 连接'),
        ...(catalog?.connections ?? []).map(item => h('option', { key: item.reference, value: item.reference },
          item.reference + ' · ' + apiProviders[item.provider].label))), true),
        field('连接引用', h('input', { className: 'rt-control', value: reference, maxLength: 64,
          disabled: disabled || Boolean(existing), spellCheck: false, autoComplete: 'off',
          onChange: event => setDraftRef(event.target.value) })),
        field('API 服务商', h('select', { className: 'rt-control', value: provider,
          disabled: disabled || Boolean(existing), onChange: event => { setDraftProvider(event.target.value); setNotice(null) },
        }, ...Object.entries(apiProviders).map(([id, item]) => h('option', { key: id, value: id }, item.label)))),
        h('p', { className: 'rt-note rt-span' }, apiProviders[provider].url),
        field(existing ? 'API Key（已设置）' : 'API Key', h('input', { key: selected + provider, ref: password, type: 'password',
          maxLength: 512, autoComplete: 'new-password', spellCheck: false, className: 'rt-control',
          'aria-describedby': existing ? 'dsh-rt-key-help' : undefined,
          placeholder: existing ? '输入新密钥' : '输入密钥', disabled }), true),
        existing && h('p', { className: 'rt-note rt-span', id: 'dsh-rt-key-help' }, '留空保留已保存的密钥。'),
        attached.length > 0 && h('p', { className: 'rt-note rt-span' }, '已绑定 ' + attached.join('，'))),
        h('p', { className: 'rt-notice', role: 'status' }, notice?.section === 'actions' ? notice.text : ''),
        h('div', { className: 'rt-actions rt-actions-end' },
          h('button', { type: 'button', className: 'rt-btn', disabled, onClick: () => void submit('test') }, '试连 API'),
          h('button', { type: 'button', className: 'rt-btn rt-btn-primary', disabled,
            onClick: () => void submit('save') }, '保存 API 连接')))
    }

    function ModelOptions({ selected, label, revision, disabled, onSelect }) {
      const [state, setState] = React.useState(null)
      const [search, setSearch] = React.useState('')
      const pending = React.useRef(null)
      React.useEffect(() => () => { pending.current?.abort(); pending.current = null }, [])
      const api = selected.adapter === 'api_agent'
      const canRead = selected.adapter === 'codex' || (api && typeof revision === 'string')
      const caption = api ? '浏览 ' + apiProviders[selected.provider].label + ' 候选' : '浏览 Codex 候选'

      async function load(force) {
        if (!canRead || pending.current || (state?.status === 'ok' && !force
          && Date.now() - state.at < MODEL_CACHE_MS)) return
        const controller = new AbortController()
        pending.current = controller
        setState({ status: 'loading' })
        let result
        try {
          const response = api
            ? await fetch('api/dsh-runtime.api-connections', { method: 'POST', cache: 'no-store',
              headers: { 'content-type': 'application/json', 'x-dsh-runtime-api': '1' }, signal: controller.signal,
              body: JSON.stringify({ action: 'models', revision, reference: selected.connection_ref,
                provider: selected.provider }) })
            : await fetch('api/dsh-runtime.cli-login?cli=codex&operation=models', { method: 'POST', cache: 'no-store',
              headers: { 'x-dsh-runtime-cli': '1' }, signal: controller.signal })
          result = await response.json()
        } catch { result = { status: 'unavailable' } }
        if (pending.current !== controller || controller.signal.aborted) return
        pending.current = null
        if (result?.status === 'ok' && Array.isArray(result.models) && result.models.length <= 512
          && result.models.every(model => typeof model === 'string' && MODEL_ID.test(model))) {
          setState({ status: 'ok', models: [...new Set(result.models)], at: Date.now(), truncated: result.truncated === true })
        } else {
          setState({ status: Object.hasOwn(modelMessages, result?.status) ? result.status : 'unavailable' })
        }
      }

      if (selected.adapter === 'codebuddy') {
        return h('p', { className: 'rt-note' }, '手填模型 ID，或留空使用 CLI 默认。')
      }
      const models = state?.status === 'ok' ? state.models : []
      const query = search.trim().toLowerCase()
      const matches = models.filter(id => id.toLowerCase().includes(query))
      const detail = !canRead ? '请先保存或重新读取此角色绑定的 API 连接。'
        : state?.status === 'loading' ? '正在读取模型列表…'
          : state?.status === 'ok' ? (models.length ? `已读取 ${models.length} 个候选 · ${new Date(state.at).toLocaleTimeString()}`
            + (state.truncated ? ' · 仅显示部分候选' : '') : '模型列表为空。')
            : state ? (modelMessages[state.status] ?? '暂时无法读取模型列表。') + ' 可继续手填。' : ''
      return h('details', { className: 'rt-directory', onToggle: event => {
        if (event.currentTarget.open) void load(false)
      } }, h('summary', null, caption),
      h('div', { className: 'rt-directory-body rt-stack' },
      h('div', { className: 'rt-footer' },
        h('p', { className: 'rt-note', role: 'status' }, detail),
        h('button', { type: 'button', className: 'rt-btn', disabled: !canRead || state?.status === 'loading',
          onClick: () => void load(true) }, '刷新模型列表')),
      api && h('p', { className: 'rt-note' }, '服务商目录仅供选型参考，调用权限以实际账户为准。'),
      state?.status === 'ok' && selected.model && !models.includes(selected.model)
        && h('p', { className: 'rt-note' }, '当前配置未在列表中找到，已保留。'),
      models.length > 0 && h('div', { className: 'rt-grid' },
        field('搜索' + label + '阶段模型', h('input', { type: 'search', className: 'rt-control',
          value: search, onChange: event => setSearch(event.target.value) })),
        field('选择' + label + '阶段模型', h('select', { className: 'rt-control', value: '',
          disabled: disabled || matches.length === 0,
          onChange: event => { if (matches.includes(event.target.value)) onSelect(event.target.value) } },
        h('option', { value: '' }, matches.length ? '请选择模型' : '没有匹配的候选'),
        ...matches.map(id => h('option', { key: id, value: id }, id)))))))
    }

    function RoleDefaults({ form, mirror }) {
      const snapshot = React.useSyncExternalStore(listener => mirror.subscribe(listener), () => mirror.getSnapshot())
      const entry = snapshot.view?.namespaces.find(item => item.ns === 'dsh-runtime-standalone')
      const [edit, setEdit] = React.useState(null)
      const [saving, setSaving] = React.useState(false)
      const [message, setMessage] = React.useState('')
      const [catalogRevision, setCatalogRevision] = React.useState(null)
      const [cliEpoch, setCliEpoch] = React.useState(0)
      const desktop = window.location?.protocol === 'dsh-app:'
      const configured = entry?.value?.roleConfig
      const current = configured === undefined ? { schema_version: 1, roles: {
        worker: { adapter: 'codebuddy', model: null },
        reviewer: { adapter: 'codex', model: null },
        inspector: { adapter: 'codex', model: null },
      } } : configured
      const roles = edit?.roles ?? current?.roles
      const stale = edit !== null && edit.revision !== entry?.revision

      if (!entry || !entry.value || typeof entry.revision !== 'number') {
        return h('p', null, snapshot.view ? '当前宿主未提供模型配置。' : '正在读取 Runtime 默认配置…')
      }
      if (!roles || !current || ![1, 2].includes(current.schema_version)) {
        return h('p', null, '当前角色配置无法在此处编辑。')
      }
      const validModel = selected => (selected.adapter !== 'api_agent' && selected.model === null)
        || (typeof selected.model === 'string' && MODEL_ID.test(selected.model))
      const valid = Object.keys(cliRoles).every(role => {
        const selected = roles[role]
        if (!selected || !validModel(selected)) return false
        if (selected.adapter === 'api_agent') return role !== 'worker' && current.schema_version === 2
        return (selected.adapter === 'codex' || (role === 'worker' && selected.adapter === 'codebuddy'))
      })
      const disabled = saving || !snapshot.view.writable || stale
      const change = (role, fields) => {
        setEdit(previous => {
          const base = previous ?? { revision: entry.revision, roles: current.roles }
          return { ...base, roles: { ...base.roles, [role]: { ...base.roles[role], ...fields } } }
        })
        setMessage('')
      }
      const operations = () => {
        if (configured === undefined) return [{ op: 'set', path: ['roleConfig'], value: { schema_version: 1, roles } }]
        return Object.keys(cliRoles).flatMap(role => {
          const fields = current.roles[role].adapter === 'api_agent' ? ['model'] : ['adapter', 'model']
          return fields.filter(field => roles[role][field] !== current.roles[role][field])
            .map(field => ({ op: 'set', path: ['roleConfig', 'roles', role, field], value: roles[role][field] }))
        })
      }

      async function save() {
        if (!edit || disabled || !valid) return
        const ops = operations()
        if (!ops.length) {
          setEdit(null)
          return
        }
        setSaving(true)
        setMessage('')
        try {
          const accepted = await form.mutate(ops, edit.revision)
          if (accepted) {
            setEdit(null)
            setMessage('已保存。新任务使用这套默认配置，已启动的任务继续使用原配置。')
          } else {
            setMessage('宿主拒绝保存。草稿已保留，请核对当前配置后再试。')
          }
        } catch {
          setMessage('保存结果未能确认。草稿已保留，请重新读取配置。')
        } finally {
          setSaving(false)
        }
      }

      return h('div', { className: 'dsh-runtime-settings' }, h('style', null, settingsCss),
        h('section', { 'aria-label': '角色与模型', className: 'rt-card' },
        settingsHeader('角色与模型', '审查和只读检查的执行器与连接绑定由 Profile 配置管理。',
          h('span', { className: 'rt-chip' }, stale ? '配置已在别处更新' : edit ? '有未保存的更改'
            : configured === undefined ? '使用内置默认' : '当前配置')),
        h('div', null,
        ...Object.entries(cliRoles).map(([role, label]) => {
          const selected = roles[role]
          if (!selected) return null
          const api = selected.adapter === 'api_agent'
          if (api && !desktop) {
            return h('p', { key: role, className: 'rt-role' }, `${label}阶段使用现有 API 角色，设置由 Profile 管理。`)
          }
          const inputLabel = `${label}阶段模型 ID`
          const invalidModel = !validModel(selected)
          return h('div', { key: role, className: 'rt-role' },
            h('div', { className: 'rt-stack' }, h('h4', null, label),
            role === 'worker' ? field('执行器', h('select', {
              value: selected.adapter, disabled, className: 'rt-control', 'aria-label': '执行阶段 CLI',
              onChange: event => change(role, { adapter: event.target.value, model: null }),
            }, h('option', { value: 'codebuddy' }, 'CodeBuddy'), h('option', { value: 'codex' }, 'Codex')))
              : h('span', { className: 'rt-chip' }, api ? apiProviders[selected.provider].label : 'Codex'),
            api && h('p', { className: 'rt-note' }, '绑定连接 · ' + selected.connection_ref)),
            h('div', { className: 'rt-stack' },
            field('模型 ID', h('input', {
              type: 'text', value: selected.model ?? '', maxLength: 128, className: 'rt-control',
              'aria-label': inputLabel, 'aria-invalid': invalidModel || undefined,
              'aria-describedby': invalidModel ? 'dsh-rt-model-error-' + role : undefined,
              placeholder: api ? '输入模型 ID' : '留空使用 CLI 默认', spellCheck: false, autoComplete: 'off', disabled,
              onChange: event => change(role, { model: api ? event.target.value : event.target.value || null }) })),
            invalidModel && h('p', { role: 'alert', className: 'rt-note', id: 'dsh-rt-model-error-' + role },
              '请输入有效模型 ID，最多 128 字符，可使用字母、数字和 . _ : / + -。'),
            desktop && h(ModelOptions, { key: api
              ? JSON.stringify([selected.provider, selected.connection_ref, catalogRevision])
              : selected.adapter + ':' + cliEpoch,
            selected, label, revision: catalogRevision, disabled,
            onSelect: model => change(role, { model }) })))
        })),
        stale && h('p', { role: 'alert', className: 'rt-notice' }, '配置已在别处更新。请先放弃草稿并读取当前值。'),
        h('p', { role: 'status', className: 'rt-notice' }, message),
        h('div', { className: 'rt-footer' },
          h('p', { className: 'rt-note' }, '保存后用于新启动的 Runtime 任务。'),
          h('div', { className: 'rt-actions' },
            h('button', { type: 'button', className: 'rt-btn rt-btn-primary', disabled: disabled || !edit || !valid,
              onClick: save }, saving ? '正在保存…' : '保存默认配置'),
            edit && h('button', { type: 'button', className: 'rt-btn rt-btn-quiet', disabled: saving, onClick: () => {
              setEdit(null)
              setMessage('')
            } }, '放弃草稿并读取当前值')))),
        desktop && h(React.Fragment, null,
          h('section', { 'aria-label': 'CLI 登录', className: 'rt-card' },
            settingsHeader('CLI 登录', '登录由各 CLI 完成。Codex 使用 Runtime 专用登录目录。'),
            ...Object.entries(cliNames).map(([cli, label]) => h(CliLogin, { key: cli, cli, label,
              invalidateModels: () => setCliEpoch(value => value + 1) }))),
          h(ApiConnections, { roles: current.roles, onRevision: setCatalogRevision })))
    }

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

    function reviewerAppServerSpawnFailed(manifest) {
      return reviewExecutionStatus(manifest) === 'invoked' && manifest.status === 'failed'
        && manifest.verification?.verdict === 'UNAVAILABLE'
        && manifest.verification.invocation_binding === 'invalid'
        && manifest.review_execution.detail === 'codex_app_server_spawn_failed'
    }

    function reviewExecutionLabel(manifest) {
      if (reviewerAppServerSpawnFailed(manifest)) return '审查未能完成：Codex 审查进程未能启动'
      return { not_applicable: '不适用', not_started: '未执行：Worker 阶段终止',
        invoked: '已发起审查调用；不代表 CLI 已成功启动或审查已完成',
        unknown: '执行情况未记录，无法仅据此判断是否发起审查' }[reviewExecutionStatus(manifest)]
    }

    function reviewBindingLabel(manifest) {
      const execution = reviewExecutionStatus(manifest)
      if (execution === 'not_applicable') return '不适用'
      if (execution === 'not_started') return '未建立（没有 Reviewer 调用）'
      if (reviewerAppServerSpawnFailed(manifest)) return '已记录审查调用；进程未启动，无输出可校验'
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
        return '未通过验收 · 查看审查详情。请在「审查与证据」中查看原文，并核对「文件变更」。'
      }
      if (verdict !== 'UNAVAILABLE') return null
      const execution = reviewExecutionStatus(manifest)
      if (execution === 'not_started') {
        return '原始审查未执行：Worker 阶段终止，没有形成审查判决。请先查看任务失败信息并核对「文件变更」。'
      }
      if (reviewerAppServerSpawnFailed(manifest)) {
        return '审查未能完成：Codex 审查进程未能启动。请查看「审查与证据」，并核对「文件变更」。'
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
        else if (reviewerAppServerSpawnFailed(manifest)) gaps.push('审查进程未启动，未产生可校验输出')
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

    const previewMessages = {
      unsupported_run: '此记录不符合追加复核材料的准备条件。',
      missing_binding: '此记录缺少工作树或补丁的内容绑定。',
      unsupported_patch: '当前仅支持 24 KiB 以内的完整文本补丁。',
      material_changed: '保存的补丁与记录的摘要不一致。',
      workspace_unavailable: '无法在当前范围和时间内核对工作树。',
      stale: '目标已变化，这份材料对当前工作区已过期。',
      busy: '正在核对另一条记录，请稍后重试。',
      parent_unavailable: '当前会话未启用，暂不能启动复核。',
      identity_unverified: '无法确认执行与复核使用不同模型家族。',
      unavailable: '追加复核暂不可用。',
      failed: '追加复核失败，此运行不会自动重试。',
      timed_out: '追加复核超时。',
      cancelled: '追加复核已取消。',
      unknown: '已有启动记录，结果未知。此运行不会再次启动。',
      denied: '此会话无权发起复核。',
    }

    function ReviewMaterial({ sessionId, childId, onObservation }) {
      const [result, setResult] = React.useState(null)
      const [review, setReview] = React.useState(null)
      const active = React.useRef(null)
      React.useEffect(() => () => active.current?.abort(), [])
      React.useEffect(() => {
        if (result) onObservation?.({ result: { status: result.status }, review: review && {
          status: review.status, verdict: review.verdict, freshness: review.freshness,
        } })
      }, [result, review, onObservation])

      const reviewUrl = 'api/dsh-runtime.snapshot-review'
      async function readReview(signal) {
        const query = new URLSearchParams({ sessionId, childId })
        const response = await fetch(`${reviewUrl}?${query}`, { signal })
        if (response.status === 404) return null
        return response.json()
      }

      React.useEffect(() => {
        if (review?.status !== 'running') return
        const controller = new AbortController()
        let pending = false
        const timer = setInterval(async () => {
          if (pending) return
          pending = true
          try {
            const value = await readReview(controller.signal)
            if (!controller.signal.aborted) setReview(value ?? { status: 'unknown' })
          } catch {
            if (!controller.signal.aborted) setReview({ status: 'unknown' })
          } finally { pending = false }
        }, 1800)
        return () => { clearInterval(timer); controller.abort() }
      }, [review?.status, sessionId, childId])

      async function check() {
        active.current?.abort()
        const controller = new AbortController()
        active.current = controller
        setResult({ status: 'loading' })
        setReview({ status: 'reading' })
        try {
          const query = new URLSearchParams({ sessionId, childId, view: 'review-preview' })
          const response = await fetch(`api/dsh-runtime.evidence?${query}`, { signal: controller.signal })
          if (!response.ok) throw new Error('material unavailable')
          const value = await response.json()
          if (!controller.signal.aborted) setResult(value)
          const supplemental = await readReview(controller.signal).catch(() => ({ status: 'read_failed' }))
          if (!controller.signal.aborted) setReview(supplemental)
        } catch {
          if (!controller.signal.aborted) {
            setResult({ status: 'workspace_unavailable' })
            setReview({ status: 'read_failed' })
          }
        }
      }
      const ready = result?.status === 'ready' && result.scope === 'saved_text_patch'
        && typeof result.patch === 'string' && result.patch.length <= 24576
      const maySend = ready && review?.status === 'ready' && UUID.test(review.approvalToken ?? '')
        && result.patchSha256 === review.patchSha256 && result.worktreeSha256 === review.worktreeSha256
        && Object.hasOwn(apiProviders, review.provider)
        && typeof review.requestedModel === 'string' && MODEL_ID.test(review.requestedModel)

      async function sendReview() {
        if (!maySend) return
        setReview({ status: 'sending' })
        try {
          const response = await fetch(reviewUrl, {
            method: 'POST', headers: { 'content-type': 'application/json', 'x-dsh-runtime-review': '1' },
            body: JSON.stringify({ sessionId, childId, patchSha256: result.patchSha256,
              worktreeSha256: result.worktreeSha256, approvalToken: review.approvalToken }),
          })
          setReview(await response.json())
        } catch { setReview({ status: 'unknown' }) }
      }

      const reviewStatus = review?.status
      const settled = reviewStatus === 'completed'
      return h('details', { className: 'rt-review-summary' },
        h('summary', null, '追加复核 · 核对与材料'),
        h('p', null, '先在本机核对当前工作树和已保存的补丁。只有点击确认，才会发送预览中的补丁。'),
        h('button', { type: 'button', style: runButton,
          disabled: result?.status === 'loading' || reviewStatus === 'sending',
          onClick: check }, '核对并预览材料'),
        result && h('p', { role: 'status' }, ready ? '本次核对一致。复核范围为下方保存的文本补丁。'
          : result.status === 'loading' ? '正在核对工作树…' : labelFor(previewMessages, result.status)),
        ready && h(React.Fragment, null,
          line('补丁 SHA-256', result.patchSha256),
          line('补丁大小', `${result.patchBytes} 字节`),
          h('pre', null, result.patch)),
        maySend && h(React.Fragment, null,
          h('p', null, `接收方：${apiProviders[review.provider].label} · ${review.requestedModel}。复核范围仅限预览补丁，请先确认其中没有不应外发的内容。`),
          h('button', { type: 'button', style: runButton, onClick: sendReview }, '确认发送补丁并复核')),
        (reviewStatus === 'sending' || reviewStatus === 'running') && h('p', { role: 'status' }, '追加复核正在进行…'),
        reviewStatus && !['ready', 'reading', 'running', 'sending', 'completed'].includes(reviewStatus)
          && h('p', { role: 'status' }, reviewStatus === 'read_failed' ? '追加复核记录读取失败，历史结果尚未确认。' : labelFor(previewMessages, reviewStatus)),
        settled && h(React.Fragment, null,
          h('p', { role: 'status' }, review.freshness === 'matched' ? '追加复核完成 · 按报告标识判定为不同模型家族'
            : review.freshness === 'stale' ? '追加复核已过期，以下为历史结果' : '追加复核已保存，当前目标未能核验'),
          line('服务商报告模型', review.reportedModel),
          line('追加材料范围', '仅审已保存的文本补丁，不包含原始仓库全文'),
          line('追加上下文', review.claim?.context === 'fresh_tool_free_request' ? '新建的无工具请求' : '未记录'),
          line('追加复核判决', review.verdict),
          review.verdict === 'FAIL' && h('p', null, '追加复核与原判决分歧，请核对证据后裁决。'),
          typeof review.patch === 'string' && disclosure('当时送审的补丁', h('pre', null, review.patch)),
          h('pre', null, review.report)))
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
      .dsh-runtime-card .run-observation { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 9px; }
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
      .dsh-runtime-card {
        --run-tone: var(--run-muted);
        --run-tone-bg: var(--run-tint);
        --run-tone-border: var(--run-line);
      }
      .dsh-runtime-card[data-status=running] {
        --run-tone: var(--run-accent);
        --run-tone-bg: color-mix(in srgb, var(--run-accent) 12%, var(--run-bg));
        --run-tone-border: color-mix(in srgb, var(--run-accent) 34%, var(--run-line));
      }
      .dsh-runtime-card[data-status=completed] {
        --run-tone: #15803d;
        --run-tone-bg: color-mix(in srgb, #16a34a 12%, var(--run-bg));
        --run-tone-border: color-mix(in srgb, #16a34a 36%, var(--run-line));
      }
      .dsh-runtime-card[data-status=failed] {
        --run-tone: #b91c1c;
        --run-tone-bg: color-mix(in srgb, #dc2626 12%, var(--run-bg));
        --run-tone-border: color-mix(in srgb, #dc2626 38%, var(--run-line));
      }
      :is(body[data-ds-dark-theme], :root[data-theme=dark]) .dsh-runtime-card[data-status=completed] { --run-tone: #4ade80; }
      :is(body[data-ds-dark-theme], :root[data-theme=dark]) .dsh-runtime-card[data-status=failed] { --run-tone: #f87171; }
      .dsh-runtime-card .run-studio { container-type: inline-size; margin-block: 10px; border: 1px solid var(--run-tone-border); border-radius: 14px; overflow: clip; background: var(--run-bg); }
      .dsh-runtime-card .run-studio > summary { position: sticky; top: 0; z-index: 2; background: var(--run-bg); cursor: pointer; padding: 12px 14px; display: flex; align-items: center; gap: 10px; list-style: none; }
      .dsh-runtime-card .run-studio > summary::-webkit-details-marker { display: none; }
      .dsh-runtime-card .run-studio > summary::after { content: '展开 ▾'; margin-left: auto; flex-shrink: 0; font-size: 12px; color: var(--run-muted); }
      .dsh-runtime-card .run-studio[open] > summary::after { content: '收起 ▴'; }
      .dsh-runtime-card .run-studio[open] .run-studio-folded { display: none; }
      .dsh-runtime-card .run-studio-head-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; }
      .dsh-runtime-card .run-studio-pill { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; color: var(--run-tone); background: var(--run-tone-bg); border: 1px solid var(--run-tone-border); }
      .dsh-runtime-card .run-studio-primary { padding: 12px 14px; border-top: 1px solid var(--run-line); background: color-mix(in srgb, var(--run-tone-bg) 35%, var(--run-bg)); }
      .dsh-runtime-card .run-studio-primary-head { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: 8px 12px; }
      .dsh-runtime-card .run-studio-primary p { margin: 5px 0 0; font-size: 13px; }
      .dsh-runtime-card .run-studio-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
      .dsh-runtime-card .run-studio button.run-studio-btn-primary { color: var(--run-tone); background: var(--run-tone-bg); border: 1px solid var(--run-tone-border); font-weight: 600; }
      .dsh-runtime-card .run-studio-failure { margin-top: 10px; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--run-tone-border); background: var(--run-bg); font-size: 13px; }
      .dsh-runtime-card .run-studio-failure summary { cursor: pointer; font-weight: 600; color: var(--run-tone); width: fit-content; max-width: 100%; }
      .dsh-runtime-card .run-studio-failure p { margin: 6px 0 0; }
      .dsh-runtime-card .run-collapsed-bar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin: 0 0 6px; }
      .dsh-runtime-card .run-collapsed-bar .run-studio-failure { margin-top: 0; flex: 1 1 200px; }
      .dsh-runtime-card .run-studio[open] + .run-collapsed-bar { display: none; }
      .dsh-runtime-card .run-studio-terminal { display: flex; align-items: center; gap: 14px; padding: 12px 14px; border-top: 1px solid var(--run-line); background: var(--run-surface); }
      .dsh-runtime-card .run-studio-terminal-art { flex: 0 0 84px; width: 84px; height: 84px; object-fit: contain; border-radius: 10px; background: var(--run-bg); border: 1px solid var(--run-line); padding: 4px; }
      .dsh-runtime-card .run-studio-terminal-body { min-width: 0; flex: 1 1 180px; }
      .dsh-runtime-card .run-studio-terminal-body strong { display: block; font-size: 14px; }
      .dsh-runtime-card .run-studio-terminal-meta { margin: 6px 0 0; font-size: 12px; color: var(--run-muted); display: flex; flex-wrap: wrap; gap: 4px 12px; }
      @container (max-width: 440px) {
        .dsh-runtime-card .run-studio > summary { padding: 11px 10px; gap: 8px; }
        .dsh-runtime-card .run-studio-primary { padding: 10px 12px; }
        .dsh-runtime-card .run-studio .run-studio-station { flex-basis: 120px; padding: 10px 8px; }
        .dsh-runtime-card .run-studio-stage { height: 104px; }
        .dsh-runtime-card .run-studio-room img { height: 96px; width: 96px; }
        .dsh-runtime-card .run-studio-terminal { align-items: flex-start; gap: 10px; padding: 10px 12px; }
        .dsh-runtime-card .run-studio-terminal-art { flex-basis: 68px; width: 68px; height: 68px; }
      }
      .dsh-runtime-card .run-studio-summary { min-width: 0; overflow-wrap: anywhere; }
      .dsh-runtime-card .run-studio-summary small { display: block; margin-top: 4px; font-size: 12px; color: var(--run-muted); }
      .dsh-runtime-card .run-studio-summary .run-studio-current { color: var(--run-text); }
      .dsh-runtime-card .run-studio-summary .run-studio-next[data-next=check] { color: var(--run-text); font-weight: 600; }
      .dsh-runtime-card .run-studio-mini { flex: 0 0 30px; height: 30px; display: grid; place-items: center; border-radius: 10px; background: var(--run-tone-bg); color: var(--run-tone); border: 1px solid var(--run-tone-border); }
      .dsh-runtime-card .run-studio[data-active=true] > summary .run-studio-mini { animation: rt-studio-breathe 2s ease-in-out infinite; }
      @keyframes rt-studio-breathe { 50% { transform: translateY(-3px); } }
      @media (prefers-reduced-motion: reduce) { .dsh-runtime-card .run-studio-mini { animation: none !important; } }
      .dsh-runtime-card .run-studio-room { background: var(--run-surface); color: var(--run-text); text-align: center; padding: 14px 12px 10px; border-top: 1px solid var(--run-line); position: relative; }
      .dsh-runtime-card .run-studio-room img { display: block; margin: 0; width: 124px; max-width: 100%; height: 124px; object-fit: contain; }
      .dsh-runtime-card .run-studio nav { display: flex; justify-content: center; flex-wrap: wrap; gap: 10px; }
      .dsh-runtime-card .run-studio button { cursor: pointer; margin: 0; font: inherit; font-size: 13px; color: var(--run-text); background: var(--run-surface); border: 1px solid var(--run-line); border-radius: 7px; padding: 5px 10px; }
      .dsh-runtime-card .run-studio .run-studio-station { flex: 1 1 140px; min-width: 0; max-width: 260px; margin: 0; padding: 12px 8px 10px; border-radius: 12px; border: 1px solid var(--run-line); background: var(--run-bg); color: var(--run-text); position: relative; }
      .dsh-runtime-card .run-studio .run-studio-station small { display: block; font-size: 11px; margin-top: 5px; }
      .dsh-runtime-card .run-studio .run-studio-station[data-current=true] { border: 2px solid var(--run-accent); box-shadow: inset 0 3px 0 var(--run-accent); }
      .dsh-runtime-card .run-studio .run-studio-station[data-current=false][aria-pressed=true] { border: 1.5px dashed var(--run-muted); background: var(--run-tint); }
      .dsh-runtime-card .run-studio .run-studio-station[data-current=true][aria-pressed=true] { background: color-mix(in srgb, var(--run-accent) 7%, var(--run-bg)); }
      .dsh-runtime-card .run-studio-desk { display: block; margin: 0 auto 12px; width: 56px; height: 38px; border: 3.5px solid var(--run-muted); border-bottom-width: 7px; border-radius: 7px; background: var(--run-tint); position: relative; }
      .dsh-runtime-card .run-studio-desk::after { content: ''; position: absolute; width: 70px; height: 5px; background: var(--run-muted); left: -10.5px; bottom: -15px; border-radius: 3px; }
      .dsh-runtime-card .run-studio-station[data-current=true] .run-studio-desk { border-color: var(--run-accent); background: color-mix(in srgb, var(--run-accent) 18%, var(--run-bg)); }
      .dsh-runtime-card .run-studio-station[data-current=true] .run-studio-desk::after { background: var(--run-accent); }
      .dsh-runtime-card .run-studio-info { padding: 10px 14px; font-size: 13px; border-top: 1px solid var(--run-line); }
      .dsh-runtime-card .run-studio-info p { margin: 5px 0; overflow-wrap: anywhere; }
      .dsh-runtime-card .run-studio-options { padding: 0 14px 10px; font-size: 12px; }
      .dsh-runtime-card .run-studio-options summary { cursor: pointer; padding-block: 4px; color: var(--run-muted); }
      .dsh-runtime-card .run-studio-stage { display: flex; align-items: center; justify-content: center; height: 132px; width: 100%; margin-bottom: 6px; }
      .dsh-runtime-card .run-studio-role-badge { display: inline-flex; align-items: center; justify-content: center; gap: 4px; padding: 2px 8px; border-radius: 999px; color: var(--run-muted); background: var(--run-tint); }
      .dsh-runtime-card .run-studio-station[data-current=true] .run-studio-role-badge { color: var(--run-accent); background: color-mix(in srgb, var(--run-accent) 12%, var(--run-bg)); font-weight: 600; }
      .dsh-runtime-card .run-studio-selection { color: var(--run-muted); }
      .dsh-runtime-card .run-studio-station[aria-pressed=true] .run-studio-selection { color: var(--run-text); font-weight: 600; }
      .dsh-runtime-card .run-studio-room-note { display: block; margin-top: 8px; font-size: 11px; color: var(--run-muted); }
      .dsh-runtime-card .run-studio-controls { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 0 14px 10px; }
      .dsh-runtime-card .run-studio-controls small { color: var(--run-muted); font-size: 12px; }
      .dsh-runtime-card :is(.run-studio, .run-collapsed-bar) :is(button, summary):focus-visible {
        outline: 3px solid var(--run-accent); outline-offset: 2px;
      }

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

    // Private cosmetics use the client origin's local storage, not the Host's
    // execution Profile, evidence routes, or model configuration.
    const studioSlots = Object.freeze({
      'worker:work': '执行角色动图／工作图', 'worker:still': '执行角色静图',
      'reviewer:work': '审查角色动图／工作图', 'reviewer:still': '审查角色静图',
      'inspector:work': '只读检查角色动图／工作图', 'inspector:still': '只读检查角色静图',
      success: '完成且审查通过静图', failure: '任务失败静图',
    })
    const studioTypes = ['image/png', 'image/webp', 'image/gif']
    const studioArtLimit = 12 * 1024 * 1024
    const studioListeners = new Set()
    const initialStudioAppearance = { status: 'loading', files: {} }
    let studioAppearance = initialStudioAppearance
    let studioDb
    let studioRead
    function publishStudioAppearance(status, files) {
      studioAppearance = { status, files }
      for (const listener of studioListeners) listener()
    }
    function studioDatabase() {
      if (!studioDb) studioDb = new Promise((resolve, reject) => {
        const request = window.indexedDB.open('@dsh-runtime/studio-appearance', 1)
        request.onupgradeneeded = () => request.result.createObjectStore('art', { keyPath: 'slot' })
        request.onerror = () => reject(request.error)
        request.onblocked = () => reject(new Error('local appearance storage is blocked'))
        request.onsuccess = () => {
          const db = request.result
          db.onversionchange = () => { db.close(); studioDb = undefined }
          resolve(db)
        }
      }).catch(error => { studioDb = undefined; throw error })
      return studioDb
    }
    async function studioTransaction(mode, operation) {
      const db = await studioDatabase()
      return new Promise((resolve, reject) => {
        const tx = db.transaction('art', mode)
        const request = operation(tx.objectStore('art'))
        tx.oncomplete = () => resolve(request.result)
        tx.onabort = () => reject(tx.error)
      })
    }
    function readStudioAppearance() {
      if (!studioRead) studioRead = studioTransaction('readonly', store => store.getAll()).then(rows => {
        const files = {}
        for (const row of rows) {
          if (row && Object.hasOwn(studioSlots, row.slot) && row.file instanceof Blob
              && studioTypes.includes(row.file.type) && row.file.size > 0 && row.file.size <= studioArtLimit
              && (row.slot.endsWith(':work') || row.file.type === 'image/png')) files[row.slot] = row.file
        }
        publishStudioAppearance('ready', files)
      }).catch(() => { studioRead = undefined; publishStudioAppearance('unavailable', {}) })
      return studioRead
    }
    function subscribeStudioAppearance(listener) {
      studioListeners.add(listener)
      if (!studioRead) void readStudioAppearance()
      return () => studioListeners.delete(listener)
    }
    const getStudioAppearance = () => studioAppearance
    const useStudioAppearance = () => React.useSyncExternalStore(subscribeStudioAppearance, getStudioAppearance, () => initialStudioAppearance)
    async function writeStudioAppearance(slot, file) {
      await studioTransaction('readwrite', store => slot === null ? store.clear()
        : file ? store.put({ slot, file }) : store.delete(slot))
      const files = slot === null ? {} : { ...studioAppearance.files }
      if (slot !== null) {
        if (file) files[slot] = file
        else delete files[slot]
      }
      publishStudioAppearance('ready', files)
    }
    async function validateStudioArt(file, still) {
      if (!file || file.size <= 0 || file.size > studioArtLimit
          || !studioTypes.includes(file.type) || (still && file.type !== 'image/png')) throw new Error('invalid image size or format')
      const bytes = new Uint8Array(await (file.type === 'image/png' ? file : file.slice(0, 12)).arrayBuffer())
      if (file.type === 'image/png') {
        if (![137,80,78,71,13,10,26,10].every((byte, index) => bytes[index] === byte)) throw new Error('invalid PNG')
        const view = new DataView(bytes.buffer)
        let offset = 8, header = false, data = false, ended = false
        while (offset + 12 <= bytes.length) {
          const size = view.getUint32(offset)
          if (size > bytes.length - offset - 12) throw new Error('invalid PNG chunk')
          const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8))
          if (!header && (type !== 'IHDR' || size !== 13)) throw new Error('invalid PNG header')
          if (type === 'IHDR') header = true
          if (still && ['acTL', 'fcTL', 'fdAT'].includes(type)) throw new Error('animated PNG rejected for still slot')
          if (type === 'IDAT') data = true
          offset += 12 + size
          if (type === 'IEND') { ended = size === 0 && offset === bytes.length; break }
        }
        if (!ended || !data) throw new Error('incomplete PNG')
      } else {
        const magic = String.fromCharCode(...bytes)
        if (file.type === 'image/gif' ? !/^GIF8[79]a/.test(magic)
          : magic.slice(0, 4) !== 'RIFF' || magic.slice(8, 12) !== 'WEBP') throw new Error('invalid image signature')
      }
      const url = URL.createObjectURL(file)
      try {
        const image = new Image()
        image.src = url
        await image.decode()
        const { naturalWidth: width, naturalHeight: height } = image
        if (!width || !height || width > 4096 || height > 4096 || width * height > 8 * 1024 * 1024) throw new Error('invalid image dimensions')
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    function StudioAppearanceSettings() {
      const { status, files } = useStudioAppearance()
      const [busy, setBusy] = React.useState(false)
      const [message, setMessage] = React.useState('')
      const [error, setError] = React.useState(false)
      const pending = React.useRef(false)
      async function save(slot, file) {
        if (pending.current || status !== 'ready') return
        pending.current = true
        setBusy(true); setError(false); setMessage('')
        try {
          if (file) {
            try { await validateStudioArt(file, !slot.endsWith(':work')) } catch {
              setError(true)
              setMessage(slot.endsWith(':work')
                ? '请选择可读取且不超过 12 MiB 的 PNG、GIF 或 WebP（最长边 4096 像素，总像素不超过 8388608）。'
                : '请选择可读取且不超过 12 MiB 的静态 PNG（最长边 4096 像素，总像素不超过 8388608）。')
              return
            }
          }
          await writeStudioAppearance(slot, file)
          setMessage(file ? '素材已保存在本机。' : slot === null ? '已恢复默认外观。' : '已移除素材，将使用默认外观。')
        } catch {
          setError(true); setMessage('无法保存到本机。原设置未更改。')
        } finally {
          pending.current = false
          setBusy(false)
        }
      }
      return h('div', { className: 'dsh-runtime-settings' }, h('style', null, settingsCss),
        h('style', null, '.dsh-runtime-settings [type=file] { max-width: 100%; min-width: 0; }'),
        h('section', { className: 'rt-card', 'aria-label': 'AI 工作室角色外观' },
          settingsHeader('AI 工作室 · 角色外观', '只改变工作室的显示，不改变执行器或模型。素材保存在当前浏览器或桌面宿主的本地存储，不上传。'),
          h('p', { className: 'rt-note' }, '设置一次，后续任务共用。暂停动效或系统开启「减少动态效果」时使用角色静图；未配置素材时显示默认工位。'),
          status === 'unavailable' && h('p', { role: 'alert' }, '当前窗口无法读取本机外观设置，工作室会使用默认外观。'),
          status === 'unavailable' && h('button', { type: 'button', style: runButton, onClick: readStudioAppearance }, '重试读取外观设置'),
          status === 'loading' && h('p', { role: 'status' }, '正在读取本机外观设置…'),
          status === 'ready' && Object.entries(studioSlots).map(([slot, label]) => h('div', { key: slot, className: 'rt-role' },
            h('label', { className: 'rt-stack' }, h('strong', null, label),
              h('input', { type: 'file', disabled: busy, accept: slot.endsWith(':work') ? studioTypes.join(',') : 'image/png',
                'aria-label': '选择' + label, onChange: event => {
                  const input = event.currentTarget
                  const file = input.files?.[0]
                  input.value = ''
                  if (file) void save(slot, file)
                } })),
            h('span', { className: 'rt-note' }, files[slot]?.name || (files[slot] ? '本机图片' : '默认')),
            h('button', { type: 'button', style: runButton, disabled: busy || !files[slot], onClick: () => save(slot, null),
              'aria-label': '清除' + label }, '清除'))),
          status === 'ready' && h('button', { type: 'button', style: runButton, disabled: busy || !Object.keys(files).length, onClick: () => save(null, null) }, '恢复默认外观'),
          message && h('p', { role: error ? 'alert' : 'status' }, message)))
    }
    function useStudioImage(file) {
      const [art, setArt] = React.useState(null)
      React.useEffect(() => {
        if (!file) { setArt(null); return }
        const url = URL.createObjectURL(file)
        setArt({ file, url })
        return () => URL.revokeObjectURL(url)
      }, [file])
      return art && art.file === file ? art : null
    }

    function RuntimeStudio({ status, active, latest, lastReadAt, readingFailed, hostUnconfirmed, canRetry, running, verdict, taskKind, recentRole, terminalStatus, reviewBinding, reviewerStartupFailed, duration, ready, guidance, onOpenEvidence, onEvidenceBlur, evidenceTriggerRef }) {
      const [paused, setPaused] = React.useState(false)
      const [selected, setSelected] = React.useState(null)
      const [failedUrl, setFailedUrl] = React.useState(null)
      const { files } = useStudioAppearance()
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
      // Only evidence-confirmed failure or completed + bound PASS can select terminal art.
      const terminalKind = !running && terminalStatus === 'failed' ? 'failure'
        : !running && terminalStatus === 'completed' && verdict === 'PASS' && reviewBinding === 'matched' ? 'success' : null
      const readAge = Date.now() - lastReadAt
      const stateReadFresh = running && !hostUnconfirmed && !readingFailed && observedAt(lastReadAt) && readAge >= 0 && readAge < 15000
      // The parent supplies a validated phase. A retained phase after a failed/stale read is historical only.
      const recordedRole = Object.hasOwn(roleActivity, active?.role) ? active.role
        : Object.hasOwn(roleActivity, recentRole) ? recentRole : null
      const current = stateReadFresh && recordedRole === active?.role && Object.hasOwn(progressAdapters, active?.adapter) ? active : null
      const animated = !!current && !paused && !reducedMotion
      const stageNames = { worker: '执行阶段', reviewer: '原始审查阶段', inspector: '只读检查阶段' }
      const currentLabel = current ? `${stageNames[current.role]} · 已派发 ${roleActivity[current.role].name} · ${progressAdapters[current.adapter]}` : null
      const activityLabel = current && latest ? '已观测到本阶段活动 · 不代表命令仍在执行' : '仅确认派发 · 暂无可显示的新活动；不据此判断卡死'
      const observationLabel = !running ? '已结束 · 无当前执行角色' : readingFailed ? '状态读取失败 · 当前阶段暂未获取'
        : hostUnconfirmed ? '只读到历史记录 · 当前状态暂未确认'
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
      const still = !!current && (paused || reducedMotion)
      const artSlot = terminalKind ?? (current ? current.role + (still ? ':still' : ':work') : null)
      const art = useStudioImage(artSlot ? files[artSlot] : null)
      const artwork = art?.url && art.url !== failedUrl ? art : null
      const terminalArt = terminalKind ? artwork : null
      const statusTone = running && !hostUnconfirmed ? 'running'
        : terminalStatus === 'failed' ? 'failed'
        : terminalStatus === 'completed' ? 'completed' : 'neutral'
      const statusIconPath = statusTone === 'completed' ? 'M3.5 9.5l3.5 3.5 7.5-8'
        : statusTone === 'failed' ? 'M9 2.5L16 15H2z M9 7v3.5 M9 13h.01'
        : statusTone === 'running' ? 'M16 9a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M9 5.5v3.5l2.5 1.5'
        : 'M9 3l6 6-6 6-6-6z'
      const durationText = Number.isFinite(duration) ? `${Math.round(duration / 1000)} 秒` : null
      const terminalHeadline = terminalKind === 'success' ? '任务完成 · 原始审查 PASS（绑定已确认）'
        : terminalKind === 'failure' ? '任务失败 · 不代表模型审查 FAIL'
        : `任务结果：${resultLabel}`
      // Suggestions only: polling and role observation do not tell us whether a tool is still active.
      const next = running ? hostUnconfirmed
        ? { kind: 'check', text: '当前状态暂未确认 · 可查看最近活动' }
        : readingFailed
        ? { kind: 'check', text: canRetry ? '打开「查看最近活动」重新读取' : '暂时读不到状态，请查看最近活动' }
        : { kind: 'wait', text: '可等待下一次状态更新' }
        : !ready ? { kind: 'check', text: '结果暂未确认 · 查看证据状态' }
        : reviewerStartupFailed ? { kind: 'check', text: '审查进程未能启动 · 查看失败详情' }
        : terminalStatus === 'failed' ? { kind: 'check', text: '未通过验收 · 查看失败详情' }
        : terminalStatus === 'completed' && (taskKind === 'repository_inspection' || terminalKind === 'success')
          ? { kind: 'done', text: '无需操作' }
          : { kind: 'check', text: '查看证据，确认验收结果' }
      const failureDetailsBlock = ready && terminalStatus === 'failed' && h('details', { className: 'run-studio-failure' },
        h('summary', null, '查看失败详情'),
        h('p', null, '任务结果：', resultLabel),
        h('p', null, '原始审查：', verdict || '暂未获取'),
        guidance && h('p', null, guidance))
      return h('details', { className: 'run-studio', 'data-active': animated ? 'true' : 'false', 'data-status': statusTone },
        h('summary', null,
          h('span', { className: 'run-studio-mini', 'aria-hidden': true }, activityIcon(statusIconPath)),
          h('span', { className: 'run-studio-summary' },
            h('span', { className: 'run-studio-head-row' },
              h('strong', null, 'AI 工作室'),
              h('span', { className: 'run-studio-pill', role: 'status' },
                status, !running && durationText ? ` · ${durationText}` : '')),
            running && h('small', { className: 'run-studio-current run-studio-folded' }, currentLabel || observationLabel),
            h('small', { className: 'run-studio-next run-studio-folded', 'data-next': next.kind }, next.text),
            running && current && latest && h('small', { className: 'run-studio-folded' },
              `最近活动 · ${roleActivity[current.role].name}：${latest.message}`))),
        running ? h(React.Fragment, null,
          h('div', { className: 'run-studio-primary', 'aria-live': 'polite' },
            h('div', { className: 'run-studio-primary-head' },
              h('strong', null, currentLabel || observationLabel),
              durationText && h('span', { className: 'run-meta' }, `调用用时：${durationText}`)),
            current && h('p', null, activityLabel)),
          h('div', { className: 'run-studio-room' },
            !roles.length && h('p', { role: 'status' }, '执行角色未知 · 暂无可靠角色记录'),
            h('nav', { 'aria-label': '工作室阶段' }, ...roles.map(name => {
              const isCurrentRole = current?.role === name
              const roleImage = isCurrentRole ? artwork : null
              const badgeText = isCurrentRole
                ? `● 当前观测阶段${paused ? '（静图）' : ''}`
                : knownRole === name ? '最近记录角色 · 非当前执行状态' : '未在此视图确认'
              const selectionText = picked === name
                ? (isCurrentRole ? '正在查看' : '正在查看（非当前阶段）')
                : '点击查看'
              return h('button', {
                type: 'button', key: name, className: 'run-studio-station', 'aria-pressed': picked === name,
                'data-current': isCurrentRole ? 'true' : 'false',
                onClick: () => setSelected(name),
              }, h('span', { className: 'run-studio-stage', 'aria-hidden': true }, roleImage
                ? h('img', { key: roleImage.url, src: roleImage.url, alt: '',
                    onError: () => setFailedUrl(roleImage.url) })
                : h('span', { className: 'run-studio-desk', 'aria-hidden': true })),
                h('strong', null, roleActivity[name].name),
                h('small', { className: 'run-studio-role-badge' }, badgeText),
                h('small', { className: 'run-studio-selection' }, selectionText))
            })),
            h('small', { className: 'run-studio-room-note' }, '蓝边为当前观测阶段；虚线框仅切换查看对象，不会派发任务')),
          h('div', { className: 'run-studio-info', 'aria-live': 'polite' },
            !isCurrent && h('p', null, '此工位没有当前可展示的观测；不据此推断未执行或已通过。'),
            recordedRole && latest && h('p', null, current ? `${roleActivity[recordedRole].name} 最近活动：` : `上次活动 · ${roleActivity[recordedRole].name}：`, latest.message, ' · ', clockTime(latest.atMs)),
            observedAt(lastReadAt) ? h('p', null, readingFailed ? '状态最后成功读取（上次记录）：' : '状态最后成功读取：', clockTime(lastReadAt))
              : h('p', null, '未记录状态最后成功读取时间；无法计算多久未收到状态。')),
          current && h('div', { className: 'run-studio-controls' },
            h('button', { type: 'button', onClick: () => setPaused(value => !value), 'aria-pressed': paused }, paused ? '恢复动效' : '暂停动效'),
            h('small', null, paused && artwork ? '已切至工作静图 · 仅控制外观，不暂停任务' : '仅控制外观，不暂停任务')))
        : h('div', { className: 'run-studio-terminal', 'aria-live': 'polite' },
            terminalArt && h('img', { className: 'run-studio-terminal-art', src: terminalArt.url,
              alt: terminalKind === 'success' ? '任务完成且审查 PASS 的私人静态外观' : '任务失败的私人静态外观',
              onError: () => setFailedUrl(terminalArt.url) }),
            h('div', { className: 'run-studio-terminal-body' },
              h('strong', null, terminalHeadline),
              h('div', { className: 'run-studio-terminal-meta' },
                h('span', null, '原始审查：', verdict || '暂未获取'),
                durationText && h('span', null, '调用用时：', durationText),
                knownRole && h('span', null, `最近记录角色：${roleActivity[knownRole].name}（历史记录）`),
                observedAt(lastReadAt) && h('span', null, '最后读取：', clockTime(lastReadAt))),
              ready && h('div', { className: 'run-studio-actions' },
                h('button', { type: 'button', ref: evidenceTriggerRef, className: terminalStatus === 'failed' ? 'run-studio-btn-primary' : undefined, onBlur: onEvidenceBlur, onClick: onOpenEvidence }, '查看证据'),
                ready.relocation && h('span', { className: 'run-meta' }, '历史证据副本')),
              failureDetailsBlock,
              ready && terminalStatus !== 'failed' && guidance && h('p', { className: 'run-meta', style: { marginTop: 6 } }, guidance))),
        h('details', { className: 'run-studio-options' }, h('summary', null, '状态与动效说明'),
          h('p', null, '角色与外观仅作视觉提示；实际模型身份以证据记录为准，未记录时暂未获取。动效仅表示近期读到运行状态，不证明 CLI 有新活动或任务正常推进。调用用时不是未收到状态的时长。'),
          h('p', null, '完成与失败以任务记录为准；无记录不推断成功。原始活动、审查与证据入口仍保留在任务卡片中。')),
        artwork === null && art && h('p', { role: 'status' }, '角色素材无法显示，已使用默认外观。'))
    }

    const runtimeReaders = new Map()
    function watchRuntimeEvidence(sessionId, id, listener) {
      const key = JSON.stringify([sessionId, id])
      let reader = runtimeReaders.get(key)
      if (!reader) {
        let state = 'waiting'
        let live = null
        const listeners = new Set()
        const publish = (observed = false) => {
          for (const notify of [...listeners]) notify(state, live, observed)
        }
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
          live = { ...live, readFailed: true, canRetry: retryable }
          publish()
          if (retryable && failures < 4) schedule(Math.max(3000 * 2 ** (failures - 1), minimumDelay))
        }
        const settle = terminal => {
          done = true
          state = terminal
          publish(true)
        }
        async function load() {
          if (pending || done || lifetime.signal.aborted) return
          pending = true
          try {
            const query = new URLSearchParams({ sessionId, childId: id })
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
              live = { ...live, manifestAvailable: value.state.manifestAvailable }
              settle(value.state.stopReason === 'aborted' ? 'aborted'
                : value.state.stopReason === 'error' ? 'error' : 'ended')
            } else if (response.status === 202 && value?.state?.phase === 'running') {
              hasRunningState = true
              failures = 0
              const lastReadAt = Date.now()
              live = { progress: value.progress ?? {}, lastReadAt, readFailed: false, hostUnconfirmed: value.observedByHost === false }
              publish(true)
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
        const retry = () => {
          if (pending || done || lifetime.signal.aborted) return
          clearTimeout(timer)
          failures = 0
          const delay = retryNotBefore - Date.now()
          if (delay > 0) schedule(delay)
          else void load()
        }
        reader = {
          listeners,
          retry,
          start: load,
          deliver: notify => notify(state, live, false),
          close: () => { lifetime.abort(); clearTimeout(timer) },
        }
        runtimeReaders.set(key, reader)
      }
      const start = reader.listeners.size === 0
      reader.listeners.add(listener)
      if (start) void reader.start()
      else reader.deliver(listener)
      return {
        retry: reader.retry,
        close: () => {
          reader.listeners.delete(listener)
          if (reader.listeners.size) return
          reader.close()
          if (runtimeReaders.get(key) === reader) runtimeReaders.delete(key)
        },
      }
    }

    const EMPTY_DOCK_READ = () => null
    const EMPTY_DOCK_SUBSCRIBE = () => () => {}
    const MAX_DOCK_TURNS = 12

    // The Chat projection owns call pairing (including PTC children), even when its rows are folded.
    function dockReceipt(rows) {
      let newest
      const queue = rows.map(row => row.root)
      for (let i = 0; i < queue.length; i++) {
        const block = queue[i]
        if (!block) continue
        for (const child of block.subCalls ?? []) queue.push(child)
        if (block.kind !== 'tool-result' || block.name !== 'dsh_runtime' || block.isError !== false
          || !Number.isSafeInteger(block.seq)) continue
        const id = startedChild({ phase: 'result', block })
        if (id && (!newest || block.seq > newest.seq)) newest = { id, seq: block.seq }
      }
      return newest?.id ?? null
    }

    function firstViewLabel(state, live) {
      if (state === 'waiting') {
        if (live?.hostUnconfirmed) return '状态暂未确认 · 仅有历史记录'
        if (!live || live.readFailed) return '状态暂未确认'
        const readAge = Date.now() - live.lastReadAt
        if (!observedAt(live.lastReadAt) || readAge < 0 || readAge >= 15000) return '状态暂未确认'
        const phase = live.progress?.phase
        const stages = { worker: '执行阶段', reviewer: '审查阶段', inspector: '只读检查阶段' }
        return phase && observedAt(phase.atMs) && Object.hasOwn(stages, phase.role)
          && Object.hasOwn(progressAdapters, phase.adapter)
          ? stages[phase.role] + ' · 可等待下一次状态更新' : '已读到运行状态 · 阶段暂未确认'
      }
      if (state === 'aborted') return '已取消 · 结果暂未确认'
      if (state === 'error') return '运行失败 · 结果暂未确认'
      if (state === 'ended') return '已结束 · 结果暂未确认'
      const manifest = state?.manifest
      if (reviewerAppServerSpawnFailed(manifest)) return '审查进程未能启动 · 请在工具卡查看详情'
      if (manifest?.status === 'failed') return '运行失败 · 请在工具卡查看详情'
      if (manifest?.status === 'completed') {
        if (manifest.task_kind === 'repository_inspection'
          || (manifest.task_kind === 'repository_change' && manifest.verification.verdict === 'PASS'
            && manifest.verification.invocation_binding === 'matched')) {
          return '已完成 · 无需操作'
        }
        return '已结束 · 请在工具卡确认验收结果'
      }
      return '已结束 · 结果暂未确认'
    }

    function RuntimeDockSummary({ sessionId, id, isLatestTurn }) {
      const [view, setView] = React.useState(null)
      const [, refresh] = React.useState(0)
      React.useEffect(() => {
        const reader = watchRuntimeEvidence(sessionId, id, (state, live) => setView({ state, live }))
        return reader.close
      }, [sessionId, id])
      React.useEffect(() => {
        if (view?.state !== 'waiting' || view.live?.readFailed || !observedAt(view.live?.lastReadAt)) return
        const remaining = view.live.lastReadAt + 15000 - Date.now()
        if (remaining <= 0) return
        const stale = setTimeout(() => refresh(value => value + 1), remaining)
        return () => clearTimeout(stale)
      }, [view])
      // A previously settled run must not reappear as the status of an unrelated later turn.
      if (!isLatestTurn && (!view || view.state !== 'waiting' || !view.live?.lastReadAt)) return null
      return h('div', {
        'data-dsh-runtime-dock': '',
        role: 'status',
        style: { minWidth: 0, padding: '6px 12px', color: 'inherit', fontSize: 13,
          lineHeight: 1.4, overflowWrap: 'anywhere' },
      }, h('strong', null, 'AI 工作室'), ' · ', firstViewLabel(view?.state ?? 'waiting', view?.live))
    }

    function RuntimeDock({ sessionId, chatSource }) {
      const chat = React.useSyncExternalStore(chatSource?.subscribe ?? EMPTY_DOCK_SUBSCRIBE,
        chatSource?.getSnapshot ?? EMPTY_DOCK_READ)
      const store = chat?.nodes
      const turns = chat?.timeline?.turnOrder
      const selector = React.useMemo(() => {
        const sources = typeof store?.turnDataSource === 'function'
          ? (turns?.slice(-MAX_DOCK_TURNS) ?? []).map(turn => store.turnDataSource(turn, 'tool-call')) : []
        return {
          subscribe(notify) {
            const close = sources.map(source => source.subscribe(notify))
            return () => close.forEach(dispose => dispose())
          },
          getSnapshot() {
            for (let index = sources.length - 1; index >= 0; index--) {
              const id = dockReceipt(sources[index].getSnapshot())
              if (id) return JSON.stringify([id, index === sources.length - 1])
            }
            return null
          },
        }
      }, [store, turns])
      const selection = React.useSyncExternalStore(selector.subscribe, selector.getSnapshot)
      if (!selection) return null
      const [id, isLatestTurn] = JSON.parse(selection)
      return h(RuntimeDockSummary, { key: JSON.stringify([sessionId, id]), sessionId, id, isLatestTurn })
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
      const collapsedTriggerRef = React.useRef(null)
      const lastTriggerRef = React.useRef(null)
      const activityRef = React.useRef(null)
      const retryRef = React.useRef(null)
      const contentRef = React.useRef(null)
      const start = props.phase === 'result' ? props.block?.callTime ?? props.block?.time : props.block?.time

      React.useEffect(() => {
        if (!id) return
        const reader = watchRuntimeEvidence(props.sessionId, id, (nextState, nextLive, observed) => {
          const detail = activityRef.current
          const summary = detail?.querySelector('summary')
          if (observed && summary && document.activeElement !== summary && detail.contains(document.activeElement)) summary.focus()
          if (nextState !== 'waiting') retryRef.current = null
          setLive(nextLive)
          setState(nextState)
        })
        retryRef.current = reader.retry
        return () => { reader.close(); retryRef.current = null }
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
      const hostUnconfirmed = runningCard && live?.hostUnconfirmed === true
      const readingFailed = runningCard && live?.readFailed === true
      const lastReadAt = live?.lastReadAt
      const phase = live?.progress?.phase
      const observedPhase = phase && observedAt(phase.atMs) && Object.hasOwn(roleActivity, phase.role)
        && Object.hasOwn(progressAdapters, phase.adapter) ? phase : null
      const active = runningCard && !hostUnconfirmed ? observedPhase : null
      const latest = runningCard && !hostUnconfirmed ? liveActivity(live?.progress, active) : null
      const status = ready ? labelFor(runStatuses, manifest.status)
        : runningCard ? hostUnconfirmed ? '状态暂未确认' : readingFailed ? '读取状态失败' : lastReadAt ? '运行中'
          : id ? '等待运行状态' : props.phase === 'result' ? '启动状态未知' : '等待启动确认'
          : labelFor({ aborted: '已取消', error: '运行失败', ended: '已结束' }, state)
      const elapsedTo = readingFailed ? lastReadAt : now
      const duration = ready ? manifest.duration_ms : id && runningCard && !hostUnconfirmed && Number.isFinite(start) && Number.isFinite(elapsedTo)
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
        const target = [lastTriggerRef.current, collapsedTriggerRef.current, triggerRef.current]
          .find(control => control?.isConnected && control.getClientRects().length > 0)
        target?.focus({ preventScroll: true })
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
      const cardStatusTone = runningCard && !hostUnconfirmed ? 'running'
        : manifest?.status === 'failed' ? 'failed'
        : manifest?.status === 'completed' ? 'completed' : 'neutral'
      const onEvidenceBlur = event => {
        if (!activityRef.current?.contains(event.relatedTarget)) setActivityFocused(false)
      }
      const openEvidence = event => {
        lastTriggerRef.current = event?.currentTarget ?? null
        setActivityFocused(false)
        setSupplemental(null)
        setTab(guidance || manifest?.status !== 'completed' ? 'audit' : 'trajectory')
        setOpen(true)
      }
      return h('div', { 'data-tool': 'dsh_runtime', 'data-status': cardStatusTone, className: 'dsh-runtime-card' },
        h('style', null, activityCss),
        h(RuntimeStudio, { key: `${props.sessionId}:${id ?? 'pending'}`, status, active, latest, lastReadAt, readingFailed, hostUnconfirmed, canRetry: live?.canRetry === true, running: runningCard, verdict: reviewVerdict, taskKind: manifest?.task_kind, recentRole: observedPhase?.role, terminalStatus: manifest?.status, reviewBinding: manifest?.verification.invocation_binding, reviewerStartupFailed: reviewerAppServerSpawnFailed(manifest), duration, ready, guidance, onOpenEvidence: openEvidence, onEvidenceBlur, evidenceTriggerRef: triggerRef }),
        ready && h('div', { className: 'run-collapsed-bar' },
          manifest.status === 'failed' && h('details', { className: 'run-studio-failure' },
            h('summary', null, '查看失败详情'),
            h('p', null, '任务结果：', status),
            h('p', null, '原始审查：', reviewVerdict),
            guidance && h('p', null, guidance)),
          h('button', { type: 'button', ref: collapsedTriggerRef, style: runButton, onBlur: onEvidenceBlur, onClick: openEvidence }, '查看证据'),
          manifest.status !== 'failed' && guidance && h('span', { className: 'run-meta' }, guidance)),
        showActivity && h('details', { className: 'run-detail', key: 'activity', ref: activityRef,
          onToggle: event => setHistoryExpanded(event.currentTarget.open),
          onFocus: () => setActivityFocused(true),
          onBlur: event => {
            // Keep the layout stable while pointer focus moves to an evidence button before click.
            if (event.relatedTarget && (event.relatedTarget === triggerRef.current || event.relatedTarget === collapsedTriggerRef.current)) return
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
          h('p', { className: 'run-meta' }, hostUnconfirmed ? '只有历史记录，无法确认任务是否仍在运行。' : '运行中观察 · 正式结论以终态证据为准。'))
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
        // Optional Host service: keep the original tool view on clients without this rc.5 seat.
        ctx.inject(['uiConversation', 'sessions'], child => {
          child.slots.inject('conversation.input.dock', () => child.slots.register({
            name: 'conversation.input.dock', id: 'dsh-runtime-studio', order: 90,
            inject: sessionId => {
              const binding = child.sessions.binding(sessionId)
              return { chatSource: binding ? child.uiConversation.binding(binding).target?.('chat') : null }
            },
          }, RuntimeDock))
        })
        ctx.inject(['configForms'], child => {
          const form = child.configForms.get('dsh-runtime-standalone')
          const mirror = child.configForms.describe()
          child.slots.inject('plugins.bundle.config', () => child.slots.register({
            name: 'plugins.bundle.config', key: '@dsh-runtime/harness-plugin',
          }, () => h(React.Fragment, null, h(StudioAppearanceSettings), h(RoleDefaults, { form, mirror }))))
        })
      },
    }
  },
})
