/**
 * The size of the platform's own code, by area: the newline count of its TypeScript, CSS,
 * SQL and sign-in page templates. `bun run lines`. Tests, the dev mode and the example are counted apart from the source.
 */
const areas: Record<string, string[]> = {
  Relay: ['packages/relay/src/**/*.ts'],
  Auth: ['packages/auth/src/**/*.ts', 'packages/auth/web/**/*.{css,html}'],
  Core: ['packages/core/src/**/*.ts'],
  Interface: [
    'packages/ui/src/**/*.{ts,tsx,css}',
    'packages/ui/vite.ts',
    'packages/ui/rules/*.grit',
  ],
  'Dev mode': ['packages/*/dev/**/*.{ts,tsx}'],
  'Platform SQL': ['migrations/*.sql'],
  'Example (SQL and site)': [
    'examples/campaigns/sql/*.sql',
    'examples/campaigns/dev/*.sql',
    'examples/campaigns/*.{ts,json}',
    'examples/campaigns/dev/*.ts',
  ],
  Tests: [
    'packages/*/test/**/*.ts',
    'examples/*/test/**/*.ts',
    'e2e/**/*.ts',
    'playwright.config.ts',
  ],
}
const lines = async (pattern: string) => {
  let total = 0
  for await (const file of new Bun.Glob(pattern).scan({ cwd: process.cwd(), onlyFiles: true })) {
    if (file.includes('node_modules') || file.includes('.dist')) continue
    total += (await Bun.file(file).text()).split('\n').length - 1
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
