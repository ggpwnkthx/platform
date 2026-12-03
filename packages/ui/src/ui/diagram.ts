import type { Catalog } from '@platform/core'
import type { ElkNode } from 'elkjs/lib/elk.bundled.js'

/**
 * A schema's diagram: its tables as cards, and the keys between them as arrows. The model is
 * plain data — what is drawn — and the layout is ELK's: where each card sits and how each
 * arrow runs. The card's measurements are here rather than in the drawing, because ELK is
 * told the size of a card and the handles on it are put where the rows are.
 */

/**
 * A card of a table: its width, and the height of a row of columns. The head of a card is
 * as tall as it needs to be (a table whose name says it has one line, a qualified name two),
 * so the card is measured here and the drawing measures itself the same way.
 */
export const card = { width: 208, row: 20 } as const

/**
 * A name that says the same as the title says it once: the card's head carries the title,
 * and the name under it only when the name says more than the title — a table of another
 * schema, whose name says which schema it is in.
 */
export const saysMore = (name: string, title: string) =>
  name.toLowerCase().replace(/[._]/g, ' ') !== title.toLowerCase().replace(/[._]/g, ' ')

/** The height of a card's head: one line for a name that says it, two for a qualified one. */
const headOf = (name: string, title: string) => (saysMore(name, title) ? 56 : 40)

/** The columns every table has, which say nothing of the table's own shape. */
const system = new Set(['id', 'created_at', 'updated_at', 'created_by', 'updated_by', 'version'])

/** How many columns a card draws before it folds: the rest are a count, and a click opens them. */
const foldAfter = 6

/** A column of a table, and where its row sits in the card, so that an arrow lands on it. */
export interface DiagramColumn {
  name: string
  type: string
  /** The column holds a key to another table. */
  key: boolean
  /** Another table's key points at this column. */
  pointed: boolean
  /** The row's middle, in the card. */
  y: number
}

/** A table of the diagram: a card, and the columns it draws. */
export interface DiagramTable {
  id: string
  schema: string
  name: string
  title: string
  /** The table is in another schema: the key that reaches it goes there. */
  elsewhere: boolean
  /** The card is folded: only the columns that matter are drawn. */
  folded: boolean
  /** The card has more columns than it draws: a click folds it, or opens it. */
  foldable: boolean
  /** The columns the card draws, in order. */
  columns: DiagramColumn[]
  /** The columns the card leaves out. */
  hidden: number
  /** The height of the card's head. */
  head: number
  height: number
}

/** A key between two tables: an arrow from the column that holds it to the one it points at. */
export interface DiagramEdge {
  id: string
  from: { table: string; column: string | null }
  to: { table: string; column: string | null }
  label: string
  /** The key crosses from one schema to another. */
  cross: boolean
}

export interface DiagramModel {
  schema: string
  tables: DiagramTable[]
  edges: DiagramEdge[]
  /** The schemas the tables are of, the diagram's own first. */
  schemas: { name: string; title: string }[]
}

/**
 * The diagram of a schema: its tables, and every key that touches it — the keys it holds and
 * the keys that reach it from another schema. A table of another schema is drawn beside the
 * schema's own, without its columns: the boundary is visible rather than missing.
 */
