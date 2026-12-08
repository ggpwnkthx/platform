import type {
  Catalog,
  DeclaredEdge,
  EventTriggerInfo,
  ForeignTableInfo,
  JobInfo,
  PublicationInfo,
  RecordedEdge,
  Scheduler,
  SubscriptionInfo,
} from '@platform/core'
import type { Scanned } from '@platform/core/workflow'

/**
 * The workflow as it is drawn: the nodes are the objects PostgreSQL holds, and the edges are
 * what touches what — some recorded by PostgreSQL, some declared by a person, some read from
 * the text of a body. The model is plain data: what is drawn, and nothing of where it sits.
 */

export type NodeKind =
  | 'relation'
  | 'routine'
  | 'trigger'
  | 'publication'
  | 'subscription'
  | 'event trigger'
  | 'job'

/** How an edge came to be known, which is drawn: a fact, a declaration, or a reading. */
export type EdgeSource = 'recorded' | 'declared' | 'parsed'

export interface WorkflowNode {
  /** What the node is, and which object: `relation:campaigns.objectives`. */
  id: string
  kind: NodeKind
  /** The name as it is shown: a title where one is known, the name otherwise. */
  title: string
  /** The qualified name, a signature, or a job's name. */
  name: string
  schema: string | null
  /** What kind of thing it is, in words: table, view, function, procedure, trigger. */
  detail: string
  owner: string | null
  /** The few facts a card shows: what changes a decision about it. */
  facts: string[]
  /** Its definition, where the catalog has one: a body, a view, a trigger, a command. */
  definition: string | null
  /** What its owner said it is for, where the catalog keeps a comment. */
  comment: string | null
  /** What a routine takes, as its arguments are written: null for anything else. */
  takes: string | null
  /** What a routine gives back: null for anything else, and for a procedure. */
  gives: string | null
  /** It is the platform's own, not a site's: drawn apart, and not a thing to manage here. */
  system: boolean
  /** What it may be done to it here, as words. */
  can: { alter: boolean; run: boolean }
  /** A routine or a job whose body hides what it touches. */
  opaque: boolean
  /** The last thing known of it: a job's last run, a trigger's state. */
  status: string | null
}

export interface WorkflowEdge {
  id: string
  from: string
  to: string
  kind: string
  source: EdgeSource
}

export interface WorkflowModel {
  nodes: WorkflowNode[]
  edges: WorkflowEdge[]
}

/** Everything the page reads, as the model is made of it. */
export interface WorkflowData {
  catalog: Catalog
  recorded: RecordedEdge[]
  declared: DeclaredEdge[]
  publications: PublicationInfo[]
  subscriptions: SubscriptionInfo[]
  eventTriggers: EventTriggerInfo[]
  foreignTables: ForeignTableInfo[]
  scheduler: Scheduler
  /** What was read from the bodies so far, by node id. */
  scanned: Map<string, Scanned>
}

const relationId = (schema: string, name: string) => `relation:${schema}.${name}`
const routineId = (schema: string, name: string) => `routine:${schema}.${name}`
const triggerId = (schema: string, table: string, name: string) =>
  `trigger:${schema}.${table}:${name}`

/** The relations of the catalog, and the foreign tables it does not list. */
function relationNodes(data: WorkflowData): WorkflowNode[] {
  const { catalog } = data
  const detail = (kind: string) =>
    kind === 'r'
      ? 'table'
      : kind === 'p'
        ? 'partitioned table'
        : kind === 'v'
          ? 'view'
          : kind === 'm'
            ? 'materialized view'
            : 'relation'
  const views = new Map(catalog.views.map((v) => [`${v.schema}.${v.name}`, v]))
  const nodes = catalog.tables.map((table) => {
    const view = views.get(`${table.schema}.${table.name}`)
    return {
      id: relationId(table.schema, table.name),
      kind: 'relation' as const,
      title: table.name,
      name: `${table.schema}.${table.name}`,
      schema: table.schema,
      detail: detail(table.kind),
      owner: table.owner,
      facts: [
        ...(table.rls ? ['row security'] : []),
        ...(table.keeps_versions ? ['row history'] : []),
        ...(view && view.kind === 'm' && !view.populated ? ['not populated'] : []),
      ],
      definition: view?.definition ?? null,
      comment: table.comment,
      takes: null,
      gives: null,
      system: table.system,
      can: { alter: table.can_alter, run: table.can_select },
      opaque: false,
      status: null,
    }
  })
  const foreign = data.foreignTables.map((table) => ({
    id: relationId(table.schema, table.name),
    kind: 'relation' as const,
    title: table.name,
    name: `${table.schema}.${table.name}`,
    schema: table.schema,
    detail: 'foreign table',
    owner: table.owner,
    facts: [`server ${table.server}`],
    definition: null,
    comment: null,
    takes: null,
    gives: null,
    system: false,
    can: { alter: false, run: false },
    opaque: false,
    status: null,
  }))
  return [...nodes, ...foreign]
}

