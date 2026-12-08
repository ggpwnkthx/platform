/**
 * `bun run build:pages`: the examples as files that need no server — PostgreSQL runs inside
 * the page (PGlite), so every grant, row policy and constraint applies as it would on a
 * server — written to `.pages`, as GitHub Pages serves a project's site: each example under
 * a path of its own, and an index that links to them.
 *
 * An example is published here when it has a `platform.json`: that is a site built by
 * `@platform/ui/vite`, whose development mode (`vite build --mode development`) is the one
 * with PostgreSQL in the page. The SQL terminal has none: it speaks to an issuer and a relay,
 * and needs a server.
 *
 *   PLATFORM_PAGES_BASE  The path the pages are served under. Default: `/<repository>/`,
 *                        which is where GitHub Pages serves a project's site.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { basename, join } from 'node:path'

const repository = join(import.meta.dirname, '..')
const out = join(repository, '.pages')

/** The repository's name: GitHub's, or the one its `origin` remote is named. */
function repositoryName(): string {
  const given = process.env.GITHUB_REPOSITORY?.split('/')[1]
  if (given) return given
  const remote = Bun.spawnSync(['git', 'remote', 'get-url', 'origin'], { cwd: repository })
  const url = `${remote.stdout ?? ''}`.trim().replace(/\.git$/, '')
  const name = basename(url)
  if (!name) throw new Error('The repository has no name: set PLATFORM_PAGES_BASE.')
  return name
}

/** The examples that are sites of the interface: the ones with a `platform.json`. */
const examples = readdirSync(join(repository, 'examples'))
  .filter((name) => existsSync(join(repository, 'examples', name, 'platform.json')))
  .sort()

const pagesBase = `/${(process.env.PLATFORM_PAGES_BASE ?? repositoryName()).replace(/^\/+|\/+$/g, '')}`

rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
// GitHub Pages runs Jekyll, which leaves out what begins with an underscore.
await Bun.write(join(out, '.nojekyll'), '')

for (const name of examples) {
  const dir = join(repository, 'examples', name)
  console.log(`building ${name} for ${pagesBase}/${name}/`)
  const build = Bun.spawn(
    [
      'bun',
      '--bun',
      'run',
      '--cwd',
      dir,
      'vite',
      'build',
      '--mode',
      'development',
      '--logLevel',
      'error',
    ],
    {
      cwd: repository,
      stdio: ['ignore', 'inherit', 'inherit'],
      env: {
        ...process.env,
        PLATFORM_BASE: `${pagesBase}/${name}/`,
        PLATFORM_DIST: join(out, name),
      },
    }
  )
  const code = await build.exited
  if (code) throw new Error(`${name} did not build (exit code ${code}).`)
}

/** What an example says of itself, as its own `package.json` does, without the markup. */
function descriptionOf(name: string): string {
  const read = JSON.parse(
    readFileSync(join(repository, 'examples', name, 'package.json'), 'utf8')
  ) as { description?: string }
  return (read.description ?? '').replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`)
}

const links = examples
  .map(
    (name) => `      <li>
        <a href="./${name}/">${name}</a>
        <p>${descriptionOf(name)}</p>
      </li>`
  )
  .join('\n')
await Bun.write(
  join(out, 'index.html'),
  `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Platform examples</title>
  </head>
  <body>
    <h1>Platform examples</h1>
    <p>
      Each example runs in this page alone: PostgreSQL runs inside it, and its grants, row
      policies and constraints apply as they would on a server. Choose who to be when it
      asks. Nothing is sent anywhere; what you change stays in this browser.
    </p>
    <ul>
${links}
    </ul>
  </body>
</html>
`
)
console.log(`wrote ${out}`)
