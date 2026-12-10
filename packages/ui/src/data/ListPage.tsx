import { Stack } from '@mantine/core'
import { layoutsOf, type LayoutRow } from '@platform/core'
import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { nameOf } from '../app/names.ts'
import { told, useRead } from '../app/read.ts'
import type { ListSearch } from '../app/router.tsx'
import { propose } from '../change/change.ts'
import { useSession } from '../session/session.ts'
import { ToolButton } from '../ui/controls.tsx'
import { Loaded, Page } from '../ui/Page.tsx'
import type { Arranged } from '../ui/arrange.ts'
import { Gallery, Kanban } from './Cards.tsx'
import { exportCsv, importCsv } from './csv.ts'
import { Grouped, Rows } from './ListRows.tsx'
import { Chosen, Staged } from './ListStatus.tsx'
import { type Asked, rowQuery } from './rows.ts'
import { staging, useStaged } from './staging.ts'
import { filterFields, groupFields, readable, type Row, type Table, useTable } from './table.ts'
import { KindSwitch } from './toolbar/KindSwitch.tsx'
import { LayoutsMenu } from './toolbar/LayoutsMenu.tsx'
import { Toolbar } from './toolbar/Toolbar.tsx'

/**
 * The rows of a table: in a grid, a gallery or stacks, arranged as the address says. The
 * page is drawn quiet: the pane beside it already says which table or view is open, so the
 * rows begin under the toolbar and take all the room that is left.
 */
export function ListPage() {
  const { schema, table } = useParams({ from: '/data/$schema/$table' })
  const t = useTable(schema, table)
  const { presentations } = useSession()
  return (
    <Page full quiet title={nameOf(presentations, schema, table)}>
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
  // What the rows may be filtered by: the columns of the table, and of the rows they reach.
  const fields = useMemo(() => filterFields(t, signed.catalog), [t, signed.catalog])
  const stamped = readable(t).some((c) => c.name === 'created_at')
  const asked: Asked = {
    filter: search.filter ?? { groups: [] },
    search: search.search ?? '',
    sort: search.sort ?? (stamped ? ['-created_at'] : []),
  }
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
      <Toolbar
        search={asked.search}
        onSearch={(v) => set({ search: v || undefined })}
        filter={asked.filter}
        filterFields={fields}
        onFilter={(filter) => set({ filter: filter.groups.length ? filter : undefined })}
        arranged={arranged}
        columns={readable(t).map((c) => ({ name: c.name, label: c.label, operators: [] }))}
        onArrange={(columns) => set({ view: { columns } })}
        group={search.group}
        groupFields={groupFields(t)}
        onGroup={(group) => set({ group, open: undefined })}
        onExport={() => void exportCsv(signed, t, rowQuery(t, asked)).catch(told)}
        mayImport={t.mayInsert}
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
        tools={
          t.mayInsert && (
            <ToolButton
              variant="filled"
              leftSection={<Plus size={14} />}
              onClick={() =>
                void navigate({
                  to: '/data/$schema/$table/$id',
                  params: { schema: t.schema, table: t.table, id: 'new' },
                })
              }
            >
              New row
            </ToolButton>
          )
        }
      >
        <KindSwitch value={kind} onChange={(k) => set({ kind: k === 'grid' ? undefined : k })} />
        <LayoutsMenu
          t={t}
          layouts={layouts.data ?? []}
          search={search}
          onApply={apply}
          me={signed.identity.username}
        />
      </Toolbar>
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
              sort={asked.sort}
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
          sort={asked.sort}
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
