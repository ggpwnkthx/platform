import { Badge, Group, Paper, Stack, Text, Title } from '@mantine/core'
import type { ToOptions } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { isView, schemasOf } from '../app/names.ts'
import { KindTable } from '../kinds/KindTable.tsx'
import { extensions, sessions, tableSizes } from '../kinds/database.ts'
import { useSession } from '../session/session.ts'
import { Tiles } from '../ui/Frame.tsx'
import { AnchorTo } from '../ui/links.tsx'
import { Page } from '../ui/Page.tsx'

/** Where the administration starts: who you are on which server, and what it holds. */
export function OverviewPage() {
  const { identity, catalog } = useSession()
  const schemas = schemasOf(catalog).filter((s) => s.kind === 'user')
  const relations = catalog.tables.filter((t) => schemas.some((s) => s.name === t.schema))
  const people = catalog.roles.filter((r) => r.login).length
  const first = schemas[0]?.name
  return (
    <Page
      title="Admin"
      description={`${identity.database} on PostgreSQL ${identity.server_version}, Platform ${identity.platform_version}.`}
    >
      <Paper withBorder p="md">
        <Group gap="xl">
          <Fact label="Signed in as" value={identity.username} />
          <Fact label="Acting as" value={identity.effective_role} />
          {identity.is_operator && <Badge variant="light">Operator of the platform</Badge>}
          {identity.can_create_schema && <Badge variant="light">May make schemas</Badge>}
        </Group>
      </Paper>
      <Tiles>
        <Tile
          title="Schemas"
          count={schemas.length}
          note={`${relations.filter((t) => !isView(t)).length} tables and ${relations.filter(isView).length} views in them.`}
          to={
            first ? { to: '/admin/schemas/$schema', params: { schema: first } } : { to: '/admin' }
          }
        />
        <Tile
          title="Roles"
          count={catalog.roles.length}
          note={`${people} people who sign in, ${catalog.roles.length - people} groups.`}
          to={{ to: '/admin/roles' }}
        />
        <Tile
          title="Sessions"
          note="Who is connected and what they run."
          to={{ to: '/admin/sessions' }}
        />
        <Tile
          title="Storage"
          note="Each table’s size, its dead rows, and its upkeep."
          to={{ to: '/admin/storage' }}
        />
        <Tile
          title="Extensions"
          note="What the server offers, and what is installed."
          to={{ to: '/admin/extensions' }}
        />
      </Tiles>
    </Page>
  )
}

const Fact = ({ label, value }: { label: string; value: string }) => (
  <Stack gap={0}>
    <Text size="xs" c="dimmed">
      {label}
    </Text>
    <Text fw={700}>{value}</Text>
  </Stack>
)

function Tile(props: { title: string; count?: number; note: string; to: ToOptions }) {
  return (
    <Paper withBorder p="md">
      <Group justify="space-between" align="baseline">
        <AnchorTo {...props.to} fw={700}>
          {props.title}
        </AnchorTo>
        {props.count !== undefined && (
          <Title order={2} size="h3">
            {props.count}
          </Title>
        )}
      </Group>
      <Text size="sm" c="dimmed">
        {props.note}
      </Text>
    </Paper>
  )
}

/** A section of the administration that is one list, of the server as a whole. */
function Listed({ title, children }: { title: string; children: ReactNode }) {
  const { identity } = useSession()
  return (
    <Page
      title={title}
      description={`${identity.database} on PostgreSQL ${identity.server_version}.`}
    >
      {children}
    </Page>
  )
}

export const SessionsPage = () => (
  <Listed title="Sessions">
    <KindTable kind={sessions} where={{}} />
  </Listed>
)
export const StoragePage = () => (
  <Listed title="Storage">
    <KindTable kind={tableSizes} where={{}} />
  </Listed>
)
export const ExtensionsPage = () => (
  <Listed title="Extensions">
    <KindTable kind={extensions} where={{}} />
  </Listed>
)
