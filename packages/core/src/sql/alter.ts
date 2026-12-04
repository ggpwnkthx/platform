import { id, lit, objectName, stmt, text } from './kit.ts'
import { commentOn, dropOf, kindName, renameOf } from './kinds.ts'

/**
 * The tables and the schemas themselves: made, renamed, noted and taken away. PostgreSQL
 * keeps every other name that points at a thing — a constraint, a policy, a view — in step
 * by itself.
 */
export const createTableStatements = (schema: string, name: string): string[] => [
  stmt`SELECT platform.create_table(${lit(objectName(schema, 'schema'))}, ${lit(objectName(name, 'table'))})`,
]
/** A table made another way keeps the versions of its rows from now on, as a new one does. */
export const keepVersionsStatement = (schema: string, name: string) =>
  stmt`SELECT platform.keep_versions(${lit(text(id(schema, name)))})`
export const renameTableStatement = (schema: string, from: string, to: string, kind = 'r') =>
  renameOf({ kind: kindName(kind), schema, name: from }, to, 'table')
export const commentTableStatement = (schema: string, table: string, note: string, kind = 'r') =>
  commentOn({ kind: kindName(kind), schema, name: table }, note)
export const dropTableStatement = (schema: string, table: string, kind = 'r') =>
  dropOf({ kind: kindName(kind), schema, name: table })
export const dropColumnStatement = (schema: string, table: string, column: string) =>
  dropOf({ kind: 'column', schema, table, name: column })

/** A schema that is made: an empty one, owned by the reader. */
export const schemaStatement = (name: string) =>
  stmt`CREATE SCHEMA ${id(objectName(name, 'schema'))}`
/** A schema that goes. PostgreSQL refuses while anything is left in it (RESTRICT). */
export const dropSchemaStatement = (schema: string) => dropOf({ kind: 'schema', name: schema })
