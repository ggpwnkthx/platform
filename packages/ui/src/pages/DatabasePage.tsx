import { Group, Stack, Text } from '@mantine/core'
import { KindTable } from '../kinds/KindTable.tsx'
import { extensions, sessions, tableSizes } from '../kinds/schema.ts'
import { useSession } from '../session/session.ts'
import { Page } from '../ui/Page.tsx'
import { Tabbed } from '../ui/Tabbed.tsx'

export function DatabasePage() {
  const { identity } = useSession()
  return (
    <Page
      title="Database"
      description={`${identity.database} on PostgreSQL ${identity.server_version}, Platform ${identity.platform_version}.`}
    >
      <Stack gap="xs">
        <Group gap="xl">
          <Text size="sm">
            Signed in as{' '}
            <Text span fw={700}>
              {identity.username}
            </Text>
          </Text>
          <Text size="sm">
            Acting as{' '}
            <Text span fw={700}>
              {identity.effective_role}
            </Text>
          </Text>
          {identity.is_operator && (
            <Text size="sm" c="indigo">
              An operator of the platform
            </Text>
          )}
        </Group>
      </Stack>
      <Tabbed
        tabs={[
          {
            value: 'sessions',
            label: 'Sessions',
            content: () => <KindTable kind={sessions} where={{}} />,
          },
          {
            value: 'tables',
            label: 'Tables by size',
            content: () => <KindTable kind={tableSizes} where={{}} />,
          },
          {
            value: 'extensions',
            label: 'Extensions',
            content: () => <KindTable kind={extensions} where={{}} />,
          },
        ]}
      />
    </Page>
  )
}
