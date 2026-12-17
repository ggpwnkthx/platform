import { createHash } from 'node:crypto'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import react from '@vitejs/plugin-react'
import { build, type Plugin, type ServerOptions, type UserConfig } from 'vite'
import { headersFile, runtimeConfigFrom } from '@platform/core/config'
import { type ReadTheme, readSiteTheme, themeModuleOf } from './site-theme.ts'
import { platformName, themeCss } from './src/theme.ts'

/**
 * The interface is built by a site: a folder with a platform.json, and a vite.config.ts of
 * two lines:
 *
 *   import { site } from '@platform/ui/vite'
 *   export default site(import.meta.dirname)
 *
 * `vite` serves the dev mode (PostgreSQL inside the page, installed with the folder's SQL),
 * `vite build` writes the published site into the folder's `.dist`, and the sign-in page
 * (`buildSignIn`) into its `.dist/sign-in`, and
 * `vite build --mode development` writes the dev mode as files. `vite --mode server` serves
 * the site as it is published, against a real issuer and relay: `bun run dev` runs it so
 * (scripts/dev.ts), with the environment `devServer` reads.
 *
 * The dev mode is the code in `dev/`, and only the development mode brings it in: every other
 * mode builds a site without it, so a mode named anything else cannot publish it by mistake.
 */
const root = import.meta.dirname
const repository = join(root, '../..')
/**
 * The platform's installer, by the name `@platform/core` gives it. The dev mode reads it
 * through the package, so it holds wherever the interface is installed; an installer that is
 * not there stops the build rather than building a page without it.
 */
const installer = (name: string) =>
  createRequire(join(root, 'package.json')).resolve(`@platform/core/install/${name}`)

interface SiteFolder {
  sql?: string[]
  extensions?: string
  /**
   * The site's look: a module whose default export is `defineTheme({...})` from
   * `@platform/ui/theme` (its name, logo, icon and Mantine theme). The build reads it too,
   * to write the theme's CSS variables, so it imports nothing that needs a page.
   */
  theme?: string
  /**
   * What PostgreSQL in the page is given and a server is not: the dev mode and the tests
   * read it, `bun run dev` and a deployment never do.
   */
  pglite?: {
    /** A module whose `extensions` are given to PGlite, beside btree_gist. */
    extensions?: string
    /** SQL applied after `sql`, such as the example people a server is not given. */
    sql?: string[]
  }
  /**
   * The words of the issuer's sign-in pages (`buildSignIn`): a module whose default export
   * is `defineSignIn({...})` from `@platform/ui/sign-in`. The pages are drawn in the theme.
   */
  signIn?: string
}

const readFolder = (dir: string): SiteFolder =>
  JSON.parse(readFileSync(join(dir, 'platform.json'), 'utf8'))

/**
 * The path a site is published under, with a slash at each end: the root of its origin, or
 * the path it is served under, as a project's GitHub Pages are (`PLATFORM_BASE=/platform/campaigns/`).
 */
function siteBase(env: Record<string, string | undefined>): string {
  const path = (env.PLATFORM_BASE ?? '').replace(/^\/+|\/+$/g, '')
  return path ? `/${path}/` : '/'
}

/** What a page of the dev mode installs, in order: the installer, the site's SQL, then its own. */
const sqlFiles = (folder: SiteFolder) => [
  installer('platform.sql'),
  ...(folder.sql ?? []),
  ...(folder.pglite?.sql ?? []),
]

/** The name of the file a page asks for: the key it makes of the SQL it was built with. */
const databaseFile = (key: string) => `platform-dev-${key}.gz`

/**
 * What a page of the dev mode installs, read from the folder, and the key it makes of it:
 * the first half of the SHA-256 of the texts joined by a null, as `dev/inpage.ts` makes it.
 */
async function sqlOf(folder: SiteFolder) {
  const texts = await Promise.all(sqlFiles(folder).map((file) => readFile(file, 'utf8')))
  const key = createHash('sha256').update(texts.join('\0')).digest('hex').slice(0, 32)
  return { texts, key }
}

