import {
  type ConvertCSSVariablesInput,
  convertCssVariables,
  createTheme,
  DEFAULT_THEME,
  defaultCssVariablesResolver,
  Drawer,
  type MantineThemeOverride,
  mergeMantineTheme,
  mergeThemeOverrides,
  Modal,
  Notification,
} from '@mantine/core'

/**
 * The one look of the interface: Mantine's components, in one theme. Nothing is styled at
 * the point of use; a page is made of components and their props.
 *
 * A site may bring its own look (`theme` in its platform.json): a module whose default
 * export is `defineTheme({...})`. Its Mantine theme is laid over the platform's, and its
 * name, logo and icon replace the platform's in the page.
 *
 * The theme's CSS variables are a file, not a `<style>` Mantine writes at run time, so the
 * site's policy can say `style-src 'self'`: the site plugin of `vite.ts` writes them with
 * `themeCss`, from the same theme `ThemeProvider` gives the components, so the two cannot
 * name different colours.
 *
 * This module is read by the build as well as the page: it imports Mantine's functions and
 * nothing that draws.
 */
export const platformTheme = createTheme({
  primaryColor: 'indigo',
  primaryShade: 7,
  fontFamily: '"Inter Variable", system-ui, sans-serif',
  fontFamilyMonospace: '"JetBrains Mono", ui-monospace, monospace',
  defaultRadius: 'sm',
  headings: { fontFamily: '"Inter Variable", system-ui, sans-serif', fontWeight: '600' },
  components: {
    // A scroll lock writes a <style> into the document: a dialog leaves the page's scroll alone.
    Modal: Modal.extend({
      defaultProps: { lockScroll: false, closeButtonProps: { 'aria-label': 'Close' } },
    }),
    Notification: Notification.extend({
      defaultProps: { closeButtonProps: { 'aria-label': 'Close' } },
    }),
    Drawer: Drawer.extend({
      defaultProps: { lockScroll: false, closeButtonProps: { 'aria-label': 'Close' } },
    }),
  },
})

/** A site's own look, and the name it goes by. Everything is optional: what is left out is the platform's. */
export interface SiteTheme {
  /** The name in the header, on the sign-in and in the window's title (default Platform). */
  name?: string
  /** The address of the logo beside the name, as an import gives it: `import logo from './logo.svg'`. */
  logo?: string
  /** The address of the window's icon, as an import gives it (default the platform's). */
  favicon?: string
  /**
   * Mantine's theme, laid over the platform's: colours (a colour of the site's own is ten
   * shades, `colors: { brand: [...] }`, and `primaryColor: 'brand'` makes it the accent),
   * fonts, radius, spacing, components' default props. A font of the site's own is
   * imported by the theme module itself (`import '@fontsource-variable/…'`), as is any CSS
   * the variables do not reach.
   */
  mantine?: MantineThemeOverride
}

/** A site's theme, as its theme module exports it: `export default defineTheme({...})`. */
export const defineTheme = (theme: SiteTheme): SiteTheme => theme

/** The name the interface goes by when the site gives none. */
export const platformName = 'Platform'

/** The platform's theme with the site's laid over it. */
export const mantineThemeOf = (site?: SiteTheme | null): MantineThemeOverride =>
  site?.mantine ? mergeThemeOverrides(platformTheme, site.mantine) : platformTheme

/**
 * The theme's CSS variables, shared and for each scheme: Mantine's, and in the light scheme
 * dimmed words and links that still read at 4.5 to 1 on paper. It throws, as Mantine would,
 * when the primary colour is not one of the theme's colours.
 */
export const themeVariables = (site?: SiteTheme | null): ConvertCSSVariablesInput => {
  const resolved = defaultCssVariablesResolver(
    mergeMantineTheme(DEFAULT_THEME, mantineThemeOf(site))
  )
  return {
    ...resolved,
    light: {
      ...resolved.light,
      '--mantine-color-dimmed': 'var(--mantine-color-gray-7)',
      '--mantine-color-anchor': 'var(--mantine-primary-color-7)',
    },
  }
}

/**
 * The theme's CSS variables as a stylesheet: what MantineProvider would write into a
 * `<style>`, written by the build into a file instead.
 */
export const themeCss = (site?: SiteTheme | null): string =>
  convertCssVariables(themeVariables(site), ':root')
