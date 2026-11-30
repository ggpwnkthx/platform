import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

/**
 * How much of the repository is the platform's own, by area, and whether any file has grown
 * past what one file should hold. `bun run lines`. The cap is a guard, not a target: a file
 * that nears it says one thing too many, and is not to be met by cutting it in two.
 */
export const maxLines = 200
const SKIP = ['node_modules', '.dist', '.dist-published', 'test-results', '.git', '.spikes']
const SOURCE = /\.(ts|tsx)$/
const STYLE = /\.css$/

export function sourceFiles(root: string, pattern = SOURCE): string[] {
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    if (SKIP.includes(entry.name)) return []
    const path = join(root, entry.name)
    return entry.isDirectory() ? sourceFiles(path, pattern) : pattern.test(entry.name) ? [path] : []
  })
}
const lines = (file: string) => readFileSync(file, 'utf8').split('\n').length - 1
export const overlong = (root: string, limit = maxLines) =>
  sourceFiles(root)
    .map((file) => ({ file: relative(root, file), lines: lines(file) }))
    .filter((one) => one.lines > limit)

/** An area of the repository, and the files of it that count towards its own count. */
export interface Area {
  name: string
  dir: string
  pattern: RegExp
  only?: RegExp
  /**
   * The count it may not pass: the count the remake ends at, or the count it holds now,
   * whichever is the larger — the work lowers them as it lands. Raising one is an edit a
   * review sees, and is the point.
   */
  ceiling: number
}

/**
 * The areas the repository is counted by. The interface, the core, the deployment CLI and the
 * relay are the platform's own source; the site build, the example and the scripts with them.
 * The CSS is its own row, because a style is a file and not a line of TypeScript. The tests and
 * the SQL are their own rows too: they are the evidence, not the product.
 */
export const areas: Area[] = [
  // The interface holds the kit, the surfaces and the data behind them. The thirteenth
  // slice gave the column its own menu, and the row its links in the grid. The fourteenth
  // slice gave the chooser and the menu their own keys, the row its aside — what points at
  // it, and what was done to it — a role its matrix of privileges, and the chosen rows a
  // change they share. The fifteenth gave the grid a range of cells: chosen with the
  // shift key, copied as TSV, and pasted as a change that is staged. The sixteenth gave
  // the filter its groups: all of a group's conditions, or any one of them. The
  // seventeenth gave a cell its own menu: the value it holds, and what may be done to
  // it, and the eighteenth gave the grid the line of a new row. The ceiling is the count
  // the remake ends at: the kit is 2,300 of these lines, and it is the part a later
  // slice pays for twice if the kit is ever replaced.
  { name: 'interface', dir: 'packages/ui/src', pattern: SOURCE, ceiling: 11423 },
  // Core holds the table of kinds now, and the table is paid back when the kinds become
  // data: the ceiling comes down again when they do. A row made as it is linked is what
  // the ninth slice added to it. The model of a table — its columns, its constraints, its
  // links, its metadata, its row security — is what the tenth slice added. The sixteenth
  // added the groups of a filter: all of a group's conditions, or any one of them.
  { name: 'core', dir: 'packages/core/src', pattern: SOURCE, ceiling: 4127 },
  // The deployment CLI grew a certificate authority of its own, for the local stack's TLS:
  // the certificates are made here (certs.ts), the Compose command is found here (engine.ts),
  // and what the operator is told is written here (report.ts). The relay's own contract came
  // with it: the addresses are https, the relay answers on one path, and the environment names
  // PostgreSQL the way PostgreSQL names it.
  { name: 'deployment CLI', dir: 'packages/cli/src', pattern: SOURCE, ceiling: 693 },
  // The relay's upstream connection is checked against the name it answers on, and an address
  // is not a name: the connection says so, and the certificate is checked against the address.
  { name: 'relay', dir: 'packages/relay/src', pattern: SOURCE, ceiling: 1464 },
  {
    name: 'site build, example, scripts',
    dir: '.',
    pattern: SOURCE,
    only: /^(packages\/ui\/vite\.ts|examples\/.*\.tsx?|scripts\/.*\.ts|playwright\.config\.ts)$/,
    ceiling: 464,
  },
  { name: 'CSS', dir: '.', pattern: STYLE, ceiling: 1221 },
  {
    name: 'tests',
    dir: '.',
    pattern: SOURCE,
    only: /^(packages\/[^/]+\/test\/|e2e\/)/,
    // The proof of the ninth slice: the whole suite as the three people, the SQL page,
    // the database, the activity and the CSV. The model of a table, and what may be
    // changed of it, is what the tenth slice added. The census, the accessibility suite
    // and the security suite are what the eleventh slice added: the census is a test of
    // the design's own tokens, and axe reads every surface. The guard against leaving
    // with a change staged and the choice of rows are what the twelfth slice added. The
    // thirteenth and the fourteenth added the column's own menu, the links of a row
    // chosen in the grid, and the cell of a column the grid does not draw. The fifteenth
    // added the range of cells: chosen, copied and pasted. The sixteenth added the groups
    // of a filter, the seventeenth the menu of a cell, the eighteenth the line of a new
    // row, and the nineteenth the rows read in windows.
    ceiling: 7716,
  },
  // The SQL holds the layouts and the guard that clears them, and the example's own
  // objects beside its tables: the count the remake ends at, plus what the example holds.
  { name: 'SQL', dir: '.', pattern: /\.sql$/, ceiling: 2358 },
]

/** The areas that are the platform's own source, and are counted as one total. */
export const own = ['interface', 'core', 'deployment CLI', 'relay', 'site build, example, scripts']

/** The ceiling of each area, by name. */
export const ceilings: Record<string, number> = Object.fromEntries(
  areas.map((area) => [area.name, area.ceiling])
)

/** The count of each area: the lines it holds, and the files that hold them. */
export function counts(root: string) {
  return areas.map((area) => {
    const files = sourceFiles(join(root, area.dir), area.pattern).filter(
      (file) => !area.only || area.only.test(relative(root, file))
    )
    return {
      name: area.name,
      lines: files.reduce((sum, file) => sum + lines(file), 0),
      files: files.length,
      ceiling: area.ceiling,
    }
  })
}

if (import.meta.main) {
  const root = process.argv[2] ?? process.cwd()
  const counted = counts(root)
  for (const area of counted)
    console.log(
      `${String(area.lines).padStart(6)}  ${area.name} (${area.files} files)` +
        `${area.lines > area.ceiling ? `  over the ${area.ceiling} it may hold` : ''}`
    )
  const total = counted
    .filter((area) => own.includes(area.name))
    .reduce((sum, area) => sum + area.lines, 0)
  console.log(`${String(total).padStart(6)}  own source`)
  const over = counted.filter((area) => area.lines > area.ceiling)
  const long = overlong(root)
  for (const { file, lines } of long)
    console.error(`${file}: ${lines} lines, over the ${maxLines} a file should hold`)
  for (const area of over)
    console.error(`${area.name}: ${area.lines} lines, over the ${area.ceiling} it may hold`)
  if (long.length || over.length) process.exit(1)
  console.log(`Every file holds ${maxLines} lines or less, and every area its ceiling.`)
}
