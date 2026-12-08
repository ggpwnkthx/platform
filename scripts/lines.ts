/**
 * The size of the platform's own code, by area: the newline count of its TypeScript, CSS
 * and SQL. `bun run lines`. Tests, the dev mode and the example are counted apart from the source.
 *
 * Two areas are held to a size as well: the issuer's source and the relay's own code, tests
 * included, where no file may reach 200 lines, so that a file says one thing. A file that
 * does is named here, and the run fails. The interface and the core are counted, not held:
 * a page that draws one thing takes the room it needs.
 */
const areas: Record<string, string[]> = {
  Relay: ['packages/relay/src/**/*.ts'],
  Auth: ['packages/auth/src/**/*.ts'],
  Core: ['packages/core/src/**/*.ts'],
  Interface: [
    'packages/ui/src/**/*.{ts,tsx,css}',
    'packages/ui/vite.ts',
    'packages/ui/rules/*.grit',
  ],
  'Dev mode': ['packages/*/dev/**/*.{ts,tsx}'],
  'Platform SQL': ['packages/core/migrations/*.sql'],
  'Example (SQL and site)': [
    'examples/campaigns/sql/*.sql',
    'examples/campaigns/dev/*.sql',
    'examples/campaigns/*.{ts,json}',
    'examples/campaigns/dev/*.ts',
  ],
  'Tutorial example (SQL and site)': [
    'examples/tutorial/sql/*.sql',
    'examples/tutorial/dev/*.sql',
    'examples/tutorial/*.{ts,tsx,json}',
    'examples/tutorial/coach/*.{ts,tsx,css}',
  ],
  Tests: [
    'packages/*/test/**/*.{ts,tsx}',
    'examples/*/test/**/*.ts',
    'e2e/**/*.ts',
    'playwright.config.ts',
  ],
}
/** The largest a file of the issuer's source may be, in lines. */
const limit = 200

const count = async (file: string) => (await Bun.file(file).text()).split('\n').length - 1

const lines = async (pattern: string) => {
  let total = 0
  for await (const file of new Bun.Glob(pattern).scan({ cwd: process.cwd(), onlyFiles: true })) {
    if (file.includes('node_modules') || file.includes('.dist')) continue
    total += await count(file)
  }
  return total
}
let source = 0
for (const [area, patterns] of Object.entries(areas)) {
  let n = 0
  for (const pattern of patterns) n += await lines(pattern)
  if (['Relay', 'Auth', 'Core', 'Interface'].includes(area)) source += n
  console.log(`${area.padEnd(24)} ${String(n).padStart(6)}`)
}
console.log(`${'Own source (TS and CSS)'.padEnd(24)} ${String(source).padStart(6)}`)

const tooLong: string[] = []
/** The files that are held to the limit: the issuer's source, and the relay's own code. */
const held: Record<string, string[]> = {
  auth: ['packages/auth/src/**/*.ts'],
  relay: ['packages/relay/src/**/*.ts', 'packages/relay/test/**/*.ts'],
}
for (const [area, patterns] of Object.entries(held))
  for (const pattern of patterns)
    for await (const file of new Bun.Glob(pattern).scan({ cwd: process.cwd(), onlyFiles: true })) {
      const n = await count(file)
      if (n >= limit) tooLong.push(`${area}: ${file} (${n} lines)`)
    }
if (tooLong.length) {
  for (const file of tooLong) console.error(`a file is too long: ${file}`)
  process.exit(1)
}
