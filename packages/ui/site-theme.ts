import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { type Plugin, runnerImport } from 'vite'
import type { SiteTheme } from './src/theme.ts'

/**
 * A site's theme, read outside a page: by the build, to write the theme's CSS variables for
 * the interface and the sign-in pages, and the window's title.
 */

interface SiteFolder {
  theme?: string
}

/** What the theme module brought: the theme, and the files it was read from. */
export interface ReadTheme {
  theme: SiteTheme | null
  files: string[]
}

const stylesheet = /\.(css|scss|sass|less)(\?|$)/
const asset = /\.(svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf)(\?|$)/

/**
 * Read outside a page, a stylesheet the module imports (its fonts) is nothing, and an image
 * is its file's own path: the page imports the module itself, and Vite bundles them there.
 */
const outsideAPage: Plugin = {
  name: 'platform-theme-outside-a-page',
  enforce: 'pre',
  async resolveId(id, importer, options) {
    if (id.startsWith('\0')) return
    const found = await this.resolve(id, importer, { ...options, skipSelf: true })
    if (!found) return
    const file = found.id.replace(/\?.*$/, '')
    if (stylesheet.test(found.id)) return '\0stylesheet'
    if (asset.test(found.id)) return `\0asset:${file}`
  },
  load(id) {
    if (id === '\0stylesheet') return 'export default ""'
    if (id.startsWith('\0asset:')) return `export default ${JSON.stringify(id.slice(7))}`
  },
}

/** The theme module its platform.json names, or null. */
export const themeModuleOf = (dir: string): string | null => {
  const folder: SiteFolder = JSON.parse(readFileSync(join(dir, 'platform.json'), 'utf8'))
  return folder.theme ? resolve(dir, folder.theme) : null
}

/** The site's theme, as its theme module says it outside a page. */
export async function readSiteTheme(dir: string): Promise<ReadTheme> {
  const module = themeModuleOf(dir)
  if (!module) return { theme: null, files: [] }
  const { module: read, dependencies } = await runnerImport<{ default: SiteTheme }>(module, {
    configFile: false,
    root: dir,
    logLevel: 'error',
    plugins: [outsideAPage],
  })
  return {
    theme: read.default ?? null,
    files: [module, ...dependencies.map((file) => resolve(dir, file))],
  }
}