/**
 * The database a page of the dev mode starts from, made by installing what the page would
 * install itself: the same SQL, in PGlite under Node. It takes a few seconds, which the
 * build does once in place of every page load, and a page that finds no database of its own
 * SQL installs the SQL itself.
 */
async function databaseOf(dir: string, folder: SiteFolder, texts: string[]): Promise<Blob> {
  const [{ PGlite }, { btree_gist }, site] = await Promise.all([
    import('@electric-sql/pglite'),
    import('@electric-sql/pglite/contrib/btree_gist'),
    folder.pglite?.extensions
      ? (import(pathToFileURL(resolve(dir, folder.pglite.extensions)).href) as Promise<{
          extensions?: object
        }>)
      : Promise.resolve({ extensions: {} }),
  ])
  const pg = await PGlite.create({ extensions: { btree_gist, ...site.extensions } })
  try {
    await pg.transaction(async (tx) => void (await tx.exec(texts.join('\n'))))
    return await pg.dumpDataDir()
  } finally {
    await pg.close()
  }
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
  const folder = readFolder(dir)
  const from = (path: string, query = '') => JSON.stringify(resolve(dir, path) + query)
  const runtime = runtimeConfigFrom(process.env)
  const base = siteBase(process.env)
  /** The database of the SQL as it is read: made when the SQL changes, and kept until it does. */
  let made: { key: string; database: Promise<Blob> } | null = null
  const installed = async () => {
    const { texts, key } = await sqlOf(folder)
    if (made?.key !== key) made = { key, database: databaseOf(dir, folder, texts) }
    try {
      return { key, database: await made.database }
    } catch (error) {
      made = null
      throw error
    }
  }
  const source = () => {
    const lines = folder.extensions ? [`import ${from(folder.extensions)}`] : []
    if (!inPage) return [...lines, 'export const startInPage = null'].join('\n')
    const files = sqlFiles(folder)
    return [
      ...lines,
      `import { inPage } from ${JSON.stringify(join(root, 'dev/inpage.ts'))}`,
      folder.pglite?.extensions
        ? `import { extensions } from ${from(folder.pglite.extensions)}`
        : 'const extensions = {}',
      ...files.map((file, at) => `import sql${at} from ${from(file, '?raw')}`),
      // The page asks for the database under this path, by the name of the key it makes.
      `export const startInPage = inPage([${files.map((_, at) => `sql${at}`).join(', ')}], extensions, ${JSON.stringify(base)})`,
    ].join('\n')
  }
  return {
    name: 'platform-site',
    resolveId: (id) => (id === 'virtual:platform-site' ? '\0virtual:platform-site' : undefined),
    load: (id) => (id === '\0virtual:platform-site' ? source() : undefined),
    configureServer(server) {
      server.middlewares.use(`${base}config.json`, (_request, response) => {
        response.setHeader('content-type', 'application/json')
        response.end(JSON.stringify(runtime))
      })
      if (!inPage) return
      // The database of the SQL as it is now, for a page that asks for it by its key: one
      // the SQL has moved on from is not there, and the page installs the SQL itself.
      server.middlewares.use(async (request, response, next) => {
        const asked = /platform-dev-([0-9a-f]{32})\.gz$/.exec(request.url ?? '')
        if (!asked) return next()
        try {
          const { key, database } = await installed()
          if (key !== asked[1]) {
            response.statusCode = 404
            return response.end()
          }
          const bytes = Buffer.from(await database.arrayBuffer())
          response.setHeader('content-type', 'application/gzip')
          response.setHeader('content-length', bytes.length)
          response.end(bytes)
        } catch (error) {
          server.config.logger.warn(`The dev mode's database was not made: ${error}`)
          response.statusCode = 503
          response.end()
        }
      })
    },
    // Made while the rest of the build is done, and written beside the page.
    buildStart() {
      if (inPage) void installed().catch(() => undefined)
    },
    async generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'config.json',
        source: JSON.stringify(runtime, null, 2),
      })
      this.emitFile({ type: 'asset', fileName: '_headers', source: headersFile(runtime, inPage) })
      if (!inPage) return
      try {
        const { key, database } = await installed()
        this.emitFile({
          type: 'asset',
          fileName: databaseFile(key),
          source: Buffer.from(await database.arrayBuffer()),
        })
      } catch (error) {
        // A page that finds no database installs the SQL itself, as it did before.
        this.warn(`The dev mode's database was not made, and the page will install it: ${error}`)
      }
    },
  }
}

