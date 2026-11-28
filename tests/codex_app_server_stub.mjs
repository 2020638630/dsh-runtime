import fs from 'node:fs'
import readline from 'node:readline'

const mode = process.env.DSH_CODEX_STUB_MODE ?? 'success'
if (mode === 'startup-fail') process.exit(7)

const threadId = 'stub-thread'
const turnId = 'stub-turn'
const capture = process.env.DSH_CODEX_STUB_CAPTURE
const stubStderr = process.env.DSH_CODEX_STUB_STDERR

if (stubStderr) process.stderr.write(stubStderr)

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`)
}

const input = readline.createInterface({ input: process.stdin })
input.on('line', (line) => {
  const message = JSON.parse(line)
  const method = message.method
  const id = message.id
  const params = message.params ?? {}

  if (method === 'initialize') {
    send({ jsonrpc: '2.0', id, result: {} })
  } else if (method === 'initialized') {
    return
  } else if (method === 'thread/start') {
    if (capture) fs.writeFileSync(capture, JSON.stringify(params))
    const result = { thread: { id: threadId, ephemeral: true, model: 'nested-model' } }
    if (mode === 'reported-model') result.model = 'reported-model'
    if (mode === 'malformed-model') result.model = '<script>'
    if (mode === 'long-model') result.model = 'x'.repeat(129)
    send({ jsonrpc: '2.0', id, result })
  } else if (method === 'turn/start') {
    const cwd = process.cwd()
    const read = { type: 'commandExecution', status: 'completed', exitCode: 0, cwd,
      command: 'read README.md', commandActions: [{ type: 'read', name: 'README.md', path: 'README.md' }],
      id: 'read-1', aggregatedOutput: mode.startsWith('inspection-')
        ? fs.readFileSync('README.md', 'utf8') : null }
    const itemCompleted = (item, turn = turnId, thread = threadId) => send({
      jsonrpc: '2.0', method: 'item/completed', params: { threadId: thread, turnId: turn, item },
    })
    if (mode === 'inspection-early') itemCompleted(read)
    send({ jsonrpc: '2.0', id, result: { turn: { id: turnId } } })
    if (mode === 'eof') {
      setTimeout(() => process.exit(Number(process.env.DSH_CODEX_STUB_EXIT_CODE ?? '17')), 0)
      return
    }
    send({ jsonrpc: '2.0', method: 'turn/started', params: { threadId, turn: { id: turnId } } })
    if (mode === 'hold') return
    if (mode === 'protocol-fail') {
      send({ jsonrpc: '2.0', method: 'turn/completed', params: { threadId, turn: { id: turnId, status: 'failed' } } })
      return
    }
    if (mode === 'unsupported-model') {
      send({ jsonrpc: '2.0', method: 'turn/completed', params: {
        threadId,
        turn: { id: turnId, status: 'failed', error: { message: 'model is not supported; sensitive request detail' } },
      } })
      return
    }
    if (mode === 'tool-success') {
      for (const type of ['commandExecution', 'fileChange']) {
        send({ jsonrpc: '2.0', method: 'item/completed', params: {
          threadId, turnId, item: { type, status: 'completed', rawSensitiveArgument: 'do not persist' },
        } })
      }
    }
    const prompt = params.input?.[0]?.text ?? ''
    let response = `stub answer: ${prompt}; cwd=${cwd}`
    if (mode.startsWith('inspection-')) {
      // Mimic a native turn that completes after a command failed to start.
      itemCompleted({ ...read, id: 'failed-1', status: 'failed', exitCode: null, aggregatedOutput: 'process did not start' })
      if (['inspection-recovered', 'inspection-no-marker', 'inspection-inconclusive', 'inspection-conflicting'].includes(mode)) itemCompleted(read)
      if (mode === 'inspection-foreign-turn') itemCompleted(read, 'not-this-turn')
      if (mode === 'inspection-foreign-thread') itemCompleted(read, turnId, 'not-this-thread')
      if (mode === 'inspection-generic-command') itemCompleted({ ...read, commandActions: [{ type: 'unknown', command: 'pwd' }] })
      if (mode === 'inspection-foreign-read') itemCompleted({ ...read, commandActions: [{ type: 'read', path: '../README.md' }] })
      if (mode === 'inspection-nonzero-exit') itemCompleted({ ...read, exitCode: 3 })
      if (mode === 'inspection-empty-output') itemCompleted({ ...read, aggregatedOutput: ' ' })
      const actualAnswer = mode === 'inspection-recovered' || mode === 'inspection-early'
      response = actualAnswer ? `README.md: ${read.aggregatedOutput}` : 'I could not verify the requested README fact.'
      if (mode === 'inspection-inconclusive' || mode === 'inspection-conflicting') response += '\nDSH_INSPECTION: INCONCLUSIVE'
      if (!['inspection-no-marker', 'inspection-inconclusive', 'inspection-failed-read'].includes(mode)) {
        response += '\nDSH_INSPECTION: COMPLETE'
      }
    }
    send({
      jsonrpc: '2.0',
      method: 'item/completed',
      params: {
        threadId,
        turnId,
        item: { type: 'agentMessage', phase: 'final_answer', text: response },
      },
    })
    send({ jsonrpc: '2.0', method: 'turn/completed', params: { threadId, turn: { id: turnId, status: 'completed' } } })
  } else if (method === 'turn/interrupt') {
    send({ jsonrpc: '2.0', id, result: {} })
  } else {
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'unknown method' } })
  }
})
