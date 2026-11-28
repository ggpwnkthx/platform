/**
 * What a site's extensions module may use: the seam through which a site adds to the
 * interface. It is the kit's components and the platform's own words, and nothing else.
 */
export { Inline } from './kit/inline.tsx'
export { isIcon, ItemIcon, Mark, Mono, Privilege, RoleName, Tag } from './kit/marks.tsx'
export { familyOf, tone } from './kit/palette.ts'
export type { CellProps, Column, ColumnType, InputProps } from './columns/types.ts'
export { grouped, minute, numberOf, textOf } from './columns/values.ts'
export { Choice, Clipped, Document, Paragraph } from './kit/values.tsx'
export { columnTypeNamed, registerColumnType } from './columns/registry.ts'
export {
  type Renderer,
  type RendererOption,
  registerRenderer,
  renderersFor,
  Value,
} from './columns/renderers.tsx'
export { resolveColumns } from './columns/resolve.ts'
