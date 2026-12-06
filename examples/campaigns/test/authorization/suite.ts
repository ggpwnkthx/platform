import { ok } from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { openSession } from '../../../../packages/ui/src/session/connect.ts'
import { bridge } from './transport.ts'
import { type Db, transaction } from '@platform/core'
const people = ['alice', 'bob', 'carol', 'admin', 'unassigned']
const login = (p: string) => (p === 'unassigned' ? p : p + '@example.com')
const open = (p: string) =>
  openSession({
    role: login(p),
    database: 'regression',
    token: '',
    relay: 'ws://127.0.0.1:' + bridge.port,
  })
const sessions = Object.fromEntries(people.map((p) => [p, open(p)]))
const admin = sessions.admin!
const scopes: Record<string, string[]> = {
  alice: ['Northwind', 'Northwind West'],
  bob: ['Contoso'],
  carol: ['Northwind West'],
  unassigned: [],
  admin: ['Northwind', 'Northwind West', 'Contoso'],
}
let failures = 0
let assertions = 0
function record(detail: object, expected: unknown, observed: unknown) {
  assertions++
  const pass = isDeepStrictEqual(observed, expected)
  if (!pass) failures++
  console.log(JSON.stringify({ ...detail, expected, observed, pass }))
}
async function check(
  p: string,
  object: string,
  sql: string,
  params: unknown[],
  expected: unknown,
  db: Db = sessions[p]!,
  detail: { expectRlsDenial?: boolean; [key: string]: unknown } = {}
) {
  let observed: unknown
  let message: string | undefined
  let sqlstate: string | null | undefined = null
  try {
    const result = await db.query(sql, params)
    observed = result.fields.length ? result.rows.map((r) => Object.values(r)[0]) : result.rowCount
  } catch (e) {
    sqlstate = (e as { code?: string }).code
    message = (e as Error).message
    observed = sqlstate
    if (!sqlstate) throw e
  }
  if (detail.expectRlsDenial) {
    record(
      {
        ...detail,
        identity: login(p),
        object,
        sql,
        params,
        sqlstate,
        message,
        case: 'RLS write check',
      },
      true,
      sqlstate === '42501' && !!message?.includes('row-level security')
    )
  }
  record(
    { ...detail, identity: login(p), object, sql, params, sqlstate, message },
    expected,
    observed
  )
  return observed
}
const contextSql = `select session_user, current_user, pg_backend_pid() pid,
  current_setting('app.tenant_id', true) setting, current_setting('transaction_isolation') isolation,
  array(select id::text from campaigns.reader_tenants() order by id) tenant_ids`
async function context(p: string, db: Db, scope = p, isolation = 'read committed') {
  const row = (
    await db.query<{
      pid: number
      session_user: string
      current_user: string
      setting: string | null
      isolation: string
      tenant_ids: string[]
    }>(contextSql)
  ).rows[0]!
  const tenantIds = data[C + 'tenants']!.filter((t) => scopes[scope]!.includes(t.title)).map(
    (t) => t.id
  )
  record(
    {
      identity: login(p),
      object: 'campaigns.reader_tenants',
      sql: contextSql,
      params: [],
      sqlstate: null,
      ...row,
    },
    [login(p), login(p), null, isolation, tenantIds],
    [row.session_user, row.current_user, row.setting, row.isolation, row.tenant_ids]
  )
  ok(Number.isInteger(row.pid))
  return row
}
const C = 'campaigns.',
  A = 'audiences.',
  P = 'places.',
  M = 'measurement.'
