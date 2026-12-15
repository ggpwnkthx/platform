import {
  downstreamOf,
  entryKinds,
  type Flow,
  flowsOf,
  type WorkflowModel,
  type WorkflowNode,
} from './model.ts'

/**
 * What depends on a step, as the review of a change to it says before it runs: what follows
 * it, the flows it is a step of, and what nothing else would start if it were switched off.
 * A flow is a reading of the graph, so this is read from the same model the page draws, and
 * nothing of it is kept.
 */

/** What depends on a step. */
export interface Impact {
  /** Every step that follows it, itself left out. */
  follows: WorkflowNode[]
  /** The flows it is a step of: what starts by itself and leads to it, and what nothing starts. */
  flows: Flow[]
  /** The routines that only it leads to: no other start is known to lead to them. */
  left: WorkflowNode[]
}

/** How many of a thing there are, in words: "1 step", "4 steps". */
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** What a few things are called, in a line: "place_tag and audience_tags", "a, b and 2 more". */
export const named = (nodes: WorkflowNode[]): string => {
  const titles = nodes.slice(0, 3).map((one) => one.title)
  const more = nodes.length - titles.length
  if (more > 0) return `${titles.join(', ')} and ${more} more`
  return titles.length > 1
    ? `${titles.slice(0, -1).join(', ')} and ${titles.at(-1)}`
    : (titles[0] ?? '')
}

/** What depends on the step of a model: what follows it, the flows it is of, and what it alone starts. */
export function impactOf(model: WorkflowModel, id: string): Impact {
  const node = model.nodes.find((one) => one.id === id)
  if (!node) return { follows: [], flows: [], left: [] }
  const nodes = new Map(model.nodes.map((one) => [one.id, one]))
  const reached = downstreamOf(model, id)
  const follows = [...reached]
    .filter((one) => one !== id)
    .map((one) => nodes.get(one) as WorkflowNode)
  const flows = flowsOf(model).filter((flow) => flow.model.nodes.some((one) => one.id === id))
  const left: WorkflowNode[] = []
  // Only a thing that starts by itself can leave something with nothing to start it.
  if (entryKinds.includes(node.kind)) {
    const elsewhere = new Set<string>()
    for (const entry of model.nodes)
      if (entry.id !== id && entryKinds.includes(entry.kind))
        for (const one of downstreamOf(model, entry.id)) elsewhere.add(one)
    for (const one of follows) if (one.kind === 'routine' && !elsewhere.has(one.id)) left.push(one)
  }
  return { follows, flows, left }
}

/**
 * What a change to a step touches, in words: the lines the review of it shows above its
 * statements. `stops` says that the step is switched off or taken away rather than changed,
 * which is when what it alone starts is said.
 */
export function saidOf(model: WorkflowModel, node: WorkflowNode, stops = false): string[] {
  const { follows, flows, left } = impactOf(model, node.id)
  const lines: string[] = []
  lines.push(
    follows.length
      ? `${count(follows.length, 'step')} follow${follows.length === 1 ? 's' : ''} it: ${named(follows)}.`
      : 'Nothing follows it.'
  )
  // A thing that starts by itself is the start of its own flow, and needs no line for it.
  const started = flows.filter((flow) => flow.started)
  if (!entryKinds.includes(node.kind) && started.length > 0)
    lines.push(
      started.length === 1
        ? `It is a step of the flow ${started[0]?.root.title}, which starts by itself.`
        : `It is a step of ${count(started.length, 'flow')} that start by themselves: ${named(
            started.map((flow) => flow.root)
          )}.`
    )
  if (stops && left.length > 0) lines.push(`After this, nothing is known to start ${named(left)}.`)
  return lines
}
