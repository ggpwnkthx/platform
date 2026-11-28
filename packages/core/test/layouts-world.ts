import { ident } from '../src/index.ts'
import { admin as administrator, world } from './world.ts'

/**
 * The world the rules of a layout are tried in: the newsroom example in a PostgreSQL of its
 * own, and the three people who read it — the administrator, alice and bob.
 */
export const [admin, alice, bob] = [administrator, 'alice@example.com', 'bob@example.com']
export const articles = 'newsroom.articles'

export type Row = Record<string, unknown>

/** A world with the layouts installed, and the ways to ask it. */
export async function layouts() {
  const w = await world()
  const db = w.db
  const q = async <Row = Record<string, unknown>>(text: string, params: unknown[] = []) =>
    (await db.query<Row>(text, params)).rows
  const one = async (text: string, params: unknown[] = []) =>
    Object.values((await q(text, params))[0] ?? {})[0]
  const affected = async (text: string, params: unknown[] = []) =>
    (await db.query(text, params)).rowCount ?? 0
  /** The SQLSTATE a statement is refused with, or 'ok'. */
  const state = async (text: string, params: unknown[] = []) => {
    try {
      await db.query(text, params)
      return 'ok'
    } catch (error) {
      return `${(error as { code?: string }).code} ${(error as Error).message}`
    }
  }
  const as = async (role: string) => {
    await w.as(role)
    return role
  }
  /** A script of many statements, as psql would run it. */
  const exec = async (script: string) => {
    if (!db.exec) throw new Error('This database cannot run a script.')
    await db.exec(script)
  }
  return { ...w, db, q, one, affected, state, as, exec }
}

/** A layout saved, as the reader saves one: the statement is run as it is written. */
export const save = (
  w: Awaited<ReturnType<typeof layouts>>,
  relation: string,
  name: string,
  definition: object,
  shared: string | null = null,
  isDefault = false
) =>
  w.state(
    `INSERT INTO platform.layouts (relation, name, shared_with, definition, is_default)
     VALUES ($1::regclass, $2, $3, $4::jsonb, $5)`,
    [relation, name, shared, JSON.stringify(definition), isDefault]
  )

/** How many layouts of that name the reader sees. */
export const sees = (w: Awaited<ReturnType<typeof layouts>>, name: string) =>
  w.one(`SELECT count(*)::int FROM platform.layouts WHERE name = $1`, [name])

/** Whether a refusal is refused with that SQLSTATE. */
export const refused = (said: string, code: string) => said.startsWith(code)

/** The name of a person, as PostgreSQL writes it. */
export const name = (role: string) => ident(role)
