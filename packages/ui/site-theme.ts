import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { convertCssVariables } from '@mantine/core'
import { type Plugin, runnerImport } from 'vite'
import { platformName, type SiteTheme, themeVariables } from './src/theme.ts'

/**
 * A site's theme, read outside a page: by the build, to write the interface's CSS variables,
 * and to write the issuer's theme from the same theme, so the sign-in pages and the
 * interface cannot look different.
 */

interface SiteFolder {
  theme?: string
}

/** What the theme module brought: the theme, the files it was read from, and its stylesheets. */
export interface ReadTheme {
  theme: SiteTheme | null
  files: string[]
  stylesheets: string[]
}

const stylesheet = /\.(css|scss|sass|less)(\?|$)/
const asset = /\.(svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf)(\?|$)/

/**
 * Read outside a page, a stylesheet the module imports (its fonts) is noted and is nothing,
 * and an image is its file's own path: the build copies what it needs from them.
 */
const outsideAPage = (stylesheets: string[]): Plugin => ({
  name: 'platform-theme-outside-a-page',
  enforce: 'pre',
  async resolveId(id, importer, options) {
    if (id.startsWith('\0')) return
    const found = await this.resolve(id, importer, { ...options, skipSelf: true })
    if (!found) return
    const file = found.id.replace(/\?.*$/, '')
    if (stylesheet.test(found.id)) {
      if (!stylesheets.includes(file)) stylesheets.push(file)
      return '\0stylesheet'
    }
    if (asset.test(found.id)) return `\0asset:${file}`
  },
  load(id) {
    if (id === '\0stylesheet') return 'export default ""'
    if (id.startsWith('\0asset:')) return `export default ${JSON.stringify(id.slice(7))}`
  },
})

/** The theme module its platform.json names, or null. */
export const themeModuleOf = (dir: string): string | null => {
  const folder: SiteFolder = JSON.parse(readFileSync(join(dir, 'platform.json'), 'utf8'))
  return folder.theme ? resolve(dir, folder.theme) : null
}

/** The site's theme, as its theme module says it outside a page. */
export async function readSiteTheme(dir: string): Promise<ReadTheme> {
  const module = themeModuleOf(dir)
  if (!module) return { theme: null, files: [], stylesheets: [] }
  const stylesheets: string[] = []
  const { module: read, dependencies } = await runnerImport<{ default: SiteTheme }>(module, {
    configFile: false,
    root: dir,
    logLevel: 'error',
    plugins: [outsideAPage(stylesheets)],
  })
  return {
    theme: read.default ?? null,
    files: [module, ...dependencies.map((file) => resolve(dir, file))],
    stylesheets,
  }
}

/**
 * The issuer's words for a look (packages/auth/web/static/look.css), in the theme's
 * variables: the sign-in pages are drawn in the interface's colours, type and corners.
 */
const authTokens = {
  shared: {
    '--auth-paper': 'var(--mantine-color-body)',
    '--auth-ink': 'var(--mantine-color-text)',
    '--auth-muted': 'var(--mantine-color-dimmed)',
    '--auth-field': 'var(--mantine-color-default-border)',
    '--auth-accent': 'var(--mantine-primary-color-filled)',
    '--auth-accent-hover': 'var(--mantine-primary-color-filled-hover)',
    '--auth-on-accent': 'var(--mantine-color-white)',
    '--auth-ring': 'var(--mantine-primary-color-light)',
    '--auth-link': 'var(--mantine-color-anchor)',
    '--auth-danger': 'var(--mantine-color-error)',
    '--auth-danger-paper': 'var(--mantine-color-red-light)',
    '--auth-font': 'var(--mantine-font-family)',
    '--auth-font-headings': 'var(--mantine-font-family-headings)',
    '--auth-font-mono': 'var(--mantine-font-family-monospace)',
    '--auth-heading-weight': 'var(--mantine-heading-font-weight)',
    '--auth-radius': 'var(--mantine-radius-default)',
    '--auth-radius-panel': 'var(--mantine-radius-lg)',
  },
  // The lines between parts are the interface's frame's (src/theme.css); a field's are Mantine's.
  light: {
    '--auth-page': 'var(--mantine-color-gray-0)',
    '--auth-line': 'var(--mantine-color-gray-3)',
  },
  dark: {
    '--auth-page': 'var(--mantine-color-dark-8)',
    '--auth-line': 'var(--mantine-color-dark-4)',
  },
}

