import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Navigate,
  Outlet,
} from '@tanstack/react-router'
import { operators } from '@platform/core'
import * as v from 'valibot'
import { ListPage } from '../data/ListPage.tsx'
import { RowPage } from '../data/RowPage.tsx'
import { VersionsPage } from '../pages/VersionsPage.tsx'
import { DatabasePage } from '../pages/DatabasePage.tsx'
import { DiagramPage } from '../pages/DiagramPage.tsx'
import { RolePage, RolesPage } from '../pages/RolesPage.tsx'
import { SchemaPage } from '../pages/SchemaPage.tsx'
import { SqlPage } from '../pages/SqlPage.tsx'
import { TablePage } from '../pages/TablePage.tsx'
import { useSigned } from '../session/session.ts'
import { Shell } from './Shell.tsx'
import { SignIn } from './SignIn.tsx'

/**
 * The addresses. The address is a hash, so one document serves every page; the working
 * state of a list — its filter, sort, grouping, view and columns — is in the address too.
 */
function Root() {
  return useSigned() ? (
    <Shell>
      <Outlet />
    </Shell>
  ) : (
    <SignIn />
  )
}
const root = createRootRoute({ component: Root })

function Home() {
  const signed = useSigned()
  const first = signed?.catalog.tables.find((t) => t.can_select && t.schema !== 'platform')
  return first ? (
    <Navigate to="/data/$schema/$table" params={{ schema: first.schema, table: first.name }} />
  ) : (
    <Navigate to="/sql" />
  )
}

const condition = v.object({ column: v.string(), op: v.picklist(operators), value: v.unknown() })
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
export const listSearch = v.object({
  filter: v.optional(filter),
  sort: v.optional(v.array(v.string())),
  search: v.optional(v.string()),
  group: v.optional(v.string()),
  open: v.optional(v.string()),
  kind: v.optional(v.picklist(['grid', 'gallery', 'kanban'])),
  view: v.optional(arrangement),
  layout: v.optional(v.string()),
})
export type ListSearch = v.InferOutput<typeof listSearch>
const tabSearch = v.object({ tab: v.optional(v.string()) })

const routes = [
  createRoute({ getParentRoute: () => root, path: '/', component: Home }),
  createRoute({
    getParentRoute: () => root,
    path: '/data/$schema/$table',
    validateSearch: listSearch,
    component: ListPage,
  }),
  createRoute({ getParentRoute: () => root, path: '/data/$schema/$table/$id', component: RowPage }),
  createRoute({
    getParentRoute: () => root,
    path: '/schemas/$schema',
    validateSearch: tabSearch,
    component: SchemaPage,
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/schemas/$schema/diagram',
    component: DiagramPage,
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/schemas/$schema/tables/$table',
    validateSearch: tabSearch,
    component: TablePage,
  }),
  createRoute({ getParentRoute: () => root, path: '/roles', component: RolesPage }),
  createRoute({
    getParentRoute: () => root,
    path: '/roles/$role',
    validateSearch: tabSearch,
    component: RolePage,
  }),
  createRoute({ getParentRoute: () => root, path: '/versions/$schema', component: VersionsPage }),
  createRoute({ getParentRoute: () => root, path: '/database', component: DatabasePage }),
  createRoute({ getParentRoute: () => root, path: '/sql', component: SqlPage }),
] as const

export const router = createRouter({
  routeTree: root.addChildren(routes),
  history: createHashHistory(),
  defaultPreload: false,
})
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
