import { Button, Tabs } from '@mantine/core'
import type { Connection } from '@xyflow/react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import {
  declaredEdges as readDeclared,
  eventTriggers as readEventTriggers,
  foreignTables as readForeignTables,
  publications as readPublications,
  recordedEdges as readRecorded,
  scheduler as readScheduler,
  subscriptions as readSubscriptions,
  workflowLayouts as readLayouts,
  type Scheduler,
  type WorkflowLayoutRow,
} from '@platform/core'
import type { Scanned } from '@platform/core/workflow'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { tell, useRead } from '../app/read.ts'
import { propose } from '../change/change.ts'
import { useSession } from '../session/session.ts'
import { Empty, Loading, Page } from '../ui/Page.tsx'
import { Board } from '../ui/workflow/board.tsx'
import { WorkflowLegend } from '../ui/workflow/nodes.tsx'
import { actionsOf } from './acts.tsx'
import { Builder } from './Builder.tsx'
import { type BuildContext, type BuildRequest, buildsAfter, wireOf } from './build.ts'
import { FlowHead, FlowRail } from './Flows.tsx'
import { gapsOf } from './gaps.ts'
import { Graph, GraphBar } from './Graph.tsx'
import { type Direction, layoutOf, type WorkflowLayout } from './layout.ts'
import { Functions, History } from './Lists.tsx'
import {
  flowOf,
  flowsOf,
  type Flow,
  schemasOf,
  shownOf,
  type WorkflowModel,
  type WorkflowNode,
  workflowOf,
} from './model.ts'
import { NodePanel } from './Panel.tsx'

/** The tabs of the page, and what each shows. */
const tabs = [
  { value: 'flows', label: 'Flows' },
  { value: 'map', label: 'Map' },
  { value: 'functions', label: 'Functions' },
  { value: 'history', label: 'Run history' },
] as const

/** What a saved layout holds: where each node sits. */
interface SavedDrawing {
  nodes?: Record<string, { x: number; y: number }>
}

const drawingOf = (layout: WorkflowLayoutRow | undefined): SavedDrawing =>
  (layout?.definition ?? {}) as SavedDrawing

/** No body read yet: what the model is first made with, to find the bodies there are to read. */
const unread = new Map<string, Scanned>()

/** Nothing drawn: what a flow that has no steps is drawn as, and what an empty map is. */
const nothing: WorkflowModel = { nodes: [], edges: [] }

/**
 * The workflow: what runs, and what it touches. The page starts with the flows — each
 * thing that starts by itself, and the steps it leads to — drawn from the top down as the
 * steps they are, with the details of a step beside them. A step's own button adds what may
 * follow it, already filled in from it. The map draws the same things all at once, across,
 * with what a name or a schema narrows it to; Functions and Run history are the same things
 * as lists. The nodes are what PostgreSQL holds; the edges are what PostgreSQL records,
 * what a person added by hand and what was read from a body, and the legend says which is
 * which. Every statement is shown before it runs.
 */
