import type { Catalog } from '@platform/core'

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
