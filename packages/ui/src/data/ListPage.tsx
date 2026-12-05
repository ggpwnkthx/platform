import { Accordion, Badge, Button, Group, Paper, Stack, Text } from '@mantine/core'
import { layoutsOf, rowsById, type LayoutRow, sqlState } from '@platform/core'
import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { SortColumn } from 'react-data-grid'
import { nameOf } from '../app/names.ts'
import { told, useRead } from '../app/read.ts'
import type { ListSearch } from '../app/router.tsx'
import { propose } from '../change/change.ts'
import { useSession } from '../session/session.ts'
import { Fill } from '../ui/Frame.tsx'
import { Empty, Loaded, Page } from '../ui/Page.tsx'
import { Gallery, Kanban } from './Cards.tsx'
import { exportCsv, importCsv } from './csv.ts'
import { type Arranged, Grid } from './Grid.tsx'
import { removeStatement } from './rowForm.ts'
import { type Asked, groupsOf, rowQuery, useRows } from './rows.ts'
import { staging, useStaged } from './staging.ts'
import { ColumnsMenu } from './toolbar/ColumnsMenu.tsx'
import { CsvMenu } from './toolbar/CsvMenu.tsx'
import { FilterButton } from './toolbar/FilterButton.tsx'
import { GroupSelect } from './toolbar/GroupSelect.tsx'
import { KindSwitch } from './toolbar/KindSwitch.tsx'
import { LayoutsMenu } from './toolbar/LayoutsMenu.tsx'
import { SearchBox } from './toolbar/SearchBox.tsx'
import { filterFields, groupFields, readable, type Row, type Table, useTable } from './table.ts'

/** The rows of a table: in a grid, a gallery or stacks, arranged as the address says. */
export function ListPage() {
  const { schema, table } = useParams({ from: '/data/$schema/$table' })
  const t = useTable(schema, table)
  const { presentations } = useSession()
  return (
    <Page full title={nameOf(presentations, schema, table)} description={`${schema}.${table}`}>
      <Loaded query={t}>{(table) => <List t={table} />}</Loaded>
    </Page>
  )
}

