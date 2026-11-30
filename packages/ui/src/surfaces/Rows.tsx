import { Page } from '../kit/Page.tsx'
import { ListActions } from './ListActions.tsx'
import { ListChange } from './ListChange.tsx'
import { ListDialogs } from './ListDialogs.tsx'
import { ListFilters } from './ListFilters.tsx'
import { ListTools } from './ListTools.tsx'
import { ListViews } from './ListViews.tsx'
import { DropColumn } from './DropColumn.tsx'
import { Selection } from './Selection.tsx'
import { WithRelated } from './WithRelated.tsx'
import { useListPage } from '../data/list-page.ts'
import { session } from '../session/session.ts'

/**
 * The rows of any table: what the catalog says it holds, in the order the reader arranged,
 * and the pages of them the address asks for. A cell that is edited is staged, and the
 * statement that would write it is shown before anything runs.
 */
export function Rows() {
  const list = useListPage()
  return (
    <WithRelated>
      <Page
        title={list.table}
        actions={
          <ListActions
            kind={list.kind}
            onSave={() => list.setDialog('saving')}
            onChange={list.say}
            onKind={list.moves.showKind}
            onExport={() => list.setDialog('exporting')}
            onImport={() => list.setDialog('importing')}
            onAdd={() =>
              void list.navigate({
                to: '/$resource/$key',
                params: { resource: list.resource, key: 'new' },
              })
            }
          />
        }
        tools={
          <ListTools
            view={list.view}
            columns={list.columns}
            filter={list.filter}
            search={list.asked}
            onFilter={() => list.setFiltering(true)}
            onChangeFilter={list.sayFilter}
            onChange={list.say}
          />
        }
      >
        {list.chosen.size ? (
          <Selection
            count={list.chosen.size}
            columns={list.columns}
            onTake={() => list.take(list.rows.data?.rows ?? [])}
            onChange={(values) =>
              list.editTogether(list.rows.data?.rows ?? [], list.columns, values, list.chosen)
            }
            onClear={() => list.setChosen(new Set())}
          />
        ) : null}
        <ListViews
          kind={list.kind}
          columns={list.grid}
          rows={list.held}
          groups={list.groups.data}
          stacks={list.stacks.data}
          openGroup={list.grouped ? (list.open?.key ?? null) : null}
          onGroup={(group) =>
            list.open?.key === group.key ? list.moves.closeGroup() : list.moves.openGroup(group.key)
          }
          getKey={list.moves.keyOf}
          onOpen={list.moves.open}
          onEdit={list.change}
          selected={list.chosen}
          onSelect={list.setChosen}
          range={{ write: list.paste }}
          menu={list.menu}
          onNew={list.newRow}
          fresh={list.fresh}
          widths={list.widths}
          onWidths={(widths) => list.say({ columns: list.resized(widths) })}
          onReorder={(source, target) => list.say({ columns: list.moved(source, target) })}
          at={list.at}
          onStep={list.moves.step}
          onStepExpanded={list.moves.stepExpanded}
          onMove={list.moves.move}
          onExpand={list.moves.expand}
          onCollapse={list.moves.collapse}
          expanded={list.expanded}
          total={list.grouped ? (list.open ? list.total : null) : (list.rows.data?.total ?? null)}
          page={list.page}
          pages={list.pages}
          group={list.grouped && list.open ? { key: list.open.key, page: list.ofGroup } : null}
          onTurnGroup={list.moves.turnGroup}
        />
        <ListDialogs
          schema={list.schema}
          table={list.table}
          relation={list.resource ?? ''}
          view={list.view}
          kind={list.kind}
          columns={list.known}
          readable={list.readable}
          filter={list.filter}
          sort={list.sort}
          dialog={list.dialog}
          onClose={() => list.setDialog(null)}
          onRan={() => void session.refresh()}
        />
        {list.dropping ? (
          <DropColumn
            schema={list.schema}
            table={list.table}
            column={list.dropping}
            onClose={() => list.setDropping(null)}
          />
        ) : null}
        <ListFilters
          columns={list.columns}
          filter={list.filter}
          start={list.filterBy ?? undefined}
          open={list.filtering}
          onChange={list.sayFilter}
          onClose={() => list.setFiltering(false)}
        />
        <ListChange
          changes={list.changes}
          onDiscard={list.clear}
          onRun={() => list.runIt(list.changes)}
          error={list.error}
          staged={list.staged.size + list.removed.size}
          blocker={list.guard.blocker}
        />
      </Page>
    </WithRelated>
  )
}
