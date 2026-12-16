import type { ElkNode } from 'elkjs/lib/elk.bundled.js'
import { linesOf, type PlanModel, type StepNode } from './model.ts'

/** Where each step of a plan sits, and how large the drawing is. */
export interface PlanLayout {
  nodes: Record<string, { x: number; y: number }>
  width: number
  height: number
}

/** A card of a plan: its width, and the height its lines take. */
export const card = { width: 232, head: 44, line: 20, pad: 12 } as const

/** The height a step's card takes: its head, a line for each of its lines, and room to breathe. */
export const heightOf = (node: StepNode) => card.head + card.line * linesOf(node).length + card.pad

/**
 * The layout of a plan, by ELK: the steps in layers from what starts the run to what it
 * leads to, left to right, which is how a sentence is read — after this, that. ELK is a
 * library of its own, and a large one: it is fetched when a plan is first drawn, not with
 * the pages.
 *
 * The lines are drawn by React Flow from the positions, so the layout says nothing of them.
 */
export async function layoutOf(model: PlanModel): Promise<PlanLayout> {
  const { default: ELK } = await import('elkjs/lib/elk.bundled.js')
  const elk = new ELK()
  const graph: ElkNode = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.edgeRouting': 'STRAIGHT',
      'elk.spacing.nodeNode': '24',
      'elk.spacing.edgeNode': '16',
      // Room for the button that adds a step after a card, which stands at its far edge.
      'elk.layered.spacing.nodeNodeBetweenLayers': '56',
      'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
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
  const nodes: PlanLayout['nodes'] = {}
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