export function diagramOf(
  catalog: Catalog,
  schema: string,
  title: (schema: string, table?: string) => string,
  expanded: string[] = []
): DiagramModel {
  const keys = new Set<string>()
  const targets = new Set<string>()
  const relations = catalog.relations.filter(
    (r) => r.schema === schema || r.target_schema === schema
  )
  for (const r of relations) {
    if (r.schema === schema) keys.add(`${r.table}.${r.column}`)
    if (r.target_schema === schema) targets.add(`${r.target_table}.${r.target_column}`)
  }

  const tables: DiagramTable[] = []
  for (const t of catalog.tables.filter((t) => t.schema === schema && t.kind === 'r')) {
    const all = catalog.columns
      .filter((c) => c.schema === schema && c.table === t.name)
      .filter(
        (c) =>
          !system.has(c.name) ||
          keys.has(`${t.name}.${c.name}`) ||
          targets.has(`${t.name}.${c.name}`)
      )
      .sort((a, b) => a.position - b.position)
    const column = (c: (typeof all)[number]) => ({
      name: c.name,
      type: c.type,
      key: keys.has(`${t.name}.${c.name}`),
      pointed: targets.has(`${t.name}.${c.name}`),
      y: 0,
    })
    // A card with many columns folds: the keys it holds and the keys that point at it are
    // what the diagram is about, and the rest is a count.
    const foldable = all.length > foldAfter
    const folded = foldable && !expanded.includes(t.name)
    const columns = (
      folded
        ? all.filter((c) => keys.has(`${t.name}.${c.name}`) || targets.has(`${t.name}.${c.name}`))
        : all
    ).map(column)
    const head = headOf(t.name, title(schema, t.name))
    columns.forEach((c, at) => {
      c.y = head + at * card.row + card.row / 2
    })
    const hidden = all.length - columns.length
    tables.push({
      id: t.name,
      schema,
      name: t.name,
      title: title(schema, t.name),
      elsewhere: false,
      folded,
      foldable,
      columns,
      hidden,
      head,
      // A card that folds has a last row that says so, and it is a row like any other.
      height: head + columns.length * card.row + (foldable ? card.row : 0),
    })
  }

  // The tables of other schemas that a key reaches: they are here, without their columns.
  const elsewhere = new Map<string, string>()
  for (const r of relations) {
    if (r.schema !== schema) elsewhere.set(`${r.schema}.${r.table}`, r.schema)
    if (r.target_schema !== schema)
      elsewhere.set(`${r.target_schema}.${r.target_table}`, r.target_schema)
  }
  for (const [id, other] of elsewhere) {
    const name = id.slice(other.length + 1)
    tables.push({
      id,
      schema: other,
      name: id,
      title: title(other, name),
      elsewhere: true,
      folded: true,
      foldable: false,
      columns: [],
      hidden: 0,
      head: headOf(id, title(other, name)),
      height: headOf(id, title(other, name)),
    })
  }

  // A column an arrow lands on is one the card draws: a table of another schema has none.
  const drawn = (table: string, column: string | null) => {
    const of = tables.find((t) => t.id === table)
    if (!of || of.elsewhere || !column) return null
    return of.columns.some((c) => c.name === column) ? column : null
  }
  const edges: DiagramEdge[] = relations.map((r) => {
    const from = r.schema === schema ? r.table : `${r.schema}.${r.table}`
    const to = r.target_schema === schema ? r.target_table : `${r.target_schema}.${r.target_table}`
    return {
      id: `${from}.${r.column}.${to}`,
      from: { table: from, column: drawn(from, r.column) },
      to: { table: to, column: drawn(to, r.target_column) },
      label: r.column,
      cross: r.schema !== schema || r.target_schema !== schema,
    }
  })

  const schemas = [schema, ...[...elsewhere.values()].filter((s) => s !== schema)].map((name) => ({
    name,
    title: title(name),
  }))
  return { schema, tables, edges, schemas }
}

/** The tables of a model that are next to a table: the ones a key joins it to. */
export function neighboursOf(model: DiagramModel, table: string): Set<string> {
  const near = new Set<string>()
  for (const e of model.edges) {
    if (e.from.table === table) near.add(e.to.table)
    if (e.to.table === table) near.add(e.from.table)
  }
  return near
}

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

/** A place on the drawing: the box a label takes, or the box a card takes. */
interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** Two places on the drawing that share ground. */
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

/** The length of a key's run: the longer it is, the more room a label has on it. */
const runLength = (run: { from: DiagramPoint; to: DiagramPoint } | null) =>
  run ? Math.hypot(run.to.x - run.from.x, run.to.y - run.from.y) : 0

/**
 * The longest straight run of a key's route: the label goes on it, for a run is the one
 * place a label has room. A short key needs no label — the card it leaves from holds the
 * column, and the arrow points at the one it reaches.
 */
function runOf(points: DiagramPoint[]): { from: DiagramPoint; to: DiagramPoint } | null {
  const length = (from: DiagramPoint, to: DiagramPoint) => Math.hypot(to.x - from.x, to.y - from.y)
  const total = points.slice(1).reduce((sum, to, index) => sum + length(points[index]!, to), 0)
  if (total < 180) return null
  let run = { from: points[0]!, to: points[0]!, length: 0 }
  for (const [index, to] of points.slice(1).entries()) {
    const from = points[index]!
    const straight = length(from, to)
    if (straight > run.length) run = { from, to, length: straight }
  }
  return { from: run.from, to: run.to }
}

/**
 * Where a key's label goes: on the run, above it. The run is tried at a few places along it,
 * and the first one that writes over no other label and lies over no card is taken; where
 * there is none, the key is drawn without a label, for the card it leaves from holds the
 * column and the arrow points at the one it reaches.
 */
function placeOf(
  run: { from: DiagramPoint; to: DiagramPoint },
  text: string,
  placed: Box[],
  cards: Box[]
): { x: number; y: number } | null {
  // The label's text is monospaced, so its width is the length of it.
  const w = text.length * 6.6 + 16
  for (const along of [0.22, 0.38, 0.54, 0.7, 0.86]) {
    const x = run.from.x + (run.to.x - run.from.x) * along
    const y = Math.min(run.from.y, run.to.y) - 12
    const box = { x: x - w / 2, y: y - 9, w, h: 18 }
    if (placed.some((other) => overlaps(box, other))) continue
    if (cards.some((card) => overlaps(box, card))) continue
    placed.push(box)
    return { x, y }
  }
  return null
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
