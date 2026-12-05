import {
  ActionIcon,
  Badge,
  CloseButton,
  type ConvertCSSVariablesInput,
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
    // What every page would otherwise say again: a badge is the light one, an icon button
    // is the subtle one, and a close button is the small one. A page that wants another
    // says so; a page that wants the theme's says nothing.
    Badge: Badge.extend({ defaultProps: { variant: 'light' } }),
    ActionIcon: ActionIcon.extend({ defaultProps: { variant: 'subtle' } }),
    CloseButton: CloseButton.extend({ defaultProps: { size: 'sm' } }),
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
 * The platform's own tokens: the few colours the hand-written rules (`src/theme.css`) need,
 * in each scheme. They are the theme's variables, so the two schemes cannot name different
 * colours, and the dark ones are the light ones' counterparts in the dark palette.
 */
const platformTokens = {
  light: {
    '--platform-border': 'var(--mantine-color-gray-3)',
    '--platform-border-soft': 'var(--mantine-color-gray-2)',
    '--platform-surface': 'var(--mantine-color-gray-0)',
    '--platform-muted': 'var(--mantine-color-gray-5)',
    '--platform-boundary': 'var(--mantine-color-text)',
    '--platform-code-keyword': 'var(--mantine-color-grape-8)',
    '--platform-code-string': 'var(--mantine-color-teal-9)',
    '--platform-code-number': 'var(--mantine-color-blue-8)',
    '--platform-code-comment': 'var(--mantine-color-gray-7)',
    '--platform-code-function': 'var(--mantine-color-blue-9)',
    '--platform-code-type': 'var(--mantine-color-cyan-9)',
    '--platform-staged': 'var(--mantine-color-yellow-1)',
    '--platform-removed': 'var(--mantine-color-red-0)',
    '--platform-chosen': 'var(--mantine-primary-color-1)',
    // The ground the diagram is drawn on, and the frame of a card on it: a card is lifted
    // from the ground, and the frame is what says where the card ends.
    '--platform-board': 'var(--mantine-color-gray-2)',
    '--platform-frame': 'var(--mantine-color-gray-4)',
    '--platform-head': 'var(--mantine-color-gray-1)',
    // A key is the accent of the page: the column that holds it, and the arrow that leaves
    // it. The filled accent reads on the light ground, and its light shade on the dark one.
    '--platform-key': 'var(--mantine-primary-color-filled)',
    '--platform-key-soft':
      'color-mix(in srgb, var(--mantine-primary-color-filled) 12%, transparent)',
  },
  dark: {
    '--platform-border': 'var(--mantine-color-dark-4)',
    '--platform-border-soft': 'var(--mantine-color-dark-5)',
    '--platform-surface': 'var(--mantine-color-dark-6)',
    '--platform-muted': 'var(--mantine-color-dark-3)',
    '--platform-boundary': 'var(--mantine-color-dark-4)',
    '--platform-code-keyword': 'var(--mantine-color-grape-3)',
    '--platform-code-string': 'var(--mantine-color-teal-3)',
    '--platform-code-number': 'var(--mantine-color-blue-3)',
    '--platform-code-comment': 'var(--mantine-color-gray-5)',
    '--platform-code-function': 'var(--mantine-color-blue-4)',
    '--platform-code-type': 'var(--mantine-color-cyan-3)',
    '--platform-staged':
      'color-mix(in srgb, var(--mantine-color-yellow-filled) 22%, var(--mantine-color-body))',
    '--platform-removed':
      'color-mix(in srgb, var(--mantine-color-red-filled) 22%, var(--mantine-color-body))',
    '--platform-chosen':
      'color-mix(in srgb, var(--mantine-primary-color-filled) 22%, var(--mantine-color-body))',
    '--platform-board': 'var(--mantine-color-dark-8)',
    '--platform-frame': 'var(--mantine-color-dark-3)',
    '--platform-head': 'var(--mantine-color-dark-6)',
    '--platform-key': 'var(--mantine-primary-color-3)',
    '--platform-key-soft': 'color-mix(in srgb, var(--mantine-primary-color-3) 16%, transparent)',
  },
}

/**
 * The platform's own measures: the sizes of the frame, and the corners, the lift and the
 * type of what is drawn by hand (`src/theme.css`). They are of neither scheme, so they are
 * written once, in the ground. Each is the theme's own scale where the scale has that value
 * — `--mantine-radius-md` is 8px, `--mantine-font-size-xs` 12px — so a site's radius, type
 * and shadows reach the frame, the pane and the diagram as they reach Mantine's components.
 * What the scale has no value for is named here rather than in a rule, so that the rules
 * hold no number of their own.
 */
const platformMeasures = {
  // The frame: the header's height and the pane's width.
  '--platform-header-height': '3.5rem',
  '--platform-pane-width': '16.25rem',
  // What the page's own head takes above the diagram, which is as tall as what is left.
  '--platform-chrome': '10.5rem',
  // The corners: of a card, of the board the cards are drawn on, of the box of a schema,
  // and of a name that sits on a border. A card's inner corners are its own, one pixel in.
  '--platform-radius-card': 'var(--mantine-radius-md)',
  '--platform-radius-board': 'var(--mantine-radius-md)',
  '--platform-radius-box': 'var(--mantine-radius-lg)',
  '--platform-radius-pill': '999px',
  // The lift of a card from the board, and of the board's legend.
  '--platform-shadow-card': '0 1px 2px rgba(0, 0, 0, 0.12), 0 8px 16px rgba(0, 0, 0, 0.1)',
  // The type of the diagram: a card's title, and its fine print.
  '--platform-text-title': 'var(--mantine-font-size-md)',
  '--platform-text-fine': 'var(--mantine-font-size-xs)',
}

/**
 * The theme's CSS variables, shared and for each scheme: Mantine's, and in each scheme the
 * dimmed words and the links that still read at 4.5 to 1 on that scheme's ground. It
 * throws, as Mantine would, when the primary colour is not one of the theme's colours.
 */
const themeVariables = (site?: SiteTheme | null): ConvertCSSVariablesInput => {
  const resolved = defaultCssVariablesResolver(
    mergeMantineTheme(DEFAULT_THEME, mantineThemeOf(site))
  )
  return {
    ...resolved,
    variables: { ...resolved.variables, ...platformMeasures },
    light: {
      ...resolved.light,
      '--mantine-color-dimmed': 'var(--mantine-color-gray-7)',
      '--mantine-color-anchor': 'var(--mantine-primary-color-7)',
      ...platformTokens.light,
    },
    dark: {
      ...resolved.dark,
      // Dimmed words are the text's own colour, three parts in four, on the ground.
      '--mantine-color-dimmed':
        'color-mix(in srgb, var(--mantine-color-text) 72%, var(--mantine-color-body))',
      ...platformTokens.dark,
    },
  }
}

/** The variables of a scheme, as the stylesheet says them: one to a line, to be read. */
const cssVariables = (variables: Record<string, string>): string =>
  Object.entries(variables)
    .map(([name, value]) => `  ${name}: ${value};`)
    .join('\n')

/**
 * The theme's CSS variables as a stylesheet: what MantineProvider would write into a
 * `<style>`, written by the build into a file instead.
 *
 * The light scheme is the ground, and the dark one is laid over it when the page says so
 * (`data-mantine-color-scheme`, which MantineProvider sets from the reader's choice or
 * from their system), or when their system asks for it and the page has not said
 * otherwise: the page's own script has not run yet, and the reader must not see a flash
 * of the wrong ground. `color-scheme` says which ground it is, so that the browser's own
 * parts (scrollbars, and the grid and the diagram, which ask it) follow.
 */
export const themeCss = (site?: SiteTheme | null): string => {
  const { variables, light, dark } = themeVariables(site)
  const lightVariables = cssVariables(light)
  const darkVariables = cssVariables(dark)
  return [
    `:root {\n  color-scheme: light;\n${cssVariables(variables)}\n${lightVariables}\n}`,
    `:root[data-mantine-color-scheme='light'] {\n  color-scheme: light;\n${lightVariables}\n}`,
    `:root[data-mantine-color-scheme='dark'] {\n  color-scheme: dark;\n${darkVariables}\n}`,
    `@media (prefers-color-scheme: dark) {\n  :root:not([data-mantine-color-scheme='light']) {\n    color-scheme: dark;\n${darkVariables}\n  }\n}`,
  ].join('\n\n')
}
