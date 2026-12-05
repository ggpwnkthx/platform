import type { ElkNode } from 'elkjs/lib/elk.bundled.js'
import { placeOf, runLength, runOf, type Box } from './labels.ts'
import { card, type DiagramModel, type DiagramTable } from './model.ts'

/** Where a point of the diagram is: a place in the layout's own coordinates. */
export interface DiagramPoint {
  x: number
  y: number
}

/** The diagram laid out: where each card sits, and how each arrow runs. */
export interface DiagramLayout {
  tables: Record<string, { x: number; y: number; width: number; height: number }>
  /** The schemas' tables are gathered in a box each: the boundary the keys cross. */
  groups: { id: string; schema: string; x: number; y: number; width: number; height: number }[]
  edges: {
    id: string
    points: DiagramPoint[]
    label: { text: string; x: number; y: number }
    cross: boolean
  }[]
  width: number
  height: number
}

/** The handle a key leaves by, or arrives at: the column it belongs to. */
const portId = (table: string, side: 'in' | 'out', column: string | null) =>
  column ? `${table}::${side}::${column}` : `${table}::${side}`

/**
 * The layout of a diagram, by ELK: the cards in layers, the keys between them drawn as
 * orthogonal paths around the cards, and each key's label on its path. The keys leave by the
 * column that holds them and arrive at the column they point at, so an arrow says which
 * column is the key.
 *
 * The tables of a schema are gathered in a group of their own, so the diagram shows where
 * the schema ends and another begins. A key that crosses the boundary is drawn across it.
 *
 * ELK is a library of its own, and a large one: it is fetched when a diagram is first drawn,
 * not with the pages.
 */
export async function layoutOf(model: DiagramModel): Promise<DiagramLayout> {
  const { default: ELK } = await import('elkjs/lib/elk.bundled.js')
  const elk = new ELK()
  const graph: ElkNode = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      'elk.spacing.nodeNode': '16',
      'elk.spacing.edgeNode': '12',
      'elk.spacing.edgeEdge': '10',
      'elk.layered.spacing.nodeNodeBetweenLayers': '40',
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
    },
    children: model.schemas.map((schema) => ({
      id: groupId(schema.name),
      layoutOptions: { 'elk.padding': 'top=30,left=10,bottom=10,right=10' },
      children: model.tables
        .filter((t) => t.schema === schema.name)
        .map((t) => ({
          id: t.id,
          // The ports are where the columns are: ELK is told to keep them where they are.
          layoutOptions: { 'elk.portConstraints': 'FIXED_POS' },
          width: card.width,
          height: t.height,
          ports: portsOf(t),
        })),
    })),
    edges: model.edges.map((e) => ({
      id: e.id,
      sources: [portId(e.from.table, 'out', e.from.column)],
      targets: [portId(e.to.table, 'in', e.to.column)],
    })),
  }
  const laid = await elk.layout(graph)
  const tables: DiagramLayout['tables'] = {}
  const groups: DiagramLayout['groups'] = []
  let width = 0
  let height = 0
  for (const group of laid.children ?? []) {
    const gx = group.x ?? 0
    const gy = group.y ?? 0
    groups.push({
      id: group.id,
      schema: group.id.slice(groupId('').length),
      x: gx,
      y: gy,
      width: group.width ?? 0,
      height: group.height ?? 0,
    })
    width = Math.max(width, gx + (group.width ?? 0))
    height = Math.max(height, gy + (group.height ?? 0))
    for (const child of group.children ?? []) {
      // A card's place is its own, in its group's: the group moves it.
      const x = gx + (child.x ?? 0)
      const y = gy + (child.y ?? 0)
      tables[child.id] = { x, y, width: child.width ?? card.width, height: child.height ?? 0 }
      width = Math.max(width, x + (child.width ?? 0))
      height = Math.max(height, y + (child.height ?? 0))
    }
  }
  // The keys, and where each one's label goes. The labels are laid out first come, first
  // served: a label is put where it does not write over another label and does not lie over
  // a card, for a card is read and a label is only read once.
  const drawn = (laid.edges ?? []).map((e) => {
    const section = e.sections?.[0]
    // A key inside a group is drawn in that group's own places; a key that crosses from one
    // group to another is drawn in the diagram's.
    const of = groups.find((g) => g.id === e.container)
    const at = (point: { x: number; y: number }) => ({
      x: point.x + (of?.x ?? 0),
      y: point.y + (of?.y ?? 0),
    })
    const points = section
      ? [at(section.startPoint), ...(section.bendPoints ?? []).map(at), at(section.endPoint)]
      : []
    const key = model.edges.find((edge) => edge.id === e.id)
    const run = runOf(points)
    return {
      id: e.id,
      points,
      run,
      text: run ? (key?.label ?? '') : '',
      cross: key?.cross ?? false,
    }
  })
  const cards = Object.values(tables).map((t) => ({ x: t.x, y: t.y, w: t.width, h: t.height }))
  const placed: Box[] = []
  const edges = drawn
    .sort((a, b) => runLength(b.run) - runLength(a.run))
    .map((edge) => {
      const label = edge.run ? placeOf(edge.run, edge.text, placed, cards) : null
      return {
        id: edge.id,
        points: edge.points,
        label: { text: label ? edge.text : '', ...(label ?? { x: 0, y: 0 }) },
        cross: edge.cross,
      }
    })
  return { tables, groups, edges, width, height }
}

/** The group of a schema's tables: the box the schema's cards are gathered in. */
const groupId = (schema: string) => `schema:${schema}`

/** The handles of a card: one by each column a key leaves or arrives at. */
function portsOf(table: DiagramTable) {
  const ports = []
  for (const c of table.columns) {
    if (c.key)
      ports.push({
        id: portId(table.id, 'out', c.name),
        y: c.y,
        properties: { 'port.side': 'EAST' },
      })
    if (c.pointed)
      ports.push({
        id: portId(table.id, 'in', c.name),
        y: c.y,
        properties: { 'port.side': 'WEST' },
      })
  }
  // A card with no columns of its own — a table of another schema — takes a key at its middle.
  if (!ports.length) {
    ports.push({
      id: portId(table.id, 'out', null),
      y: table.height / 2,
      properties: { 'port.side': 'EAST' },
    })
    ports.push({
      id: portId(table.id, 'in', null),
      y: table.height / 2,
      properties: { 'port.side': 'WEST' },
    })
  }
  return ports
}
