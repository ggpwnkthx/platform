import { Card, Stack, Text, Title } from '@mantine/core'
import { Plus } from 'lucide-react'
import { useSession } from '../session/session.ts'
import { Tiles } from '../ui/Frame.tsx'
import { AnchorTo, ToolButtonTo } from '../ui/links.tsx'
import { Empty, Loaded, Page } from '../ui/Page.tsx'
import { partsOf } from './model.ts'
import { useDashboards } from './read.ts'

/**
 * The dashboards the reader may see: their own, those shared with them, and — for an
 * operator, who is shown every dashboard — the rest. Each is a way to the page that draws
 * it.
 */
export function DashboardsPage() {
  const { identity } = useSession()
  const read = useDashboards()
  const parts = partsOf(read.data ?? [], identity.username)
  return (
    <Page
      title="Dashboards"
      description="The pages you have built, and those shared with you."
      actions={
        <ToolButtonTo to="/dashboards/new" variant="filled" leftSection={<Plus size={14} />}>
          New dashboard
        </ToolButtonTo>
      }
      full
    >
      <Loaded query={read}>
        {() =>
          parts.length === 0 ? (
            <Empty>No dashboards yet. Make one, or ask for one to be shared with you.</Empty>
          ) : (
            <Stack gap="lg">
              {parts.map((part) => (
                <Stack key={part.title} gap="xs" component="section" aria-label={part.title}>
                  <Title order={2} size="h4">
                    {part.title}
                  </Title>
                  <Tiles>
                    {part.entries.map((entry) => (
                      <Card key={entry.id} component="article" withBorder padding="md" radius="md">
                        <Stack gap={4}>
                          <AnchorTo to="/dashboards/$id" params={{ id: entry.id }} fw={600}>
                            {entry.name}
                          </AnchorTo>
                          {entry.notes && (
                            <Text size="sm" c="dimmed">
                              {entry.notes}
                            </Text>
                          )}
                          <Text size="xs" c="dimmed">
                            {entry.created_by === identity.username
                              ? `Shared with ${entry.shared_with ?? 'nobody'}`
                              : `Made by ${entry.created_by}, shared with ${entry.shared_with ?? 'nobody'}`}
                          </Text>
                        </Stack>
                      </Card>
                    ))}
                  </Tiles>
                </Stack>
              ))}
            </Stack>
          )
        }
      </Loaded>
    </Page>
  )
}
