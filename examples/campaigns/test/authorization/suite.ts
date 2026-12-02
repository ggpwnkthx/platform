import { deepStrictEqual, ok } from 'node:assert/strict'
import { openSession } from '../../../../packages/ui/src/session/connect.ts'
import { bridge } from './transport.ts'
import type { Db } from '@platform/core'
const people = ['alice', 'bob', 'carol', 'admin', 'unassigned']
const login = (p: string) => (p === 'unassigned' ? p : p + '@example.com')
const sessions = Object.fromEntries(
  people.map((p) => [
    p,
    openSession({
      role: login(p),
      database: 'regression',
      token: '',
      relay: 'ws://127.0.0.1:' + bridge.port,
    }),
  ])
)
const admin = sessions.admin!
const scopes: Record<string, string[]> = {
  alice: ['Northwind', 'Northwind West'],
  bob: ['Contoso'],
  carol: ['Northwind West'],
  unassigned: [],
  admin: ['Northwind', 'Northwind West', 'Contoso'],
}
let failures = 0
function record(detail: object, expected: unknown, observed: unknown) {
  let pass = true
  try {
    deepStrictEqual(observed, expected)
  } catch {
    pass = false
    failures++
  }
  console.log(JSON.stringify({ ...detail, expected, observed, pass }))
}
async function check(
  p: string,
  object: string,
  sql: string,
  params: unknown[],
  expected: unknown,
  db: Db = sessions[p]!
) {
  let observed: unknown
  let sqlstate: string | null | undefined = null
  try {
    const result = await db.query(sql, params)
    observed = result.fields.length ? result.rows.map((r) => Object.values(r)[0]) : result.rowCount
  } catch (e) {
    sqlstate = (e as { code?: string }).code
    observed = sqlstate
    if (!sqlstate) throw e
  }
  record({ identity: login(p), object, sql, params, sqlstate }, expected, observed)
}
const contextSql =
  "select session_user,current_user,pg_backend_pid() pid,current_setting('app.tenant_id',true) setting,current_setting('transaction_isolation') isolation"
async function context(p: string, db: Db) {
  const row = (await db.query(contextSql)).rows[0]!
  record(
    { identity: login(p), sql: contextSql, params: [], ...row },
    [login(p), login(p)],
    [row.session_user, row.current_user]
  )
  ok(row.pid)
  return row.pid
}
const C = 'campaigns.',
  A = 'campaigns_audiences.',
  P = 'campaigns_places.',
  M = 'campaigns_measurement.'