export function WorkflowPage() {
  const search = useSearch({ from: '/workflow' }) as {
    tab?: string
    flow?: string
    node?: string
    focus?: string
  }
  const navigate = useNavigate()
  const tab = tabs.some((one) => one.value === search.tab) ? (search.tab as string) : 'flows'
  const read = useRead(['workflow'], async (signed) => ({
    recorded: await readRecorded(signed.db),
    declared: await readDeclared(signed.db),
    publications: await readPublications(signed.db),
    subscriptions: await readSubscriptions(signed.db),
    eventTriggers: await readEventTriggers(signed.db),
    foreignTables: await readForeignTables(signed.db),
    scheduler: await readScheduler(signed.db),
    layouts: await readLayouts(signed.db),
  }))
  const signed = useSession()
  const { catalog } = signed
  const [scanned, setScanned] = useState<Map<string, Scanned> | null>(null)
  const [drawn, setDrawn] = useState<WorkflowLayout | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [all, setAll] = useState(false)
  const [schema, setSchema] = useState<string | null>(null)
  const [moved, setMoved] = useState<{
    of: WorkflowLayout | null
    nodes: Record<string, { x: number; y: number }>
  } | null>(null)
  const [building, setBuilding] = useState<BuildRequest | null>(null)
  // The bodies are read as soon as there are any: without them most routines seem to touch
  // nothing. Only a routine's body and a job's command are read: a view's and a trigger's
  // edges PostgreSQL records. The reader is a parser of its own, fetched here and not with
  // the other pages.
  // A page that cannot fetch it draws what PostgreSQL records and what was declared.
  const data = read.data
  useEffect(() => {
    if (!data) return
    let live = true
    import('@platform/core/workflow')
      .then(({ scan }) => {
        const next = new Map<string, Scanned>()
        for (const node of workflowOf({ ...data, catalog, scanned: unread }).nodes)
          if (node.definition && (node.kind === 'routine' || node.kind === 'job'))
            next.set(node.id, scan(node.definition))
        return next
      })
      .catch(() => unread)
      .then((next) => {
        if (live) setScanned(next)
      })
    return () => {
      live = false
    }
  }, [data, catalog])
  const model = useMemo(
    () => (data && scanned ? workflowOf({ ...data, catalog, scanned }) : null),
    [data, catalog, scanned]
  )
  const flows = useMemo(() => (model ? flowsOf(model) : []), [model])
  // The flow that is open: the one the address names, or the first there is.
  const flow = useMemo<Flow | null>(() => {
    if (!model) return null
    return (search.flow ? flowOf(model, search.flow) : null) ?? flows[0] ?? null
  }, [model, flows, search.flow])
  const narrowed = useMemo(
    () => (model ? shownOf(model, { query, all, schema }) : null),
    [model, query, all, schema]
  )
  // What is drawn, and which way: the steps of the open flow run downward; the map runs
  // across, from what starts to what it touches.
  const shown = tab === 'flows' ? (flow?.model ?? nothing) : (narrowed ?? nothing)
  const direction: Direction = tab === 'flows' ? 'DOWN' : 'RIGHT'
  // The graph is laid out by ELK, once for each thing drawn; a saved layout may say where
  // the nodes sit instead.
  useEffect(() => {
    if (!shown) return
    let live = true
    layoutOf(shown, direction).then((laid) => {
      if (live) setDrawn(laid)
    })
    return () => {
      live = false
    }
  }, [shown, direction])
  const saved = data?.layouts.find((layout) => layout.id === chosen)
  // A node the saved layout knows nothing of — made since, or not drawn when it was saved —
  // sits where ELK puts it.
  const layout = useMemo<WorkflowLayout | null>(
    () =>
      saved && drawn
        ? { ...drawn, nodes: { ...drawn.nodes, ...(drawingOf(saved).nodes ?? {}) } }
        : drawn,
    [saved, drawn]
  )
  // A drawing the reader has moved cards in is their own, until the layout it was made on
  // is replaced by another.
  const positions = moved?.of === layout ? moved.nodes : (layout?.nodes ?? {})
  const scheduler = data?.scheduler
  const context = useMemo<BuildContext>(
    () => ({ signed, scheduler: scheduler ?? none }),
    [signed, scheduler]
  )
  const gaps = useMemo(() => (model ? gapsOf(context, model) : []), [context, model])
  const canAdd = useCallback(
    (node: WorkflowNode) => buildsAfter(node, context).length > 0,
    [context]
  )
  const go = (next: { tab?: string; flow?: string; node?: string; focus?: string }) =>
    navigate({ to: '/workflow', search: { ...search, ...next }, replace: true })
  if (read.isPending || (data && !model)) return <Loading />
  if (!model || !narrowed || !data) return <Page title="Workflow">Nothing was read.</Page>
  const node = search.node ? (model.nodes.find((one) => one.id === search.node) ?? null) : null
  const unwired = model.nodes.length - shownOf(model, { query: '', all: false }).nodes.length
  /** Dragging from one card to another: what the pair would make, as a form or as statements. */
  const wire = (connection: Connection) => {
    const from = model.nodes.find((one) => one.id === connection.source)
    const to = model.nodes.find((one) => one.id === connection.target)
    if (!from || !to) return
    const made = wireOf(from, to)
    if (!made) {
      tell(`A ${from.detail} cannot be connected to a ${to.detail}.`)
      return
    }
    if (made.build) setBuilding({ build: made.build, draft: made.draft })
    else if (made.statements)
      propose({ title: made.title, statements: made.statements, model: made.model })
  }
  /** A thing's details lead to the map, narrowed to it and what it is connected to. */
  const onMap = (id: string) => {
    const one = model.nodes.find((each) => each.id === id)
    if (!one) return
    setQuery(one.name)
    setSchema(null)
    go({ tab: 'map', node: undefined })
  }
  const isNarrowed = !!query.trim() || !!schema
  const panel = node && (
    <NodePanel
      node={node}
      model={model}
      declared={data.declared}
      context={context}
      gaps={gaps}
      runs={data.scheduler.runs}
      onOpen={(id) => go({ node: id })}
      onMap={tab === 'map' && query === node.name ? undefined : onMap}
      onBuild={setBuilding}
      onClose={() => go({ node: undefined })}
      headActions={tab === 'flows' && flow?.root.id === node.id}
    />
  )
  const canvas = layout ? (
    <Graph
      model={shown}
      layout={layout}
      direction={direction}
      focus={search.focus ?? null}
      selected={search.node ?? null}
      onFocus={(id) => go({ focus: id ?? undefined })}
      onOpen={(id) => go({ node: id })}
      onWire={wire}
      onMoved={(nodes) => setMoved({ of: layout, nodes })}
      onAdd={tab === 'flows' ? (after) => setBuilding({ after }) : undefined}
      canAdd={tab === 'flows' ? canAdd : undefined}
    />
  ) : (
    <Loading />
  )
  return (
    <Page
      title="Workflow"
      description="What this database does by itself, and how its tables, views and functions depend on each other."
      actions={
        <Button variant="filled" onClick={() => setBuilding({})}>
          New
        </Button>
      }
      full
    >
      <Tabs value={tab} onChange={(value) => go({ tab: value ?? 'flows', node: undefined })}>
        <Tabs.List>
          {tabs.map((one) => (
            <Tabs.Tab key={one.value} value={one.value}>
              {one.label}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        <Tabs.Panel value="flows" pt="sm">
          <Board
            rail={
              <FlowRail
                flows={flows}
                chosen={flow?.root.id ?? null}
                gaps={gaps}
                onChoose={(id) => go({ flow: id, node: id })}
              />
            }
            head={
              flow ? (
                <FlowHead flow={flow} actions={actionsOf(flow.root, context, setBuilding)} />
              ) : undefined
            }
            panel={panel}
            foot={<WorkflowLegend add />}
          >
            {flow ? (
              canvas
            ) : (
              <Empty>
                Nothing runs by itself here yet. Use New to add a scheduled job, a trigger or a
                function.
              </Empty>
            )}
          </Board>
        </Tabs.Panel>
        <Tabs.Panel value="map" pt="sm">
          <GraphBar
            query={query}
            onQuery={setQuery}
            all={all}
            onAll={setAll}
            schema={schema}
            schemas={schemasOf(model)}
            onSchema={setSchema}
            shown={narrowed.nodes.length}
            total={model.nodes.length}
            unwired={unwired}
            layouts={data.layouts}
            chosen={chosen}
            positions={positions}
            onChoose={setChosen}
          />
          {narrowed.nodes.length === 0 ? (
            <Empty>
              {isNarrowed
                ? 'Nothing matches. Clear the search or choose all schemas.'
                : 'Nothing is connected to anything else yet. Turn on “Show unconnected” to see every table and function, or use New to add something.'}
            </Empty>
          ) : (
            <Board beneath panel={panel}>
              {canvas}
            </Board>
          )}
        </Tabs.Panel>
        <Tabs.Panel value="functions" pt="md">
          <Board plain panel={panel}>
            <Functions model={model} onOpen={(id) => go({ node: id })} />
          </Board>
        </Tabs.Panel>
        <Tabs.Panel value="history" pt="md">
          <Board plain panel={panel}>
            <History scheduler={data.scheduler} model={model} onOpen={(id) => go({ node: id })} />
          </Board>
        </Tabs.Panel>
      </Tabs>
      {building && (
        <Builder request={building} context={context} onClose={() => setBuilding(null)} />
      )}
    </Page>
  )
}

/** The scheduler of a page that has read nothing yet: none, and nothing to schedule. */
const none: Scheduler = { installed: false, readable: false, refused: null, jobs: [], runs: [] }
