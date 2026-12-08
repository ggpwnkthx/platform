import { Group, Stack, Table, Text } from '@mantine/core'
import { useState } from 'react'
import { Builder } from '../workflow/Builder.tsx'
import type { BuildRequest } from '../workflow/build.ts'
import { useWorkflow } from '../workflow/read.ts'
import { Empty, Loading, Page } from '../ui/Page.tsx'
import { ToolButton } from '../ui/controls.tsx'
import { AnchorTo } from '../ui/links.tsx'

/**
 * What this database's workflow is short of: a procedure no job runs, a trigger function no
 * trigger calls, a routine nothing is known to touch. It is the administrator's list — the
 * workflow page shows what runs and what it touches, and this says what is not wired up yet.
 * Each row opens the form that would finish it, already filled in, and each is a way to the
 * step it is short of. Whoever may make nothing of the workflow is shown nothing here.
 */
export function SetupPage() {
  const { model, context, adjust, gaps, pending } = useWorkflow()
  const [building, setBuilding] = useState<BuildRequest | null>(null)
  if (pending) return <Loading />
  if (!model)
    return (
      <Page quiet title="Workflow">
        <Empty>Nothing was read.</Empty>
      </Page>
    )
  if (!adjust)
    return (
      <Page quiet title="Workflow">
        <Empty>You may not make or change anything of this workflow.</Empty>
      </Page>
    )
  const nodes = new Map(model.nodes.map((node) => [node.id, node]))
  return (
    <Page quiet full title="Workflow">
      <Stack gap="sm">
        <Text size="sm" c="dimmed">
          What this database’s workflow is short of. Each opens a form that is already filled in,
          and you will see the SQL before anything runs.
        </Text>
        {gaps.length === 0 ? (
          <Empty>Nothing is short of anything: every routine is run, fired or known.</Empty>
        ) : (
          <Table withTableBorder aria-label="What the workflow is short of">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>What</Table.Th>
                <Table.Th>Why</Table.Th>
                <Table.Th>Step</Table.Th>
                <Table.Th aria-label="What to do" />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {gaps.map((gap) => {
                const node = nodes.get(gap.node)
                return (
                  <Table.Tr key={gap.id}>
                    <Table.Td>{gap.title}</Table.Td>
                    <Table.Td>
                      <Text size="sm" c="dimmed">
                        {gap.why}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      {node && (
                        <AnchorTo
                          to="/workflow"
                          search={{ flow: node.id, node: node.id }}
                          size="sm"
                        >
                          {node.detail} {node.name}
                        </AnchorTo>
                      )}
                    </Table.Td>
                    <Table.Td w={1}>
                      <Group justify="flex-end">
                        <ToolButton
                          aria-label={`Set up: ${gap.title}`}
                          onClick={() => setBuilding(gap.request)}
                        >
                          Set up
                        </ToolButton>
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                )
              })}
            </Table.Tbody>
          </Table>
        )}
      </Stack>
      {building && (
        <Builder request={building} context={context} onClose={() => setBuilding(null)} />
      )}
    </Page>
  )
}
