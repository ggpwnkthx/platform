import { Button, Stack, Text } from '@mantine/core'
import {
  enqueueStatement,
  handlerRemoveStatement,
  handlerStatement,
  handlerUpdateStatement,
  type HandlerInfo,
  type PipelineStep,
  type StepInput,
} from '@platform/core'
import { useState } from 'react'
import { propose, type Statements } from '../change/change.ts'
import { SchemaForm, type UiSchema } from '../form/Form.tsx'
import { choice, fields, word, words } from '../kinds/kind.ts'
import { DialogActions, Sheet } from '../ui/Overlay.tsx'
import { before, type Draft } from './model.ts'

/** A field that holds a few lines of text: what a step is given, and what a run is given. */
const area: UiSchema[string] = { 'ui:widget': 'textarea', 'ui:options': { rows: 8 } }

/** What a field of JSON holds, or what is wrong with it. */
function jsonOf(text: string): { value: Record<string, unknown> } | { problem: string } {
  try {
    const value: unknown = JSON.parse(text)
    if (!value || typeof value !== 'object' || Array.isArray(value))
      return { problem: 'It is not an object of keys and what they hold.' }
    return { value: value as Record<string, unknown> }
  } catch {
    return { problem: 'It is not JSON.' }
  }
}

/** The words a form shows when what it holds may not be saved. */
function Problem({ said }: { said: string | null }) {
  return said ? (
    <Text size="sm" c="red" role="status">
      {said}
    </Text>
  ) : null
}

/**
 * A step of the plan, made or changed. It is held in the plan and saved with it: nothing is
 * written here, and the statement that saves the plan is shown before it runs.
 */
export function StepForm(props: {
  /** The step being changed; nothing where one is being added. */
  step: PipelineStep | null
  /** The steps of the plan as they are, for what a step may come after and be given from. */
  steps: PipelineStep[]
  handlers: HandlerInfo[]
  /** The step a new one is added after. */
  after?: string
  onClose: () => void
  onSave: (step: PipelineStep) => void
}) {
  const [value, setValue] = useState({
    name: props.step?.name ?? '',
    handler: props.step?.handler ?? props.handlers[0]?.name ?? '',
    after: props.step?.after ?? (props.after ? [props.after] : []),
    input: props.step?.input ? JSON.stringify(props.step.input, null, 2) : '',
  })
  const earlier = before(props.steps, props.step?.name ?? null)
  const schema = fields(
    {
      name: word('Name'),
      handler: choice(
        'Handler',
        props.handlers.map((one) => one.name)
      ),
      after: words('Comes after', earlier),
      input: word('Given (JSON, by key: what it is given from the steps before it)'),
    },
    ['name', 'handler']
  )
  const parsed = value.input.trim() ? jsonOf(value.input) : null
  const problem =
    props.handlers.length === 0
      ? 'No handler is registered: a step names the handler that does it.'
      : parsed && 'problem' in parsed
        ? parsed.problem
        : !/^[a-z][a-z0-9_]{0,63}$/.test(value.name.trim())
          ? 'A step is named by a lowercase word.'
          : null
  const save = () =>
    props.onSave({
      name: value.name.trim(),
      handler: value.handler,
      ...(value.after.length ? { after: value.after } : {}),
      ...(parsed && 'value' in parsed ? { input: parsed.value as Record<string, StepInput> } : {}),
    })
  return (
    <Sheet
      title={props.step ? `Step ${props.step.name}` : 'New step'}
      description={
        props.step
          ? 'What the step is, and what it is given. The plan is saved as a statement you see first.'
          : 'A step names the handler that does it, what it comes after and what it is given.'
      }
      onClose={props.onClose}
      size="lg"
      zIndex={350}
    >
      <Stack gap="sm">
        <SchemaForm schema={schema} uiSchema={{ input: area }} value={value} onChange={setValue} />
        <Problem said={problem} />
        <DialogActions onClose={props.onClose}>
          <Button disabled={!!problem} onClick={save}>
            {props.step ? 'Change the step' : 'Add the step'}
          </Button>
        </DialogActions>
      </Stack>
    </Sheet>
  )
}

/** What a pipeline is called, what it is for and whom it is shared with: held in the plan. */
export function PipelineForm(props: {
  draft: Draft
  onClose: () => void
  onSave: (next: Pick<Draft, 'name' | 'notes' | 'shared_with'>) => void
}) {
  const [value, setValue] = useState({
    name: props.draft.name,
    notes: props.draft.notes,
    shared_with: props.draft.shared_with,
  })
  const schema = fields(
    {
      name: word('Name'),
      notes: word('What it is for'),
      shared_with: word('Shared with (nobody, public, or a role you are a member of)'),
    },
    ['name']
  )
  const problem = /^[a-z][a-z0-9_]{0,63}$/.test(value.name.trim())
    ? null
    : 'A pipeline is named by a lowercase word.'
  return (
    <Sheet
      title="The pipeline"
      description="Its name, what it is for, and who else may start a run of it. Saved with the plan."
      onClose={props.onClose}
      size="lg"
      zIndex={350}
    >
      <Stack gap="sm">
        <SchemaForm schema={schema} uiSchema={{ notes: area }} value={value} onChange={setValue} />
        <Problem said={problem} />
        <DialogActions onClose={props.onClose}>
          <Button
            disabled={!!problem}
            onClick={() =>
              props.onSave({
                name: value.name.trim(),
                notes: value.notes,
                shared_with: value.shared_with.trim(),
              })
            }
          >
            Hold it in the plan
          </Button>
        </DialogActions>
      </Stack>
    </Sheet>
  )
}

