/**
 * The parts of the interface a test may reach for: the forms it draws from a table's
 * columns, and the statements it writes. The interface is a site, not a library, and this
 * is the one door into its own code that the outside may use.
 */
export { importCsv } from './src/data/csv.ts'
export { runStatements } from './src/change/run.ts'
export { rowForm, rowStatements } from './src/data/rowForm.ts'
export { filterFields, readable, reads, searchable, searchableColumns } from './src/data/table.ts'
export type { Table } from './src/data/table.ts'
export { mantineThemeOf, themeCss } from './src/theme.ts'
