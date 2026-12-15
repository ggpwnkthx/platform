import { Badge, Group, Menu, Select, Text, UnstyledButton } from '@mantine/core'
import { Spotlight, spotlight } from '@mantine/spotlight'
import { useLocation, useNavigate, useParams } from '@tanstack/react-router'
import { ChevronDown, Search } from 'lucide-react'
import type { Catalog } from '@platform/core'
import type { ReactNode } from 'react'
import { AdminPane } from '../admin/AdminPane.tsx'
import { StatementDialog } from '../change/StatementDialog.tsx'
import { DashboardsPane } from '../dashboard/DashboardsPane.tsx'
import { signOut, useSession } from '../session/session.ts'
import { ColorSchemeToggle } from '../ui/ColorScheme.tsx'
import { control, ToolButton } from '../ui/controls.tsx'
import { Frame } from '../ui/Frame.tsx'
import { BrandMark } from '../ui/ThemeProvider.tsx'
import { Pane, PaneFold, paneLink, PaneSection, TableMark, ViewMark } from '../ui/Pane.tsx'
import { MenuItemTo, PaneLinkTo, ToolButtonTo } from '../ui/links.tsx'
import { useStagedTables } from '../data/staging.ts'
import { Help } from './Help.tsx'
import { nameOf, schemasOf, tablesOf, viewsOf } from './names.ts'
import { usePalette } from './palette.ts'
import { useKeptScheme } from './SettingsPage.tsx'

/** The frame: the module and who is signed in above, the pane at the left, the page. */
export function Shell({ children }: { children: ReactNode }) {
  const signed = useSession()
  const params = useParams({ strict: false }) as { schema?: string; table?: string }
  const schema = params.schema ?? schemasOf(signed.catalog)[0]?.name ?? 'public'
  // The rows of a table and of a view are at the same address, and one module holds both:
  // the pane beside them is what says which is which.
  const here = useLocation().pathname.split('/')[1] || 'data'
  // The data, the dashboards and the administration list something beside the page.
  const paned = here === 'data' || here === 'admin' || here === 'dashboards'
  const actions = usePalette()
  useKeptScheme()
  const header = (
    <Group h="100%" px="md" justify="space-between" wrap="nowrap">
      <Group gap="xs" wrap="nowrap">
        <Group mr="md" wrap="nowrap">
          <BrandMark />
        </Group>
        <ToolButtonTo
          to="/data"
          variant={here === 'data' ? 'light' : 'subtle'}
          aria-current={here === 'data' ? 'page' : undefined}
        >
          Data
        </ToolButtonTo>
        <ToolButtonTo
          to="/workflow"
          variant={here === 'workflow' ? 'light' : 'subtle'}
          aria-current={here === 'workflow' ? 'page' : undefined}
        >
          Workflow
        </ToolButtonTo>
        <ToolButtonTo
          to="/dashboards"
          variant={here === 'dashboards' ? 'light' : 'subtle'}
          aria-current={here === 'dashboards' ? 'page' : undefined}
        >
          Dashboards
        </ToolButtonTo>
      </Group>
      <Group gap="xs" wrap="nowrap">
        <ToolButton leftSection={<Search size={14} />} onClick={spotlight.open}>
          Find…{' '}
          <Text span size="xs" c="dimmed" ml={6}>
            Ctrl K
          </Text>
        </ToolButton>
        <ColorSchemeToggle />
        <Help />
        <Menu position="bottom-end">
          <Menu.Target>
            <UnstyledButton aria-label={`Signed in as ${signed.identity.username}`}>
              <Group gap={4}>
                <Text size="sm">{signed.identity.username}</Text>
                <ChevronDown size={14} />
              </Group>
            </UnstyledButton>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Label>PostgreSQL {signed.identity.server_version}</Menu.Label>
            <Menu.Divider />
            {/* SQL and the administration are not the reader's every day: they are in the
                menu of the person signed in, under the server they are signed in to. */}
            <MenuItemTo to="/sql" aria-current={here === 'sql' ? 'page' : undefined}>
              SQL
            </MenuItemTo>
            <MenuItemTo to="/admin" aria-current={here === 'admin' ? 'page' : undefined}>
              Admin
            </MenuItemTo>
            <Menu.Divider />
            {/* What the reader has chosen for themself, beside the way out. */}
            <MenuItemTo to="/settings" aria-current={here === 'settings' ? 'page' : undefined}>
              Settings
            </MenuItemTo>
            <Menu.Item onClick={signOut}>Sign out</Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </Group>
    </Group>
  )
  return (
    <>
      <Frame
        header={header}
        pane={
          paned &&
          (here === 'admin' ? (
            <AdminPane />
          ) : here === 'dashboards' ? (
            <DashboardsPane />
          ) : (
            <DataPane schema={schema} table={params.table} />
          ))
        }
      >
        {children}
      </Frame>
      <Spotlight
        actions={actions}
        nothingFound="Nothing by that name"
        highlightQuery
        limit={12}
        searchProps={{
          placeholder: 'Tables, rows of the model, roles, pages…',
          'aria-label': 'Find',
        }}
      />
      <StatementDialog />
    </>
  )
}

