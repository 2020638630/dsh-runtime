/** Direct external membership only: inherited catalog facts belong to another parent. */
import { z } from 'zod'

const external = z.object({
  version: z.literal(2), mode: z.literal('external'), childId: z.string(),
  childCreatedAt: z.number().int().nonnegative(), label: z.string().optional(),
}).strict()
const namedExternal = external.extend({ version: z.literal(3),
  name: z.string().regex(/^[a-z][a-z0-9-]{0,31}$/u).refine(name => name !== 'lead'),
})
const catalog = z.union([external, namedExternal])

export function ownsExternalChild(snapshot: unknown, parentId: string, childId: string): boolean {
  const log = z.object({ session: z.object({ id: z.literal(parentId) }),
    inheritedEventCount: z.number().int().nonnegative(),
    events: z.array(z.object({ type: z.string(), seq: z.number().int().nonnegative(), data: z.unknown() })),
  }).safeParse(snapshot)
  if (!log.success) return false
  return log.data.events.some(event => {
    if (event.type !== 'subagent/catalog' || event.seq < log.data.inheritedEventCount) return false
    const parsed = catalog.safeParse(event.data)
    return parsed.success && parsed.data.childId === childId
  })
}
