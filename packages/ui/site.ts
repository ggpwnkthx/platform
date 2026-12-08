/**
 * What a site may give the interface: the widgets that draw a form's fields, the rows a
 * picker offers them from, and the widgets the interface has of its own to build on. The
 * interface is a site, not a library, and these are the doors into it.
 */
export {
  builtin,
  registerWidgets,
  siteWidgets,
  widgetFor,
  type Widget,
  type Widgets,
} from './src/data/widgets.tsx'
export {
  optionsOf,
  useTargets,
  useTargetRows,
  type Target,
} from './src/data/targets.ts'
export { TargetPicker, targetPicker, type PickerConfig } from './src/data/Picker.tsx'
export type { Drawing, Renderer, Renderers } from './src/data/renderers.ts'
export type { Row, Table } from './src/data/table.ts'
/** The types an extension brings: how the interface treats, reads and filters them. */
export { registerTypes, type SiteType } from '@platform/core'
/** The site's look: the provider the interface is drawn in, and the brand it goes by. */
export { defineTheme, type SiteTheme } from './src/theme.ts'
export {
  BrandMark,
  ThemeProvider,
  useBrand,
  useColorScheme,
  type Brand,
  type ColorScheme,
  type Scheme,
} from './src/ui/ThemeProvider.tsx'
export { ColorSchemeToggle } from './src/ui/ColorScheme.tsx'
/** What a site draws over the interface: a component of its own, in the interface's providers. */
export { registerOverlays, type Overlay } from './src/ui/overlays.tsx'