export const site =
  (dir: string) =>
  ({ mode }: { mode: string }): UserConfig => ({
    root,
    // Every address of the built pages, and `config.json` beside them, is under this path.
    base: siteBase(process.env),
    plugins: [
      react(),
      platformSite(dir, mode === 'development'),
      platformTheme(dir, mode !== 'development'),
      // The sign-in page is the site's own document, so the dev server serves it too, and
      // it reads the site's words from here.
      platformSignIn(dir),
      devSignIn(process.env),
    ],
    cacheDir: join(repository, 'node_modules/.vite'),
    resolve: {
      // Forms are checked by PostgreSQL, not in the page: the JSON Schema validator, which
      // compiles code with `new Function`, is never bundled, so `script-src 'self'` holds.
      alias: { '@rjsf/validator-ajv8': join(root, 'src/form/no-validator.ts') },
    },
    // PGlite finds its own WebAssembly beside itself; pre-bundling would move it away.
    optimizeDeps: { exclude: ['@electric-sql/pglite', ...pglitePackages(dir)] },
    build: {
      outDir: resolve(dir, process.env.PLATFORM_DIST ?? '.dist'),
      emptyOutDir: true,
      chunkSizeWarningLimit: 6000,
      // Nothing is inlined as a data: address: the headers let the pages load 'self' alone.
      assetsInlineLimit: 0,
    },
    server: { fs: { allow: [repository, dirname(dir)] }, ...devServer(process.env) },
    preview: { headers: previewHeaders(mode === 'development') },
  })

/**
 * `virtual:platform-theme`, the site's theme module (or null), and `virtual:platform-theme.css`,
 * the CSS variables of the platform's theme with the site's laid over it. The page cannot
 * write them itself (`style-src 'self'`), so the build reads the module (site-theme.ts) and
 * writes them as a file; the window's title is the site's name from the first paint. A
 * published build (`withSignIn`) builds the issuer's sign-in pages after it, in the same theme.
 */
function platformTheme(dir: string, withSignIn = false): Plugin {
  const module = themeModuleOf(dir)
  const ids = { js: 'virtual:platform-theme', css: 'virtual:platform-theme.css' }
  let read: Promise<ReadTheme> | null = null
  const load = () => (read ??= readSiteTheme(dir))
  return {
    name: 'platform-theme',
    resolveId: (id) => (id === ids.js || id === ids.css ? `\0${id}` : undefined),
    async load(id) {
      if (id === `\0${ids.js}`)
        return module ? `export { default } from ${JSON.stringify(module)}` : 'export default null'
      if (id !== `\0${ids.css}`) return
      const { theme, files } = await load()
      for (const file of files) this.addWatchFile(file)
      return themeCss(theme)
    },
    async transformIndexHtml(html) {
      const { theme } = await load()
      const name = (theme?.name ?? platformName).replace(/[<&]/g, (c) => `&#${c.charCodeAt(0)};`)
      return html.replace(/<title>.*<\/title>/, `<title>${name}</title>`)
    },
    async closeBundle() {
      if (withSignIn && this.environment.config.command === 'build') await buildSignIn(dir)
    },
    // A change to the theme module is read again, and the page loaded again in its new look.
    async hotUpdate({ file }) {
      if (!read || !(await read).files.includes(file)) return
      read = null
      const css = this.environment.moduleGraph.getModuleById(`\0${ids.css}`)
      if (css) this.environment.moduleGraph.invalidateModule(css)
      this.environment.hot.send({ type: 'full-reload' })
      return []
    },
  }
}

