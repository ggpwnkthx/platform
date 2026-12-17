/**
 * Write a built site's Static Web Apps configuration: `bun site-config.ts <dist>`.
 *
 * The build's `_headers` is the one place the response headers are stated. This reads it and
 * writes the `staticwebapp.config.json` that Azure Static Web Apps applies to every response,
 * which is published with the site's files. Caching is the host's own business: the files
 * under `assets/` are named by their content, and are told they may be kept.
 */
import { join } from 'node:path'

const dist = process.argv[2]
if (!dist) {
  console.error('usage: bun site-config.ts <built site directory>')
  process.exit(1)
}

const lines = (await Bun.file(join(dist, '_headers')).text())
  .split('\n')
  .map((line) => line.trim())
  .filter(Boolean)
// The file is read as one block for every path, which starts with `/*`.
if (lines[0] !== '/*' || lines.slice(1).some((line) => line.startsWith('/'))) {
  console.error('The headers file must hold one block, for `/*`: it is applied to every response.')
  process.exit(1)
}

const globalHeaders: Record<string, string> = {}
for (const line of lines.slice(1)) {
  const at = line.indexOf(': ')
  if (at > 0) globalHeaders[line.slice(0, at).toLowerCase()] = line.slice(at + 2)
}
const kept = { 'cache-control': 'public, max-age=31536000, immutable' }
const configuration = {
  globalHeaders,
  routes: [
    { route: '/assets/*', headers: kept },
    { route: '/sign-in/assets/*', headers: kept },
  ],
}
const file = join(dist, 'staticwebapp.config.json')
await Bun.write(file, `${JSON.stringify(configuration, null, 2)}\n`)
console.log(`Wrote ${Object.keys(globalHeaders).length} headers to ${file}`)
