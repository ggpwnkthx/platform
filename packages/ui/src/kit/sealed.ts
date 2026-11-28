/**
 * No kit component takes styling at the point of use — not directly, and not through a
 * spread. The kit draws; a page says what it wants in words, and the kit answers in CSS.
 */
export interface Sealed {
  className?: never
  style?: never
  sx?: never
  css?: never
  dangerouslySetInnerHTML?: never
}
