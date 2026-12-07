import { Badge, Button, Group, Select, Table, Tabs, Text, TextInput } from '@mantine/core'
import {
  Background,
  type Connection,
  Controls,
  MarkerType,
  MiniMap,
  type NodeChangeset,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useReactFlow,
  type Edge,
} from '@xyflow/react'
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
import { useEffect, useMemo, useState } from 'react'
import { tell, useRead } from '../app/read.ts'
import { propose } from '../change/change.ts'
import { DangerButton } from '../ui/controls.tsx'
import { useSession } from '../session/session.ts'
import { DiagramArea } from '../ui/Frame.tsx'
import { Loading, Page } from '../ui/Page.tsx'
import { BuildTab } from './BuildTab.tsx'
import { Builder } from './Builder.tsx'
import { NodePanel } from './Panel.tsx'
import { type BuildContext, type BuildRequest, wireOf } from './build.ts'
import { layoutOf, type WorkflowLayout } from './layout.ts'
import { neighboursOf, workflowOf, type WorkflowModel, type WorkflowNode } from './model.ts'
import { Focus, nodeTypes, type WorkflowFlowNode } from '../ui/workflow/nodes.tsx'
import { deleteLayoutStatements, saveLayoutStatements, updateLayoutStatements } from './actions.ts'

/** The tabs of the page, and what each shows. */
const tabs = [
  { value: 'graph', label: 'Graph' },
  { value: 'build', label: 'Build' },
  { value: 'jobs', label: 'Jobs' },
  { value: 'runs', label: 'Runs' },
  { value: 'routines', label: 'Routines' },
] as const

/** What a saved layout holds: where each node sits. */
interface SavedDrawing {
  nodes?: Record<string, { x: number; y: number }>
}

const drawingOf = (layout: WorkflowLayoutRow | undefined): SavedDrawing =>
  (layout?.definition ?? {}) as SavedDrawing

/**
 * The workflow: what runs, and what it touches. The nodes are what PostgreSQL holds; the
 * edges are what PostgreSQL records, what a person declared and what a body was read to say
 * — and the page says which is which. What may be done to a node is in its drawer, what may
 * be made is in the builder — from the Build tab, from a node, or by dragging from one card
 * to another — and every statement is shown before it runs.
 */
