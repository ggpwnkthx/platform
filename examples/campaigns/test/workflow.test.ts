/**
 * The workflow against the example's database: the edges PostgreSQL records, the edges a
 * person declares, the layouts of the graph, and the scheduler where there is none. The
 * world is the example installed in PostgreSQL in memory, as `world()` makes it.
 */
import { expect, test, setDefaultTimeout } from 'bun:test'
import {
  declaredEdges,
  eventTriggers,
  foreignTables,
  publications,
  recordedEdges,
  scheduler,
  subscriptions,
  workflowLayouts,
} from '@platform/core'
import { world, worldTimeout } from './world.ts'

// The world is installed in a PostgreSQL of its own: a test that does so is given the time it takes.
setDefaultTimeout(worldTimeout)

test('PostgreSQL records what a view reads and what a trigger fires on and calls', async () => {
  const { db } = await world()
  const edges = await recordedEdges(db)
  // The example's own views read its tables, and its triggers call its functions.
  expect(edges.some((edge) => edge.kind === 'reads' && edge.from_kind === 'relation')).toBe(true)
  for (const edge of edges) {
    expect(['reads', 'writes', 'calls', 'fires', 'publishes']).toContain(edge.kind)
    // Nothing the platform itself does is a site's workflow.
    expect(edge.from_schema).not.toBe('platform')
  }
  expect(await publications(db)).toEqual([])
  expect(await subscriptions(db)).toEqual([])
  expect(await eventTriggers(db)).toEqual([])
  expect(await foreignTables(db)).toEqual([])
})

test('a declaration is read by one who may see both ends, and by nobody else', async () => {
  const { root, as } = await world()
  const admin = await root()
  await admin.query(`CREATE SCHEMA hidden`)
  await admin.query(`CREATE FUNCTION hidden.secret() RETURNS void LANGUAGE sql AS 'SELECT 1'`)
  await admin.query(`REVOKE ALL ON FUNCTION hidden.secret() FROM PUBLIC`)
  await admin.query(
    `INSERT INTO platform.workflow_edges (routine, target_kind, target, kind)
     VALUES ('hidden.secret()', 'relation', 'campaigns.objectives', 'reads')`
  )
  // The one who made it may see both ends: the routine is theirs, the table they may read.
  expect((await declaredEdges(admin)).map((edge) => edge.routine)).toContain('hidden.secret()')
  // A person who may not run the routine is not told what it touches.
  const person = (
    await admin.query<{ name: string }>(
      `SELECT rolname::text AS name FROM pg_roles WHERE rolcanlogin AND NOT rolsuper LIMIT 1`
    )
  ).rows[0]!.name
  expect(await declaredEdges(await as(person))).toEqual([])
})

test('a layout is its maker’s, and holds what it was saved with', async () => {
  const { as, root } = await world()
  const admin = await root()
  await admin.query(
    `INSERT INTO platform.workflow_layouts (name, definition) VALUES ('mine', '{"nodes":{}}'::jsonb)`
  )
  const layouts = await workflowLayouts(admin)
  expect(layouts.map((layout) => layout.name)).toContain('mine')
  expect(layouts.find((layout) => layout.name === 'mine')?.definition).toEqual({ nodes: {} })
  // Nobody else is shown it.
  expect(await workflowLayouts(await as('alice@example.com'))).toEqual([])
})

test('a server without the scheduler says so, rather than showing no jobs', async () => {
  const { db } = await world()
  expect(await scheduler(db)).toMatchObject({
    installed: false,
    readable: false,
    jobs: [],
    runs: [],
  })
})
