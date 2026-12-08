import { Anchor, Badge, Table, Text } from '@mantine/core'
import type { Scheduler } from '@platform/core'
import { linksOf, type WorkflowModel, type WorkflowNode } from './model.ts'

/** A node named in a list: its name, and the way to its details. */
const Name = (props: { node: WorkflowNode; onOpen: (id: string) => void; label?: string }) => (
  <Anchor component="button" size="sm" onClick={() => props.onOpen(props.node.id)}>
    {props.label ?? props.node.title}
  </Anchor>
)

/** The functions and procedures: what each uses, and what uses it. */
export function Functions(props: { model: WorkflowModel; onOpen: (id: string) => void }) {
  const routines = props.model.nodes.filter((node) => node.kind === 'routine')
  const said = (id: string, out: boolean) =>
    linksOf(props.model, id)
      .filter((link) => link.out === out)
      .map((link) => (out ? `${link.how} ${link.other.title}` : link.other.title))
      .join(', ')
  if (routines.length === 0)
    return <Text size="sm">There are no functions or procedures you can see.</Text>
  return (
    <Table withTableBorder aria-label="Functions and procedures">
      <Table.Thead>
        <Table.Tr>
          <Table.Th>Name</Table.Th>
          <Table.Th>Kind</Table.Th>
          <Table.Th>Uses</Table.Th>
          <Table.Th>Used by</Table.Th>
          <Table.Th>Owner</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {routines.map((routine) => (
          <Table.Tr key={routine.id}>
            <Table.Td>
              <Name node={routine} onOpen={props.onOpen} label={routine.name} />
            </Table.Td>
            <Table.Td>{routine.detail}</Table.Td>
            <Table.Td>
              <Text size="sm" truncate maw={360}>
                {said(routine.id, true) || (routine.opaque ? 'unknown (dynamic SQL)' : '—')}
              </Text>
            </Table.Td>
            <Table.Td>
              <Text size="sm" truncate maw={360}>
                {said(routine.id, false) || '—'}
              </Text>
            </Table.Td>
            <Table.Td>{routine.owner}</Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  )
}

/** The runs of the scheduled jobs, newest first. */
export function History(props: {
  scheduler: Scheduler
  model: WorkflowModel
  onOpen: (id: string) => void
}) {
  const { runs, installed } = props.scheduler
  if (runs.length === 0)
    return (
      <Text size="sm">
        {installed
          ? 'No scheduled job has run yet, or none whose runs you can see.'
          : 'Scheduling is not set up on this server, so there are no runs to show.'}
      </Text>
    )
  return (
    <Table withTableBorder aria-label="Run history">
      <Table.Thead>
        <Table.Tr>
          <Table.Th>Job</Table.Th>
          <Table.Th>Result</Table.Th>
          <Table.Th>Started</Table.Th>
          <Table.Th>Ended</Table.Th>
          <Table.Th>Message</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {runs.map((run) => {
          const job = props.model.nodes.find((node) => node.id === `job:${run.jobid}`)
          return (
            <Table.Tr key={run.runid}>
              <Table.Td>{job ? <Name node={job} onOpen={props.onOpen} /> : run.jobid}</Table.Td>
              <Table.Td>
                <Badge color={run.status === 'failed' ? 'red' : 'teal'}>{run.status}</Badge>
              </Table.Td>
              <Table.Td>{run.start_time}</Table.Td>
              <Table.Td>{run.end_time}</Table.Td>
              <Table.Td>
                <Text size="sm" truncate maw={420}>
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
