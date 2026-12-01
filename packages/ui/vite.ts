import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import type { Plugin, UserConfig } from 'vite'
import { headersFile, runtimeConfigFrom } from './src/config.ts'

/**
 * The interface is built by a site: a folder with a platform.json, and a vite.config.ts of
 * two lines:
 *
 *   import { site } from '@platform/ui/vite'
 *   export default site(import.meta.dirname)
 *
 * `vite` serves the dev mode (PostgreSQL inside the page, installed with the folder's SQL),
 * `vite build` writes the published site into the folder's `.dist`, and
 * `vite build --mode development` writes the dev mode as files.
 *
 * The dev mode is the code in `dev/`, and only the development mode brings it in: every other
 * mode builds a site without it, so a mode named anything else cannot publish it by mistake.
 */
const root = import.meta.dirname
const repository = join(root, '../..')

interface SiteFolder {
  sql?: string[]
  extensions?: string
  /** A module of the dev mode alone: its `extensions` are given to PGlite, beside btree_gist. */
  pglite?: string
  /** SQL for PGlite alone, after `sql`: the example people a server is not given. */
  pgliteSql?: string[]
}

/**
 * The PGlite extensions a site depends on, as packages of their own (`@electric-sql/pglite-postgis`).
 * Each finds its files beside itself, as PGlite does, so none may be pre-bundled.
 */
function pglitePackages(dir: string): string[] {
  const read = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  return Object.keys({ ...read.dependencies, ...read.devDependencies }).filter((name) =>
    name.startsWith('@electric-sql/pglite-')
  )
}

/** `virtual:platform-site`: the site's extensions and, in the dev mode alone, PostgreSQL. */
function platformSite(dir: string, inPage: boolean): Plugin {
  const folder: SiteFolder = JSON.parse(readFileSync(join(dir, 'platform.json'), 'utf8'))
  const from = (path: string, query = '') => JSON.stringify(resolve(dir, path) + query)
  const runtime = runtimeConfigFrom(process.env)
  const source = () => {
    const lines = folder.extensions ? [`import ${from(folder.extensions)}`] : []
    if (!inPage) return [...lines, 'export const startInPage = null'].join('\n')
    const files = [
      join(repository, 'migrations/0001_platform.sql'),
      ...(folder.sql ?? []),
      ...(folder.pgliteSql ?? []),
    ]
    return [
      ...lines,
      `import { inPage } from ${JSON.stringify(join(root, 'dev/inpage.ts'))}`,
      folder.pglite ? `import { extensions } from ${from(folder.pglite)}` : 'const extensions = {}',
      ...files.map((file, at) => `import sql${at} from ${from(file, '?raw')}`),
      `export const startInPage = inPage([${files.map((_, at) => `sql${at}`).join(', ')}], extensions)`,
    ].join('\n')
  }
  return {
    name: 'platform-site',
    resolveId: (id) => (id === 'virtual:platform-site' ? '\0virtual:platform-site' : undefined),
    load: (id) => (id === '\0virtual:platform-site' ? source() : undefined),
    configureServer(server) {
      server.middlewares.use('/config.json', (_request, response) => {
        response.setHeader('content-type', 'application/json')
        response.end(JSON.stringify(runtime))
      })
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'config.json',
        source: JSON.stringify(runtime, null, 2),
      })
      this.emitFile({ type: 'asset', fileName: '_headers', source: headersFile(runtime, inPage) })
    },
  }
}

export const site =
  (dir: string) =>
  ({ mode }: { mode: string }): UserConfig => ({
    root,
    plugins: [react(), platformSite(dir, mode === 'development')],
    cacheDir: join(repository, 'node_modules/.vite'),
    resolve: {
      // Forms are checked by PostgreSQL, not in the page: the JSON Schema validator, which
      // compiles code with `new Function`, is never bundled, so `script-src 'self'` holds.
      alias: { '@rjsf/validator-ajv8': join(root, 'src/form/no-validator.ts') },
    },
    // PGlite finds its own WebAssembly beside itself; pre-bundling would move it away.
    optimizeDeps: { exclude: ['@electric-sql/pglite', ...pglitePackages(dir)] },
    build: {
      outDir: join(dir, process.env.PLATFORM_DIST ?? '.dist'),
      emptyOutDir: true,
      chunkSizeWarningLimit: 6000,
      // Nothing is inlined as a data: address: the headers let the pages load 'self' alone.
      assetsInlineLimit: 0,
    },
    server: { fs: { allow: [repository, dirname(dir)] } },
    preview: { headers: previewHeaders(mode === 'development') },
  })

/** `vite preview` serves the built site with the headers a CDN would be given. */
function previewHeaders(inPage: boolean) {
  const lines = headersFile(runtimeConfigFrom(process.env), inPage).split('\n').slice(1)
  return Object.fromEntries(
    lines.filter(Boolean).map((line) => {
      const [name, ...value] = line.trim().split(': ')
      return [name!, value.join(': ')]
    })
  )
}