function List({ t }: { t: Table }) {
  const signed = useSession()
  const search = useSearch({ from: '/data/$schema/$table' })
  const navigate = useNavigate({ from: '/data/$schema/$table' })
  const set = (patch: Partial<ListSearch>) =>
    void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })
  const open = (row: Row) =>
    void navigate({
      to: '/data/$schema/$table/$id',
      params: { schema: t.schema, table: t.table, id: String(row.id) },
    })
  staging.of(t.schema, t.table)
  const staged = useStaged()
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  // biome-ignore lint/correctness/useExhaustiveDependencies: another table forgets the rows chosen in this one
  useEffect(() => setSelected(new Set()), [t])
  // What is in view: the address's arrangement, then every column the reader may read.
  const arranged = useMemo<Arranged[]>(() => {
    const said = search.view?.columns ?? []
    const readableNames = readable(t).map((c) => c.name)
    const rest = readable(t)
      .filter((c) => !said.some((a) => a.column === c.name))
      .map((c) => ({ column: c.name, hidden: c.views.list === 'hide' || c.system }))
    return [...said.filter((a) => readableNames.includes(a.column)), ...rest]
  }, [search.view, t])
  const stamped = readable(t).some((c) => c.name === 'created_at')
  const asked: Asked = {
    filter: search.filter ?? { groups: [] },
    search: search.search ?? '',
    sort: search.sort ?? (stamped ? ['-created_at'] : []),
  }
  const sort: SortColumn[] = asked.sort.map((s) => ({
    columnKey: s.replace(/^-/, ''),
    direction: s.startsWith('-') ? 'DESC' : 'ASC',
  }))
  const kind = search.kind ?? 'grid'
  const layouts = useRead(['layouts', t.schema, t.table], (s) => layoutsOf(s.db, t.schema, t.table))
  const apply = (layout: LayoutRow) => {
    const d = layout.definition as {
      columns?: Arranged[]
      filter?: ListSearch['filter']
      sort?: string[]
      group?: { column: string }
    }
    set({
      view: { columns: d.columns ?? [] },
      filter: d.filter,
      sort: d.sort,
      group: d.group?.column,
      kind: layout.kind as 'grid',
      layout: layout.id,
    })
  }
  const chosen = [...selected]
  const statements = staging.statements(t.schema, t.table)
  return (
    <Stack gap="sm" flex={1} mih={0}>
      <Group gap="xs" wrap="wrap">
        <SearchBox value={asked.search} onChange={(v) => set({ search: v || undefined })} />
        <FilterButton
          fields={filterFields(t)}
          filter={asked.filter}
          onChange={(filter) => set({ filter: filter.groups.length ? filter : undefined })}
        />
        <ColumnsMenu
          fields={readable(t).map((c) => ({ name: c.name, label: c.label, operators: [] }))}
          arranged={arranged}
          onChange={(columns) => set({ view: { columns } })}
        />
        <GroupSelect
          fields={groupFields(t)}
          value={search.group}
          onChange={(group) => set({ group, open: undefined })}
        />
        <KindSwitch value={kind} onChange={(k) => set({ kind: k === 'grid' ? undefined : k })} />
        <LayoutsMenu
          t={t}
          layouts={layouts.data ?? []}
          search={search}
          onApply={apply}
          me={signed.identity.username}
        />
        <CsvMenu
          mayImport={t.mayInsert}
          onExport={() => void exportCsv(signed, t, rowQuery(t, asked)).catch(told)}
          onImport={(file) =>
            void file
              .text()
              .then((text) => {
                const { statements: inserts, skipped } = importCsv(t, text)
                propose({
                  title: `Add ${inserts.length} rows from ${file.name}${skipped.length ? ` (left out: ${skipped.join(', ')})` : ''}`,
                  statements: inserts,
                })
              })
              .catch(told)
          }
        />
        {t.mayInsert && (
          <Button
            size="xs"
            leftSection={<Plus size={14} />}
            ml="auto"
            onClick={() =>
              void navigate({
                to: '/data/$schema/$table/$id',
                params: { schema: t.schema, table: t.table, id: 'new' },
              })
            }
          >
            New row
          </Button>
        )}
      </Group>
      {kind === 'gallery' ? (
        <Gallery t={t} asked={asked} onOpen={open} />
      ) : kind === 'kanban' ? (
        <Kanban t={t} asked={asked} column={search.group} onOpen={open} />
      ) : search.group ? (
        <Grouped
          t={t}
          asked={asked}
          column={search.group}
          open={search.open}
          onOpenGroup={(key) => set({ open: key })}
          render={(groupAsked) => (
            <Rows
              t={t}
              asked={groupAsked}
              arranged={arranged}
              sort={sort}
              set={set}
              selected={selected}
              onSelect={setSelected}
              onOpen={open}
            />
          )}
        />
      ) : (
        <Rows
          t={t}
          asked={asked}
          arranged={arranged}
          sort={sort}
          set={set}
          selected={selected}
          onSelect={setSelected}
          onOpen={open}
        />
      )}
      {staged.size > 0 && (
        <Paper withBorder p="xs" bg="yellow.0" role="status">
          <Group justify="space-between">
            <Text size="sm">
              {staged.size === 1 ? 'One row is changed' : `${staged.size} rows are changed`} and not
              yet written.
            </Text>
            <Group gap="xs">
              <Button size="xs" variant="default" onClick={staging.forget}>
                Forget the changes
              </Button>
              <Button
                size="xs"
                onClick={() =>
                  propose({ title: 'Write the changed rows', statements, done: staging.forget })
                }
              >
                Review statements
              </Button>
            </Group>
          </Group>
        </Paper>
      )}
      {chosen.length > 0 && (
        <Paper withBorder p="xs" role="status">
          <Group justify="space-between">
            <Text size="sm">{chosen.length} chosen</Text>
            <Group gap="xs">
              <Button size="xs" variant="default" onClick={() => setSelected(new Set())}>
                Forget the choice
              </Button>
              {t.mayDelete && (
                <ChosenRemoval t={t} ids={chosen} done={() => setSelected(new Set())} />
              )}
            </Group>
          </Group>
        </Paper>
      )}
    </Stack>
  )
}

