import type { ElkNode } from 'elkjs/lib/elk.bundled.js'
import type { WorkflowModel, WorkflowNode } from './model.ts'

/** Where each node of a flow sits, and how large the drawing is. */
export interface WorkflowLayout {
  nodes: Record<string, { x: number; y: number }>
  width: number
  height: number
}

/** A card of the workflow: its width, and the height its lines take. */
export const card = { width: 232, head: 44, line: 20, pad: 12 } as const

/**
 * The lines a card has under its head: why the step is in the flow, where that is said, and
 * then the facts of it — three lines at the most, so that the cards of a flow are of a size.
 * A fact the reason has said already — the table a trigger is on — is not said twice.
 */
export const linesOf = (node: WorkflowNode, reason?: string) =>
  [
    ...(reason ? [reason] : []),
    ...node.facts.filter((fact) => !reason?.toLowerCase().includes(fact.toLowerCase())),
  ].slice(0, 3)

/** The height a node's card takes: its head, a line for each of its lines, and room to breathe. */
export const heightOf = (node: WorkflowNode, reason?: string) =>
  card.head + card.line * linesOf(node, reason).length + card.pad

/**
 * The layout of a flow, by ELK: the steps in layers from what starts the flow to what it
 * touches, left to right, which is how a sentence is read: when this, then that. ELK is a library of its own, and a
 * large one: it is fetched when the graph is first drawn, not with the pages.
 *
 * The edges are drawn by React Flow from the positions, so the layout says nothing of them:
 * a workflow's edges are of three kinds and many, and a route for each would be a drawing
 * over a drawing.
 */
export async function layoutOf(
  model: WorkflowModel,
  reasons?: Map<string, string>
): Promise<WorkflowLayout> {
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
      height: heightOf(node, reasons?.get(node.id)),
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
