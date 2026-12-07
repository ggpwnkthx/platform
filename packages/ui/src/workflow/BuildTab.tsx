import { Button, Group, Paper, Stack, Table, Text, Title } from '@mantine/core'
import { useMemo } from 'react'
import { type BuildContext, type BuildRequest, builds } from './build.ts'
import { gapsOf } from './gaps.ts'
import type { WorkflowModel } from './model.ts'

/**
 * The Build tab: what a workflow may be made of, and what this one is short of. The graph
 * shows what is there; this says what may be added to it, and what is missing from it.
 */
export function BuildTab(props: {
  context: BuildContext
  model: WorkflowModel
  onBuild: (request: BuildRequest) => void
}) {
  const gaps = useMemo(() => gapsOf(props.context, props.model), [props.context, props.model])
  const offered = builds.filter((one) => one.may?.(props.context) !== false)
  return (
    <Stack gap="xl">
      <Stack gap="xs">
        <Title order={2} size="h4">
          What to build
        </Title>
        <Text size="sm" c="dimmed">
          Pick what to make. Each opens a form, and shows the statements it comes to before they
          run, as you. On the graph, dragging from one card to another connects the two.
        </Text>
        <Group gap="sm" align="stretch">
          {offered.map((one) => (
            <Paper key={one.noun} withBorder p="md" w={300}>
              <Stack gap="sm" h="100%" justify="space-between">
                <Stack gap={4}>
                  <Text fw={600}>{one.title}</Text>
                  <Text size="sm" c="dimmed">
                    {one.note}
                  </Text>
                </Stack>
                <Group justify="flex-end">
                  <Button variant="default" onClick={() => props.onBuild({ build: one })}>
                    Build {one.noun}
                  </Button>
                </Group>
              </Stack>
            </Paper>
          ))}
        </Group>
      </Stack>
      <Stack gap="xs">
        <Title order={2} size="h4">
          Not wired yet
        </Title>
        <Text size="sm" c="dimmed">
          The routines you may run that no job runs, no trigger fires, or nothing is known to touch
          — each with the form that would wire it, already filled in.
        </Text>
        {gaps.length === 0 ? (
          <Text c="dimmed">
            Nothing is waiting: every routine you may run is scheduled, fired or declared.
          </Text>
        ) : (
          <Table withTableBorder aria-label="Not wired yet">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>What</Table.Th>
                <Table.Th>Why</Table.Th>
                <Table.Th>Make it</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {gaps.map((gap) => (
                <Table.Tr key={gap.id}>
                  <Table.Td>{gap.title}</Table.Td>
                  <Table.Td>
                    <Text c="dimmed" size="sm">
                      {gap.why}
                    </Text>
                  </Table.Td>
                  <Table.Td w={1}>
                    <Button variant="default" onClick={() => props.onBuild(gap.request)}>
                      Build
                    </Button>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Stack>
    </Stack>
  )
}