function ChosenRemoval({ t, ids, done }: { t: Table; ids: string[]; done: () => void }) {
  const signed = useSession()
  return (
    <Button
      size="xs"
      color="red"
      variant="light"
      onClick={async () => {
        // The rows are removed under the versions read with them: read them again, as they are now.
        const rows = await rowsById(signed.db, t.schema, t.table, ['id', 'version'], ids).catch(
          (error) => {
            told(error)
            return []
          }
        )
        propose({
          title: `Remove ${rows.length} rows`,
          statements: rows.map((row) => removeStatement(t, row)),
          done,
        })
      }}
    >
      Remove them
    </Button>
  )
}

function Rows(props: {
  t: Table
  asked: Asked
  arranged: Arranged[]
  sort: SortColumn[]
  set: (patch: Partial<ListSearch>) => void
  selected: ReadonlySet<string>
  onSelect: (selected: Set<string>) => void
  onOpen: (row: Row) => void
}) {
  const rows = useRows(props.t, props.asked)
  if (rows.isPending) return <Empty>Reading…</Empty>
  if (rows.isError)
    return (
      <Empty>
        {String(sqlState(rows.error) ?? '')} {String((rows.error as Error).message)}
      </Empty>
    )
  const pages = rows.data.pages
  const all = pages.flatMap((p) => p.rows as Row[])
  const names = Object.assign({}, ...pages.map((p) => p.names)) as Record<string, string>
  return (
    <Stack gap={4} flex={1} mih={320}>
      <Fill label="Rows">
        <Grid
          t={props.t}
          rows={all}
          arranged={props.arranged}
          names={names}
          sort={props.sort}
          onSort={(s) =>
            props.set({
              sort: s.length
                ? s.map((c) => (c.direction === 'DESC' ? `-${c.columnKey}` : c.columnKey))
                : undefined,
            })
          }
          onArrange={(columns) => props.set({ view: { columns } })}
          selected={props.selected}
          onSelect={props.onSelect}
          onOpen={props.onOpen}
          onEnd={() => {
            if (rows.hasNextPage && !rows.isFetchingNextPage) void rows.fetchNextPage()
          }}
        />
      </Fill>
      <Text size="xs" c="dimmed">
        {all.length} of {pages[0]?.total ?? 0} rows read
      </Text>
    </Stack>
  )
}

/** The rows in groups PostgreSQL counted, under the reader's rights and filter; an open group reads its own. */
function Grouped(props: {
  t: Table
  asked: Asked
  column: string
  open?: string
  onOpenGroup: (key: string | undefined) => void
  render: (asked: Asked) => React.ReactNode
}) {
  const groups = useRead(
    ['groups', props.t.schema, props.t.table, props.column, props.asked],
    (s) => groupsOf(s, props.t, props.column, props.asked)
  )
  return (
    <Loaded query={groups}>
      {(list) => (
        <Accordion
          value={props.open ?? null}
          onChange={(v) => props.onOpenGroup(v ?? undefined)}
          variant="separated"
        >
          {list.map((g) => (
            <Accordion.Item key={g.key} value={g.key}>
              <Accordion.Control>
                <Group gap="xs">
                  <Text size="sm">{g.key}</Text>
                  <Badge size="xs" variant="light">
                    {g.count}
                  </Badge>
                </Group>
              </Accordion.Control>
              <Accordion.Panel>
                {props.open === g.key && (
                  <Stack h={420}>
                    {props.render({ ...props.asked, group: { column: props.column, key: g.key } })}
                  </Stack>
                )}
              </Accordion.Panel>
            </Accordion.Item>
          ))}
        </Accordion>
      )}
    </Loaded>
  )
}
