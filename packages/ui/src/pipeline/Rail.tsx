import { Badge, NavLink, Stack, Text, TextInput } from '@mantine/core'
import type { HandlerInfo, PipelineInfo, PipelineRunInfo } from '@platform/core'
import { type ReactNode, useState } from 'react'
import { control, ToolButton } from '../ui/controls.tsx'
import { steps } from '../ui/workflow/board.tsx'
import { Mark } from '../ui/workflow/nodes.tsx'

/**
 * What there is to plan: the pipelines, each with how many steps it holds and how many runs
 * it has had, and the handlers a step may name. A pipeline being planned for the first time
 * is listed as "New pipeline" until it is saved. The box above narrows the list to what is
 * named so.
 */
export function PipelineRail(props: {
  pipelines: PipelineInfo[]
  handlers: HandlerInfo[]
  runs: PipelineRunInfo[]
  /** The name of the pipeline that is open; none where a new one is being planned. */
  chosen: string | null
  planning: boolean
  onChoose: (name: string) => void
  onNewPipeline: () => void
  onNewHandler: () => void
  onHandler: (handler: HandlerInfo) => void
}) {
  const [filter, setFilter] = useState('')
  const query = filter.trim().toLowerCase()
  const named = (name: string, more = '') =>
    !query || `${name} ${more}`.toLowerCase().includes(query)
  const runsOf = (name: string) => props.runs.filter((run) => run.pipeline === name).length
  const pipelines = props.pipelines.filter((one) => named(one.name, one.notes ?? ''))
  const handlers = props.handlers.filter((one) => named(one.name, one.runner))
  const group = (label: string, children: ReactNode) => (
    <Stack gap={2} component="section" aria-label={label}>
      <Text size="xs" fw={600} c="dimmed" tt="uppercase" px="sm" pb={4}>
        {label}
      </Text>
      {children}
    </Stack>
  )
  return (
    <Stack gap="md" p="xs">
      <TextInput
        aria-label="Filter the pipelines and handlers"
        placeholder="Filter…"
        {...control}
        value={filter}
        onChange={(event) => setFilter(event.currentTarget.value)}
      />
      {group(
        'Pipelines',
        <>
          {props.planning && (
            <NavLink
              component="button"
              active
              label="Being planned"
              description="Not saved yet"
              leftSection={<Mark kind="pipeline" />}
            />
          )}
          {pipelines.map((one) => (
            <NavLink
              key={one.name}
              component="button"
              active={!props.planning && one.name === props.chosen}
              onClick={() => props.onChoose(one.name)}
              label={one.name}
              description={one.notes ?? undefined}
              leftSection={<Mark kind="pipeline" />}
              rightSection={
                <Text size="xs" c="dimmed">
                  {steps(one.definition?.steps?.length ?? 0)} ·{' '}
                  {runsOf(one.name) === 1 ? '1 run' : `${runsOf(one.name)} runs`}
                </Text>
              }
            />
          ))}
          {pipelines.length === 0 && !props.planning && (
            <Text size="sm" c="dimmed" px="sm">
              No pipeline is named so.
            </Text>
          )}
          <ToolButton mt={4} mx="sm" onClick={props.onNewPipeline}>
            New pipeline
          </ToolButton>
        </>
      )}
      {group(
        'Handlers',
        <>
          {handlers.map((one) => (
            <NavLink
              key={one.id}
              component="button"
              onClick={() => props.onHandler(one)}
              label={one.name}
              description={`run by ${one.runner}`}
              leftSection={<Mark kind="handler" />}
              rightSection={
                <Badge size="xs" color="gray">
                  {one.attempts} attempts
                </Badge>
              }
            />
          ))}
          {handlers.length === 0 && (
            <Text size="sm" c="dimmed" px="sm">
              No handler is named so.
            </Text>
          )}
          <ToolButton mt={4} mx="sm" onClick={props.onNewHandler}>
            New handler
          </ToolButton>
        </>
      )}
    </Stack>
  )
}