/** The platform's own fonts, which its theme names and every page may fall back to. */
const platformFonts = ['@fontsource-variable/inter', '@fontsource/jetbrains-mono/400.css']

/**
 * A stylesheet's @font-face rules, with every file they name copied into `files/` beside
 * the stylesheet written: a font package's CSS names its files relative to itself.
 */
function fontFaces(sheets: string[], out: string): string {
  const faces: string[] = []
  for (const sheet of sheets) {
    const css = readFileSync(sheet, 'utf8')
    for (const face of css.match(/@font-face\s*{[^}]*}/g) ?? [])
      faces.push(
        face.replace(/url\((['"]?)([^'")]+)\1\)/g, (whole, _quote, url: string) => {
          if (/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(url)) return whole
          const file = resolve(dirname(sheet), url.replace(/[?#].*$/, ''))
          mkdirSync(join(out, 'files'), { recursive: true })
          copyFileSync(file, join(out, 'files', basename(file)))
          return `url("files/${basename(file)}")`
        })
      )
  }
  return faces.join('\n')
}

/** What the issuer is told of the theme beside it (deploy/auth/config.ts reads it). */
export interface AuthThemeManifest {
  name: string
  logo: string
  favicon: string
}

/**
 * The issuer's theme, from the site's: a folder the issuer serves at theme/ (its
 * `frontend.themeDir`) with the variables of the theme and the issuer's words for them
 * (styles.css), the fonts the theme module imports, the logo and the icon, and theme.json,
 * which names them and the site. It is written to `<site>/.dist-auth`, beside the site's
 * build, and is the platform's look when the site gives none.
 */
export async function writeAuthTheme(
  dir: string,
  read?: ReadTheme,
  out = join(dir, '.dist-auth')
): Promise<string> {
  const { theme, stylesheets } = read ?? (await readSiteTheme(dir))
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  const from = createRequire(import.meta.filename)
  const variables = themeVariables(theme)
  const css = [
    "/* Written by the build from the site's theme (@platform/ui, site-theme.ts): do not edit. */",
    fontFaces([...platformFonts.map((font) => from.resolve(font)), ...stylesheets], out),
    ':root{color-scheme:light dark}',
    convertCssVariables(
      {
        variables: { ...variables.variables, ...authTokens.shared },
        light: {},
        dark: {},
      },
      ':root'
    ),
    convertCssVariables(
      { variables: { ...variables.light, ...authTokens.light }, light: {}, dark: {} },
      ':root'
    ),
    `@media (prefers-color-scheme: dark){${convertCssVariables(
      { variables: { ...variables.dark, ...authTokens.dark }, light: {}, dark: {} },
      ':root'
    )}}`,
  ].join('\n')
  writeFileSync(join(out, 'styles.css'), css)
  const platformMark = join(import.meta.dirname, 'public', 'favicon.svg')
  const copy = (file: string | undefined, name: string) => {
    const source = file ?? platformMark
    const target = `${name}${extname(source)}`
    copyFileSync(source, join(out, target))
    return `theme/${target}`
  }
  const manifest: AuthThemeManifest = {
    name: theme?.name ?? platformName,
    logo: copy(theme?.logo, 'logo'),
    favicon: copy(theme?.favicon ?? theme?.logo, 'favicon'),
  }
  writeFileSync(join(out, 'theme.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  return out
}
