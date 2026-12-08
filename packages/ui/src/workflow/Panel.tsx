import { Anchor, Badge, Button, Code, Group, ScrollArea, Stack, Table, Text } from '@mantine/core'
import type { DeclaredEdge, JobRunInfo } from '@platform/core'
import type { ReactNode } from 'react'
import { propose } from '../change/change.ts'
import { DangerButton, ToolButton } from '../ui/controls.tsx'
import { Detail, Part } from '../ui/workflow/board.tsx'
import { actionsOf } from './acts.tsx'
import { undeclareStatements } from './actions.ts'
import type { BuildContext, BuildRequest } from './build.ts'
import type { Gap } from './gaps.ts'
import { knownBy, type Link, linksOf, type WorkflowModel, type WorkflowNode } from './model.ts'

/** The things a node uses, or the things that use it: how, what, and how that is known. */
function Links(props: { label: string; links: Link[]; onOpen: (id: string) => void }) {
  return (
    <Table withTableBorder aria-label={props.label}>
      <Table.Tbody>
        {props.links.map((link) => (
          <Table.Tr key={link.edge.id}>
            <Table.Td w={110}>{link.how}</Table.Td>
            <Table.Td>
              <Anchor component="button" size="sm" onClick={() => props.onOpen(link.other.id)}>
                {link.other.detail} {link.other.title}
              </Anchor>
            </Table.Td>
            <Table.Td>
              <Text size="xs" c="dimmed">
                {knownBy[link.edge.source]}
              </Text>
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  )
}

/**
 * The details of one step, beside the steps it is of: what it is, what may be done to it
 * and made from it, what it uses and what uses it — each a way to that thing — what it is
 * short of, its runs, and its definition. Every button here shows its statement first, and
 * runs it as the reader.
 */
export function NodePanel(props: {
  node: WorkflowNode | null
  model: WorkflowModel
  declared: DeclaredEdge[]
  context: BuildContext
  /** What this node is short of, and the form that would finish it. */
  gaps: Gap[]
  /** The scheduler's runs, newest first: those of a job are its own. */
  runs: JobRunInfo[]
  onOpen: (id: string) => void
  /** Shows it on the map with what it is connected to; left out where it already is. */
  onMap?: (id: string) => void
  onBuild: (request: BuildRequest) => void
  onClose: () => void
  /** The actions are drawn at the head of the flow this node starts, and not again here. */
  headActions?: boolean
}) {
  const { node } = props
  if (!node) return null
  const links = linksOf(props.model, node.id)
  const uses = links.filter((link) => link.out)
  const usedBy = links.filter((link) => !link.out)
  const mine = props.declared.filter((edge) => edge.routine === node.name)
  const gaps = props.gaps.filter((gap) => gap.node === node.id)
  const job = node.kind === 'job' ? Number(node.id.slice('job:'.length)) : null
  const runs = job === null ? [] : props.runs.filter((run) => run.jobid === job).slice(0, 10)
  const doing = props.headActions ? [] : actionsOf(node, props.context, props.onBuild)
  const about: ReactNode[] = []
  if (node.takes || node.gives)
    about.push(
      <Text key="takes" size="sm">
        Takes{' '}
        <Text span ff="monospace" size="sm">
          {node.takes || 'nothing'}
        </Text>
        {node.gives ? (
          <>
            {' '}
            and gives{' '}
            <Text span ff="monospace" size="sm">
              {node.gives}
            </Text>
          </>
        ) : null}
        .
      </Text>
    )
  if (node.comment)
    about.push(
      <Text key="comment" size="sm">
        {node.comment}
      </Text>
    )
  return (
    <Detail
      title={`${node.detail} ${node.name}`}
      description={node.owner ? `Owned by ${node.owner}.` : undefined}
      onClose={props.onClose}
    >
      {(node.status || node.facts.length > 0 || node.opaque) && (
        <Group gap="xs">
          {node.status && <Badge>{node.status}</Badge>}
          {node.facts.map((fact) => (
            <Badge key={fact} color="gray">
              {fact}
            </Badge>
          ))}
          {node.opaque && (
            <Badge
              color="gray"
              title="It builds its SQL when it runs, so what it uses cannot be read from its code."
            >
              dynamic SQL
            </Badge>
          )}
        </Group>
      )}
      {about.length > 0 && <Stack gap="xs">{about}</Stack>}
      {(doing.length > 0 || props.onMap) && (
        <Part title="Actions">
          <Group gap="xs">
            {props.onMap && (
              <Button variant="default" onClick={() => props.onMap?.(node.id)}>
                Show on the map
              </Button>
            )}
            {doing}
          </Group>
          {doing.length > 0 && (
            <Text size="xs" c="dimmed">
              Nothing runs until you have seen its SQL.
            </Text>
          )}
        </Part>
      )}
      {gaps.length > 0 && (
        <Part title="Suggestions">
          <Text size="sm" c="dimmed">
            What looks unfinished here. Each opens a form that is already filled in.
          </Text>
          {gaps.map((gap) => (
            <Group key={gap.id} justify="space-between" align="flex-start" gap="xs" wrap="nowrap">
              <Stack gap={0}>
                <Text size="sm">{gap.title}</Text>
                <Text size="xs" c="dimmed">
                  {gap.why}
                </Text>
              </Stack>
              <ToolButton onClick={() => props.onBuild(gap.request)}>Set up</ToolButton>
            </Group>
          ))}
        </Part>
      )}
      {links.length === 0 && (
        <Text size="sm" c="dimmed">
          {node.opaque
            ? 'It builds its SQL when it runs, so what it uses cannot be read from its code. Nothing else is known to use it.'
            : 'It is not known to use anything, and nothing is known to use it.'}
        </Text>
      )}
      {uses.length > 0 && (
        <Part title="Uses">
          <Links label="Uses" links={uses} onOpen={props.onOpen} />
        </Part>
      )}
      {usedBy.length > 0 && (
        <Part title="Used by">
          <Links label="Used by" links={usedBy} onOpen={props.onOpen} />
        </Part>
      )}
      {node.kind === 'routine' && mine.length > 0 && (
        <Part title="Links added by hand">
          {mine.map((edge) => (
            <Group key={edge.id} justify="space-between" gap="xs">
              <Text>
                {edge.kind} {edge.target}
              </Text>
              <DangerButton
                onClick={() =>
                  propose({
                    title: 'Remove the manual link',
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
      {runs.length > 0 && (
        <Part title="Runs">
          <Table withTableBorder aria-label="Runs">
            <Table.Tbody>
              {runs.map((run) => (
                <Table.Tr key={run.runid}>
                  <Table.Td>
                    <Badge color={run.status === 'failed' ? 'red' : 'teal'}>{run.status}</Badge>
                  </Table.Td>
                  <Table.Td>{run.start_time}</Table.Td>
                  <Table.Td>
                    <Text size="xs" truncate maw={160} title={run.return_message ?? ''}>
                      {run.return_message}
                    </Text>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Part>
      )}
      {node.definition && (
        <Part title="Definition">
          {/* A long definition scrolls in its own place, and so may be reached by the keyboard. */}
          <ScrollArea.Autosize mah="40vh" viewportProps={{ tabIndex: 0 }}>
            <Code block aria-label="Definition">
              {node.definition}
            </Code>
          </ScrollArea.Autosize>
        </Part>
      )}
    </Detail>
  )
}
