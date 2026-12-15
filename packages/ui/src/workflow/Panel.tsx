import { Anchor, Badge, Code, Group, ScrollArea, Stack, Table, Text } from '@mantine/core'
import type { DeclaredEdge, JobRunInfo } from '@platform/core'
import { type ReactNode, useState } from 'react'
import { propose } from '../change/change.ts'
import { control, DangerButton, ToolButton } from '../ui/controls.tsx'
import { Detail, Part } from '../ui/workflow/board.tsx'
import { Actions, actionsOf } from './acts.tsx'
import { undeclareStatements } from './actions.ts'
import type { BuildContext, BuildRequest } from './build.ts'
import type { Gap } from './gaps.ts'
import { knownBy, type Link, linksOf, type WorkflowModel, type WorkflowNode } from './model.ts'
import { took } from './runs.ts'

/** How many of a job's runs its details list, newest first. */
const runsShown = 25

/** The things a node uses, or the things that use it: how, and what. */
function Links(props: {
  label: string
  links: Link[]
  /** The declarations of this routine, by what each points at and how: what may be taken away. */
  mine: Map<string, DeclaredEdge>
  /** Whether the reader may take a declaration away. */
  adjust: boolean
  onOpen: (id: string) => void
  onRemove: (edge: DeclaredEdge) => void
}) {
  return (
    <Table withTableBorder aria-label={props.label}>
      <Table.Tbody>
        {props.links.map((link) => {
          // What a person declared is said to be so; what PostgreSQL records is said by
          // being the plain row it is.
          const said = link.edge.source === 'recorded' ? null : knownBy[link.edge.source]
          const declared =
            link.edge.source === 'declared'
              ? props.mine.get(`${link.edge.kind} ${link.other.name}`)
              : undefined
          return (
            <Table.Tr key={link.edge.id}>
              <Table.Td w={110}>{link.how}</Table.Td>
              <Table.Td>
                <Anchor component="button" size="sm" onClick={() => props.onOpen(link.other.id)}>
                  {link.other.detail} {link.other.title}
                </Anchor>
                {said && (
                  <Text span size="xs" c="dimmed" ml={6}>
                    {said}
                  </Text>
                )}
              </Table.Td>
              {declared && props.adjust && (
                <Table.Td w={1}>
                  <DangerButton
                    {...control}
                    aria-label={`Remove the link to ${link.other.title}`}
                    onClick={() => props.onRemove(declared)}
                  >
                    Remove
                  </DangerButton>
                </Table.Td>
              )}
            </Table.Tr>
          )
        })}
      </Table.Tbody>
    </Table>
  )
}

/**
 * The details of one step, beside the steps it is of. Four parts, in the order they are
 * wanted: what it is short of, what may be done to it, what it is connected to — each a way
 * to that thing — and its definition, which is long and so is shown when it is asked for.
 * Every button here shows its statement first, and runs it as the reader. Whoever may not
 * change the workflow is shown the first and the third, and nothing to do.
 */
export function NodePanel(props: {
  node: WorkflowNode | null
  model: WorkflowModel
  declared: DeclaredEdge[]
  context: BuildContext
  /** Whether the reader may make or change anything of the workflow. */
  adjust: boolean
  /** What this node is short of, and the form that would finish it. */
  gaps: Gap[]
  /** The scheduler's runs, newest first: those of a job are its own. */
  runs: JobRunInfo[]
  onOpen: (id: string) => void
  onBuild: (request: BuildRequest) => void
  onClose: () => void
  /** The actions are drawn at the head of the flow this node starts, and not again here. */
  headActions?: boolean
}) {
  const [shown, setShown] = useState(false)
  const { node } = props
  if (!node) return null
  const links = linksOf(props.model, node.id)
  const uses = links.filter((link) => link.out)
  const usedBy = links.filter((link) => !link.out)
  const mine = new Map(
    props.declared
      .filter((edge) => edge.routine === node.name)
      .map((edge) => [`${edge.kind} ${edge.target}`, edge])
  )
  const gaps = props.gaps.filter((gap) => gap.node === node.id)
  const job = node.kind === 'job' ? Number(node.id.slice('job:'.length)) : null
  const runs = job === null ? [] : props.runs.filter((run) => run.jobid === job).slice(0, runsShown)
  const doing =
    props.adjust && !props.headActions
      ? actionsOf(node, props.context, props.onBuild, props.model)
      : []
  const remove = (edge: DeclaredEdge) =>
    propose({
      title: 'Remove the manual link',
      statements: undeclareStatements(edge.id, edge.version),
      said: [
        `Take away the record that ${edge.routine} ${edge.kind} ${edge.target}.`,
        'The routine and what it points at stay as they are.',
      ],
      showSql: true,
    })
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
      {gaps.length > 0 && (
        <Part title="Suggestions">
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
      {doing.length > 0 && (
        <Part title="Actions">
          <Actions doing={doing} />
          <Text size="xs" c="dimmed">
            Nothing runs until you have seen its SQL.
          </Text>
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
          <Links
            label="Uses"
            links={uses}
            mine={mine}
            adjust={props.adjust}
            onOpen={props.onOpen}
            onRemove={remove}
          />
        </Part>
      )}
      {usedBy.length > 0 && (
        <Part title="Used by">
          <Links
            label="Used by"
            links={usedBy}
            mine={mine}
            adjust={props.adjust}
            onOpen={props.onOpen}
            onRemove={remove}
          />
        </Part>
      )}
      {runs.length > 0 && (
        <Part title="Runs">
          {/* Each run is said in full: how it ended, when it started, how long it took, and
              what it said — a message cut short is a failure nobody can read. */}
          <Stack gap="sm">
            {runs.map((run) => (
              <Stack gap={4} key={run.runid}>
                <Group gap="xs" wrap="nowrap">
                  <Badge color={run.status === 'failed' ? 'red' : 'teal'}>{run.status}</Badge>
                  <Text size="xs" c="dimmed">
                    {run.start_time} · {took(run)}
                  </Text>
                </Group>
                {run.return_message && (
                  <Code block aria-label="What the run said">
                    {run.return_message}
                  </Code>
                )}
              </Stack>
            ))}
          </Stack>
        </Part>
      )}
      {node.definition && (
        <Part title="Definition">
          {shown ? (
            // A long definition scrolls in its own place, and so may be reached by the keyboard.
            <ScrollArea.Autosize mah="40vh" viewportProps={{ tabIndex: 0 }}>
              <Code block aria-label="Definition">
                {node.definition}
              </Code>
            </ScrollArea.Autosize>
          ) : (
            <ToolButton onClick={() => setShown(true)}>Show definition</ToolButton>
          )}
        </Part>
      )}
    </Detail>
  )
}
