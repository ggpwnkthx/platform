import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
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
