import { Badge, Box, Group, NavLink, Stack, Text, TextInput, Title } from '@mantine/core'
import type { JobRunInfo } from '@platform/core'
import { type ReactNode, useState } from 'react'
import { control } from '../ui/controls.tsx'
import { steps } from '../ui/workflow/board.tsx'
import { Mark } from '../ui/workflow/nodes.tsx'
import { type Flow, startsOf, type WorkflowModel, type WorkflowNode } from './model.ts'

/** The colour of a status: a failure in red, a thing switched off in grey, the rest as it is. */
export const statusColor = (status: string | null) =>
  status === 'failed' ? 'red' : status === 'disabled' || status === 'paused' ? 'gray' : undefined

/** A status worth showing beside a name: what is not simply working. */
const notable = (status: string | null) =>
  status === 'failed' || status === 'disabled' || status === 'paused' || status === 'never run'

/** How many runs the rail lists: the latest ones, enough to see what has lately happened. */
const latest = 8

/**
 * The flows there are to read: what needs attention, what starts by itself, and the
 * routines nothing starts. Each is a way to that flow, drawn as the sentence it starts with
 * — a job at its times, a trigger when its table's rows change — and how many steps it
 * leads to. _Needs attention_ holds the starts whose last run failed, that are switched off
 * or paused, or that have never run; they are not listed again below, so that a flow that
 * wants a look is found at the top and once. Where the server schedules jobs and has run
 * them, the latest runs are listed under them. The box above narrows the list to what is
 * named so.
 */
export function FlowRail(props: {
  flows: Flow[]
  chosen: string | null
  /** The scheduler's runs, newest first; none where the server schedules nothing. */
  runs: JobRunInfo[]
  model: WorkflowModel
  onChoose: (id: string) => void
}) {
  const [filter, setFilter] = useState('')
  const query = filter.trim().toLowerCase()
  const named = (flow: Flow) =>
    !query ||
    `${flow.root.title} ${flow.root.name} ${startsOf(flow.root)}`.toLowerCase().includes(query)
  const started = props.flows.filter((flow) => flow.started && named(flow))
  const attention = started.filter((flow) => notable(flow.root.status))
  const working = started.filter((flow) => !notable(flow.root.status))
  const unstarted = props.flows.filter((flow) => !flow.started && named(flow))
  const jobs = new Map(
    props.model.nodes.filter((node) => node.kind === 'job').map((node) => [node.id, node])
  )
  const runs = props.runs
    .map((run) => ({ run, job: jobs.get(`job:${run.jobid}`) }))
    .filter((one): one is { run: JobRunInfo; job: WorkflowNode } => !!one.job)
    .slice(0, latest)
  const link = (flow: Flow) => (
    <NavLink
      key={flow.root.id}
      component="button"
      active={flow.root.id === props.chosen}
      onClick={() => props.onChoose(flow.root.id)}
      label={flow.root.title}
      description={startsOf(flow.root)}
      leftSection={<Mark kind={flow.root.kind} />}
      rightSection={
        <Stack gap={2} align="flex-end">
          {notable(flow.root.status) && (
            <Badge size="xs" color={statusColor(flow.root.status)}>
              {flow.root.status}
            </Badge>
          )}
          <Text size="xs" c="dimmed">
            {steps(flow.steps)}
          </Text>
        </Stack>
      }
    />
  )
  if (props.flows.length === 0)
    return (
      <Text size="sm" c="dimmed" p="sm">
        Nothing runs by itself here yet, and there is no function to start.
      </Text>
    )
  const group = (label: string, flows: Flow[]) =>
    flows.length > 0 && (
      <Stack gap={2} component="section" aria-label={label}>
        <Text size="xs" fw={600} c="dimmed" tt="uppercase" px="sm" pb={4}>
          {label}
        </Text>
        {flows.map(link)}
      </Stack>
    )
  return (
    <Stack gap="md" p="xs">
      <TextInput
        aria-label="Filter the flows"
        placeholder="Filter flows…"
        {...control}
        value={filter}
        onChange={(event) => setFilter(event.currentTarget.value)}
      />
      {started.length === 0 && unstarted.length === 0 && (
        <Text size="sm" c="dimmed" px="sm">
          No flow is named so.
        </Text>
      )}
      {group('Needs attention', attention)}
      {group('Starts by itself', working)}
      {group('Nothing starts these', unstarted)}
      {runs.length > 0 && !query && (
        <Stack gap={2} component="section" aria-label="Latest runs">
          <Text size="xs" fw={600} c="dimmed" tt="uppercase" px="sm" pb={4}>
            Latest runs
          </Text>
          {runs.map(({ run, job }) => (
            <NavLink
              key={run.runid}
              component="button"
              active={job.id === props.chosen}
              onClick={() => props.onChoose(job.id)}
              label={job.title}
              description={run.start_time}
              leftSection={<Mark kind={job.kind} />}
              rightSection={
                <Badge size="xs" color={run.status === 'failed' ? 'red' : 'teal'}>
                  {run.status}
                </Badge>
              }
            />
          ))}
        </Stack>
      )}
    </Stack>
  )
}

/**
 * The head of a flow: what starts it, when, how many steps it leads to, and what may be
 * done to the thing that starts it — pausing a job, switching off a trigger, running a job
 * now. Each shows its statement before it runs.
 */
export function FlowHead(props: { flow: Flow; actions: ReactNode }) {
  const { root } = props.flow
  return (
    <Group justify="space-between" align="flex-start" wrap="nowrap">
      <Box>
        <Group gap="xs" wrap="nowrap">
          <Mark kind={root.kind} />
          <Title order={2} size="h4">
            {root.title}
          </Title>
          {root.status && <Badge color={statusColor(root.status)}>{root.status}</Badge>}
        </Group>
        <Text size="sm" c="dimmed">
          {line(root, props.flow)}
        </Text>
      </Box>
      {props.actions}
    </Group>
  )
}

/** What a flow is, in a line: when it starts, how long it is, and what its owner said it is for. */
const line = (root: WorkflowNode, flow: Flow) =>
  [
    root.kind === 'routine' ? 'Nothing starts this function' : `Starts ${startsOf(root)}`,
    steps(flow.steps),
    ...(root.comment ? [root.comment] : []),
  ].join(' · ')