export function WorkflowPage() {
  const search = useSearch({ from: '/workflow' }) as { tab?: string; node?: string; focus?: string }
  const navigate = useNavigate()
  const tab = tabs.some((one) => one.value === search.tab) ? (search.tab as string) : 'graph'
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
  const [scanned, setScanned] = useState<Map<string, Scanned>>(new Map())
  const [reading, setReading] = useState(false)
  const [drawn, setDrawn] = useState<WorkflowLayout | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const [moved, setMoved] = useState<{
    of: WorkflowLayout | null
    nodes: Record<string, { x: number; y: number }>
  } | null>(null)
  const [building, setBuilding] = useState<BuildRequest | null>(null)
  const model = useMemo(
    () => (read.data ? workflowOf({ ...read.data, catalog, scanned }) : null),
    [read.data, catalog, scanned]
  )
  // The graph is laid out by ELK, once for each model; a saved layout may say where the
  // nodes sit instead.
  useEffect(() => {
    if (!model) return
    let live = true
    setDrawn(null)
    layoutOf(model).then((laid) => {
      if (live) setDrawn(laid)
    })
    return () => {
      live = false
    }
  }, [model])
  const saved = read.data?.layouts.find((layout) => layout.id === chosen)
  const layout = useMemo<WorkflowLayout | null>(
    () =>
      saved
        ? {
            nodes: drawingOf(saved).nodes ?? {},
            width: drawn?.width ?? 0,
            height: drawn?.height ?? 0,
          }
        : drawn,
    [saved, drawn]
  )
  // A drawing the reader has moved cards in is their own, until the layout it was made on
  // is replaced by another.
  const positions = moved?.of === layout ? moved.nodes : (layout?.nodes ?? {})
  const scheduler = read.data?.scheduler
  const context = useMemo<BuildContext>(
    () => ({ signed, scheduler: scheduler ?? none }),
    [signed, scheduler]
  )
  const go = (next: { tab?: string; node?: string; focus?: string }) =>
    navigate({ to: '/workflow', search: { ...search, ...next }, replace: true })
  /** The bodies are read on demand: the parser is fetched here, and not with the pages. */
  const readBodies = async () => {
    if (!model || reading) return
    setReading(true)
    try {
      const { scan } = await import('@platform/core/workflow')
      const next = new Map(scanned)
      for (const node of model.nodes) {
        if (!node.definition || next.has(node.id)) continue
        next.set(node.id, scan(node.definition))
      }
      setScanned(next)
    } finally {
      setReading(false)
    }
  }
  if (read.isPending) return <Loading />
  if (!model || !read.data) return <Page title="Workflow">Nothing was read.</Page>
  const node = search.node ? (model.nodes.find((one) => one.id === search.node) ?? null) : null
  /** Dragging from one card to another: what the pair would make, as a form or as statements. */
  const wire = (connection: Connection) => {
    const from = model.nodes.find((one) => one.id === connection.source)
    const to = model.nodes.find((one) => one.id === connection.target)
    if (!from || !to) return
    const made = wireOf(from, to)
    if (!made) {
      tell(`Nothing is made by wiring a ${from.detail} to a ${to.detail}.`)
      return
    }
    if (made.build) setBuilding({ build: made.build, draft: made.draft })
    else if (made.statements)
      propose({ title: made.title, statements: made.statements, model: made.model })
  }
  return (
    <Page
      title="Workflow"
      description="What runs, and what it touches: recorded by PostgreSQL, declared by a person, or read from a body."
      actions={
        <>
          <Button variant="filled" onClick={() => setBuilding({})}>
            Build
          </Button>
          <Button loading={reading} variant="default" onClick={() => void readBodies()}>
            Read the bodies
          </Button>
        </>
      }
      full
    >
      <Tabs value={tab} onChange={(value) => go({ tab: value ?? 'graph' })}>
        <Tabs.List>
          {tabs.map((one) => (
            <Tabs.Tab key={one.value} value={one.value}>
              {one.label}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        <Tabs.Panel value="graph" pt="sm">
          <Layouts
            layouts={read.data.layouts}
            chosen={chosen}
            positions={positions}
            onChoose={setChosen}
          />
          {layout ? (
            <Graph
              model={model}
              layout={layout}
              focus={search.focus ?? null}
              onFocus={(id) => go({ focus: id ?? undefined })}
              onOpen={(id) => go({ node: id })}
              onWire={wire}
              onMoved={(nodes) => setMoved({ of: layout, nodes })}
            />
          ) : (
            <Loading />
          )}
        </Tabs.Panel>
        <Tabs.Panel value="build" pt="sm">
          <BuildTab context={context} model={model} onBuild={setBuilding} />
        </Tabs.Panel>
        <Tabs.Panel value="jobs" pt="sm">
          <Jobs
            model={model}
            installed={read.data.scheduler.installed}
            refused={read.data.scheduler.refused}
            onOpen={(id) => go({ node: id })}
          />
        </Tabs.Panel>
        <Tabs.Panel value="runs" pt="sm">
          <Runs runs={read.data.scheduler.runs} model={model} onOpen={(id) => go({ node: id })} />
        </Tabs.Panel>
        <Tabs.Panel value="routines" pt="sm">
          <Routines model={model} onOpen={(id) => go({ node: id })} />
        </Tabs.Panel>
      </Tabs>
      <NodePanel
        node={node}
        edges={model.edges}
        declared={read.data.declared}
        onBuild={setBuilding}
        onClose={() => go({ node: undefined })}
      />
      {building && (
        <Builder request={building} context={context} onClose={() => setBuilding(null)} />
      )}
    </Page>
  )
}

/** The scheduler of a page that has read nothing yet: none, and nothing to schedule. */
const none: Scheduler = { installed: false, readable: false, refused: null, jobs: [], runs: [] }

/** The graph itself: drawn by React Flow from where ELK, or a saved layout, put the nodes. */
function Graph(props: {
  model: WorkflowModel
  layout: WorkflowLayout
  focus: string | null
  onFocus: (id: string | null) => void
  onOpen: (id: string) => void
  onWire: (connection: Connection) => void
  onMoved: (positions: Record<string, { x: number; y: number }>) => void
}) {
  return (
    <DiagramArea>
      <ReactFlowProvider>
        <Flow {...props} />
      </ReactFlowProvider>
    </DiagramArea>
  )
}

function Flow(props: {
  model: WorkflowModel
  layout: WorkflowLayout
  focus: string | null
  onFocus: (id: string | null) => void
  onOpen: (id: string) => void
  onWire: (connection: Connection) => void
  onMoved: (positions: Record<string, { x: number; y: number }>) => void
}) {
  const { fitView } = useReactFlow()
  const ready = useNodesInitialized()
  useEffect(() => {
    if (ready) void fitView({ padding: 0.08, maxZoom: 1, duration: 0 })
  }, [ready, fitView])
  const near = useMemo(
    () => (props.focus ? neighboursOf(props.model, props.focus) : null),
    [props.model, props.focus]
  )
  const made = useMemo<WorkflowFlowNode[]>(
    () =>
      props.model.nodes.map((node) => ({
        id: node.id,
        type: 'workflow' as const,
        position: props.layout.nodes[node.id] ?? { x: 0, y: 0 },
        data: { node },
      })),
    [props.model, props.layout]
  )
  // The cards are the reader's to move: where they leave them is what a saved layout keeps.
  const [nodes, setNodes] = useState(made)
  useEffect(() => setNodes(made), [made])
  const onNodesChange = (changes: NodeChangeset<WorkflowFlowNode>) =>
    setNodes((current) => changes.applyTo(current))
  const edges = useMemo<Edge[]>(
    () =>
      props.model.edges.map((edge) => {
        const away = !!near && !(near.has(edge.from) && near.has(edge.to))
        return {
          id: edge.id,
          source: edge.from,
          target: edge.to,
          label: edge.kind,
          type: 'smoothstep',
          style: {
            strokeDasharray:
              edge.source === 'parsed' ? '6 4' : edge.source === 'declared' ? '2 4' : undefined,
            opacity: away ? 0.12 : 1,
          },
          markerEnd: { type: MarkerType.ArrowClosed },
        }
      }),
    [props.model, near]
  )
  return (
    <Focus.Provider value={{ focus: props.focus, near }}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onNodeDragStop={() =>
          props.onMoved(Object.fromEntries(nodes.map((one) => [one.id, one.position])))
        }
        onConnect={props.onWire}
        onNodeClick={(_event, node) => props.onOpen(node.id)}
        onNodeMouseEnter={(_event, node) => props.onFocus(node.id)}
        onNodeMouseLeave={() => props.onFocus(null)}
        proOptions={{ hideAttribution: true }}
      >
        <Background />
        <Controls showInteractive={false} />
        <MiniMap pannable zoomable />
      </ReactFlow>
    </Focus.Provider>
  )
}

/** The layouts of the graph: the ways it is drawn, saved under a name and shared. */
function Layouts(props: {
  layouts: WorkflowLayoutRow[]
  chosen: string | null
  positions: Record<string, { x: number; y: number }>
  onChoose: (id: string | null) => void
}) {
  const [name, setName] = useState('')
  const saved = props.layouts.find((layout) => layout.id === props.chosen)
  const definition = { nodes: props.positions }
  return (
    <>
      <Group gap="xs" mb="sm" align="flex-end">
        <Select
          label="Layout"
          placeholder="Laid out"
          clearable
          value={props.chosen}
          data={props.layouts.map((layout) => ({
            value: layout.id,
            label: layout.shared_with ? `${layout.name} · ${layout.shared_with}` : layout.name,
          }))}
          onChange={(id) => props.onChoose(id ?? null)}
        />
        <TextInput
          label="Save this drawing as"
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
        />
        <Button
          disabled={!name}
          onClick={() =>
            propose({
              title: 'Save the layout',
              statements: saveLayoutStatements(name, null, definition),
            })
          }
        >
          Save
        </Button>
        {saved && (
          <>
            <Button
              onClick={() =>
                propose({
                  title: 'Save over the layout',
                  statements: updateLayoutStatements(saved.id, saved.version, definition),
                })
              }
            >
              Update {saved.name}
            </Button>
            <DangerButton
              onClick={() =>
                propose({
                  title: 'Take the layout away',
                  statements: deleteLayoutStatements(saved.id, saved.version),
                })
              }
            >
              Drop {saved.name}
            </DangerButton>
          </>
        )}
      </Group>
      <Text size="sm" c="dimmed" mb="sm">
        Drag a card to move it, and from its right-hand dot to another card to wire the two
        together. What you move is what a layout saves.
      </Text>
    </>
  )
}

/** The jobs, as their owners may see them. */
function Jobs(props: {
  model: WorkflowModel
  installed: boolean
  refused: string | null
  onOpen: (id: string) => void
}) {
  const jobs = props.model.nodes.filter((node) => node.kind === 'job')
  if (!props.installed)
    return (
      <Text c="dimmed">
        This server has no scheduler, so no job runs here. The image preloads pg_cron unless it is
        started with PLATFORM_PG_CRON=0.
      </Text>
    )
  if (props.refused)
    return (
      <Text c="dimmed">
        The scheduler is installed, and its jobs are not yours to read: {props.refused}
      </Text>
    )
  return (
    <Table withTableBorder aria-label="Jobs">
      <Table.Thead>
        <Table.Tr>
          <Table.Th>Job</Table.Th>
          <Table.Th>Schedule</Table.Th>
          <Table.Th>Owner</Table.Th>
          <Table.Th>Last run</Table.Th>
          <Table.Th>Command</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {jobs.map((job) => (
          <Table.Tr key={job.id}>
            <Table.Td>
              <Button variant="subtle" onClick={() => props.onOpen(job.id)}>
                {job.title}
              </Button>
            </Table.Td>
            <Table.Td>{job.facts[0]}</Table.Td>
            <Table.Td>{job.owner}</Table.Td>
            <Table.Td>
              <Badge color={job.status === 'failed' ? 'red' : 'gray'}>{job.status}</Badge>
            </Table.Td>
            <Table.Td>
              <Text ff="monospace" truncate maw={420}>
                {job.definition}
              </Text>
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  )
}

/** The runs of the jobs, newest first. */
function Runs(props: {
  runs: {
    jobid: number
    runid: number
    status: string
    start_time: string
    end_time: string | null
    return_message: string | null
  }[]
  model: WorkflowModel
  onOpen: (id: string) => void
}) {
  if (props.runs.length === 0)
    return <Text c="dimmed">No run has been recorded for a job you may see.</Text>
  return (
    <Table withTableBorder aria-label="Runs">
      <Table.Thead>
        <Table.Tr>
          <Table.Th>Job</Table.Th>
          <Table.Th>Status</Table.Th>
          <Table.Th>Started</Table.Th>
          <Table.Th>Ended</Table.Th>
          <Table.Th>Said</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {props.runs.map((run) => {
          const job = props.model.nodes.find((node) => node.id === `job:${run.jobid}`)
          return (
            <Table.Tr key={run.runid}>
              <Table.Td>
                {job ? (
                  <Button variant="subtle" onClick={() => props.onOpen(job.id)}>
                    {job.title}
                  </Button>
                ) : (
                  run.jobid
                )}
              </Table.Td>
              <Table.Td>
                <Badge color={run.status === 'failed' ? 'red' : 'teal'}>{run.status}</Badge>
              </Table.Td>
              <Table.Td>{run.start_time}</Table.Td>
              <Table.Td>{run.end_time}</Table.Td>
              <Table.Td>
                <Text truncate maw={420}>
                  {run.return_message}
                </Text>
              </Table.Td>
            </Table.Tr>
          )
        })}
      </Table.Tbody>
    </Table>
  )
}

/** The routines: what calls them, and what they touch. */
function Routines(props: { model: WorkflowModel; onOpen: (id: string) => void }) {
  const routines = props.model.nodes.filter((node) => node.kind === 'routine')
  const touches = (node: WorkflowNode) =>
    props.model.edges
      .filter((edge) => edge.from === node.id || edge.to === node.id)
      .map((edge) => `${edge.kind} ${edge.from === node.id ? edge.to : edge.from} (${edge.source})`)
      .join(', ')
  return (
    <Table withTableBorder aria-label="Routines">
      <Table.Thead>
        <Table.Tr>
          <Table.Th>Routine</Table.Th>
          <Table.Th>Kind</Table.Th>
          <Table.Th>Owner</Table.Th>
          <Table.Th>Touches</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {routines.map((routine) => (
          <Table.Tr key={routine.id}>
            <Table.Td>
              <Button variant="subtle" onClick={() => props.onOpen(routine.id)}>
                {routine.name}
              </Button>
            </Table.Td>
            <Table.Td>{routine.detail}</Table.Td>
            <Table.Td>{routine.owner}</Table.Td>
            <Table.Td>
              <Text truncate maw={520}>
                {touches(routine) || 'nothing known'}
              </Text>
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  )
}
