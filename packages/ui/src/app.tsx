import { createBrowserHistory, parseHref } from '@tanstack/history'
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
  useParams,
} from '@tanstack/react-router'
import { type LayoutRow, presentationOf } from '@platform/core'
import { Rows3, SquareCode, History, HardDrive, Settings2, Users } from 'lucide-react'
import { useState } from 'react'
import * as v from 'valibot'
import { iconSize } from './kit/icons.tsx'
import { Alone, Shell } from './kit/Shell.tsx'
import { Roles } from './surfaces/Access.tsx'
import { Model } from './surfaces/Model.tsx'
import { useLayouts, scopeOf } from './data/layouts.ts'
import { Rows } from './surfaces/Rows.tsx'
import { Row } from './surfaces/Row.tsx'
import { ShareLayout } from './surfaces/ShareLayout.tsx'
import { RemoveLayout } from './surfaces/RemoveLayout.tsx'
import { SignIn } from './surfaces/SignIn.tsx'
import { Sql } from './surfaces/Sql.tsx'
import { Activity } from './surfaces/Activity.tsx'
import { Database } from './surfaces/Database.tsx'
import { session, signOut, useSigned } from './session/session.ts'

/**
 * The address of a list: what it filters by, how it is sorted, and which page of the rows is
 * shown. It is said in the hash, in the address's own words, and nowhere else.
 */
export const listSearch = v.object({
  /** What the rows are filtered by. */
  filter: v.optional(v.record(v.string(), v.unknown())),
  /** What the reader is looking for, across the columns they may read. */
  search: v.optional(v.string()),
  sort: v.optional(v.string()),
  page: v.optional(v.number()),
  /** Which row of the page a form holds. */
  at: v.optional(v.number()),
  /** The row opened in place, by its key. */
  expanded: v.optional(v.string()),
  /** The kind of view the rows are shown in: a grid, a gallery, a kanban, a form. */
  kind: v.optional(v.string()),
  /**
   * The group that is open, and the page of it that is shown: the group reads its own
   * pages, and the table's own page is its own.
   */
  group: v.optional(v.object({ key: v.string(), page: v.optional(v.number()) })),
  /** What the reader arranged: the columns, the sort, the filter, the grouping. */
  view: v.optional(v.record(v.string(), v.unknown())),
})

const top = createRootRoute({ component: Frame })
const at = (path: string) => ({ getParentRoute: () => top, path })
const routes = top.addChildren([
  createRoute({
    ...at('/'),
    beforeLoad: () => {
      const table = session.get()?.catalog.tables[0]
      throw redirect({
        to: '/$resource',
        params: { resource: table ? `${table.schema}.${table.name}` : 'newsroom.articles' },
      })
    },
  }),
  createRoute({ ...at('/$resource'), validateSearch: listSearch, component: Rows }),
  createRoute({ ...at('/$resource/$key'), validateSearch: listSearch, component: Row }),
  createRoute({ ...at('/schemas/$schema'), component: Model }),
  createRoute({ ...at('/roles'), component: Roles }),
  createRoute({ ...at('/roles/$role'), component: Roles }),
  createRoute({ ...at('/schemas/$schema/$table'), component: Model }),
  createRoute({ ...at('/sql'), component: Sql }),
  createRoute({ ...at('/activity/$schema'), component: Activity }),
  createRoute({ ...at('/database'), component: Database }),
])
/**
 * The address after the # is the whole address here. The stock hash history reads the
 * document's own ?query into the route's search, and corrupts it when the hash has a search
 * of its own (#/t?page=2 + ?as=x reads page as "2?as=x").
 */
const history = createBrowserHistory({
  parseLocation: () => parseHref(location.hash.slice(1) || '/', window.history.state),
  createHref: (href) => `${location.pathname}${location.search}#${href}`,
})
const router = createRouter({ routeTree: routes, history })

/** The frame: the modules, the pane of the schema in view, and the page. */
function Frame() {
  const signed = useSigned()
  const { resource, schema: said } = useParams({ strict: false }) as {
    resource?: string
    schema?: string
  }
  const layouts = useLayouts(resource ?? '')
  const [sharing, setSharing] = useState<LayoutRow | null>(null)
  const [removing, setRemoving] = useState<LayoutRow | null>(null)
  if (!signed)
    return (
      <Alone>
        <SignIn />
      </Alone>
    )
  const { catalog, presentations } = signed
  // One schema at a time: the schema in the address is the one in view.
  const named = resource?.includes('.') ? resource.split('.')[0]! : (said ?? '')
  const schema =
    catalog.schemas.find((one) => one.name === named) ??
    catalog.schemas.find((one) => one.kind === 'user') ??
    catalog.schemas[0]
  const tables = catalog.tables.filter((table) => table.schema === schema?.name)
  const here = (path: string) => location.hash.slice(1).startsWith(path)
  // The pane is drawn in the modules read one schema at a time, and not in the others.
  const inPane = !here('/roles') && !here('/sql') && !here('/database')
  return (
    <Shell
      modules={[
        {
          label: 'Data',
          to: '/$resource',
          icon: <Rows3 size={20} />,
          here:
            here('/') &&
            !here('/roles') &&
            !here('/sql') &&
            !here('/activity') &&
            !here('/database'),
        },
        { label: 'Roles', to: '/roles', icon: <Users size={20} />, here: here('/roles') },
        { label: 'SQL', to: '/sql', icon: <SquareCode size={20} />, here: here('/sql') },
        {
          label: 'Activity',
          to: `/activity/${schema?.name ?? ''}`,
          icon: <History size={20} />,
          here: here('/activity'),
        },
        {
          label: 'Database',
          to: '/database',
          icon: <HardDrive size={20} />,
          here: here('/database'),
        },
      ]}
      pane={
        inPane
          ? [
              {
                said: 'Tables',
                items: tables.map((table) => {
                  const said = presentationOf(presentations, table.schema, table.name)
                  const place = `${table.schema}.${table.name}`
                  return {
                    label: said.displayName ?? table.name,
                    to: `/${place}`,
                    here: resource === place,
                    icon: said.icon ?? undefined,
                    color: said.color ?? undefined,
                    layouts: (layouts.data ?? [])
                      .filter((layout) => layout.relation === place)
                      .map((layout) => ({
                        id: layout.id,
                        name: layout.name,
                        scope: scopeOf(layout),
                        to: `/${place}?view=${encodeURIComponent(JSON.stringify(layout.definition))}&kind=${layout.kind}`,
                      })),
                  }
                }),
              },
              {
                said: 'Schema',
                items: [
                  {
                    label: 'Definition',
                    to: `/schemas/${schema?.name ?? ''}`,
                    mark: <Settings2 size={iconSize} />,
                  },
                ],
              },
            ]
          : undefined
      }
      onSignOut={signOut}
      onShareLayout={(id) => {
        const found = (layouts.data ?? []).find((one) => one.id === id)
        if (found) setSharing(found)
      }}
      onRemoveLayout={(id) => {
        const found = (layouts.data ?? []).find((one) => one.id === id)
        if (found) setRemoving(found)
      }}
    >
      <Outlet />
      {sharing ? <ShareLayout layout={sharing} onClose={() => setSharing(null)} /> : null}
      {removing ? <RemoveLayout layout={removing} onClose={() => setRemoving(null)} /> : null}
    </Shell>
  )
}

export { router }
