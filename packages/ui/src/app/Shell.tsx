import { Button, Group, Menu, Select, Text, UnstyledButton } from '@mantine/core'
import { Spotlight, spotlight } from '@mantine/spotlight'
import { useLocation, useNavigate, useParams } from '@tanstack/react-router'
import { ChevronDown, Search } from 'lucide-react'
import type { Catalog } from '@platform/core'
import type { ReactNode } from 'react'
import { AdminPane } from '../admin/AdminPane.tsx'
import { StatementDialog } from '../change/StatementDialog.tsx'
import { signOut, useSession } from '../session/session.ts'
import { ColorSchemeToggle } from '../ui/ColorScheme.tsx'
import { Frame } from '../ui/Frame.tsx'
import { BrandMark } from '../ui/ThemeProvider.tsx'
import { PaneFold, PaneList, PaneSection } from '../ui/Pane.tsx'
import { ButtonTo, NavLinkTo } from '../ui/links.tsx'
import { listedAsView, nameOf, schemasOf, tablesOf, viewsOf } from './names.ts'
import { usePalette } from './palette.ts'

const modules = [
  { to: '/', label: 'Tables', match: 'tables' },
  { to: '/', label: 'Views', match: 'views' },
  { to: '/sql', label: 'SQL', match: 'sql' },
  { to: '/admin', label: 'Admin', match: 'admin' },
] as const

/** The frame: the modules and who is signed in above, the pane at the left, the page. */
export function Shell({ children }: { children: ReactNode }) {
  const signed = useSession()
  const params = useParams({ strict: false }) as { schema?: string; table?: string }
  const schema = params.schema ?? schemasOf(signed.catalog)[0]?.name ?? 'public'
  // The rows of a table and of a view are at the same address; which module it is in is
  // what the relation is, and a view that takes rows as a table does is with the tables.
  const section = useLocation().pathname.split('/')[1] || 'data'
  const shown = signed.catalog.tables.find((t) => t.schema === schema && t.name === params.table)
  const here =
    section === 'data'
      ? shown && listedAsView(signed.catalog, shown)
        ? 'views'
        : 'tables'
      : section
  // The tables, the views and the administration list something beside the page.
  const paned = here === 'tables' || here === 'views' || here === 'admin'
  const readableViews = signed.catalog.tables.filter(
    (t) => listedAsView(signed.catalog, t) && t.can_select
  )
  const firstView =
    readableViews.find((t) => t.schema === schema) ??
    readableViews.find((t) => t.schema !== 'platform')
  const actions = usePalette()
  const header = (
    <Group h="100%" px="md" justify="space-between" wrap="nowrap">
      <Group gap="xs" wrap="nowrap">
        <Group mr="md" wrap="nowrap">
          <BrandMark />
        </Group>
        {modules.map((m) => {
          const current = here === m.match ? 'page' : undefined
          const look = here === m.match ? 'light' : 'subtle'
          if (m.match === 'views')
            return (
              firstView && (
                <ButtonTo
                  key={m.label}
                  to="/data/$schema/$table"
                  params={{ schema: firstView.schema, table: firstView.name }}
                  size="xs"
                  variant={look}
                  aria-current={current}
                >
                  {m.label}
                </ButtonTo>
              )
            )
          return (
            <ButtonTo key={m.label} to={m.to} size="xs" variant={look} aria-current={current}>
              {m.label}
            </ButtonTo>
          )
        })}
      </Group>
      <Group gap="xs" wrap="nowrap">
        <Button
          variant="default"
          size="xs"
          leftSection={<Search size={14} />}
          onClick={spotlight.open}
        >
          Find…{' '}
          <Text span size="xs" c="dimmed" ml={6}>
            Ctrl K
          </Text>
        </Button>
        <ColorSchemeToggle />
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
          ) : (
            <Pane module={here} schema={schema} table={params.table} />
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

function Pane({ module, schema, table }: { module: string; schema: string; table?: string }) {
  const signed = useSession()
  const navigate = useNavigate()
  const { catalog, presentations } = signed
  const readableOnly = (list: Catalog['tables']) => list.filter((t) => t.can_select)
  const { main: allMain, joins: allJoins } = tablesOf(catalog, schema)
  const main = readableOnly(allMain)
  const joins = readableOnly(allJoins)
  const views = readableOnly(viewsOf(catalog, schema))
  // The first of the relations a module lists in a schema, if the reader may read one there.
  const firstIn = (s: string) =>
    module === 'views'
      ? readableOnly(viewsOf(catalog, s))[0]
      : (() => {
          const { main, joins } = tablesOf(catalog, s)
          return readableOnly(main)[0] ?? readableOnly(joins)[0]
        })()
  const pickable = schemasOf(catalog).filter((s) => s.name === schema || firstIn(s.name))
  const pick = (
    <Select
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
  const link = (t: Catalog['tables'][number]) => (
    <NavLinkTo
      key={t.name}
      to="/data/$schema/$table"
      params={{ schema, table: t.name }}
      label={nameOf(presentations, schema, t.name)}
    />
  )
  return (
    <PaneList>
      <PaneSection title="Schema">{pick}</PaneSection>
      {module === 'tables' ? (
        <PaneSection title="Tables">
          {main.map(link)}
          {joins.length > 0 && (
            <PaneFold label="Link tables" opened={joins.some((t) => t.name === table)}>
              {joins.map(link)}
            </PaneFold>
          )}
        </PaneSection>
      ) : (
        <PaneSection title="Views">{views.map(link)}</PaneSection>
      )}
    </PaneList>
  )
}