/** The routines, the triggers, the publications, the subscriptions and the event triggers. */
function objectNodes(data: WorkflowData): WorkflowNode[] {
  const { catalog } = data
  const routines = catalog.routines.map((routine) => ({
    id: routineId(routine.schema, routine.name),
    kind: 'routine' as const,
    title: routine.name,
    name: routine.signature,
    schema: routine.schema,
    detail: routine.kind ?? 'function',
    owner: routine.owner,
    facts: [
      routine.language,
      ...(routine.security_definer ? ['SECURITY DEFINER'] : []),
      ...(routine.volatility && routine.volatility !== 'volatile' ? [routine.volatility] : []),
    ],
    definition: routine.body ?? null,
    comment: routine.comment,
    takes: routine.arguments || null,
    gives: routine.returns,
    system: false,
    can: { alter: routine.can_alter, run: routine.can_execute },
    opaque: !routine.body,
    status: null,
  }))
  const triggers = catalog.triggers.map((trigger) => ({
    id: triggerId(trigger.schema, trigger.table, trigger.name),
    kind: 'trigger' as const,
    title: trigger.name,
    name: `${trigger.schema}.${trigger.table}: ${trigger.name}`,
    schema: trigger.schema,
    detail: 'trigger',
    owner: null,
    facts: [`on ${trigger.table}`],
    definition: trigger.definition,
    comment: null,
    takes: null,
    gives: null,
    system: false,
    can: {
      alter: !!catalog.tables.find((t) => t.schema === trigger.schema && t.name === trigger.table)
        ?.can_alter,
      run: false,
    },
    opaque: false,
    status: trigger.enabled ? 'enabled' : 'disabled',
  }))
  const publications = data.publications.map((publication) => ({
    id: `publication:${publication.name}`,
    kind: 'publication' as const,
    title: publication.name,
    name: publication.name,
    schema: null,
    detail: 'publication',
    owner: publication.owner,
    facts: [
      publication.puballtables ? 'all tables' : `${publication.tables} tables`,
      ...(publication.pubinsert ? ['insert'] : []),
      ...(publication.pubupdate ? ['update'] : []),
      ...(publication.pubdelete ? ['delete'] : []),
    ],
    definition: null,
    comment: null,
    takes: null,
    gives: null,
    system: false,
    can: { alter: false, run: false },
    opaque: false,
    status: null,
  }))
  const subscriptions = data.subscriptions.map((subscription) => ({
    id: `subscription:${subscription.name}`,
    kind: 'subscription' as const,
    title: subscription.name,
    name: subscription.name,
    schema: null,
    detail: 'subscription',
    owner: subscription.owner,
    facts: subscription.publications.map((name) => `of ${name}`),
    definition: null,
    comment: null,
    takes: null,
    gives: null,
    system: false,
    can: { alter: false, run: false },
    opaque: false,
    status: subscription.enabled ? 'enabled' : 'disabled',
  }))
  const events = data.eventTriggers.map((trigger) => ({
    id: `event trigger:${trigger.name}`,
    kind: 'event trigger' as const,
    title: trigger.name,
    name: trigger.name,
    schema: null,
    detail: 'event trigger',
    owner: trigger.owner,
    facts: [trigger.event],
    definition: null,
    comment: null,
    takes: null,
    gives: null,
    system: false,
    can: { alter: false, run: false },
    opaque: false,
    status: trigger.enabled ? 'enabled' : 'disabled',
  }))
  return [...routines, ...triggers, ...publications, ...subscriptions, ...events]
}

