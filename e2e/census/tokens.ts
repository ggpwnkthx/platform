import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parse } from 'yaml'

/**
 * The tokens of DESIGN.md: the law of the design, read from its own frontmatter. The census
 * asks of every value on the screen one question — is it a token's? — and the frontmatter is
 * where the tokens are written.
 */

/** A measured element of a page: what it is, and what it is drawn with. */
export interface Measured {
  role: string
  tag: string
  hint: string
  text: string
  fontFamily: string | null
  fontSize: string | null
  fontWeight: string | null
  lineHeight: string | null
  color: string | null
  backgroundColor: string
  borderRadius: string
  height: string
  padding: string
  /** An input's own element does not draw the control: its box does. */
  box?: { height: string; backgroundColor: string; borderRadius: string; padding: string }
}

const hexToRgb = (hex: string) => {
  const h = hex.replace('#', '')
  const n = Number.parseInt(h.length === 3 ? [...h].map((c) => c + c).join('') : h, 16)
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
}
const px = (value: string) => Number.parseFloat(value)
const family = (value: string) =>
  String(value)
    .replace(/["']/g, '')
    .split(',')
    .map((one) => one.trim())
    .join(', ')
const numbersIn = (value: string) =>
  String(value)
    .match(/-?\d+(\.\d+)?/g)
    ?.map(Number) ?? []

/** The values the design writes, and the ones it does not: the sizes of the parts. */
export interface Tokens {
  colors: Set<string>
  families: Set<string>
  sizes: Set<number>
  weights: Set<number>
  lineHeights: { size: number; lineHeight: number }[]
  radii: Set<string>
  paddings: Set<number>
  heights: Set<number>
}

/** The frontmatter of DESIGN.md, as the tokens are written there. */
interface Front {
  colors?: Record<string, string>
  typography?: Record<
    string,
    { fontFamily: string; fontSize: string; fontWeight: number; lineHeight: number }
  >
  rounded?: Record<string, string>
  spacing?: Record<string, string>
  layout?: Record<string, string>
  components?: Record<string, { padding?: string; height?: string; size?: string }>
}

export const tokensOf = (design = resolve(process.cwd(), 'DESIGN.md')): Tokens => {
  const front = parse(readFileSync(design, 'utf8').split('---')[1] ?? '') as Front
  const typography = Object.values(front.typography ?? {}) as {
    fontFamily: string
    fontSize: string
    fontWeight: number
    lineHeight: number
  }[]
  const paddings = new Set<number>([0])
  for (const value of Object.values(front.spacing ?? {})) paddings.add(px(String(value)))
  for (const component of Object.values(front.components ?? {}) as { padding?: string }[])
    if (component.padding) for (const side of numbersIn(component.padding)) paddings.add(side)
  const heights = new Set<number>()
  for (const value of Object.values(front.layout ?? {})) {
    if (String(value).endsWith('px')) heights.add(px(String(value)))
  }
  for (const component of Object.values(front.components ?? {}) as {
    height?: string
    size?: string
  }[]) {
    if (component.height) heights.add(px(component.height))
    if (component.size) heights.add(px(component.size))
  }
  return {
    colors: new Set(Object.values(front.colors ?? {}).map((hex) => hexToRgb(String(hex)))),
    families: new Set(typography.map((one) => family(one.fontFamily))),
    sizes: new Set(typography.map((one) => px(one.fontSize))),
    weights: new Set(typography.map((one) => Number(one.fontWeight))),
    lineHeights: typography.map((one) => ({
      size: px(one.fontSize),
      lineHeight: px(one.fontSize) * Number(one.lineHeight),
    })),
    radii: new Set(['0px', ...Object.values(front.rounded ?? {})]),
    paddings,
    heights,
  }
}

/** The roles whose height is the design's: a control of a fixed height, not a text's own. */
const sized = new Set(['button', 'input', 'tab', 'badge', 'th', 'td', 'navlink'])

/** What is off a token: the values the design does not write, and where they were seen. */
export interface Finding {
  property: string
  value: string
  role: string
  where: string
}

/**
 * Whether one value is a token's. A line height is judged with the size it was measured
 * beside; a height is the design's only for the roles the design gives a height to.
 */
export const offToken = (tokens: Tokens, element: Measured, property: string): boolean => {
  const value = element[property as keyof Measured] as string | null
  if (value === null || value === undefined) return false
  switch (property) {
    case 'fontFamily':
      return !tokens.families.has(family(value))
    case 'fontSize':
      return !tokens.sizes.has(px(value))
    case 'fontWeight':
      return !tokens.weights.has(Number(value))
    case 'lineHeight': {
      if (value === 'normal') return element.tag !== 'SELECT'
      const size = element.fontSize ? px(element.fontSize) : 0
      return !tokens.lineHeights.some(
        (one) => one.size === size && Math.abs(one.lineHeight - px(value)) < 0.06
      )
    }
    case 'color':
    case 'backgroundColor':
      return value !== 'rgba(0, 0, 0, 0)' && value !== 'transparent' && !tokens.colors.has(value)
    case 'borderRadius':
      return !value.split(' ').every((one) => tokens.radii.has(one))
    case 'padding':
      return !value
        .split(' ')
        .every((one) => [...tokens.paddings].some((side) => Math.abs(side - px(one)) < 0.05))
    case 'height':
      if (!sized.has(element.role)) return false
      return ![...tokens.heights].some((one) => Math.abs(one - px(value)) <= 0.5)
    default:
      return false
  }
}

/** The properties the census asks about, and the value each is judged by. */
export const properties = [
  'fontFamily',
  'fontSize',
  'fontWeight',
  'lineHeight',
  'color',
  'backgroundColor',
  'borderRadius',
  'height',
  'padding',
] as const