// Independent fixture oracle, from the administrator's foreign keys and tenant titles.
const lineage: Record<string, string[]> = {
  [C + 'tenants']: [],
  [C + 'advertisers']: ['tenant_id'],
  [C + 'contract_tenants']: ['tenant_id'],
  [C + 'contracts']: ['^contract_tenants.contract_id'],
  [C + 'contract_contacts']: ['contract_id'],
  [C + 'objectives']: ['contract_id'],
  [C + 'objective_tenants']: ['tenant_id', 'objective_id'],
  [A + 'audiences']: ['advertiser_id'],
  [A + 'audience_tags']: ['audience_id'],
  [A + 'objective_audiences']: ['objective_id', 'audience_id'],
  [P + 'markets']: ['advertiser_id'],
  [P + 'market_owned']: ['market_id'],
  [P + 'market_competitors']: ['market_id'],
  [M + 'address_lists']: ['tenant_id'],
  [M + 'matchback_objectives']: ['objective_id'],
  [M + 'matchbacks']: ['^matchback_objectives.matchback_id'],
  [M + 'matchback_blacklists']: ['matchback_id', 'address_list_id'],
  [M + 'matchback_omitted_audiences']: ['matchback_id', 'audience_id'],
}
const data: Record<string, any[]> = {}
const seenIds = new Set<string>()
const parents: Record<string, string[]> = {}
const labels = (table: string) => table.split('.')[1]!
async function load() {
  for (const table of Object.keys(lineage)) {
    const rows = (await admin.query<any>('select * from ' + table + ' order by id')).rows
    ok(rows.length, table)
    data[table] = rows
    for (const r of rows) {
      ok(!seenIds.has(r.id))
      seenIds.add(r.id)
    }
    for (const r of rows) {
      const scopes = lineage[table]!.flatMap((key) => {
        if (key.startsWith('^')) {
          const [rel, col] = key.slice(1).split('.')
          return data[table.split('.')[0] + '.' + rel]!.filter((x) => x[col!] === r.id).flatMap(
            (x) => parents[x.id]!
          )
        }
        return parents[r[key]]!
      })
      parents[r.id] = table === C + 'tenants' ? [r.title] : [...new Set(scopes)]
      ok(parents[r.id]!.length && parents[r.id]!.every(Boolean), table)
    }
  }
}
function visible(p: string, id: string) {
  return parents[id]!.every((t) => scopes[p]!.includes(t))
}
function pick(table: string, tenant: string, filter = (_row: any) => true) {
  const row = data[table]!.find(
    (r) => parents[r.id]!.length === 1 && parents[r.id]![0] === tenant && filter(r)
  )
  ok(row, `${table} fixture for ${tenant}`)
  return row
}
const views = {
  [C + 'objective_overview']: C + 'objectives',
  [C + 'tenant_paths']: C + 'tenants',
  [A + 'audience_labels']: A + 'audiences',
}
async function reads() {
  for (const [obj, base] of Object.entries({
    ...Object.fromEntries(Object.keys(data).map((k) => [k, k])),
    ...views,
  })) {
    const sql = 'select id from ' + obj
    const foreign = [pick(base, 'Contoso').id, pick(base, 'Northwind West').id]
    pick(base, 'Northwind')
    for (const p of people.slice(0, 4)) {
      const denied = p === 'carol' && obj === C + 'objective_overview'
      const ids = data[base]!.map((r) => r.id).filter((id) => visible(p, id))
      await check(p, obj, sql + ' order by id', [], denied ? '42501' : ids)
      for (const key of foreign)
        await check(
          p,
          obj,
          sql + ' where id=$1',
          [key],
          denied ? '42501' : ids.filter((id) => id === key)
        )
    }
  }
  for (const p of people.slice(0, 4)) {
    const expected =
      p === 'admin'
        ? [
            'tenant_contoso:bob@example.com',
            'tenant_contoso:campaigns_admins',
            'tenant_northwind:alice@example.com',
            'tenant_northwind:campaigns_admins',
            'tenant_northwind_west:campaigns_admins',
            'tenant_northwind_west:carol@example.com',
          ]
        : [
            { alice: 'tenant_northwind', bob: 'tenant_contoso', carol: 'tenant_northwind_west' }[
              p
            ] +
              ':' +
              login(p),
          ]
    const sql = "select group_role||':'||member from campaigns.tenant_members"
    await check(p, C + 'tenant_members', sql + ' order by 1', [], expected)
    await check(
      p,
      C + 'tenant_members',
      sql + ' where member=$1',
      [login('bob')],
      expected.filter((x) => x.endsWith(login('bob')))
    )
  }
  const west = pick(C + 'objectives', 'Northwind West', (r) => r.budget != null)
  for (const p of ['alice', 'carol'])
    for (const obj of [C + 'objectives', C + 'objective_overview'])
      for (const col of ['name', 'budget']) {
        await check(
          p,
          obj,
          `select ${col} from ${obj} where id=$1`,
          [west.id],
          p === 'carol' && (col === 'budget' || obj.endsWith('overview')) ? '42501' : [west[col]]
        )
      }
  for (const [obj, parent, key] of [
    [A + 'audiences', C + 'advertisers', 'advertiser_id'],
    [M + 'matchback_objectives', C + 'objectives', 'objective_id'],
    [P + 'markets', C + 'advertisers', 'advertiser_id'],
  ] as const) {
    for (const p of people.slice(0, 4)) {
      const rows = data[obj]!.filter((r) => visible(p, r.id)).map((r) => r.id + ':' + r[key])
      await check(
        p,
        obj,
        `select x.id::text||':'||y.id from ${obj} x join ${parent} y on y.id=x.${key} order by x.id`,
        [],
        rows
      )
    }
  }
}
async function shared() {
  for (const obj of [A + 'tags', A + 'audience_types', A + 'data_sources', P + 'geoframes']) {
    const sql = 'select id from ' + obj + ' order by id'
    const ids = (await admin.query(sql)).rows.map((r) => r.id)
    ok(ids.length)
    for (const p of people.slice(0, 4)) await check(p, obj, sql, [], ids)
    for (const p of ['alice', 'bob', 'carol']) {
      if (obj === A + 'tags')
        await undo(p, (db) =>
          check(
            p,
            obj,
            'insert into ' + obj + ' (title) values ($1)',
            ['shared tag'],
            p === 'carol' ? '42501' : 1,
            db
          )
        )
      if (obj === P + 'geoframes')
        await undo(p, (db) =>
          check(
            p,
            obj,
            'update ' + obj + ' set issue_detail=$1 where id=$2',
            ['fixture', ids[0]],
            p === 'carol' ? '42501' : 1,
            db
          )
        )
    }
  }
}
async function privileges() {
  for (const p of people.slice(0, 4)) {
    const owner = p === 'admin'
    await check(
      p,
      'pg_roles',
      'select rolsuper or rolbypassrls from pg_roles where rolname=session_user',
      [],
      [false]
    )
    for (const schema of [C, A, P, M].map((s) => s.slice(0, -1))) {
      await check(
        p,
        schema,
        "select pg_has_role(session_user,$1,'SET')",
        [schema + '_admins'],
        [owner]
      )
      await check(
        p,
        schema,
        "select has_schema_privilege(session_user,$1,'CREATE')",
        [schema],
        [owner]
      )
    }
    await check(
      p,
      'pg_roles',
      'select rolcreaterole from pg_roles where rolname=session_user',
      [],
      [owner]
    )
    await check(
      p,
      'pg_auth_members',
      'select count(*)::int from pg_auth_members m join pg_roles r on r.oid=m.roleid where m.member=(select oid from pg_roles where rolname=session_user) and r.rolname=any($1) and m.admin_option',
      [[C, A, P, M].map((s) => s.slice(0, -1) + '_admins')],
      [owner ? 4 : 0]
    )
    for (const table of Object.keys(data)) {
      await check(
        p,
        table,
        "select pg_has_role(session_user,relowner,'USAGE') from pg_class where oid=$1::regclass",
        [table],
        [owner]
      )
      await check(p, table, `select row_security_active($1::regclass)`, [table], [!owner])
      await check(
        p,
        table,
        "select has_table_privilege(session_user,$1,'SELECT WITH GRANT OPTION')",
        [table],
        [owner]
      )
    }
  }
}
async function writes() {
  const t = 'Contoso',
    spare = (o: string) =>
      pick(o, t, (r) => [r.name, r.title, r.label].includes('Regression Contoso')).id
  const contract = spare(C + 'contracts'),
    objective = spare(C + 'objectives'),
    ad = spare(C + 'advertisers')
  const audience = spare(A + 'audiences'),
    market = spare(P + 'markets'),
    match = spare(M + 'matchbacks')
  const list = pick(M + 'address_lists', t).id,
    tenant = pick(C + 'tenants', t).id
  const tag = (await admin.query('select id from campaigns_audiences.tags order by id limit 1'))
    .rows[0]!.id
  const geo = (await admin.query('select id from campaigns_places.geoframes order by id limit 1'))
    .rows[0]!.id
  // Bare contracts and matchbacks have no tenant until linked. Test their complete
  // creation below. Test each other insert with a new, non-conflicting tuple.
  const inserts: [string, string, unknown[]][] = [
    [C + 'advertisers', 'title,tenant_id', ['insert control', tenant]],
    [C + 'contract_contacts', 'contract_id,person,duty', [contract, 'test', 'designer']],
    [C + 'objectives', 'name,contract_id', ['insert control', contract]],
    [A + 'audiences', 'name,advertiser_id', ['insert control', ad]],
    [A + 'audience_tags', 'audience_id,tag_id', [audience, tag]],
    [A + 'objective_audiences', 'objective_id,audience_id', [objective, audience]],
    [P + 'markets', 'title,advertiser_id', ['insert control', ad]],
    [P + 'market_owned', 'market_id,geoframe_id', [market, geo]],
    [P + 'market_competitors', 'market_id,geoframe_id', [market, geo]],
    [
      M + 'matchback_objectives',
      'matchback_id,objective_id',
      [match, pick(C + 'objectives', t, (r) => r.id !== objective).id],
    ],
    [M + 'matchback_blacklists', 'matchback_id,address_list_id', [match, list]],
    [M + 'matchback_omitted_audiences', 'matchback_id,audience_id', [match, audience]],
  ]
  for (const [obj, cols, params] of inserts) {
    const sql = `insert into ${obj} (${cols}) values (${params.map((_, i) => '$' + (i + 1)).join(',')})`
    for (const p of ['bob', 'alice', 'carol'])
      await undo(p, (db) => check(p, obj, sql, params, p === 'bob' ? 1 : '42501', db))
  }
  for (const [parent, col, link, fk, target, value] of [
    [C + 'contracts', 'label', C + 'contract_tenants', 'contract_id', 'tenant_id', tenant],
    [
      M + 'matchbacks',
      'name',
      M + 'matchback_objectives',
      'matchback_id',
      'objective_id',
      objective,
    ],
  ]) {
    const id = crypto.randomUUID()
    for (const p of ['bob', 'alice'])
      await undo(p, async (db) => {
        await check(
          p,
          parent,
          `insert into ${parent}(id,${col}) values ($1,$2)`,
          [id, 'linked insert'],
          1,
          db
        )
        await check(
          p,
          link,
          `insert into ${link}(${fk},${target}) values ($1,$2)`,
          [id, value],
          p === 'bob' ? 1 : '42501',
          db
        )
        if (p === 'bob') await db.query('set constraints all immediate')
      })
  }
  const columns: Record<string, string> = {
    advertisers: 'title',
    contracts: 'label',
    contract_contacts: 'duty',
    contract_tenants: 'tenant_id',
    objectives: 'name',
    audiences: 'name',
    audience_tags: 'tag_id',
    objective_audiences: 'objective_id',
    markets: 'title',
    market_owned: 'market_id',
    market_competitors: 'market_id',
    address_lists: 'title',
    matchbacks: 'name',
    matchback_objectives: 'objective_id',
    matchback_blacklists: 'address_list_id',
    matchback_omitted_audiences: 'audience_id',
  }
  for (const obj of Object.keys(data)) {
    const col = columns[labels(obj)]
    if (!col) continue
    const id = pick(
      obj,
      t,
      (r) => obj !== C + 'contracts' || r.label === 'Deletable Contoso contract'
    ).id
    for (const op of ['update', 'delete']) {
      if (op === 'delete' && obj === M + 'address_lists') continue
      const sql =
        op === 'update'
          ? `update ${obj} set ${col}=${col} where id=$1`
          : `delete from ${obj} where id=$1`
      for (const p of ['bob', 'alice', 'carol'])
        await undo(p, (db) =>
          check(p, obj, sql, [id], p === 'carol' ? '42501' : p === 'bob' ? 1 : 0, db)
        )
    }
  }
}
async function undo(p: string, work: (db: Db) => Promise<void>) {
  await sessions[p]!.exclusive(async (db) => {
    await db.query('begin')
    try {
      await work(db)
    } finally {
      await db.query('rollback')
    }
  })
}
async function reuse() {
  const obj = C + 'advertisers',
    sql = 'select id from ' + obj + ' order by id'
  for (const end of ['commit', 'rollback']) {
    const pids: Record<string, unknown> = {}
    for (const p of ['alice', 'bob', 'unassigned', 'alice'])
      await sessions[p]!.exclusive(async (db) => {
        await db.query('begin')
        const pid = await context(p, db)
        if (pids[p]) record({ identity: p, case: 'same login checkout', end }, pids[p], pid)
        pids[p] = pid
        await check(
          p,
          obj,
          sql,
          [],
          data[obj]!.filter((r) => visible(p, r.id)).map((r) => r.id),
          db
        )
        await db.query(p === 'alice' ? end : 'commit')
      })
    record({ case: 'independent login pools', end, pids }, false, pids.alice === pids.bob)
    console.log(
      JSON.stringify({
        case: 'cross-login same backend, initialized and omitted',
        end,
        pids,
        status: 'blocked',
        reason:
          'Each sign-in owns a separate pool. Omitting the PostgreSQL login cannot initialize a Bob request on an Alice session.',
      })
    )
  }
  const id = (t: string) => pick(obj, t, (r) => r.title === 'Regression ' + t).id
  const sqlWrite = 'update campaigns.advertisers set freewheel=$1 where id=$2'
  await sessions.alice!.exclusive(async (a) =>
    sessions.bob!.exclusive(async (b) => {
      await a.query('begin')
      await b.query('begin')
      ok((await context('alice', a)) !== (await context('bob', b)))
      await check('alice', obj, sqlWrite, ['overlap', id('Northwind')], 1, a)
      await check('bob', obj, sqlWrite, ['overlap', id('Contoso')], 1, b)
      await b.query('commit')
      await a.query('commit')
      console.log(
        JSON.stringify({
          case: 'overlapping writes',
          order: [
            'begin alice',
            'begin bob',
            'write alice',
            'write bob',
            'commit bob',
            'commit alice',
          ],
        })
      )
    })
  )
  for (const t of ['Northwind', 'Contoso'])
    await check('admin', obj, 'select freewheel from ' + obj + ' where id=$1', [id(t)], ['overlap'])
  // Tenant initialization here means a committed membership change by its
  // administrator. The login and UI checkout/release path stay the same.
  for (const end of ['commit', 'rollback'])
    for (const assigned of [true, false]) {
      const first = await sessions.alice!.exclusive(async (db) => {
        await db.query('begin')
        const pid = await context('alice', db)
        await check(
          'alice',
          obj,
          sql,
          [],
          data[obj]!.filter((r) => visible('alice', r.id)).map((r) => r.id),
          db
        )
        await db.query(end)
        return pid
      })
      await admin.exclusive(async (db) => {
        await db.query('begin')
        await db.query('revoke tenant_northwind from "alice@example.com"')
        if (assigned) await db.query('grant tenant_contoso to "alice@example.com"')
        await db.query('commit')
      })
      await sessions.alice!.exclusive(async (db) => {
        await db.query('begin')
        const pid = await context('alice', db)
        record(
          { identity: login('alice'), case: 'membership change after release', end, assigned },
          first,
          pid
        )
        await check(
          'alice',
          obj,
          sql,
          [],
          assigned ? data[obj]!.filter((r) => visible('bob', r.id)).map((r) => r.id) : [],
          db
        )
        if (!assigned) {
          for (const base of [C + 'contracts', M + 'matchbacks']) {
            await check('alice', base, 'select id from ' + base + ' order by id', [], [], db)
          }
        }
        await db.query('commit')
      })
      if (assigned) await admin.query('revoke tenant_contoso from "alice@example.com"')
      await admin.query('grant tenant_northwind to "alice@example.com"')
    }
  await check(
    'admin',
    C + 'tenant_members',
    'select group_role from campaigns.tenant_members where member=$1',
    [login('alice')],
    ['tenant_northwind']
  )
}
try {
  console.log(
    JSON.stringify({
      commit: process.argv[2],
      version: (await admin.query('show server_version')).rows,
    })
  )
  for (const p of people) await context(p, sessions[p]!)
  await load()
  for (const [object, rows] of Object.entries(data))
    console.log(
      JSON.stringify({
        identity: login('admin'),
        object,
        fixtures: rows.map((r) => ({ id: r.id, tenants: parents[r.id] })),
      })
    )
  const catalogSql =
    "select n.nspname||'.'||c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname=any($1) and c.relkind in ('r','p','v','m') order by 1"
  await check(
    'admin',
    'pg_class',
    catalogSql,
    [[C, A, P, M].map((s) => s.slice(0, -1))],
    [
      ...Object.keys(lineage),
      ...Object.keys(views),
      C + 'tenant_members',
      A + 'tags',
      A + 'data_sources',
      A + 'audience_types',
      P + 'geoframes',
    ].sort()
  )
  await reads()
  await privileges()
  await writes()
  await shared()
  const link = M + 'matchback_omitted_audiences'
  const mixed = data[link]!.find((r) => parents[r.id]!.length > 1)
  ok(mixed)
  for (const p of people.slice(0, 4)) {
    await check(
      p,
      link,
      'select matchback_id from ' + link + ' where id=$1',
      [mixed.id],
      p === 'admin' ? [mixed.matchback_id] : []
    )
    await check(
      p,
      M + 'matchbacks',
      'select id from campaigns_measurement.matchbacks where id=$1',
      [mixed.matchback_id],
      ['admin', 'bob'].includes(p) ? [mixed.matchback_id] : []
    )
  }
  for (const [obj, rows] of Object.entries(data)) {
    const final = (await admin.query('select * from ' + obj + ' order by id')).rows
    record(
      {
        identity: login('admin'),
        object: obj,
        sql: 'select * from ' + obj + ' order by id',
        case: 'all fields equal initial snapshot',
      },
      true,
      JSON.stringify(final) === JSON.stringify(rows)
    )
  }
  await reuse()
  console.log(JSON.stringify({ failures }))
  process.exitCode = failures ? 1 : 0
} finally {
  await Promise.all(Object.values(sessions).map((s) => s.close()))
  bridge.stop(true)
}
