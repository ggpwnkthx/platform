import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Navigate,
  Outlet,
  useParams,
  useSearch,
} from '@tanstack/react-router'
import { type Condition, maxHops, operators } from '@platform/core'
import * as v from 'valibot'
import { EditDashboardPage, NewDashboardPage } from '../dashboard/BuilderPage.tsx'
import { DashboardPage } from '../dashboard/DashboardPage.tsx'
import { DashboardsPage } from '../dashboard/DashboardsPage.tsx'
import { ListPage } from '../data/ListPage.tsx'
import { RowPage } from '../data/RowPage.tsx'
import { ExtensionsPage, OverviewPage, SessionsPage, StoragePage } from '../admin/AdminPages.tsx'
import { DiagramPage } from '../admin/DiagramPage.tsx'
import { RolesPage } from '../admin/RolesPage.tsx'
import { SchemaPage } from '../admin/SchemaPage.tsx'
import { SetupPage } from '../admin/SetupPage.tsx'
import { useSigned } from '../session/session.ts'
import { useSetting } from '../session/settings.ts'
import { NotFound, RouteFailed } from '../ui/Boundary.tsx'
import { SiteOverlays } from '../ui/overlays.tsx'
import { tablesOf } from './names.ts'
import { Shell } from './Shell.tsx'
import { SettingsPage } from './SettingsPage.tsx'
import { SignIn } from './SignIn.tsx'
import { SqlPage } from './SqlPage.tsx'
import { WorkflowPage } from '../workflow/WorkflowPage.tsx'

/**
 * The addresses. The address is a hash, so one document serves every page; the working
 * state of a list — its filter, sort, grouping, view and columns — is in the address too.
 */
function Root() {
  const signed = useSigned()
  return (
    <>
      {signed ? (
        <Shell>
          <Outlet />
        </Shell>
      ) : (
        <SignIn />
      )}
      {/* What the site draws over the interface, whether a person is signed in or not. */}
      <SiteOverlays />
    </>
  )
}
const root = createRootRoute({ component: Root })

/** The data: the first table the reader may read, or SQL where they may read none. */
function Data() {
  const signed = useSigned()
  const catalog = signed?.catalog
  const first =
    catalog?.schemas
      .filter((s) => s.name !== 'platform')
      .map((s) => tablesOf(catalog, s.name))
      .flatMap(({ main, joins }) => [...main, ...joins])
      .find((t) => t.can_select) ??
    catalog?.tables.find((t) => t.can_select && t.schema !== 'platform')
  return first ? (
    <Navigate
      to="/data/$schema/$table"
      params={{ schema: first.schema, table: first.name }}
      replace
    />
  ) : (
    <Navigate to="/sql" replace />
  )
}

/**
 * Where a sign-in starts: the page the reader chose in their settings, or the data. A
 * table they chose and may no longer read is not a page of theirs: the data is.
 */
function Home() {
  const signed = useSigned()
  const start = useSetting('start')
  if (start?.page === 'workflow') return <Navigate to="/workflow" replace />
  if (start?.page === 'sql') return <Navigate to="/sql" replace />
  if (
    start?.page === 'table' &&
    signed?.catalog.tables.some(
      (t) => t.schema === start.schema && t.name === start.table && t.can_select
    )
  )
    return (
      <Navigate
        to="/data/$schema/$table"
        params={{ schema: start.schema, table: start.table }}
        replace
      />
    )
  return <Data />
}

/**
 * A condition, and the conditions inside it: one for each relation it follows, `maxHops` of
 * them. The address is written by anyone, so it is read to that depth and no deeper —
 * what lies below is left out, and a condition never nests without end.
 */
const conditionOf = (hops: number): v.GenericSchema<Condition> =>
  v.object({
    column: v.string(),
    op: v.picklist(operators),
    value: v.unknown(),
    ...(hops > 0 ? { where: v.optional(conditionOf(hops - 1)) } : {}),
  }) as v.GenericSchema<Condition>
const condition = conditionOf(maxHops)
const filter = v.object({
  groups: v.array(v.object({ any: v.boolean(), conditions: v.array(condition) })),
})
const arrangement = v.object({
  columns: v.optional(
    v.array(
      v.object({
        column: v.string(),
        width: v.optional(v.number()),
        hidden: v.optional(v.boolean()),
        frozen: v.optional(v.boolean()),
      })
    )
  ),
})
const listSearch = v.object({
  filter: v.optional(filter),
  sort: v.optional(v.array(v.string())),
  search: v.optional(v.string()),
  group: v.optional(v.string()),
  // The groups of a grouped list that are open: one, as an address written by hand, or several.
  open: v.optional(v.union([v.string(), v.array(v.string())])),
  kind: v.optional(v.picklist(['grid', 'gallery', 'kanban'])),
  view: v.optional(arrangement),
  layout: v.optional(v.string()),
})
export type ListSearch = v.InferOutput<typeof listSearch>
const tabSearch = v.object({ tab: v.optional(v.string()) })
const roleSearch = v.object({ role: v.optional(v.string()) })
const schemaSearch = v.object({
  tab: v.optional(v.string()),
  table: v.optional(v.string()),
  part: v.optional(v.string()),
})
const databaseSearch = v.object({ tab: v.optional(v.string()), role: v.optional(v.string()) })
/** The builder: the widget whose settings are open, by its id, or `new` for one being made. */
const widgetSearch = v.object({ widget: v.optional(v.string()) })
/** The workflow: which flow is open, the step whose details are open, and the card in focus. */
const workflowSearch = v.object({
  flow: v.optional(v.string()),
  node: v.optional(v.string()),
  focus: v.optional(v.string()),
})

