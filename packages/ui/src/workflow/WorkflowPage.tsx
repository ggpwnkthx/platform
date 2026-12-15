import { Button } from '@mantine/core'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Empty, Loading, Page } from '../ui/Page.tsx'
import { Board } from '../ui/workflow/board.tsx'
import { WorkflowLegend } from '../ui/workflow/nodes.tsx'
import { Actions, actionsOf } from './acts.tsx'
import { Builder } from './Builder.tsx'
import { type BuildRequest, buildsAfter } from './build.ts'
import { FlowHead, FlowRail } from './Flows.tsx'
import { Graph } from './Graph.tsx'
import { layoutOf, type WorkflowLayout } from './layout.ts'
import { type Flow, flowOf, reasonsOf, type WorkflowModel, type WorkflowNode } from './model.ts'
import { NodePanel } from './Panel.tsx'
import { useWorkflow } from './read.ts'

/**
 * The workflow: what runs, and what it touches. The page is one board: the flows there are
 * to read, the steps of the one that is open, and the details of one step. A flow is what
 * starts by itself and everything it leads to, drawn from left to right as the steps they
 * are. A step's details say what it is short of, what may be done to it, and what it is
 * connected to — each a way to that step. Whoever may make or change nothing reads the same
 * board, and is offered nothing to do. Every statement is shown before it runs.
 */
export function WorkflowPage() {
  const search = useSearch({ from: '/workflow' }) as {
    flow?: string
    node?: string
    focus?: string
  }
  const navigate = useNavigate()
  const { data, model, flows, context, adjust, gaps, pending } = useWorkflow()
  const [building, setBuilding] = useState<BuildRequest | null>(null)
  // The flow that is open: the one the address names, or the first there is.
  const flow = useMemo<Flow | null>(() => {
    if (!model) return null
    return (search.flow ? flowOf(model, search.flow) : null) ?? flows[0] ?? null
  }, [model, flows, search.flow])
  const shown = flow?.model ?? null
  const reasons = useMemo(() => (flow ? reasonsOf(flow) : undefined), [flow])
  // The graph is laid out by ELK, once for each flow drawn. What is drawn is the layout of
  // the flow it was made for, and nothing else: a flow is not drawn in the place of another.
  const [drawn, setDrawn] = useState<{ of: WorkflowModel; layout: WorkflowLayout } | null>(null)
  useEffect(() => {
    if (!shown) return
    let live = true
    layoutOf(shown, reasons).then((layout) => {
      if (live) setDrawn({ of: shown, layout })
    })
    return () => {
      live = false
    }
  }, [shown, reasons])
  const canAdd = useCallback(
    (node: WorkflowNode) => adjust && buildsAfter(node, context).length > 0,
    [adjust, context]
  )
  const go = (next: { flow?: string; node?: string; focus?: string }) =>
    navigate({ to: '/workflow', search: { ...search, ...next }, replace: true })
  if (pending) return <Loading />
  if (!model || !data) return <Page title="Workflow">Nothing was read.</Page>
  const node = search.node ? (model.nodes.find((one) => one.id === search.node) ?? null) : null
  const panel = node && (
    <NodePanel
      key={node.id}
      node={node}
      model={model}
      declared={data.declared}
      context={context}
      adjust={adjust}
      gaps={gaps}
      runs={data.scheduler.runs}
      onOpen={(id) => go({ node: id })}
      onBuild={setBuilding}
      onClose={() => go({ node: undefined })}
      headActions={flow?.root.id === node.id}
    />
  )
  const layout = shown && drawn?.of === shown ? drawn.layout : null
  return (
    <Page
      title="Workflow"
      description="What this database does by itself, and how its tables, views and functions depend on each other."
      actions={
        adjust && (
          <Button variant="filled" onClick={() => setBuilding({})}>
            New
          </Button>
        )
      }
      full
    >
      <Board
        rail={
          <FlowRail
            flows={flows}
            chosen={flow?.root.id ?? null}
            runs={data.scheduler.runs}
            model={model}
            onChoose={(id) => go({ flow: id, node: id })}
          />
        }
        head={
          flow ? (
            <FlowHead
              flow={flow}
              actions={
                adjust ? (
                  <Actions doing={actionsOf(flow.root, context, setBuilding, model)} />
                ) : null
              }
            />
          ) : undefined
        }
        panel={panel}
        foot={shown ? <WorkflowLegend model={shown} add={adjust} /> : undefined}
      >
        {shown && layout ? (
          <Graph
            model={shown}
            layout={layout}
            start={flow?.root.id}
            reasons={reasons}
            focus={search.focus ?? null}
            selected={search.node ?? null}
            onFocus={(id) => go({ focus: id ?? undefined })}
            onOpen={(id) => go({ node: id })}
            onAdd={adjust ? (after) => setBuilding({ after }) : undefined}
            canAdd={adjust ? canAdd : undefined}
          />
        ) : flow ? (
          <Loading />
        ) : (
          <Empty>
            Nothing runs by itself here yet, and there is no function to start.
            {adjust ? ' Use New to add a scheduled job, a trigger or a function.' : ''}
          </Empty>
        )}
      </Board>
      {building && (
        <Builder request={building} context={context} onClose={() => setBuilding(null)} />
      )}
    </Page>
  )
}
