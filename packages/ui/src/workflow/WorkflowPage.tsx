import { Badge, Button, Table, Tabs, Text } from '@mantine/core'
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
import { useEffect, useMemo, useState } from 'react'
import { tell, useRead } from '../app/read.ts'
import { propose } from '../change/change.ts'
import { useSession } from '../session/session.ts'
import { Empty, Loading, Page } from '../ui/Page.tsx'
import { BuildTab } from './BuildTab.tsx'
import { Builder } from './Builder.tsx'
import { Graph, GraphBar } from './Graph.tsx'
import { NodePanel } from './Panel.tsx'
import { type BuildContext, type BuildRequest, wireOf } from './build.ts'
import { layoutOf, type WorkflowLayout } from './layout.ts'
import { linksOf, shownOf, workflowOf, type WorkflowModel } from './model.ts'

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

/** No body read yet: what the model is first made with, to find the bodies there are to read. */
const unread = new Map<string, Scanned>()

/**
 * The workflow: what runs, and what it touches. The nodes are what PostgreSQL holds; the
 * edges are what PostgreSQL records, what a person declared and what a body was read to say
 * — and the graph's legend says which is which. The graph draws what is wired, and the rest
 * when it is asked for by name or all at once. What may be done to a node is in its drawer,
 * what may be made is in the builder — from the Build tab, from a node, or by dragging from
 * one card to another — and every statement is shown before it runs.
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
  const [scanned, setScanned] = useState<Map<string, Scanned> | null>(null)
  const [drawn, setDrawn] = useState<WorkflowLayout | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [all, setAll] = useState(false)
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
  const shown = useMemo(() => (model ? shownOf(model, { query, all }) : null), [model, query, all])
  // The graph is laid out by ELK, once for each thing drawn; a saved layout may say where
  // the nodes sit instead.
  useEffect(() => {
    if (!shown) return
    let live = true
    layoutOf(shown).then((laid) => {
      if (live) setDrawn(laid)
    })
    return () => {
      live = false
    }
  }, [shown])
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
  const go = (next: { tab?: string; node?: string; focus?: string }) =>
    navigate({ to: '/workflow', search: { ...search, ...next }, replace: true })
  if (read.isPending || (data && !model)) return <Loading />
  if (!model || !shown || !data) return <Page title="Workflow">Nothing was read.</Page>
  const node = search.node ? (model.nodes.find((one) => one.id === search.node) ?? null) : null
  const unwired = model.nodes.length - shownOf(model, { query: '', all: false }).nodes.length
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
      description="What runs in this database, and what each thing reads, writes, calls and fires. Click a card to see it and change it."
      actions={
        <Button variant="filled" onClick={() => setBuilding({})}>
          Build
        </Button>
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
          <GraphBar
            query={query}
            onQuery={setQuery}
            all={all}
            onAll={setAll}
            shown={shown.nodes.length}
            total={model.nodes.length}
            unwired={unwired}
            layouts={data.layouts}
            chosen={chosen}
            positions={positions}
            onChoose={setChosen}
          />
          {shown.nodes.length === 0 ? (
            <Empty>
              {query.trim()
                ? `Nothing here is named like “${query.trim()}”.`
                : 'Nothing here touches anything else yet. Show what touches nothing to see every table and routine, or build something.'}
            </Empty>
          ) : layout ? (
            <Graph
              model={shown}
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
            installed={data.scheduler.installed}
            refused={data.scheduler.refused}
            onOpen={(id) => go({ node: id })}
          />
        </Tabs.Panel>
        <Tabs.Panel value="runs" pt="sm">
          <Runs runs={data.scheduler.runs} model={model} onOpen={(id) => go({ node: id })} />
        </Tabs.Panel>
        <Tabs.Panel value="routines" pt="sm">
          <Routines model={model} onOpen={(id) => go({ node: id })} />
        </Tabs.Panel>
      </Tabs>
      <NodePanel
        node={node}
        model={model}
        declared={data.declared}
        context={context}
        onOpen={(id) => go({ node: id })}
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
  const touches = (id: string) =>
    linksOf(props.model, id)
      .map((link) => `${link.how} ${link.other.detail} ${link.other.title}`)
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
                {touches(routine.id) || 'nothing known'}
              </Text>
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  )
}