/**
 * A handler: a process outside PostgreSQL that claims the jobs of the steps that name it.
 * Registering one, changing one and taking one away are each a statement shown before it runs.
 */
export function HandlerForm(props: { handler: HandlerInfo | null; onClose: () => void }) {
  const [value, setValue] = useState({
    name: props.handler?.name ?? '',
    runner: props.handler?.runner ?? 'platform_handlers',
    lease: props.handler?.lease ?? '5 minutes',
    attempts: props.handler?.attempts ?? 3,
    notes: props.handler?.notes ?? '',
  })
  const schema = fields(
    {
      name: word('Name'),
      runner: word('Runner (the role whose members may claim its work)'),
      lease: word('Lease (how long a claim holds before another may take the job)'),
      attempts: word('Attempts', { type: 'number', minimum: 1, maximum: 20 }),
      notes: word('What it does'),
    },
    ['name', 'runner']
  )
  const problem = /^[a-z][a-z0-9_]{0,63}$/.test(value.name.trim())
    ? null
    : 'A handler is named by a lowercase word.'
  const draft = {
    name: value.name.trim(),
    runner: value.runner.trim(),
    lease: value.lease.trim(),
    attempts: Number(value.attempts) || 3,
    notes: value.notes.trim() || null,
  }
  const statements: Statements = props.handler
    ? [
        {
          ...handlerUpdateStatement(props.handler.id, props.handler.version, draft),
          changesARow: true,
        },
      ]
    : [handlerStatement(draft)]
  return (
    <Sheet
      title={props.handler ? `Handler ${props.handler.name}` : 'New handler'}
      description="A process outside PostgreSQL that claims the jobs of the steps that name it. It runs as its own role."
      onClose={props.onClose}
      size="lg"
      zIndex={350}
    >
      <Stack gap="sm">
        <SchemaForm schema={schema} uiSchema={{ notes: area }} value={value} onChange={setValue} />
        <Problem said={problem} />
        <DialogActions onClose={props.onClose}>
          {props.handler && (
            <Button
              color="red"
              variant="light"
              onClick={() =>
                propose({
                  title: `Take away the handler ${props.handler?.name}`,
                  statements: [
                    {
                      ...handlerRemoveStatement(props.handler!.id, props.handler!.version),
                      changesARow: true,
                    },
                  ],
                  said: [
                    `Take away the handler ${props.handler?.name}.`,
                    'The steps that name it are left without a handler, and the jobs of it stay where they are.',
                  ],
                  showSql: true,
                  done: props.onClose,
                })
              }
            >
              Take away
            </Button>
          )}
          <Button
            disabled={!!problem}
            onClick={() =>
              propose({
                title: props.handler
                  ? `Change the handler ${props.handler.name}`
                  : `Register the handler ${draft.name}`,
                statements,
                done: props.onClose,
              })
            }
          >
            Review SQL
          </Button>
        </DialogActions>
      </Stack>
    </Sheet>
  )
}

/** Starting a run: what the run is given, and the name it is started under. */
export function RunForm(props: {
  pipeline: string
  onClose: () => void
  onStarted: (run: string | undefined) => void
}) {
  const [value, setValue] = useState({ payload: '{}', key: '' })
  const schema = fields({
    payload: word('Given to the run (JSON)'),
    key: word('Started under the name (optional): starting it again under it is the same run'),
  })
  const parsed = jsonOf(value.payload)
  const problem = 'problem' in parsed ? parsed.problem : null
  return (
    <Sheet
      title={`Start a run of ${props.pipeline}`}
      description="The steps that start the run are queued for the handlers that do them. Nothing runs here: a handler claims them."
      onClose={props.onClose}
      size="lg"
      zIndex={350}
    >
      <Stack gap="sm">
        <SchemaForm
          schema={schema}
          uiSchema={{ payload: area }}
          value={value}
          onChange={setValue}
        />
        <Problem said={problem} />
        <DialogActions onClose={props.onClose}>
          <Button
            disabled={!!problem}
            onClick={() =>
              propose({
                title: `Start a run of ${props.pipeline}`,
                statements: [
                  enqueueStatement(
                    props.pipeline,
                    'value' in parsed ? parsed.value : {},
                    value.key.trim()
                  ),
                ],
                done: (results) => {
                  const run = (results[0]?.rows[0] as { run?: string } | undefined)?.run
                  props.onStarted(run)
                  props.onClose()
                },
              })
            }
          >
            Review SQL
          </Button>
        </DialogActions>
      </Stack>
    </Sheet>
  )
}
