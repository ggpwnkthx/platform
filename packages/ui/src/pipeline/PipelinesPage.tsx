import { Badge, Box, Button, Group, Select, Text, Title } from '@mantine/core'
import { useNavigate, useSearch } from '@tanstack/react-router'
import {
  type HandlerInfo,
  pipelineRemoveStatement,
  pipelineStatement,
  pipelineUpdateStatement,
} from '@platform/core'
import { useEffect, useMemo, useState } from 'react'
import { propose } from '../change/change.ts'
import { useSession } from '../session/session.ts'
import { control, DangerButton, ToolButton } from '../ui/controls.tsx'
import { Empty, Loading, Page } from '../ui/Page.tsx'
import { Board, steps } from '../ui/workflow/board.tsx'
import { Mark, PlanLegend } from '../ui/workflow/nodes.tsx'
import { HandlerForm, PipelineForm, RunForm, StepForm } from './forms.tsx'
import { Graph } from './Graph.tsx'
import { layoutOf, type PlanLayout } from './layout.ts'
import {
  changed,
  type Draft,
  draftOf,
  faultOf,
  newDraft,
  type PlanModel,
  planOf,
  runState,
  withStep,
  withStepReplaced,
  withoutStep,
} from './model.ts'
import { StepPanel } from './Panel.tsx'
import { PipelineRail } from './Rail.tsx'
import { usePipelines, useRun } from './read.ts'

/** What the page is doing in a sheet beside it. */
type Doing =
  | { kind: 'step'; step: Draft['steps'][number] | null; after?: string }
  | { kind: 'pipeline' }
  | { kind: 'handler'; handler: HandlerInfo | null }
  | { kind: 'run' }
  | null

/** The colour of a run's state: a run with a dead step in red, a finished one in teal. */
const runColor = (state: string) =>
  state === 'failed' ? 'red' : state === 'done' ? 'teal' : state === 'running' ? 'blue' : 'gray'

/**
 * The workflow page: the pipelines this database hands to processes outside it, planned and
 * run. A pipeline is steps in an order, each naming the handler that does it; a run is one
 * start of it, whose steps wait in the queue until a handler claims them. The page is one
 * board: the pipelines and the handlers on the left, the plan of the one that is open in the
 * middle, and the details of a step on the right.
 *
 * A plan is held here while it is made — a step added, a name changed — and is saved as a
 * statement the reader sees before it runs, as every change is. A run is started the same
 * way, and what a run says of each step is drawn on the plan.
 */
