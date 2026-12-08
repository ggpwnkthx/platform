import type { ElkNode } from 'elkjs/lib/elk.bundled.js'
import type { WorkflowModel, WorkflowNode } from './model.ts'

/** Where each node of the workflow sits, and how large the drawing is. */
export interface WorkflowLayout {
  nodes: Record<string, { x: number; y: number }>
  width: number
  height: number
}

/** A card of the workflow: its width, and the height its lines take. */
export const card = { width: 232, head: 44, line: 20, pad: 12 } as const

/** The height a node's card takes: its head, a line for each fact, and room to breathe. */
export const heightOf = (node: WorkflowNode) =>
  card.head + card.line * Math.min(node.facts.length, 3) + card.pad

/** Which way a drawing runs: the whole map from what starts to what it touches, a flow downward. */
export type Direction = 'RIGHT' | 'DOWN'

/**
 * The layout of the workflow, by ELK: the nodes in layers from what schedules and fires to
 * what it touches — left to right for the map, top to bottom for one flow, which is read
 * as the steps it is made of. ELK is a library of its own, and a large one: it is fetched
 * when the graph is first drawn, not with the pages.
 *
 * The edges are drawn by React Flow from the positions, so the layout says nothing of them:
 * a workflow's edges are of three kinds and many, and a route for each would be a drawing
 * over a drawing.
 */
export async function layoutOf(
  model: WorkflowModel,
  direction: Direction = 'RIGHT'
): Promise<WorkflowLayout> {
  const { default: ELK } = await import('elkjs/lib/elk.bundled.js')
  const elk = new ELK()
  const graph: ElkNode = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': direction,
      'elk.edgeRouting': 'STRAIGHT',
      'elk.spacing.nodeNode': '24',
      'elk.spacing.edgeNode': '16',
      // Room for the button that adds a step under a card, which hangs below it.
      'elk.layered.spacing.nodeNodeBetweenLayers': direction === 'DOWN' ? '72' : '64',
      'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
      // The parts of the map that touch nothing of each other are set side by side, as
      // wide as a page is: one under another, they are a column that no page holds. A flow
      // is one chain, and is left as tall as it is.
      ...(direction === 'RIGHT' ? { 'elk.aspectRatio': '1.8' } : {}),
      'elk.spacing.componentComponent': '48',
    },
    children: model.nodes.map((node) => ({
      id: node.id,
      width: card.width,
      height: heightOf(node),
    })),
    edges: model.edges.map((edge) => ({ id: edge.id, sources: [edge.from], targets: [edge.to] })),
  }
  const laid = await elk.layout(graph)
  const nodes: WorkflowLayout['nodes'] = {}
  let width = 0
  let height = 0
  for (const child of laid.children ?? []) {
    const x = child.x ?? 0
    const y = child.y ?? 0
    nodes[child.id] = { x, y }
    width = Math.max(width, x + card.width)
    height = Math.max(height, y + (child.height ?? 0))
  }
  return { nodes, width, height }
}