/** Where the Database page's tabs went in the administration. */
const databaseTabs = {
  sessions: '/admin/sessions',
  roles: '/admin/roles',
  tables: '/admin/storage',
  extensions: '/admin/extensions',
} as const

const routes = [
  createRoute({ getParentRoute: () => root, path: '/', component: Home }),
  createRoute({ getParentRoute: () => root, path: '/data', component: Data }),
  createRoute({
    getParentRoute: () => root,
    path: '/data/$schema/$table',
    validateSearch: listSearch,
    component: ListPage,
  }),
  createRoute({ getParentRoute: () => root, path: '/data/$schema/$table/$id', component: RowPage }),
  createRoute({ getParentRoute: () => root, path: '/admin', component: OverviewPage }),
  createRoute({ getParentRoute: () => root, path: '/admin/sessions', component: SessionsPage }),
  createRoute({
    getParentRoute: () => root,
    path: '/admin/roles',
    validateSearch: roleSearch,
    component: RolesPage,
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/admin/schemas/$schema',
    validateSearch: schemaSearch,
    component: SchemaPage,
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/admin/schemas/$schema/diagram',
    component: DiagramPage,
  }),
  createRoute({ getParentRoute: () => root, path: '/admin/storage', component: StoragePage }),
  createRoute({ getParentRoute: () => root, path: '/admin/extensions', component: ExtensionsPage }),
  createRoute({ getParentRoute: () => root, path: '/admin/workflow', component: SetupPage }),
  // The addresses the model, the roles and the database had before the administration.
  createRoute({
    getParentRoute: () => root,
    path: '/schemas/$schema',
    validateSearch: tabSearch,
    component: function Schema() {
      const { schema } = useParams({ from: '/schemas/$schema' })
      const { tab } = useSearch({ from: '/schemas/$schema' })
      return <Navigate to="/admin/schemas/$schema" params={{ schema }} search={{ tab }} replace />
    },
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/schemas/$schema/diagram',
    component: function Diagram() {
      const { schema } = useParams({ from: '/schemas/$schema/diagram' })
      return <Navigate to="/admin/schemas/$schema/diagram" params={{ schema }} replace />
    },
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/schemas/$schema/tables/$table',
    validateSearch: tabSearch,
    component: function Table() {
      const { schema, table } = useParams({ from: '/schemas/$schema/tables/$table' })
      const { tab } = useSearch({ from: '/schemas/$schema/tables/$table' })
      return (
        <Navigate
          to="/admin/schemas/$schema"
          params={{ schema }}
          search={{ table, part: tab }}
          replace
        />
      )
    },
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/roles',
    component: () => <Navigate to="/admin/roles" replace />,
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/roles/$role',
    component: function Role() {
      const { role } = useParams({ from: '/roles/$role' })
      return <Navigate to="/admin/roles" search={{ role }} replace />
    },
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/database',
    validateSearch: databaseSearch,
    component: function Database() {
      const { tab, role } = useSearch({ from: '/database' })
      const to = databaseTabs[tab as keyof typeof databaseTabs]
      if (to === '/admin/roles') return <Navigate to={to} search={{ role }} replace />
      return <Navigate to={to ?? '/admin'} replace />
    },
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/workflow',
    validateSearch: workflowSearch,
    component: WorkflowPage,
  }),
  createRoute({ getParentRoute: () => root, path: '/dashboards', component: DashboardsPage }),
  createRoute({
    getParentRoute: () => root,
    path: '/dashboards/new',
    validateSearch: widgetSearch,
    component: NewDashboardPage,
  }),
  createRoute({ getParentRoute: () => root, path: '/dashboards/$id', component: DashboardPage }),
  createRoute({
    getParentRoute: () => root,
    path: '/dashboards/$id/edit',
    validateSearch: widgetSearch,
    component: EditDashboardPage,
  }),
  createRoute({ getParentRoute: () => root, path: '/sql', component: SqlPage }),
  createRoute({ getParentRoute: () => root, path: '/settings', component: SettingsPage }),
] as const

export const router = createRouter({
  routeTree: root.addChildren(routes),
  history: createHashHistory(),
  defaultPreload: false,
  // A route that cannot be drawn, and an address that is not a route, each say so.
  defaultErrorComponent: RouteFailed,
  defaultNotFoundComponent: NotFound,
})
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
