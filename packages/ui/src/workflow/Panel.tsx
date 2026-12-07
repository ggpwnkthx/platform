import {
  Anchor,
  Badge,
  Button,
  Code,
  Group,
  ScrollArea,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core'
import type { DeclaredEdge } from '@platform/core'
import type { ReactNode } from 'react'
import { propose } from '../change/change.ts'
import { DangerButton } from '../ui/controls.tsx'
import { Sheet } from '../ui/Overlay.tsx'
import { knownBy, linksOf, type WorkflowModel, type WorkflowNode } from './model.ts'
import { type BuildContext, type BuildRequest, buildOf } from './build.ts'
import {
  jobActiveStatements,
  refreshStatements,
  runNowStatements,
  triggerStatements,
  undeclareStatements,
  unscheduleStatements,
} from './actions.ts'

/** A part of the panel, under its own heading. */
const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <Stack gap="xs">
    <Title order={2} size="h5">
      {title}
    </Title>
    {children}
  </Stack>
)

/**
 * One node, beside the graph: what it is, what it touches and what touches it — each a way
 * to that node — what may be done to it, what may be made from it, and its definition.
 * Every button here shows its statement first, and runs it as the reader.
 */
export function NodePanel(props: {
  node: WorkflowNode | null
  model: WorkflowModel
  declared: DeclaredEdge[]
  context: BuildContext
  onOpen: (id: string) => void
  onBuild: (request: BuildRequest) => void
  onClose: () => void
}) {
  const { node } = props
  if (!node) return null
  const links = linksOf(props.model, node.id)
  const mine = props.declared.filter((edge) => edge.routine === node.name)
  const job = node.kind === 'job' ? Number(node.id.slice('job:'.length)) : null
  const command =
    node.kind === 'routine' && node.detail === 'procedure' ? `CALL ${node.name}` : null
  const schedule = buildOf('job')
  const doing: ReactNode[] = []
  if (node.kind === 'job' && job !== null)
    doing.push(
      <Button
        key="pause"
        variant="default"
        onClick={() =>
          propose({
            title: node.facts.includes('paused') ? 'Resume the job' : 'Pause the job',
            statements: jobActiveStatements(job, node.facts.includes('paused')),
          })
        }
      >
        {node.facts.includes('paused') ? 'Resume' : 'Pause'}
      </Button>,
      <Button
        key="run"
        variant="default"
        onClick={() =>
          propose({ title: 'Run it now', statements: runNowStatements(node.definition ?? '') })
        }
      >
        Run now
      </Button>,
      <DangerButton
        key="unschedule"
        onClick={() =>
          propose({ title: 'Unschedule the job', statements: unscheduleStatements(job) })
        }
      >
        Unschedule
      </DangerButton>
    )
  if (command && node.can.run && schedule && schedule.may?.(props.context) !== false)
    doing.push(
      <Button
        key="schedule"
        variant="default"
        onClick={() =>
          props.onBuild({
            build: schedule,
            draft: { name: node.title, schedule: '17 3 * * *', command },
          })
        }
      >
        Run it on a schedule
      </Button>
    )
  if (node.kind === 'trigger' && node.can.alter)
    doing.push(
      <Button
        key="enable"
        variant="default"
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
    )
  if (node.kind === 'relation' && node.detail === 'materialized view' && node.can.alter)
    doing.push(
      <Button
        key="refresh"
        variant="default"
        onClick={() =>
          propose({
            title: 'Refresh the materialized view',
            statements: refreshStatements(node.schema ?? 'public', node.title),
          })
        }
      >
        Refresh
      </Button>
    )
  if (node.kind === 'relation' && !node.system && node.can.alter)
    doing.push(
      <Button
        key="trigger"
        variant="default"
        onClick={() => props.onBuild({ build: buildOf('trigger'), draft: { table: node.name } })}
      >
        Fire a trigger on it
      </Button>,
      <Button
        key="publish"
        variant="default"
        onClick={() =>
          props.onBuild({ build: buildOf('publication'), draft: { tables: [node.name] } })
        }
      >
        Publish it
      </Button>
    )
  if (node.kind === 'routine' && node.can.alter)
    doing.push(
      <Button
        key="declare"
        variant="default"
        onClick={() =>
          props.onBuild({ build: buildOf('declaration'), draft: { routine: node.name } })
        }
      >
        Declare what it touches
      </Button>
    )
  return (
    <Sheet
      title={`${node.detail} ${node.name}`}
      description={node.owner ? `Owned by ${node.owner}.` : undefined}
      onClose={props.onClose}
      size="lg"
      zIndex={300}
    >
      <Stack gap="lg">
        {(node.status || node.facts.length > 0 || node.opaque) && (
          <Group gap="xs">
            {node.status && <Badge>{node.status}</Badge>}
            {node.facts.map((fact) => (
              <Badge key={fact} color="gray">
                {fact}
              </Badge>
            ))}
            {node.opaque && (
              <Badge color="gray" title="Its body builds its statements at run time.">
                opaque
              </Badge>
            )}
          </Group>
        )}
        <Part title="What it touches, and what touches it">
          {links.length === 0 ? (
            <Text size="sm" c="dimmed">
              Nothing is known to touch it, and it is not known to touch anything.
              {node.opaque && ' Its body builds its statements when it runs, so it cannot be read.'}
            </Text>
          ) : (
            <Table withTableBorder aria-label="What it touches, and what touches it">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>It</Table.Th>
                  <Table.Th>What</Table.Th>
                  <Table.Th>Known because</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {links.map((link) => (
                  <Table.Tr key={link.edge.id}>
                    <Table.Td>{link.how}</Table.Td>
                    <Table.Td>
                      <Anchor
                        component="button"
                        size="sm"
                        onClick={() => props.onOpen(link.other.id)}
                      >
                        {link.other.detail} {link.other.title}
                      </Anchor>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm" c="dimmed">
                        {knownBy[link.edge.source]}
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}
        </Part>
        {node.kind === 'routine' && mine.length > 0 && (
          <Part title="Declared for this routine">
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
          </Part>
        )}
        {doing.length > 0 && (
          <Part title="What you can do">
            <Group gap="xs">{doing}</Group>
            <Text size="xs" c="dimmed">
              Each shows the statement it runs before it runs.
            </Text>
          </Part>
        )}
        {node.definition && (
          <Part title="Definition">
            <ScrollArea.Autosize mah="40vh">
              <Code block aria-label="Definition">
                {node.definition}
              </Code>
            </ScrollArea.Autosize>
          </Part>
        )}
      </Stack>
    </Sheet>
  )
}
