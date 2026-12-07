import {
  Badge,
  Button,
  Code,
  Group,
  ScrollArea,
  Stack,
  Table,
  Text,
  TextInput,
} from '@mantine/core'
import { useState } from 'react'
import type { DeclaredEdge } from '@platform/core'
import { propose } from '../change/change.ts'
import { DangerButton } from '../ui/controls.tsx'
import { Dialog, DialogActions } from '../ui/Overlay.tsx'
import type { WorkflowEdge, WorkflowNode } from './model.ts'
import {
  declareStatements,
  jobActiveStatements,
  refreshStatements,
  runNowStatements,
  scheduleStatements,
  triggerStatements,
  undeclareStatements,
  unscheduleStatements,
} from './actions.ts'

/**
 * One node, beside the graph: what it is, what touches it, and what may be done to it. Every
 * button here shows its statement first, and runs it as the reader.
 */
export function NodePanel(props: {
  node: WorkflowNode | null
  edges: WorkflowEdge[]
  declared: DeclaredEdge[]
  onClose: () => void
}) {
  const { node } = props
  const [name, setName] = useState('')
  const [schedule, setSchedule] = useState('17 3 * * *')
  if (!node) return null
  const touching = props.edges.filter((edge) => edge.from === node.id || edge.to === node.id)
  const mine = props.declared.filter((edge) => edge.routine === node.name)
  const job = node.kind === 'job' ? Number(node.id.slice('job:'.length)) : null
  const command =
    node.kind === 'routine' && node.detail === 'procedure' ? `CALL ${node.name}` : null
  return (
    <Dialog opened onClose={props.onClose} title={`${node.detail} ${node.name}`} zIndex={300}>
      <Stack gap="sm">
        <Group gap="xs">
          {node.owner && <Badge>owner {node.owner}</Badge>}
          {node.status && <Badge>{node.status}</Badge>}
          {node.facts.map((fact) => (
            <Badge key={fact} variant="outline" color="gray">
              {fact}
            </Badge>
          ))}
          {node.opaque && (
            <Badge color="gray" title="Its body builds its statements at run time.">
              opaque
            </Badge>
          )}
        </Group>
        {node.definition && (
          <ScrollArea.Autosize mah="30vh">
            <Code block aria-label="Definition">
              {node.definition}
            </Code>
          </ScrollArea.Autosize>
        )}
        {touching.length > 0 && (
          <Table withTableBorder fz="xs" aria-label="What touches it">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>From</Table.Th>
                <Table.Th>How</Table.Th>
                <Table.Th>To</Table.Th>
                <Table.Th>Known by</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {touching.map((edge) => (
                <Table.Tr key={edge.id}>
                  <Table.Td>{edge.from}</Table.Td>
                  <Table.Td>{edge.kind}</Table.Td>
                  <Table.Td>{edge.to}</Table.Td>
                  <Table.Td>{edge.source}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
        {node.kind === 'routine' && mine.length > 0 && (
          <Stack gap={4}>
            <Text c="dimmed">Declared for this routine</Text>
            {mine.map((edge) => (
              <Group key={edge.id} justify="space-between" gap="xs">
                <Text>
                  {edge.kind} {edge.target}
                </Text>
                <DangerButton
                  onClick={() =>
                    propose({
                      title: 'Take the declaration away',
                      statements: undeclareStatements(edge.id, edge.version),
                    })
                  }
                >
                  Remove
                </DangerButton>
              </Group>
            ))}
          </Stack>
        )}
        {node.kind === 'job' && job !== null && (
          <Group gap="xs">
            <Button
              onClick={() =>
                propose({
                  title: node.status === 'paused' ? 'Resume the job' : 'Pause the job',
                  statements: jobActiveStatements(job, node.facts.includes('paused')),
                })
              }
            >
              {node.facts.includes('paused') ? 'Resume' : 'Pause'}
            </Button>
            <Button
              onClick={() =>
                propose({
                  title: 'Run it now',
                  statements: runNowStatements(node.definition ?? ''),
                })
              }
            >
              Run now
            </Button>
            <DangerButton
              onClick={() =>
                propose({ title: 'Unschedule the job', statements: unscheduleStatements(job) })
              }
            >
              Unschedule
            </DangerButton>
          </Group>
        )}
        {command && node.can.run && (
          <Stack gap={6}>
            <Text c="dimmed">Schedule it: a name, and when.</Text>
            <Group gap="xs" align="flex-end">
              <TextInput
                label="Name"
                value={name}
                onChange={(event) => setName(event.currentTarget.value)}
              />
              <TextInput
                label="Schedule"
                value={schedule}
                onChange={(event) => setSchedule(event.currentTarget.value)}
              />
              <Button
                disabled={!name || !schedule}
                onClick={() =>
                  propose({
                    title: 'Schedule the procedure',
                    statements: scheduleStatements(name, schedule, command),
                  })
                }
              >
                Schedule
              </Button>
            </Group>
          </Stack>
        )}
        {node.kind === 'trigger' && node.can.alter && (
          <Group gap="xs">
            <Button
              onClick={() =>
                propose({
                  title: node.status === 'enabled' ? 'Disable the trigger' : 'Enable the trigger',
                  statements: triggerStatements(
                    node.schema ?? 'public',
                    node.facts[0]?.replace('on ', '') ?? '',
                    node.title,
                    node.status !== 'enabled'
                  ),
                })
              }
            >
              {node.status === 'enabled' ? 'Disable' : 'Enable'}
            </Button>
          </Group>
        )}
        {node.kind === 'relation' && node.detail === 'materialized view' && node.can.alter && (
          <Group gap="xs">
            <Button
              onClick={() =>
                propose({
                  title: 'Refresh the materialized view',
                  statements: refreshStatements(node.schema ?? 'public', node.title),
                })
              }
            >
              Refresh
            </Button>
          </Group>
        )}
        {node.kind === 'routine' && node.can.alter && <DeclareEdge node={node} />}
        <DialogActions onClose={props.onClose}>{null}</DialogActions>
      </Stack>
    </Dialog>
  )
}

/** Say what a routine touches, where its body cannot: one row of platform.workflow_edges. */
function DeclareEdge({ node }: { node: WorkflowNode }) {
  const [target, setTarget] = useState('')
  const [kind, setKind] = useState('reads')
  return (
    <Stack gap={6}>
      <Text c="dimmed">
        Declare what it touches, where the body cannot say: a relation as schema.name.
      </Text>
      <Group gap="xs" align="flex-end">
        <TextInput
          label="What"
          value={target}
          onChange={(event) => setTarget(event.currentTarget.value)}
        />
        <TextInput
          label="How"
          value={kind}
          onChange={(event) => setKind(event.currentTarget.value)}
        />
        <Button
          disabled={!target}
          onClick={() =>
            propose({
              title: 'Declare what the routine touches',
              statements: declareStatements(
                node.name,
                target.includes('(') ? 'routine' : 'relation',
                target,
                kind,
                null
              ),
            })
          }
        >
          Declare
        </Button>
      </Group>
    </Stack>
  )
}
