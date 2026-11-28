import { createBrowserHistory, parseHref } from '@tanstack/history'
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
  useParams,
} from '@tanstack/react-router'
import { presentationOf } from '@platform/core'
import { Rows3 } from 'lucide-react'
import * as v from 'valibot'
import { Shell } from './kit/Shell.tsx'
import { Roles } from './surfaces/Access.tsx'
import { Model } from './surfaces/Model.tsx'
import { Rows } from './surfaces/Rows.tsx'
import { Row } from './surfaces/Row.tsx'
import { SignIn } from './surfaces/SignIn.tsx'
import { session, signOut, useSigned } from './session/session.ts'

/**
 * The address of a list: what it filters by, how it is sorted, and which page of the rows is
 * shown. It is said in the hash, in the address's own words, and nowhere else.
 */
export const listSearch = v.object({
  filter: v.optional(v.string()),
  sort: v.optional(v.string()),
  page: v.optional(v.number()),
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
  if (!signed) return <SignIn />
  const { catalog, presentations } = signed
  // One schema at a time: the schema in the address is the one in view.
  const named = resource?.includes('.') ? resource.split('.')[0]! : (said ?? '')
  const schema =
    catalog.schemas.find((one) => one.name === named) ??
    catalog.schemas.find((one) => one.kind === 'user') ??
    catalog.schemas[0]
  const tables = catalog.tables.filter((table) => table.schema === schema?.name)
  return (
    <Shell
      modules={[{ label: 'Data', to: '/$resource', icon: <Rows3 size={20} /> }]}
      pane={tables.map((table) => {
        const said = presentationOf(presentations, table.schema, table.name)
        return {
          label: said.displayName ?? table.name,
          to: `/${table.schema}.${table.name}`,
          icon: said.icon ?? undefined,
          color: said.color ?? undefined,
        }
      })}
      onSignOut={signOut}
    >
      <Outlet />
    </Shell>
  )
}

export { router }
