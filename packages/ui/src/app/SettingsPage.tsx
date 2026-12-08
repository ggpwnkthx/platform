import { Button, Group, Paper, Radio, Select, Stack, Text, Title } from '@mantine/core'
import { type ReactNode, useEffect, useRef } from 'react'
import { useSession } from '../session/session.ts'
import {
  type Known,
  settings,
  type Start,
  useSetting,
  useSettings,
  useSettingsRead,
} from '../session/settings.ts'
import { Page } from '../ui/Page.tsx'
import { useColorScheme } from '../ui/ThemeProvider.tsx'
import { nameOf, schemasOf, tablesOf, viewsOf } from './names.ts'
import { queries, useRead } from './read.ts'

/**
 * The colour scheme, kept with the reader's settings. The browser keeps the choice too,
 * so that the page is drawn in it before anybody has signed in; the reader's own is laid
 * over that when they do, and a choice made anywhere on the page is written to both. A
 * reader who chose in this browser before their settings were kept brings the choice along.
 */
export function useKeptScheme() {
  const { choice, choose } = useColorScheme()
  const kept = useSetting('scheme')
  const read = useSettingsRead()
  const laid = useRef(-1)
  useEffect(() => {
    if (laid.current !== read) {
      laid.current = read
      if (kept && kept !== choice) {
        choose(kept)
        return
      }
    }
    if (choice !== (kept ?? 'auto')) settings.set('scheme', choice)
  }, [choice, choose, kept, read])
}

/** The choice that is no zone of the reader's: the server's own. No zone has a name without a letter. */
const servers = '-'

/** What is not a table, where a sign-in may start. */
const pages = [
  { value: 'first', label: 'The first table you may read' },
  { value: 'workflow', label: 'Workflow' },
  { value: 'sql', label: 'SQL' },
]
const tableValue = (schema: string, table: string) => JSON.stringify([schema, table])
const startValue = (start: Start | undefined) =>
  !start ? 'first' : start.page === 'table' ? tableValue(start.schema, start.table) : start.page
const startOf = (value: string): Start | undefined => {
  if (value === 'first') return undefined
  if (value === 'workflow' || value === 'sql') return { page: value }
  const [schema, table] = JSON.parse(value) as [string, string]
  return { page: 'table', schema, table }
}

/**
 * The reader's settings: what they have chosen for themself. Each is in force as it is
 * chosen and is kept in the database, where it is theirs alone, so the next browser they
 * sign in with finds it. Nothing here changes what they may read or write.
 */
export function SettingsPage() {
  const { catalog, presentations, identity } = useSession()
  const { choice, choose } = useColorScheme()
  const zone = useSetting('timeZone')
  const start = useSetting('start')
  const all = useSettings()
  const zones = useRead(['time zones'], async ({ db }) => ({
    names: (
      await db.query<{ name: string }>(
        `SELECT name FROM pg_timezone_names WHERE name !~ '^(posix|right)/' ORDER BY name`
      )
    ).rows.map((row) => row.name),
    server:
      (
        await db.query<{ zone: string }>(
          `SELECT reset_val AS zone FROM pg_settings WHERE name = 'TimeZone'`
        )
      ).rows[0]?.zone ?? '',
  }))
  // A zone that was chosen is offered, though this server should not list it.
  const zoneNames = [...new Set([...(zone ? [zone] : []), ...(zones.data?.names ?? [])])]
  const tables = schemasOf(catalog)
    .filter((s) => s.name !== 'platform')
    .map((s) => {
      const { main, joins } = tablesOf(catalog, s.name)
      return {
        group: nameOf(presentations, s.name),
        items: [...main, ...joins, ...viewsOf(catalog, s.name)]
          .filter((t) => t.can_select)
          .map((t) => ({
            value: tableValue(s.name, t.name),
            label: nameOf(presentations, s.name, t.name),
          }))
          .sort((a, b) => a.label.localeCompare(b.label)),
      }
    })
    .filter((group) => group.items.length > 0)
  const started = startValue(start)
  // A table that was chosen and is not read any more is still what was chosen.
  const gone =
    start?.page === 'table' && !tables.some((g) => g.items.some((i) => i.value === started))
      ? [{ value: started, label: `${start.schema}.${start.table} (not readable now)` }]
      : []
  const arranged = Object.keys(all).filter((name) => name.startsWith('records.'))
  return (
    <Page
      title="Settings"
      description={`What you have chosen for yourself, ${identity.username}. It is kept in the database, where it is yours alone, and is the same wherever you sign in.`}
    >
      <Stack gap="md" maw={560}>
        <Section title="Appearance">
          <Radio.Group
            label="Colour scheme"
            description="The header’s button turns the page from one to the other, and is kept here too."
            value={choice}
            onChange={(next) => choose(next as Known['scheme'])}
          >
            <Group mt="xs">
              <Radio value="auto" label="My system’s" />
              <Radio value="light" label="Light" />
              <Radio value="dark" label="Dark" />
            </Group>
          </Radio.Group>
        </Section>
        <Section title="Dates and times">
          <Select
            label="Time zone"
            description="PostgreSQL writes every date with a time in this zone: in the rows, in a search of them, in a CSV and in the answers to SQL. A time you write without a zone is read in it."
            data={[
              {
                value: servers,
                label: zones.data?.server ? `The server’s (${zones.data.server})` : 'The server’s',
              },
              ...zoneNames,
            ]}
            value={zone ?? servers}
            searchable
            allowDeselect={false}
            limit={100}
            nothingFoundMessage="No zone by that name"
            onChange={(next) => {
              settings.set('timeZone', !next || next === servers ? undefined : next)
              // What was read is written in the zone it was read in: it is read again.
              void queries.invalidateQueries()
            }}
          />
        </Section>
        <Section title="Starting">
          <Select
            label="Start page"
            description="Where you are taken when you sign in, and by the site’s own address."
            data={[{ group: 'Pages', items: [...pages, ...gone] }, ...tables]}
            value={started}
            searchable
            allowDeselect={false}
            onChange={(next) => next && settings.set('start', startOf(next))}
          />
        </Section>
        <Section title="Lists">
          <Group justify="space-between" wrap="nowrap">
            <Text size="sm">
              {arranged.length === 0
                ? 'The lists of the administration keep their columns as you arrange them. None is arranged yet.'
                : `The lists of the administration keep their columns as you arrange them: ${arranged.length} ${arranged.length === 1 ? 'is' : 'are'} arranged.`}
            </Text>
            <Button
              variant="default"
              disabled={arranged.length === 0}
              onClick={() => {
                for (const name of arranged) settings.set(name, undefined)
              }}
            >
              Forget them
            </Button>
          </Group>
        </Section>
      </Stack>
    </Page>
  )
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <Paper withBorder p="md">
    <Stack gap="sm">
      <Title order={2} size="h5">
        {title}
      </Title>
      {children}
    </Stack>
  </Paper>
)
