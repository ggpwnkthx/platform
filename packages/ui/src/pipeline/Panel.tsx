import { Anchor, Badge, Code, Group, ScrollArea, Stack, Table, Text } from '@mantine/core'
import type { PipelineRunInfo } from '@platform/core'
import { DangerButton, ToolButton } from '../ui/controls.tsx'
import { Detail, Part } from '../ui/workflow/board.tsx'
import { stateColor } from '../ui/workflow/nodes.tsx'
import { type StepNode, took } from './model.ts'

/** What a thing of JSON says, as a block of code that scrolls in its own place. */
function Said({ label, value }: { label: string; value: unknown }) {
  return (
    <ScrollArea.Autosize mah="40vh" viewportProps={{ tabIndex: 0 }}>
      <Code block aria-label={label}>
        {JSON.stringify(value, null, 2)}
      </Code>
    </ScrollArea.Autosize>
  )
}

/** What a step is given from a step before it, in words: the whole result, or a part of it. */
const sourceOf = (value: string | { step: string; path?: string[] }) =>
  typeof value === 'string'
    ? `the result of ${value}`
    : `the result of ${value.step}${value.path?.length ? ` at ${value.path.join('.')}` : ''}`

/**
 * The details of one step, beside the plan it is of: what the step is — the handler that
 * does it, what it comes after, what it is given — and, where a run is chosen, what that run
 * says of it: what it was given, what it returned, what it said when it failed, and each
 * attempt it took. The actions change the plan, and the plan is saved as a statement shown
 * before it runs.
 */
export function StepPanel(props: {
  node: StepNode
  /** The run whose jobs the panel shows; none where no run is chosen. */
  run: PipelineRunInfo | null
  /** Whether the reader may change the plan. */
  adjust: boolean
  onOpen: (id: string) => void
  onEdit: () => void
  onRemove: () => void
  onClose: () => void
}) {
  const { node, run } = props
  const job = node.job
  const input = Object.entries(node.step.input ?? {})
  return (
    <Detail
      title={`Step ${node.step.name}`}
      description={`Done by ${node.step.handler}.`}
      onClose={props.onClose}
    >
      {job && (
        <Group gap="xs">
          <Badge color={stateColor(job.state)}>{job.state}</Badge>
          <Badge color="gray">
            {job.attempts} of {job.max_attempts} attempts
          </Badge>
        </Group>
      )}
      <Part title="What it is">
        <Text size="sm">
          {node.starts
            ? 'It starts the run: it is queued as soon as the run is started.'
            : 'It is queued when every step it comes after is done.'}
        </Text>
        {(node.step.after?.length ?? 0) > 0 && (
          <Text size="sm">
            Comes after{' '}
            {node.step.after?.map((said, at) => (
              <Text span key={said} size="sm">
                {at > 0 && ', '}
                <Anchor component="button" size="sm" onClick={() => props.onOpen(said)}>
                  {said}
                </Anchor>
              </Text>
            ))}
            .
          </Text>
        )}
        {input.length === 0 ? (
          <Text size="sm">It is given the run’s payload.</Text>
        ) : (
          <Table withTableBorder aria-label="What the step is given">
            <Table.Tbody>
              {input.map(([key, value]) => (
                <Table.Tr key={key}>
                  <Table.Td w={110}>{key}</Table.Td>
                  <Table.Td>{sourceOf(value)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Part>
      {job && run && (
        <Part title="In this run">
          <Text size="sm" c="dimmed">
            {job.state === 'claimed'
              ? `Held by ${job.claimed_by} until ${job.claimed_until}.`
              : job.state === 'queued'
                ? `Waiting to be claimed${job.error ? ' again' : ''}.`
                : job.state === 'dead'
                  ? 'Its attempts are spent.'
                  : 'Done.'}
          </Text>
          <Text size="xs" fw={600} c="dimmed" tt="uppercase">
            What it was given
          </Text>
          <Said label="What the step was given" value={job.payload} />
          {job.result && (
            <>
              <Text size="xs" fw={600} c="dimmed" tt="uppercase">
                What it returned
              </Text>
              <Said label="What the step returned" value={job.result} />
            </>
          )}
          {job.error && (
            <>
              <Text size="xs" fw={600} c="dimmed" tt="uppercase">
                What it said
              </Text>
              <Said label="What the step said" value={job.error} />
            </>
          )}
          {node.attempts.length > 0 && (
            <Table withTableBorder aria-label="The attempts of the step">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Attempt</Table.Th>
                  <Table.Th>Ended</Table.Th>
                  <Table.Th>Held by</Table.Th>
                  <Table.Th>Took</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {node.attempts.map((attempt) => (
                  <Table.Tr key={attempt.id}>
                    <Table.Td>{attempt.attempt}</Table.Td>
                    <Table.Td>
                      <Badge size="xs" color={attempt.status === 'failed' ? 'red' : 'teal'}>
                        {attempt.status}
                      </Badge>
                    </Table.Td>
                    <Table.Td>{attempt.claimed_by}</Table.Td>
                    <Table.Td>{took(attempt.started_at, attempt.ended_at)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}
          {node.attempts.some((attempt) => attempt.message) && (
            <Stack gap={4}>
              {node.attempts
                .filter((attempt) => attempt.message)
                .map((attempt) => (
                  <Text key={attempt.id} size="xs" c="dimmed">
                    Attempt {attempt.attempt}: {attempt.message}
                  </Text>
                ))}
            </Stack>
          )}
        </Part>
      )}
      {props.adjust && (
        <Part title="Actions">
          <Group gap="xs">
            <ToolButton onClick={props.onEdit}>Edit step</ToolButton>
            <DangerButton onClick={props.onRemove}>Remove step</DangerButton>
          </Group>
          <Text size="xs" c="dimmed">
            A change to the plan is saved as a statement you see before it runs.
          </Text>
        </Part>
      )}
    </Detail>
  )
}