/**
 * The pane beside the rows: a schema, then what it holds that the reader may read. The
 * tables and the views are one list of two parts, kept apart by their headings; a view is
 * marked as well, so that a long list still tells one from a table. Each part is read in
 * the order of the names as they are shown, which is not always the order of the names
 * PostgreSQL holds them under.
 */
function DataPane({ schema, table }: { schema: string; table?: string }) {
  const signed = useSession()
  const navigate = useNavigate()
  const { catalog, presentations } = signed
  // The tables whose changes are not written yet: each is marked in the pane, so that a
  // reader who went to look at another table finds their changes again.
  const unsaved = useStagedTables()
  const readableOnly = (list: Catalog['tables']) => list.filter((t) => t.can_select)
  const shown = (t: Catalog['tables'][number]) => nameOf(presentations, schema, t.name)
  const inSchema = (s: string) => {
    const { main, joins } = tablesOf(catalog, s)
    const byName = (a: Catalog['tables'][number], b: Catalog['tables'][number]) =>
      shown(a).localeCompare(shown(b))
    return {
      tables: readableOnly(main).sort(byName),
      joins: readableOnly(joins).sort(byName),
      views: readableOnly(viewsOf(catalog, s)).sort(byName),
    }
  }
  const { tables, joins, views } = inSchema(schema)
  // A schema opens on what the reader was reading: a view, if they had a view open.
  const onView = !!table && views.some((t) => t.name === table)
  const firstIn = (s: string) => {
    const { tables, joins, views } = inSchema(s)
    return (onView ? views[0] : tables[0]) ?? tables[0] ?? joins[0] ?? views[0]
  }
  const pickable = schemasOf(catalog).filter((s) => s.name === schema || firstIn(s.name))
  const pick = (
    <Select
      {...control}
      aria-label="Schema"
      data={pickable.map((s) => ({
        value: s.name,
        label: nameOf(presentations, s.name),
      }))}
      value={schema}
      allowDeselect={false}
      onChange={(next) => {
        if (!next) return
        const first = firstIn(next)
        if (first)
          void navigate({ to: '/data/$schema/$table', params: { schema: next, table: first.name } })
      }}
    />
  )
  const link = (t: Catalog['tables'][number], mark: ReactNode) => (
    <PaneLinkTo
      key={t.name}
      to="/data/$schema/$table"
      params={{ schema, table: t.name }}
      label={nameOf(presentations, schema, t.name)}
      activeOptions={paneLink.under}
      leftSection={mark}
      rightSection={
        unsaved.includes(`${schema}.${t.name}`) ? (
          <Badge variant="dot" aria-label="Changes not yet written" />
        ) : undefined
      }
    />
  )
  return (
    <Pane head={pick}>
      {tables.length + joins.length > 0 && (
        <PaneSection title="Tables">
          {tables.map((t) => link(t, <TableMark />))}
          {joins.length > 0 && (
            <PaneFold label="Link tables" opened={joins.some((t) => t.name === table)}>
              {joins.map((t) => link(t, <TableMark />))}
            </PaneFold>
          )}
        </PaneSection>
      )}
      {views.length > 0 && (
        <PaneSection title="Views">{views.map((t) => link(t, <ViewMark />))}</PaneSection>
      )}
    </Pane>
  )
}