export function PipelinesPage() {
  const search = useSearch({ from: '/workflow' }) as {
    pipeline?: string
    step?: string
    run?: string
  }
  const navigate = useNavigate()
  const signed = useSession()
  const { handlers, pipelines, runs, pending } = usePipelines()
  const [doing, setDoing] = useState<Doing>(null)
  // A pipeline being planned for the first time is held here until it is saved.
  const [planning, setPlanning] = useState(false)
  const chosen = planning
    ? null
    : (pipelines.find((one) => one.name === search.pipeline) ?? pipelines[0] ?? null)
  const [held, setHeld] = useState<{ key: string | null; value: Draft } | null>(null)
  // The plan that is open is the pipeline as it is saved, or the one being planned — unless
  // what is held is a plan of it: the same pipeline at the same version. Saving raises the
  // version, so what was held of the version before is no plan of this one.
  const key = chosen ? `${chosen.name}@${chosen.version}` : planning ? 'new' : null
  // The pipeline as it is saved, and an empty plan, are each made once: a plan made afresh
  // on every drawing would be a new plan each time, and the layout of it never still.
  const saved = useMemo(() => (chosen ? draftOf(chosen) : null), [chosen])
  const empty = useMemo(() => newDraft(), [])
  const draft = held?.key === key && held ? held.value : (saved ?? (planning ? empty : null))
  const runsHere = runs.filter((run) => run.pipeline === chosen?.name)
  const runId =
    search.run === 'none'
      ? null
      : (runsHere.find((run) => run.id === search.run)?.id ?? runsHere[0]?.id ?? null)
  const run = runsHere.find((one) => one.id === runId) ?? null
  const { jobs, attempts } = useRun(runId)
  const model = useMemo(() => planOf(draft?.steps ?? [], jobs, attempts), [draft, jobs, attempts])
  const [drawn, setDrawn] = useState<{ of: PlanModel; layout: PlanLayout } | null>(null)
  useEffect(() => {
    if (model.nodes.length === 0) {
      setDrawn(null)
      return
    }
    let live = true
    layoutOf(model).then((layout) => {
      if (live) setDrawn({ of: model, layout })
    })
    return () => {
      live = false
    }
  }, [model])
  const layout = drawn?.of === model ? drawn.layout : null
  const dirty = draft ? changed(chosen, draft) : false
  const fault = draft ? faultOf(draft) : null
  // A pipeline is changed by the one who made it and by an operator; a run may be started by
  // those it is shared with as well, and PostgreSQL says so when it is not allowed.
  const adjust =
    planning ||
    (!!chosen && (signed.identity.is_operator || chosen.created_by === signed.identity.username))
  const step = search.step ? (model.nodes.find((node) => node.id === search.step) ?? null) : null
  const go = (next: { pipeline?: string; step?: string; run?: string }) =>
    navigate({ to: '/workflow', search: { ...search, ...next }, replace: true })
  /** Holds the plan as it is made: what is held is the plan of the pipeline that is open. */
  const hold = (next: Partial<Draft>) =>
    setHeld({ key, value: { ...(draft ?? newDraft()), ...next } })
  const save = () => {
    if (!draft) return
    const made = {
      name: draft.name,
      notes: draft.notes || null,
      shared_with: draft.shared_with || null,
      definition: { steps: draft.steps },
    }
    if (chosen)
      propose({
        title: `Save the pipeline ${draft.name}`,
        statements: [
          { ...pipelineUpdateStatement(chosen.id, chosen.version, made), changesARow: true },
        ],
      })
    else
      propose({
        title: `Make the pipeline ${draft.name}`,
        statements: [pipelineStatement(made)],
        done: () => {
          setPlanning(false)
          go({ pipeline: draft.name, step: undefined, run: undefined })
        },
      })
  }
  const remove = () => {
    if (!chosen) return
    propose({
      title: `Take away the pipeline ${chosen.name}`,
      statements: [{ ...pipelineRemoveStatement(chosen.id, chosen.version), changesARow: true }],
      said: [
        `Take away the pipeline ${chosen.name} and the plan of it.`,
        'The runs it has had, and their jobs, stay where they are.',
      ],
      showSql: true,
      done: () => go({ pipeline: undefined, step: undefined, run: undefined }),
    })
  }
  if (pending) return <Loading />
  const state = runState(jobs)
  const head = draft && (
    <Group justify="space-between" align="flex-start" wrap="nowrap">
      <Box miw={0}>
        <Group gap="xs">
          <Mark kind="pipeline" />
          <Title order={2} size="h4">
            {draft.name || 'New pipeline'}
          </Title>
          {dirty && <Badge color="yellow">not saved</Badge>}
          {run && <Badge color={runColor(state)}>{state}</Badge>}
        </Group>
        <Text size="sm" c="dimmed">
          {[
            steps(draft.steps.length),
            `${runsHere.length} ${runsHere.length === 1 ? 'run' : 'runs'}`,
            ...(draft.notes ? [draft.notes] : []),
          ].join(' · ')}
        </Text>
        {fault && (
          <Text size="sm" c="red" role="status">
            {fault}
          </Text>
        )}
        {dirty && chosen && (
          <Text size="xs" c="dimmed">
            The plan is not saved: a run starts the pipeline as it is saved.
          </Text>
        )}
      </Box>
      <Group gap="xs" wrap="nowrap" flex="none">
        {chosen && (
          <Select
            aria-label="Which run is shown"
            {...control}
            w={240}
            allowDeselect={false}
            value={runId ?? 'none'}
            data={[
              { value: 'none', label: 'No run' },
              ...runsHere.map((one) => ({
                value: one.id,
                label: one.key ? `${one.key} · ${one.created_at}` : one.created_at,
              })),
            ]}
            onChange={(value) => go({ run: value === 'none' ? 'none' : (value ?? undefined) })}
          />
        )}
        <ToolButton onClick={() => setDoing({ kind: 'pipeline' })}>Details</ToolButton>
        {chosen && <ToolButton onClick={() => setDoing({ kind: 'run' })}>Run…</ToolButton>}
        {adjust && (
          <Button disabled={!dirty || !!fault} onClick={save}>
            Save
          </Button>
        )}
        {chosen && adjust && <DangerButton onClick={remove}>Delete</DangerButton>}
      </Group>
    </Group>
  )
  return (
    <Page
      title="Workflow"
      description="The pipelines this database hands to processes outside it: the steps, the handlers that do them, and what each run came to."
      full
    >
      <Board
        rail={
          <PipelineRail
            pipelines={pipelines}
            handlers={handlers}
            runs={runs}
            chosen={chosen?.name ?? null}
            planning={planning}
            onChoose={(name) => {
              setPlanning(false)
              go({ pipeline: name, step: undefined, run: undefined })
            }}
            onNewPipeline={() => {
              setPlanning(true)
              go({ pipeline: undefined, step: undefined, run: undefined })
            }}
            onNewHandler={() => setDoing({ kind: 'handler', handler: null })}
            onHandler={(handler) => setDoing({ kind: 'handler', handler })}
          />
        }
        head={head}
        panel={
          step && (
            <StepPanel
              key={step.id}
              node={step}
              run={run}
              adjust={adjust}
              onOpen={(id) => go({ step: id })}
              onEdit={() => setDoing({ kind: 'step', step: step.step })}
              onRemove={() => {
                hold({ steps: withoutStep(draft?.steps ?? [], step.id) })
                go({ step: undefined })
              }}
              onClose={() => go({ step: undefined })}
            />
          )
        }
        foot={model.nodes.length > 0 ? <PlanLegend model={model} add={adjust} /> : undefined}
      >
        {draft && model.nodes.length > 0 && layout ? (
          <Graph
            model={model}
            layout={layout}
            selected={search.step ?? null}
            onOpen={(id) => go({ step: id })}
            onAdd={
              adjust ? (node) => setDoing({ kind: 'step', step: null, after: node.id }) : undefined
            }
            canAdd={adjust ? () => true : undefined}
          />
        ) : draft ? (
          <Empty>
            {planning
              ? 'A pipeline is made of steps, and this one has none yet. Name it under Details, then add the step that starts the run.'
              : 'This pipeline has no steps. Add the step that starts the run.'}
            {adjust && (
              <Group gap="xs" mt="sm">
                <ToolButton onClick={() => setDoing({ kind: 'step', step: null })}>
                  Add a step
                </ToolButton>
              </Group>
            )}
          </Empty>
        ) : (
          <Empty>
            No pipeline has been planned here yet.
            <Group gap="xs" mt="sm">
              <ToolButton
                onClick={() => {
                  setPlanning(true)
                  go({ pipeline: undefined, step: undefined, run: undefined })
                }}
              >
                New pipeline
              </ToolButton>
            </Group>
          </Empty>
        )}
      </Board>
      {doing?.kind === 'step' && draft && (
        <StepForm
          step={doing.step}
          steps={draft.steps}
          handlers={handlers}
          after={doing.after}
          onClose={() => setDoing(null)}
          onSave={(made) => {
            hold({
              steps: doing.step
                ? withStepReplaced(draft.steps, doing.step.name, made)
                : withStep(draft.steps, made, doing.after),
            })
            setDoing(null)
            go({ step: made.name })
          }}
        />
      )}
      {doing?.kind === 'pipeline' && draft && (
        <PipelineForm
          draft={draft}
          onClose={() => setDoing(null)}
          onSave={(next) => {
            hold(next)
            setDoing(null)
          }}
        />
      )}
      {doing?.kind === 'handler' && (
        <HandlerForm handler={doing.handler} onClose={() => setDoing(null)} />
      )}
      {doing?.kind === 'run' && chosen && (
        <RunForm
          pipeline={chosen.name}
          onClose={() => setDoing(null)}
          onStarted={(started) => go({ run: started ?? 'none' })}
        />
      )}
    </Page>
  )
}
