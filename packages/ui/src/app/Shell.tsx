import {
  Button,
  Group,
  Menu,
  NavLink,
  ScrollArea,
  Select,
  Stack,
  Text,
  UnstyledButton,
} from '@mantine/core'
import { Spotlight, spotlight } from '@mantine/spotlight'
import { useLocation, useNavigate, useParams } from '@tanstack/react-router'
import { ChevronDown, Search } from 'lucide-react'
import type { ReactNode } from 'react'
import { StatementDialog } from '../change/StatementDialog.tsx'
import { signOut, useSession } from '../session/session.ts'
import { Frame } from '../ui/Frame.tsx'
import { ButtonTo, NavLinkTo } from '../ui/links.tsx'
import { nameOf, schemasOf, tablesFirst } from './names.ts'
import { usePalette } from './palette.ts'

const modules = [
  { to: '/', label: 'Data', match: 'data' },
  { to: '/', label: 'Model', match: 'schemas' },
  { to: '/roles', label: 'Roles', match: 'roles' },
  { to: '/sql', label: 'SQL', match: 'sql' },
  { to: '/', label: 'Versions', match: 'versions' },
  { to: '/database', label: 'Database', match: 'database' },
] as const

/** The frame: the modules and who is signed in above, the pane at the left, the page. */
export function Shell({ children }: { children: ReactNode }) {
  const signed = useSession()
  const here = useLocation().pathname.split('/')[1] || 'data'
  const params = useParams({ strict: false }) as { schema?: string }
  const schema = params.schema ?? schemasOf(signed.catalog)[0]?.name ?? 'public'
  const actions = usePalette()
  const header = (
    <Group h="100%" px="md" justify="space-between" wrap="nowrap">
      <Group gap="xs" wrap="nowrap">
        <Text fw={700} mr="md">
          Platform
        </Text>
        {modules.map((m) => {
          const current = here === m.match ? 'page' : undefined
          const look = here === m.match ? 'light' : 'subtle'
          return m.match === 'schemas' ? (
            <ButtonTo
              key={m.label}
              to="/schemas/$schema"
              params={{ schema }}
              size="xs"
              variant={look}
              aria-current={current}
            >
              {m.label}
            </ButtonTo>
          ) : m.match === 'versions' ? (
            <ButtonTo
              key={m.label}
              to="/versions/$schema"
              params={{ schema }}
              size="xs"
              variant={look}
              aria-current={current}
            >
              {m.label}
            </ButtonTo>
          ) : (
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
      <Frame header={header} pane={<Pane module={here} schema={schema} />}>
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

function Pane({ module, schema }: { module: string; schema: string }) {
  const signed = useSession()
  const navigate = useNavigate()
  const { catalog, presentations } = signed
  const tables = catalog.tables.filter((t) => t.schema === schema)
  const readableOnly = (list: typeof tables) => list.filter((t) => t.can_select)
  const { main: allMain, aside: allAside } = tablesFirst(catalog, schema)
  const main = readableOnly(allMain)
  const aside = readableOnly(allAside)
  const pick = (
    <Select
      label="Schema"
      data={schemasOf(catalog).map((s) => ({
        value: s.name,
        label: nameOf(presentations, s.name),
      }))}
      value={schema}
      allowDeselect={false}
      onChange={(next) => {
        if (!next) return
        if (module === 'schemas')
          void navigate({ to: '/schemas/$schema', params: { schema: next } })
        else if (module === 'versions')
          void navigate({ to: '/versions/$schema', params: { schema: next } })
        else {
          const first = catalog.tables.find((t) => t.schema === next && t.can_select)
          if (first)
            void navigate({
              to: '/data/$schema/$table',
              params: { schema: next, table: first.name },
            })
        }
      }}
    />
  )
  const links =
    module === 'roles' ? (
      catalog.roles.map((r) => (
        <NavLinkTo
          key={r.name}
          to="/roles/$role"
          params={{ role: r.name }}
          label={r.name}
          description={r.login ? 'person' : 'group'}
        />
      ))
    ) : module === 'schemas' ? (
      <>
        <NavLinkTo
          to="/schemas/$schema"
          params={{ schema }}
          label="The schema"
          activeOptions={{ exact: true }}
        />
        <NavLinkTo to="/schemas/$schema/diagram" params={{ schema }} label="Diagram" />
        {tables.map((t) => (
          <NavLinkTo
            key={t.name}
            to="/schemas/$schema/tables/$table"
            params={{ schema, table: t.name }}
            label={nameOf(presentations, schema, t.name)}
          />
        ))}
      </>
    ) : module === 'data' ? (
      <>
        {main.map((t) => (
          <NavLinkTo
            key={t.name}
            to="/data/$schema/$table"
            params={{ schema, table: t.name }}
            label={nameOf(presentations, schema, t.name)}
          />
        ))}
        {aside.length > 0 && (
          <NavLink
            component="button"
            label="Join tables and views"
            defaultOpened={false}
            childrenOffset="sm"
          >
            {aside.map((t) => (
              <NavLinkTo
                key={t.name}
                to="/data/$schema/$table"
                params={{ schema, table: t.name }}
                label={nameOf(presentations, schema, t.name)}
              />
            ))}
          </NavLink>
        )}
      </>
    ) : null
  return (
    <ScrollArea h="100%">
      <Stack gap="xs" p="sm">
        {['data', 'schemas', 'versions'].includes(module) && pick}
        {links}
      </Stack>
    </ScrollArea>
  )
}