/**
 * `virtual:platform-sign-in`: the words of the sign-in page, the module the site's
 * platform.json names (`signIn`), or nothing when it names none. The sign-in page is the
 * site's own document, so the dev server and the published build both read them from here.
 */
function platformSignIn(dir: string): Plugin {
  const folder = readFolder(dir)
  const words = 'virtual:platform-sign-in'
  return {
    name: 'platform-sign-in-words',
    resolveId: (id) => (id === words ? `\0${words}` : undefined),
    load: (id) =>
      id === `\0${words}`
        ? folder.signIn
          ? `export { default } from ${JSON.stringify(resolve(dir, folder.signIn))}`
          : 'export default null'
        : undefined,
  }
}

/**
 * The issuer's sign-in page (packages/auth, src/pages/index.ts there), built from
 * sign-in.html into `<site>/.dist/sign-in`, which the site serves at its own address: the
 * interface's components in the site's theme, with the words its `signIn` module gives. The
 * issuer sends the browser there, so every address in the page is relative (`base: './'`).
 */
export async function buildSignIn(
  dir: string,
  outDir = resolve(dir, process.env.PLATFORM_DIST ?? '.dist', 'sign-in')
): Promise<string> {
  await build({
    configFile: false,
    root,
    base: './',
    mode: 'production',
    logLevel: 'warn',
    plugins: [react(), platformTheme(dir), platformSignIn(dir)],
    cacheDir: join(repository, 'node_modules/.vite'),
    build: {
      outDir,
      emptyOutDir: true,
      chunkSizeWarningLimit: 2000,
      assetsInlineLimit: 0,
      rollupOptions: { input: join(root, 'sign-in.html') },
    },
  })
  // The page reads the site's configuration at its own base (`loadConfig`), which is this
  // folder: the site's own `config.json` is a folder up, and a host serves what is here.
  writeFileSync(
    join(outDir, 'config.json'),
    JSON.stringify(runtimeConfigFrom(process.env), null, 2)
  )
  // The issuer serves the document as index.html.
  renameSync(join(outDir, 'sign-in.html'), join(outDir, 'index.html'))
  return outDir
}

/**
 * The dev server of `bun run dev`: over TLS, for the relay takes https origins alone, and
 * carrying the relay's path on to the relay, so the site's own origin is the relay's address.
 */
function devServer(env: Record<string, string | undefined>): ServerOptions {
  const relay = env.PLATFORM_DEV_RELAY
  if (!relay) return {}
  const file = (name: string) => readFileSync(env[name] ?? `${name} is not set`, 'utf8')
  const ca = file('PLATFORM_DEV_TLS_CA')
  return {
    https: { cert: file('PLATFORM_DEV_TLS_CERT'), key: file('PLATFORM_DEV_TLS_KEY') },
    proxy: { '/pg': { target: relay, ws: true, secure: true, ca } },
  }
}

/**
 * `bun run dev`'s address and who signs in there, in place of Vite's addresses (one for every
 * name of the certificate), printed after Vite clears the screen, so they are what is left on it.
 */
function devSignIn(env: Record<string, string | undefined>): Plugin {
  return {
    name: 'platform-sign-in',
    apply: 'serve',
    configureServer(server) {
      if (!env.PLATFORM_DEV_SIGN_IN) return
      const { url, admin, password } = JSON.parse(env.PLATFORM_DEV_SIGN_IN) as Record<
        string,
        string
      >
      const bold = (text: string) => (process.stdout.isTTY ? `\x1b[1m${text}\x1b[22m` : text)
      server.printUrls = () =>
        server.config.logger.info(
          [
            `  ➜  Open:     ${bold(url!)}`,
            `  ➜  Sign in:  ${bold(admin!)}, or anyone made on the Roles page`,
            `  ➜  Password: ${bold(password!)}`,
          ].join('\n')
        )
    },
  }
}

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