// The group that owns each schema. The core's is the example's own `admins`; the others
// are named for the schema they own.
const ownerOf: Record<string, string> = {
  campaigns: 'admins',
  audiences: 'audiences_admins',
  places: 'places_admins',
  measurement: 'measurement_admins',
}
// Independent fixture oracle, from the administrator's foreign keys and tenant titles.
const lineage: Record<string, string[]> = {
  [C + 'tenants']: [],
  [C + 'advertisers']: ['tenant_id'],
  [C + 'contract_tenants']: ['tenant_id'],
  [C + 'contracts']: ['^contract_tenants.contract_id'],
  [C + 'contract_contacts']: ['contract_id'],
  [C + 'objective_tenants']: ['tenant_id'],
  [C + 'objectives']: ['contract_id', '^objective_tenants.objective_id'],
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
const readers = new Map<string, string[]>()
const parents: Record<string, string[]> = {}
const labels = (table: string) => table.split('.')[1]!
async function load() {
  for (const table of Object.keys(lineage)) {
    const rows = (await admin.query<any>('select * from ' + table + ' order by id')).rows
    ok(rows.length, table)
    data[table] = rows
    for (const r of rows) {
      ok(!readers.has(r.id))

      const dependencies = lineage[table]!.flatMap((key): string[] => {
        if (!key.startsWith('^')) return [r[key]]
        const [rel, col] = key.slice(1).split('.')
        return data[table.split('.')[0] + '.' + rel]!.filter((x) => x[col!] === r.id).map(
          (x) => x.id
        )
      })
      // A contract, objective or matchback may be explicitly shared. An exclusion
      // or objective-audience link requires visibility of every endpoint.
      const anyParent = lineage[table]!.some((key) => key.startsWith('^'))
      parents[r.id] =
        table === C + 'tenants'
          ? [r.title]
          : [...new Set(dependencies.flatMap((id) => parents[id]!))]
      readers.set(
        r.id,
        people.filter((p) => {
          if (table === C + 'tenants') return scopes[p]!.includes(r.title)
          return anyParent
            ? dependencies.some((id) => visible(p, id))
            : dependencies.every((id) => visible(p, id))
        })
      )
      ok(parents[r.id]!.length && parents[r.id]!.every(Boolean), table)
    }
  }
}
function visible(p: string, id: string) {
  return readers.get(id)!.includes(p)
}
function pick(table: string, tenant: string, filter = (_row: any) => true) {
  const row = data[table]!.find(
    (r) =>
      (table === C + 'tenants' || r.created_by === login('admin')) &&
      parents[r.id]!.length === 1 &&
      parents[r.id]![0] === tenant &&
      filter(r)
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
    const foreign = ['Contoso', 'Northwind West', 'Northwind'].map((t) => pick(base, t).id)
    for (const p of people.slice(0, 4)) {
      const denied = p === 'carol' && obj === C + 'objective_overview'
      const ids = data[base]!.filter(
        (r) => visible(p, r.id) && (obj !== C + 'objective_overview' || visible(p, r.contract_id))
      ).map((r) => r.id)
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
            'tenant_contoso:admins',
            'tenant_contoso:bob@example.com',
            'tenant_northwind:admins',
            'tenant_northwind:alice@example.com',
            'tenant_northwind_west:admins',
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
  for (const p of ['alice', 'carol']) {
    await check(
      p,
      C + 'tenant_paths',
      'select path from campaigns.tenant_paths where id=$1',
      [pick(C + 'tenants', 'Northwind West').id],
      [p === 'alice' ? 'Northwind / Northwind West' : 'Northwind West']
    )
  }
  const west = data[C + 'objectives']!.find((r) => r.name === 'Regression West terms')
  ok(west && Number(west.budget) > 0 && Number(west.cpm) > 0)
  for (const p of ['alice', 'carol'])
    for (const obj of [C + 'objectives', C + 'objective_overview'])
      for (const col of ['name', 'budget', 'cpm']) {
        if (col === 'cpm' && obj.endsWith('overview')) continue
        await check(
          p,
          obj,
          `select ${col} from ${obj} where id=$1`,
          [west.id],
          p === 'carol' && (col !== 'name' || obj.endsWith('overview')) ? '42501' : [west[col]]
        )
      }
  for (const [obj, parent, key] of [
    [A + 'audiences', C + 'advertisers', 'advertiser_id'],
    [M + 'matchback_objectives', C + 'objectives', 'objective_id'],
    [P + 'markets', C + 'advertisers', 'advertiser_id'],
  ] as const) {
    for (const p of people.slice(0, 4)) {
      const field = parent === C + 'objectives' ? 'name' : 'title'
      const rows = data[obj]!.filter((r) => visible(p, r.id) && visible(p, r[key])).map((r) => {
        const linked = data[parent]!.find((other) => other.id === r[key])
        return [r.id, linked.id, linked[field]]
      })
      await check(
        p,
        obj,
        `select jsonb_build_array(x.id,y.id,y.${field}) from ${obj} x join ${parent} y on y.id=x.${key} order by x.id`,
        [],
        rows
      )
    }
  }
}
const sharedTables = [A + 'tags', A + 'audience_types', A + 'data_sources', P + 'geoframes']
async function shared() {
  for (const obj of sharedTables) {
    const snapshot = 'select to_jsonb(t)::text from ' + obj + ' t order by id'
    const before = (await admin.query(snapshot)).rows.map((r) => Object.values(r)[0])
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
        await undo(p, async (db) =>
          check(
            p,
            obj,
            'update ' + obj + ' set issue_detail=$1 where id=$2',
            [
              'fixture',
              (
                await admin.query('select id from places.geoframes where title=$1', [
                  'Fixture place',
                ])
              ).rows[0]!.id,
            ],
            p === 'carol' ? '42501' : 1,
            db
          )
        )
    }
    const after = (await admin.query(snapshot)).rows.map((r) => Object.values(r)[0])
    record(
      {
        case: 'shared rows after rollback',
        identity: login('admin'),
        object: obj,
        sql: snapshot,
        params: [],
        sqlstate: null,
      },
      true,
      JSON.stringify(before) === JSON.stringify(after)
    )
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
    await check(
      p,
      'pg_roles',
      "select rolname from pg_roles where (rolsuper or rolbypassrls or rolname='platform_core') and pg_has_role(session_user,oid,'SET') order by 1",
      [],
      []
    )
    await check(
      p,
      'pg_database',
      "select has_database_privilege(current_database(),'CREATE')",
      [],
      [owner]
    )
    await check(
      p,
      'pg_auth_members',
      "select r.rolname from pg_auth_members m join pg_roles r on r.oid=m.roleid where m.admin_option and pg_has_role(session_user,m.member,'SET') order by 1",
      [],
      owner
        ? [
            'admins',
            'audiences_admins',
            'measurement_admins',
            'places_admins',
            'planners',
            'platform_admins',
            'platform_users',
            'tenant_contoso',
            'tenant_northwind',
            'tenant_northwind_west',
            'viewers',
          ]
        : []
    )
    for (const group of ['planners', 'viewers', 'platform_users', 'platform_admins']) {
      const granted =
        owner ||
        group === 'platform_users' ||
        (p === 'carol' ? group === 'viewers' : group === 'planners')
      await check(p, group, "select pg_has_role(session_user,$1,'USAGE')", [group], [granted])
    }
    for (const schema of [C, A, P, M].map((s) => s.slice(0, -1))) {
      await check(
        p,
        schema,
        "select pg_has_role(session_user,$1,'SET')",
        [ownerOf[schema]!],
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
      [[C, A, P, M].map((s) => ownerOf[s.slice(0, -1)]!)],
      [owner ? 4 : 0]
    )
    const schemas = [C, A, P, M].map((s) => s.slice(0, -1))
    await check(
      p,
      'campaigns.give_access',
      "select has_function_privilege('campaigns.give_access(text,text,text)','EXECUTE')",
      [],
      [owner]
    )
    await check(
      p,
      'schema and routine grant options',
      `select jsonb_build_array(array(select nspname::text from pg_namespace where nspname=any($1) and
       has_schema_privilege(oid,'CREATE WITH GRANT OPTION, USAGE WITH GRANT OPTION') order by nspname),
       exists(select from pg_proc f join pg_namespace n on n.oid=f.pronamespace
       where n.nspname=any($1) and has_function_privilege(f.oid,'EXECUTE WITH GRANT OPTION')))`,
      [schemas],
      [[owner ? [...schemas].sort() : [], owner]]
    )

    await check(
      p,
      'relation and column grant options',
      `select c.oid::regclass::text from pg_class c join pg_namespace n on n.oid=c.relnamespace
       where n.nspname=any($1) and c.relkind in ('r','v') and (
         has_table_privilege(c.oid, 'SELECT WITH GRANT OPTION, INSERT WITH GRANT OPTION, UPDATE WITH GRANT OPTION, DELETE WITH GRANT OPTION, REFERENCES WITH GRANT OPTION, TRUNCATE WITH GRANT OPTION, TRIGGER WITH GRANT OPTION, MAINTAIN WITH GRANT OPTION')
         or has_any_column_privilege(c.oid, 'SELECT WITH GRANT OPTION, INSERT WITH GRANT OPTION, UPDATE WITH GRANT OPTION, REFERENCES WITH GRANT OPTION')) order by c.oid::regclass::text collate "C"`,
      [schemas],
      owner
        ? [
            ...Object.keys(lineage),
            ...Object.keys(views),
            C + 'tenant_members',
            ...sharedTables,
          ].sort()
        : []
    )
    const writable = Object.keys(data).filter(
      (obj) => ![C + 'tenants', C + 'objective_tenants', M + 'address_lists'].includes(obj)
    )
    for (const op of ['INSERT', 'UPDATE', 'DELETE']) {
      const allowed = [...writable]
      if (op === 'INSERT') allowed.push(A + 'tags')
      if (op === 'UPDATE') allowed.push(M + 'address_lists', P + 'geoframes')
      const all = [
        ...Object.keys(data),
        ...sharedTables,
        ...Object.keys(views),
        C + 'tenant_members',
      ]
      await check(
        p,
        'effective ' + op + ' grants',
        `select c.oid::regclass::text from pg_class c join pg_namespace n on n.oid=c.relnamespace
         where n.nspname=any($1) and c.relkind in ('r','v') and
         ${op === 'DELETE' ? 'has_table_privilege' : 'has_any_column_privilege'}(c.oid,$2)
         order by c.oid::regclass::text collate "C"`,
        [schemas, op],
        owner ? all.sort() : p === 'carol' ? [] : allowed.sort()
      )
    }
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
  const tag = (await admin.query('select id from audiences.tags where title=$1', ['Fixture tag']))
    .rows[0]!.id
  const geo = (
    await admin.query('select id from places.geoframes where title=$1', ['Fixture place'])
  ).rows[0]!.id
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
      [match, pick(C + 'objectives', t, (r) => r.name === 'Deletable objective').id],
    ],
    [M + 'matchback_blacklists', 'matchback_id,address_list_id', [match, list]],
    [M + 'matchback_omitted_audiences', 'matchback_id,audience_id', [match, audience]],
  ]
  for (const [obj, cols, params] of inserts) {
    const sql = `insert into ${obj} (${cols}) values (${params.map((_, i) => '$' + (i + 1)).join(',')})`
    for (const p of ['bob', 'alice', 'carol'])
      await undo(p, (db) =>
        check(p, obj, sql, params, p === 'bob' ? 1 : '42501', db, {
          expectRlsDenial: p === 'alice',
        })
      )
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
          db,
          { expectRlsDenial: p === 'alice' }
        )
      })
  }
  // USING admits Alice's existing row. WITH CHECK must also admit the new tenant.
  const move = 'update campaigns.advertisers set tenant_id=$1 where id=$2'
  const moving = pick(C + 'advertisers', 'Northwind', (r) => r.title === 'Regression Northwind').id
  for (const destination of ['Northwind West', 'Contoso']) {
    const params = [pick(C + 'tenants', destination).id, moving]
    for (const p of ['admin', 'alice']) {
      const denied = p === 'alice' && destination === 'Contoso'
      await undo(p, (db) =>
        check(p, C + 'advertisers', move, params, denied ? '42501' : 1, db, {
          expectRlsDenial: denied,
        })
      )
    }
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
    for (const op of ['update', 'delete']) {
      if (op === 'delete' && obj === M + 'address_lists') continue
      let id = pick(obj, t).id
      if (obj === C + 'contracts')
        id = pick(obj, t, (r) => r.label === 'Deletable Contoso contract').id
      if (obj === C + 'objectives') id = pick(obj, t, (r) => r.name === 'Deletable objective').id
      if (obj === C + 'contract_tenants' && op === 'delete') {
        const shared = data[C + 'contracts']!.find((r) => r.label === 'Shared regression contract')
        id = pick(obj, t, (r) => r.contract_id === shared.id).id
      }
      if (obj === C + 'contract_tenants' && op === 'update')
        id = pick(obj, t, (r) => r.contract_id === contract).id
      if (obj === M + 'matchback_objectives') id = pick(obj, t, (r) => r.matchback_id === match).id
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
// These operations require an owner. The admin control establishes that each
// statement is valid. A role-level refusal is evidence of the ACL only.
async function adminWrites() {
  const tenant = pick(C + 'tenants', 'Contoso').id
  const list = pick(M + 'address_lists', 'Contoso').id
  const objective = pick(C + 'objectives', 'Contoso', (r) => r.name === 'Deletable objective').id
  const link = pick(C + 'objective_tenants', 'Contoso').id
  const empty = crypto.randomUUID()
  await check(
    'admin',
    C + 'tenants',
    'insert into campaigns.tenants(id,title,role,parent_id) values ($1,$2,$3,$4)',
    [empty, 'Disposable Contoso child', 'tenant_regression_delete', tenant],
    1
  )
  const cases: [string, string, unknown[]][] = [
    [
      C + 'tenants',
      'insert into campaigns.tenants(title,role) values ($1,$2)',
      ['New tenant', 'tenant_regression'],
    ],
    [C + 'tenants', 'update campaigns.tenants set notes=$1 where id=$2', ['changed', tenant]],
    [C + 'tenants', 'delete from campaigns.tenants where id=$1', [empty]],
    [
      C + 'objective_tenants',
      'insert into campaigns.objective_tenants(objective_id,tenant_id) values ($1,$2)',
      [objective, tenant],
    ],
    [
      C + 'objective_tenants',
      'update campaigns.objective_tenants set tenant_id=tenant_id where id=$1',
      [link],
    ],
    [C + 'objective_tenants', 'delete from campaigns.objective_tenants where id=$1', [link]],
    [
      M + 'address_lists',
      'insert into measurement.address_lists(title,tenant_id) values ($1,$2)',
      ['New list', tenant],
    ],
    [M + 'address_lists', 'delete from measurement.address_lists where id=$1', [list]],
  ]
  for (const [obj, sql, params] of cases) {
    for (const p of ['admin', 'bob', 'alice', 'carol']) {
      await undo(p, (db) =>
        check(p, obj, sql, params, p === 'admin' ? 1 : '42501', db, { adminOnly: true })
      )
    }
  }
  await check('admin', C + 'tenants', 'delete from campaigns.tenants where id=$1', [empty], 1)
}
async function undo(p: string, work: (db: Db) => Promise<unknown>) {
  await sessions[p]!.exclusive(async (db) => {
    await db.query('begin')
    try {
      // Initially deferred constraints on parent creation require both statements.
      await work(db)
      try {
        await db.query('set constraints all immediate')
      } catch (e) {
        if ((e as { code?: string }).code !== '25P02') throw e
      }
    } finally {
      await db.query('rollback')
    }
  })
}
const advertiser = C + 'advertisers'
const readAdvertisers = 'select id from campaigns.advertisers order by id'
const advertiserIds = (scope: string) =>
  data[advertiser]!.filter((r) => visible(scope, r.id)).map((r) => r.id)

async function readRequest(
  p: string,
  db: Db,
  scope: string,
  phase: string,
  isolation = 'read committed'
) {
  const state = await context(p, db, scope, isolation)
  const ids = await check(p, advertiser, readAdvertisers, [], advertiserIds(scope), db, {
    phase,
    ...state,
  })
  return { ...state, ids }
}

async function poolPairs() {
  for (const end of ['commit', 'rollback']) {
    for (const initialization of ['normal', 'omitted']) {
      const first = open('alice')
      const second = open('bob')
      try {
        const alice = await first.exclusive((db) =>
          transaction(
            db,
            () => readRequest('alice', db, 'alice', 'first request'),
            end === 'rollback'
          )
        )
        // The only request initialization is the authenticated login on its pool.
        // Neither variant issues tenant SQL between checkout and the state sample.
        const bob = await second.exclusive((db) =>
          transaction(db, () => readRequest('bob', db, 'bob', 'second request'))
        )
        const pair = {
          case: 'application pool pair',
          end,
          initialization,
          alice,
          bob,
          object: advertiser,
          sql: readAdvertisers,
          params: [],
          sqlstate: null,
        }
        record({ ...pair, case: 'per-login backend separation' }, true, alice.pid !== bob.pid)
        console.log(
          JSON.stringify({
            ...pair,
            status: 'unverified',
            expected: { samePid: true, ids: advertiserIds('bob') },
            reason:
              'The UI binds each pool to one startup login. There is no per-request tenant initializer to omit.',
          })
        )
      } finally {
        await Promise.all([first.close(), second.close()])
      }
    }
  }
  // A planner with no tenant memberships is a real, separately authenticated login.
  await sessions.unassigned!.exclusive((db) =>
    transaction(db, () => readRequest('unassigned', db, 'unassigned', 'no memberships'))
  )
}

async function concurrency() {
  const id = (t: string) => pick(advertiser, t, (r) => r.title === 'Regression ' + t).id
  const sql = 'update campaigns.advertisers set freewheel=$1 where id=$2'
  await sessions.alice!.exclusive((a) =>
    transaction(a, async () => {
      const alice = await context('alice', a)
      await sessions.bob!.exclusive((b) =>
        transaction(b, async () => {
          const bob = await context('bob', b)
          record({ case: 'concurrent writers', alice, bob }, true, alice.pid !== bob.pid)
          // Each awaited statement is a barrier. Both changes are staged before either commit.
          await check('alice', advertiser, sql, ['Alice overlap', id('Northwind')], 1, a)
          await check('bob', advertiser, sql, ['Bob overlap', id('Contoso')], 1, b)
          await check('bob', advertiser, sql, ['Bob overlap', id('Northwind')], 0, b)
          await check('alice', advertiser, sql, ['Alice overlap', id('Contoso')], 0, a)
        })
      )
    })
  )
  console.log(JSON.stringify({ case: 'concurrent writers', commitOrder: ['bob', 'alice'] }))
  for (const [tenant, value] of [
    ['Northwind', 'Alice overlap'],
    ['Contoso', 'Bob overlap'],
  ] as const) {
    await check(
      'admin',
      advertiser,
      'select freewheel from ' + advertiser + ' where id=$1',
      [id(tenant)],
      [value]
    )
  }
}

async function membershipChange() {
  // A missing or wrongly attributed historical row cannot prove revocation.
  for (const [obj, col] of [
    [C + 'contracts', 'label'],
    [M + 'matchbacks', 'name'],
  ] as const) {
    const rows = data[obj]!.filter((r) => r[col] === 'Revocation control')
    ok(rows.length === 1 && rows[0].created_by === login('alice'))
    for (const p of ['admin', 'alice']) {
      await check(
        p,
        obj,
        `select id from ${obj} where ${col}=$1 and created_by=$2`,
        ['Revocation control', login('alice')],
        [rows[0].id]
      )
    }
  }
  for (const isolation of ['read committed', 'repeatable read']) {
    const first = await sessions.alice!.exclusive((a) =>
      transaction(
        a,
        async () => {
          await a.query('set transaction isolation level ' + isolation)
          const before = await readRequest('alice', a, 'alice', 'before revoke', isolation)
          await admin.exclusive((db) =>
            transaction(db, async () => {
              const operator = await context('admin', db)
              record(
                { case: 'membership writer', isolation, before, operator },
                true,
                before.pid !== operator.pid
              )
              await check(
                'admin',
                'tenant_northwind',
                'revoke tenant_northwind from "alice@example.com"',
                [],
                null,
                db
              )
              await readRequest('alice', a, 'alice', 'while revoke is uncommitted', isolation)
            })
          )
          await readRequest(
            'alice',
            a,
            isolation === 'read committed' ? 'unassigned' : 'alice',
            'after admin commit inside open transaction',
            isolation
          )
          return before
        },
        isolation === 'repeatable read'
      )
    )
    const next = await sessions.alice!.exclusive((db) =>
      transaction(db, async () => {
        const state = await readRequest('alice', db, 'unassigned', 'next request after revoke')
        for (const base of [C + 'contracts', M + 'matchbacks']) {
          await check('alice', base, 'select id from ' + base + ' order by id', [], [], db)
        }
        return state
      })
    )
    record(
      {
        case: 'same-login pool reuse after membership change',
        isolation,
        transactionOrder: [
          'admin commit',
          isolation === 'read committed' ? 'Alice commit' : 'Alice rollback',
          'next Alice commit',
        ],
        first,
        next,
      },
      first.pid,
      next.pid
    )
    await check(
      'admin',
      'tenant_northwind',
      'grant tenant_northwind to "alice@example.com"',
      [],
      null
    )
    await check(
      'admin',
      C + 'tenant_members',
      'select group_role from campaigns.tenant_members where member=$1',
      [login('alice')],
      ['tenant_northwind']
    )
  }
}
try {
  console.log(
    JSON.stringify({
      commit: process.argv[2],
      image: process.argv[3],
      version: (await admin.query('show server_version')).rows,
    })
  )
  await load()
  for (const p of people) await context(p, sessions[p]!)
  for (const [object, rows] of Object.entries(data))
    console.log(
      JSON.stringify({
        identity: login('admin'),
        object,
        sql: 'select * from ' + object + ' order by id',
        params: [],
        sqlstate: null,
        fixtures: rows.map((r) => ({
          id: r.id,
          tenants: parents[r.id],
          created_by: r.created_by,
          readers: readers.get(r.id),
          fixture: r.created_by === 'postgres' ? undefined : (r.title ?? r.name ?? r.label),
        })),
      })
    )
  const schemas = [C, A, P, M].map((s) => s.slice(0, -1))
  const viewNames = [...Object.keys(views), C + 'tenant_members']
  const objects = [...Object.keys(data), ...sharedTables, ...viewNames].sort()
  const catalogSql = `select jsonb_build_array(n.nspname||'.'||c.relname,pg_get_userbyid(c.relowner),
    c.relrowsecurity,c.relforcerowsecurity,coalesce('security_invoker=true'=any(c.reloptions) or 'security_invoker=on'=any(c.reloptions),false))
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname=any($1) and c.relkind in ('r','p','v','m') order by (n.nspname||'.'||c.relname) collate "C"`
  await check(
    'admin',
    'pg_class',
    catalogSql,
    [schemas],
    objects.map((obj) => [
      obj,
      ownerOf[obj.split('.')[0]!]!,
      !viewNames.includes(obj),
      false,
      viewNames.includes(obj),
    ])
  )
  const policySql = `select schemaname,tablename,policyname,cmd,qual,with_check from pg_policies
    where schemaname=any($1) order by schemaname,tablename,policyname`
  console.log(
    JSON.stringify({
      identity: login('admin'),
      object: 'pg_policies',
      sql: policySql,
      params: [schemas],
      observed: (await admin.query(policySql, [schemas])).rows,
    })
  )
  await reads()
  await privileges()
  await writes()
  await adminWrites()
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
      'select id from measurement.matchbacks where id=$1',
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
        params: [],
        sqlstate: null,
      },
      true,
      JSON.stringify(final) === JSON.stringify(rows)
    )
  }
  await poolPairs()
  await concurrency()
  await membershipChange()
  await check('alice', advertiser, readAdvertisers, [], advertiserIds('alice'))
  const finalSql =
    'select id::text, freewheel, updated_by, version from campaigns.advertisers order by id'
  const expected = data[advertiser]!.map((r) => {
    const writer =
      r.title === 'Regression Northwind'
        ? 'Alice'
        : r.title === 'Regression Contoso'
          ? 'Bob'
          : undefined
    return writer
      ? [r.id, writer + ' overlap', login(writer.toLowerCase()), Number(r.version) + 1]
      : [r.id, r.freewheel, r.updated_by, r.version]
  })
  record(
    {
      identity: login('admin'),
      object: advertiser,
      case: 'final committed advertiser state',
      sql: finalSql,
      params: [],
      sqlstate: null,
    },
    expected,
    (await admin.query(finalSql)).rows.map((r) => [r.id, r.freewheel, r.updated_by, r.version])
  )
  console.log(JSON.stringify({ assertions, failures, crossLoginSameBackendUnverified: 4 }))
  process.exitCode = failures ? 1 : 0
} finally {
  await Promise.all(Object.values(sessions).map((s) => s.close()))
  bridge.stop(true)
}
