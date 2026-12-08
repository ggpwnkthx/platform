import { Badge, Box, Group, NavLink, Stack, Text, Title } from '@mantine/core'
import type { ReactNode } from 'react'
import { steps } from '../ui/workflow/board.tsx'
import { Mark } from '../ui/workflow/nodes.tsx'
import type { Gap } from './gaps.ts'
import { type Flow, startsOf, type WorkflowNode } from './model.ts'

/** The colour of a status: a failure in red, a thing switched off in grey, the rest as it is. */
export const statusColor = (status: string | null) =>
  status === 'failed' ? 'red' : status === 'disabled' || status === 'paused' ? 'gray' : undefined

/** A status worth showing beside a name: what is not simply working. */
const notable = (status: string | null) =>
  status === 'failed' || status === 'disabled' || status === 'paused' || status === 'never run'

/**
 * The flows there are to read: what starts by itself, and the routines nothing starts. Each
 * is a way to that flow, drawn as the sentence it starts with — a job at its times, a
 * trigger when its table's rows change — and how many steps it leads to. What a routine
 * nothing starts is short of is counted beside it.
 */
export function FlowRail(props: {
  flows: Flow[]
  chosen: string | null
  gaps: Gap[]
  onChoose: (id: string) => void
}) {
  const started = props.flows.filter((flow) => flow.started)
  const unstarted = props.flows.filter((flow) => !flow.started)
  const link = (flow: Flow) => {
    const short = props.gaps.filter((gap) => gap.node === flow.root.id).length
    return (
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
              {short > 0 ? `${short} to set up` : steps(flow.steps)}
            </Text>
          </Stack>
        }
      />
    )
  }
  if (props.flows.length === 0)
    return (
      <Text size="sm" c="dimmed" p="sm">
        Nothing runs by itself here yet, and there is no function to start. Use New to add one.
      </Text>
    )
  return (
    <Stack gap="md" p="xs">
      {started.length > 0 && (
        <Stack gap={2} component="section" aria-label="Starts by itself">
          <Text size="xs" fw={600} c="dimmed" tt="uppercase" px="sm" pb={4}>
            Starts by itself
          </Text>
          {started.map(link)}
        </Stack>
      )}
      {unstarted.length > 0 && (
        <Stack gap={2} component="section" aria-label="Nothing starts these">
          <Text size="xs" fw={600} c="dimmed" tt="uppercase" px="sm" pb={4}>
            Nothing starts these
          </Text>
          {unstarted.map(link)}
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
      <Group gap="xs" wrap="wrap">
        {props.actions}
      </Group>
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
