/** Process-local observation only. Never grants access, controls a child, or settles a result. */
import { resolveActivityEvidenceRoot } from './activity-history.ts'

type Coordinates = { evidenceRoot: string; runId: string; workspaceId: string }
const key = ({ evidenceRoot, runId, workspaceId }: Coordinates) =>
  JSON.stringify([resolveActivityEvidenceRoot(evidenceRoot), runId, workspaceId])
const observedChildren = new Map<string, symbol>()

export function observeHostChild(input: Coordinates, done: Promise<unknown>): void {
  const id = key(input), observation = Symbol()
  observedChildren.set(id, observation)
  const release = () => {
    if (observedChildren.get(id) === observation) observedChildren.delete(id)
  }
  void done.then(release, release)
}

export function hasObservedHostChild(input: Coordinates): boolean {
  return observedChildren.has(key(input))
}
