import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
  sql,
} from 'kysely'

/**
 * The row browser's own builder: it writes the reads of the rows and the writes of one
 * row, with the parameters bound. The statements the platform shows the reader are written
 * by the kit in `sql/`, which quotes every name and holds every value as a literal.
 */
// biome-ignore lint/suspicious/noExplicitAny: the schema is the installation's, not known here
export const k = new Kysely<any>({
  dialect: {
    createAdapter: () => new PostgresAdapter(),
    createDriver: () => new DummyDriver(),
    createIntrospector: (db) => new PostgresIntrospector(db),
    createQueryCompiler: () => new PostgresQueryCompiler(),
  },
})

/**
 * A table of the installation, by its schema and its name: each of them one name, whatever
 * it is called. The builder reads a string it is given as a qualified name, part by part, so
 * a table called `a.b` would be read as the table `b` of the schema `a`; this quotes the two
 * as they are. The platform does not make such a name, and reads one that is there as it is.
 */
// biome-ignore lint/suspicious/noExplicitAny: the schema is the installation's, not known here
export const tableOf = (schema: string, table: string): any => sql.id(schema, table)
