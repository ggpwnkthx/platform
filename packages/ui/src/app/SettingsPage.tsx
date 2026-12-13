import {
  Alert,
  Button,
  Group,
  NumberInput,
  Paper,
  Radio,
  Select,
  Stack,
  Text,
  Title,
} from '@mantine/core'
import { type ReactNode, useEffect, useRef } from 'react'
import { useSession } from '../session/session.ts'
import {
  HELD,
  type Known,
  rowsHeld,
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
  const held = rowsHeld(useSetting('rowsHeld'))
  const saving = useSetting('saving') ?? 'review'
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
            description={
              zones.isPending
                ? 'Reading the time zones…'
                : 'PostgreSQL writes every date with a time in this zone: in the rows, in a search of them, in a CSV and in the answers to SQL. A time you write without a zone is read in it.'
            }
            // The zones are read when the page opens, and until they are there the picker would
            // hold one choice whose name is still to come. A searchable picker whose chosen
            // option changes its name writes that name into the box, so what a reader had typed
            // while the zones were coming would be lost: the picker is not offered until it has
            // its zones.
            disabled={zones.isPending}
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
        <Section title="Changing rows">
          <Radio.Group
            label="Saving"
            description="What happens when you finish writing in a cell of a grid. Either way the same statements run, as you, and PostgreSQL checks them."
            value={saving}
            onChange={(next) =>
              settings.set('saving', next === 'immediate' ? 'immediate' : undefined)
            }
          >
            <Group mt="xs">
              <Radio
                value="review"
                label="Show me first"
                description="What will change is said in words, with the SQL a click away, and runs when you say so."
              />
              <Radio
                value="immediate"
                label="Save as I go"
                description="Each change is written as you make it, as a spreadsheet writes, and may be taken back."
              />
            </Group>
          </Radio.Group>
          {saving === 'immediate' && (
            <Alert color="orange" title="Changes are written as you make them">
              A change is written to the database as soon as you finish the cell, and is kept for a
              while so that you can take it back. Removing rows still shows you the statements
              first.
            </Alert>
          )}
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
          <NumberInput
            label="Rows a list holds"
            description={`The most rows the list of a table, or the answer to a statement, holds at once: ${HELD.usual.toLocaleString('en-US')} unless you say otherwise. A table with more is read as far as this, and the rest is reached by its filter, its search, or an export.`}
            value={held}
            min={HELD.fewest}
            max={HELD.most}
            step={1000}
            allowDecimal={false}
            allowNegative={false}
            thousandSeparator=","
            clampBehavior="blur"
            onChange={(next) => {
              if (typeof next !== 'number') return
              const chosen = rowsHeld(next)
              settings.set('rowsHeld', chosen === HELD.usual ? undefined : chosen)
            }}
          />
          {held > HELD.heavy && (
            <Alert color="orange" title="This many rows may be more than the browser holds">
              Every row a list holds is kept in the browser’s memory, and is searched, sorted and
              drawn there. With {held.toLocaleString('en-US')} rows a list may take a long time to
              answer, the page may stop answering while it works, and the browser may close the tab
              when it runs out of memory — taking with it whatever you had written and not yet
              saved. Wide rows cost more than narrow ones. If that happens, sign in again and set
              this lower.
            </Alert>
          )}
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
