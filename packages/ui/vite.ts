import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import type { Plugin, ServerOptions, UserConfig } from 'vite'
import { headersFile, runtimeConfigFrom } from './src/config.ts'
import { type ReadTheme, readSiteTheme, themeModuleOf, writeAuthTheme } from './site-theme.ts'
import { platformName, themeCss } from './src/theme.ts'

/**
 * The interface is built by a site: a folder with a platform.json, and a vite.config.ts of
 * two lines:
 *
 *   import { site } from '@platform/ui/vite'
 *   export default site(import.meta.dirname)
 *
 * `vite` serves the dev mode (PostgreSQL inside the page, installed with the folder's SQL),
 * `vite build` writes the published site into the folder's `.dist`, and
 * `vite build --mode development` writes the dev mode as files. `vite --mode server` serves
 * the site as it is published, against a real issuer and relay: `bun run dev` runs it so
 * (scripts/dev.ts), with the environment `devServer` reads.
 *
 * The dev mode is the code in `dev/`, and only the development mode brings it in: every other
 * mode builds a site without it, so a mode named anything else cannot publish it by mistake.
 */
const root = import.meta.dirname
const repository = join(root, '../..')

interface SiteFolder {
  sql?: string[]
  extensions?: string
  /**
   * The site's look: a module whose default export is `defineTheme({...})` from
   * `@platform/ui/theme` (its name, logo, icon and Mantine theme). The build reads it too,
   * to write the theme's CSS variables, so it imports nothing that needs a page.
   */
  theme?: string
  /** A module of the dev mode alone: its `extensions` are given to PGlite, beside btree_gist. */
  pglite?: string
  /** SQL for PGlite alone, after `sql`: the example people a server is not given. */
  pgliteSql?: string[]
  /**
   * The issuer's sign-in pages (packages/auth), for the stacks that run it (`bun run dev`,
   * deploy/compose); the interface reads none of it. `web` is a folder laid out as
   * packages/auth/web (templates/, themes/<name>/, static/, robots.txt): each of its files
   * replaces the package's at the same path. `name` is the name on the pages, `theme` the
   * folder under themes/ (the package has light and dark; default light), `logo` the logo's
   * URL, relative to the issuer (default theme/logo.svg), and `extra` the values the
   * templates read with `extra "<key>"`. The stacks add two: `admin` and `site`.
   */
  auth?: {
    web?: string
    name?: string
    theme?: string
    logo?: string
    extra?: Record<string, string>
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
    plugins: [
      react(),
      platformSite(dir, mode === 'development'),
      platformTheme(dir),
      signIn(process.env),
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
      outDir: join(dir, process.env.PLATFORM_DIST ?? '.dist'),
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
 * writes them as a file; the window's title is the site's name from the first paint. A build
 * also writes the issuer's theme from the same theme, into `<site>/.dist-auth`.
 */
function platformTheme(dir: string): Plugin {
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
      if (this.environment.config.command === 'build') await writeAuthTheme(dir, await load())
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
function signIn(env: Record<string, string | undefined>): Plugin {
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