/** The jobs, and what their last run said. */
function jobNodes(data: WorkflowData): WorkflowNode[] {
  const last = new Map<number, string>()
  for (const run of data.scheduler.runs) if (!last.has(run.jobid)) last.set(run.jobid, run.status)
  return data.scheduler.jobs.map((job: JobInfo) => ({
    id: `job:${job.jobid}`,
    kind: 'job' as const,
    title: job.name ?? `job ${job.jobid}`,
    name: job.name ?? String(job.jobid),
    schema: null,
    detail: 'job',
    owner: job.username,
    facts: [job.schedule, ...(job.active ? [] : ['paused'])],
    definition: job.command,
    comment: null,
    takes: null,
    gives: null,
    system: false,
    can: { alter: true, run: true },
    opaque: false,
    status: last.get(job.jobid) ?? 'never run',
  }))
}

/**
 * What a name in a body means here: a relation or a routine of the catalog, by its qualified
 * name, by its bare name in the schema the body was written in, or by its bare name alone.
 * A name that means nothing the caller may see means nothing, and is not drawn.
 */
function meaning(
  name: string,
  schema: string | null,
  nodes: Map<string, WorkflowNode>
): WorkflowNode | undefined {
  const bare = name.replace(/"/g, '')
  const parts = bare.split('.')
  const pair: [string, string] | null =
    parts.length >= 2
      ? [parts[parts.length - 2] as string, parts[parts.length - 1] as string]
      : schema
        ? [schema, bare]
        : null
  if (pair) {
    const relation = nodes.get(relationId(pair[0], pair[1]))
    if (relation) return relation
    const routine = nodes.get(routineId(pair[0], pair[1]))
    if (routine) return routine
  }
  // A bare name in the search path: whatever of that name the caller may see.
  return [...nodes.values()].find(
    (node) => (node.kind === 'relation' || node.kind === 'routine') && node.title === bare
  )
}

const split = (qualified: string): [string, string] => {
  const at = qualified.lastIndexOf('.')
  return [qualified.slice(0, at), qualified.slice(at + 1)]
}

/** The edges: what PostgreSQL records, what a person declared, and what a body was read to say. */
function edgesOf(data: WorkflowData, nodes: Map<string, WorkflowNode>): WorkflowEdge[] {
  const edges = new Map<string, WorkflowEdge>()
  const add = (
    from: string | undefined,
    to: string | undefined,
    kind: string,
    source: EdgeSource
  ) => {
    if (!from || !to || from === to || !nodes.has(from) || !nodes.has(to)) return
    const id = `${from}->${to}:${kind}:${source}`
    if (!edges.has(id)) edges.set(id, { id, from, to, kind, source })
  }
  // A trigger is named within its table, so one name may be on two tables of a schema. An
  // edge names the trigger and not its table: it is the edge of each trigger of that name
  // whose own table or function it ends at.
  const signatures = new Map(
    [...nodes.values()]
      .filter((node) => node.kind === 'routine')
      .map((node) => [node.name, node.id])
  )
  const triggersOf = (schema: string | null, name: string, to: string | undefined) =>
    data.catalog.triggers
      .filter(
        (trigger) =>
          trigger.schema === schema &&
          trigger.name === name &&
          (to === relationId(trigger.schema, trigger.table) ||
            to === signatures.get(trigger.function))
      )
      .map((trigger) => triggerId(trigger.schema, trigger.table, trigger.name))
  for (const edge of data.recorded) {
    const to =
      edge.to_kind === 'relation'
        ? relationId(edge.to_schema as string, edge.to_name)
        : edge.to_kind === 'routine'
          ? routineId(edge.to_schema as string, edge.to_name)
          : `${edge.to_kind}:${edge.to_name}`
    const from =
      edge.from_kind === 'relation'
        ? [relationId(edge.from_schema as string, edge.from_name)]
        : edge.from_kind === 'trigger'
          ? triggersOf(edge.from_schema, edge.from_name, to)
          : [`${edge.from_kind}:${edge.from_name}`]
    for (const one of from) add(one, to, edge.kind, 'recorded')
  }
  for (const edge of data.declared) {
    const from = [...nodes.values()].find(
      (node) => node.kind === 'routine' && node.name === edge.routine
    )?.id
    const to =
      edge.target_kind === 'relation'
        ? nodes.get(relationId(...split(edge.target)))?.id
        : [...nodes.values()].find((node) => node.kind === 'routine' && node.name === edge.target)
            ?.id
    add(from, to, edge.kind, 'declared')
  }
  for (const [id, scanned] of data.scanned) {
    const node = nodes.get(id)
    if (!node) continue
    for (const reference of scanned.references) {
      const target = meaning(reference.name, node.schema, nodes)
      if (target) add(id, target.id, reference.kind, 'parsed')
    }
  }
  return [...edges.values()]
}

/** The workflow as it is drawn, from everything the page read. */
export function workflowOf(data: WorkflowData): WorkflowModel {
  const all = [...relationNodes(data), ...objectNodes(data), ...jobNodes(data)]
  const nodes = new Map(all.map((node) => [node.id, node]))
  // A body that was read says whether it hides what it touches.
  for (const [id, scanned] of data.scanned) {
    const node = nodes.get(id)
    if (node) node.opaque = scanned.opaque
  }
  return { nodes: [...nodes.values()], edges: edgesOf(data, nodes) }
}

/**
 * A flow: one thing that starts, and everything it leads to. Nothing here is a thing the
 * platform keeps — a flow is a reading of the graph — and a node may belong to as many flows
 * as lead to it. The flows that start by themselves are the ones a person made; the rest are
 * routines nothing is known to start, which the administration offers to set up.
 */
export interface Flow {
  /** The node the flow starts at. */
  root: WorkflowNode
  /** The root, everything it leads to, and the edges between them. */
  model: WorkflowModel
  /** How many steps there are after the root. */
  steps: number
  /** Something starts it by itself: a job, a trigger, an event trigger, a subscription. */
  started: boolean
}

/** The kinds of node that start something by themselves. */
export const entryKinds: NodeKind[] = ['job', 'trigger', 'event trigger', 'subscription']

/** A node, and every node that follows it: what a flow of that node is made of. */
export function downstreamOf(model: WorkflowModel, id: string): Set<string> {
  const near = new Set<string>([id])
  const waiting = [id]
  while (waiting.length > 0) {
    const at = waiting.pop() as string
    for (const edge of model.edges) {
      if (edge.from !== at || near.has(edge.to)) continue
      near.add(edge.to)
      waiting.push(edge.to)
    }
  }
  return near
}

/**
 * The flow that starts at a node: that node and everything it leads to. A trigger's own
 * table is what starts it, and not a step it leads to: the trigger says "on audience_tags"
 * itself. So the table is left out where the flow touches it in no other way, and where it
 * does — the trigger's function reads it — only the line from the trigger to it is.
 */
export function flowOf(model: WorkflowModel, id: string): Flow | null {
  const root = model.nodes.find((node) => node.id === id)
  if (!root) return null
  const keep = downstreamOf(model, id)
  let edges = model.edges.filter((edge) => keep.has(edge.from) && keep.has(edge.to))
  if (root.kind === 'trigger') {
    for (const fired of edges.filter((edge) => edge.from === id && edge.kind === 'fires')) {
      const rest = edges.filter((edge) => edge !== fired)
      const alone = !rest.some((edge) => edge.from === fired.to || edge.to === fired.to)
      // The table stays where it is, with its other lines, if it is still led to by them.
      if (!alone && !downstreamOf({ nodes: model.nodes, edges: rest }, id).has(fired.to)) continue
      if (alone) keep.delete(fired.to)
      edges = rest
    }
  }
  return {
    root,
    model: { nodes: model.nodes.filter((node) => keep.has(node.id)), edges },
    steps: keep.size - 1,
    started: entryKinds.includes(root.kind),
  }
}

/**
 * Every flow there is to read: what starts by itself, and then each routine nothing
 * starts. Each is named by its root, so that a list of them reads as a list of what runs.
 */
export function flowsOf(model: WorkflowModel): Flow[] {
  const entries = model.nodes.filter((node) => entryKinds.includes(node.kind))
  const reached = new Set<string>()
  for (const entry of entries) for (const id of downstreamOf(model, entry.id)) reached.add(id)
  const unstarted = model.nodes.filter((node) => node.kind === 'routine' && !reached.has(node.id))
  const byTitle = (one: WorkflowNode, other: WorkflowNode) => one.title.localeCompare(other.title)
  return [...[...entries].sort(byTitle), ...[...unstarted].sort(byTitle)].map(
    (node) => flowOf(model, node.id) as Flow
  )
}

/**
 * When a flow starts, in words: a job at its times, a trigger when its table's rows change,
 * an event trigger on its event, a subscription of its publications — and a routine nothing
 * starts says so.
 */
export function startsOf(node: WorkflowNode): string {
  if (node.kind === 'job') return `at ${node.facts[0] ?? 'no time'}`
  if (node.kind === 'trigger') {
    const when = whenOf(node.definition)
    return `${when ? `${when} ` : ''}${node.facts[0] ?? ''}`.trim()
  }
  if (node.kind === 'event trigger') return `on ${node.facts[0] ?? 'an event'}`
  if (node.kind === 'subscription') return node.facts.join(', ') || 'of nothing'
  return 'nothing starts it'
}

/**
 * Why each step of a flow is in it, in a line: what starts the flow says when, and every
 * other step says what led to it — "Called by place", "Read by place_tag and 1 more". The
 * cards say it themselves, so the lines between them need no words.
 */
export function reasonsOf(flow: Flow): Map<string, string> {
  const said = (words: string) => words.charAt(0).toUpperCase() + words.slice(1)
  const reasons = new Map<string, string>([[flow.root.id, said(startsOf(flow.root))]])
  for (const node of flow.model.nodes) {
    if (node.id === flow.root.id) continue
    const led = linksOf(flow.model, node.id).filter((link) => !link.out)
    const first = led[0]
    if (!first) continue
    const more = new Set(led.map((link) => link.other.id)).size - 1
    reasons.set(
      node.id,
      said(`${first.how} ${first.other.title}${more > 0 ? ` and ${more} more` : ''}`)
    )
  }
  return reasons
}

/** The nodes a node touches, and the ones that touch it: what a focus keeps in sight. */
export function neighboursOf(model: WorkflowModel, id: string): Set<string> {
  const near = new Set<string>([id])
  for (const edge of model.edges) {
    if (edge.from === id) near.add(edge.to)
    if (edge.to === id) near.add(edge.from)
  }
  return near
}

/** How an edge came to be known, in words a reader need not look up. */
export const knownBy: Record<EdgeSource, string> = {
  recorded: 'known to PostgreSQL',
  declared: 'added by hand',
  parsed: 'read from its code',
}

/** An edge as its far end reads it: a table is read by a view, a function is called by a trigger. */
const inward: Record<string, string> = {
  reads: 'read by',
  writes: 'written by',
  calls: 'called by',
  fires: 'fires',
  publishes: 'published by',
}

/** An edge as the node it starts from reads it. */
const outward: Record<string, string> = { fires: 'fires on' }

/** One thing a node touches, or that touches it: how, in words, and what. */
export interface Link {
  edge: WorkflowEdge
  other: WorkflowNode
  /** "reads", "called by": the edge, said from this node's side. */
  how: string
  /** The edge starts at this node: something it uses, not something that uses it. */
  out: boolean
}

/** What a node touches and what touches it, said from its own side. */
export function linksOf(model: WorkflowModel, id: string): Link[] {
  const nodes = new Map(model.nodes.map((node) => [node.id, node]))
  const links: Link[] = []
  for (const edge of model.edges) {
    const out = edge.from === id
    if (!out && edge.to !== id) continue
    const other = nodes.get(out ? edge.to : edge.from)
    if (!other) continue
    const how = out
      ? (outward[edge.kind] ?? edge.kind)
      : (inward[edge.kind] ?? `${edge.kind}, from`)
    links.push({ edge, other, how, out })
  }
  return links
}

/**
 * When a trigger fires, in words: "before insert or update". Read from its definition, as
 * PostgreSQL writes it; a definition that is not written so says nothing.
 */
export function whenOf(definition: string | null): string {
  const found = /\b(BEFORE|AFTER|INSTEAD OF)\s+(.+?)\s+ON\s/is.exec(definition ?? '')
  return found ? `${found[1]} ${found[2]}`.replace(/\s+/g, ' ').toLowerCase() : ''
}
