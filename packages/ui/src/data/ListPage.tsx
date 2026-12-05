import { Button, Group, Stack } from '@mantine/core'
import { layoutsOf, type LayoutRow } from '@platform/core'
import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { SortColumn } from 'react-data-grid'
import { listedAsView, nameOf } from '../app/names.ts'
import { told, useRead } from '../app/read.ts'
import type { ListSearch } from '../app/router.tsx'
import { propose } from '../change/change.ts'
import { useSession } from '../session/session.ts'
import { Loaded, Page } from '../ui/Page.tsx'
import type { Arranged } from '../ui/arrange.ts'
import { Gallery, Kanban } from './Cards.tsx'
import { exportCsv, importCsv } from './csv.ts'
import { Grouped, Rows } from './ListRows.tsx'
import { Chosen, Staged } from './ListStatus.tsx'
import { type Asked, rowQuery } from './rows.ts'
import { staging, useStaged } from './staging.ts'
import { filterFields, groupFields, readable, type Row, type Table, useTable } from './table.ts'
import { ColumnsMenu } from './toolbar/ColumnsMenu.tsx'
import { CsvMenu } from './toolbar/CsvMenu.tsx'
import { FilterButton } from './toolbar/FilterButton.tsx'
import { GroupSelect } from './toolbar/GroupSelect.tsx'
import { KindSwitch } from './toolbar/KindSwitch.tsx'
import { LayoutsMenu } from './toolbar/LayoutsMenu.tsx'
import { SearchBox } from './toolbar/SearchBox.tsx'

/** The rows of a table: in a grid, a gallery or stacks, arranged as the address says. */
export function ListPage() {
  const { schema, table } = useParams({ from: '/data/$schema/$table' })
  const t = useTable(schema, table)
  const { catalog, presentations } = useSession()
  // A view says what it is under its name: it is read through, and takes no new rows.
  const shown = catalog.tables.find((x) => x.schema === schema && x.name === table)
  const what = shown && listedAsView(catalog, shown) ? ' · a view' : ''
  return (
    <Page
      full
      title={nameOf(presentations, schema, table)}
      description={`${schema}.${table}${what}`}
    >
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
      {staged.size > 0 && <Staged count={staged.size} statements={statements} />}
      {chosen.length > 0 && <Chosen t={t} ids={chosen} done={() => setSelected(new Set())} />}
    </Stack>
  )
}
