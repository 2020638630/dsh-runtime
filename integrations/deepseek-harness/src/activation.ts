/** One call across rc.1 (request envelope) and rc.3 (top-level request).
 * Both shapes carry the same object references; never retry a possibly accepted start.
 */
import type { SubagentRuntime, SubagentStartRequest } from '@deepseek-ai/dsh-subagent'

export function startRuntimeActivation(
  subagents: Pick<SubagentRuntime, 'startActivation'>,
  spec: { provider: string; label: string; parent: SubagentStartRequest['parent'];
    prompt: SubagentStartRequest['prompt']; signal: AbortSignal; delivery: 'parent' | 'caller' },
) {
  const compatible = { ...spec, request: { parent: spec.parent, prompt: spec.prompt } }
  return subagents.startActivation(compatible)
}
