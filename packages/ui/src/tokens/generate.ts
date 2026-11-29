import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'

/**
 * DESIGN.md's frontmatter -> tokens.css (custom properties) and tokens.ts (the names, as
 * unions). The only file of the build that may hold a colour, a length, a font or a shadow.
 */
type Group = Record<string, string | number>
interface Design {
  colors: Group
  typography: Record<string, Group>
  rounded: Group
  spacing: Group
  shadows: Group
  motion: Group
  borders: Group
  layout: Group
  components: Record<string, Record<string, string>>
}
const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)
const prefixes = {
  colors: 'color',
  rounded: 'radius',
  spacing: 'space',
  shadows: 'shadow',
  motion: 'motion',
  borders: 'border',
  layout: 'layout',
  typography: 'type',
} as const
type Flat = Exclude<keyof typeof prefixes, 'typography'>
const flat = Object.keys(prefixes).filter((group) => group !== 'typography') as Flat[]

/** "{colors.paper}" -> var(--color-paper); a reference to a token that does not exist stops the build. */
function resolve(design: Design, value: string, where: string): string {
  return value.replace(/\{(\w+)\.([\w-]+)\}/g, (_, group: keyof typeof prefixes, name: string) => {
    if (!(design[group] && name in design[group]))
      throw new Error(`${where}: no token ${group}.${name}`)
    return `var(--${prefixes[group]}-${name})`
  })
}

export function generate(markdown: string): { css: string; ts: string } {
  const design = parse(markdown.split('---')[1]!) as Design
  const vars: string[] = []
  for (const group of flat)
    for (const [name, value] of Object.entries(design[group]))
      vars.push(
        `--${prefixes[group]}-${name}: ${resolve(design, String(value), `${group}.${name}`)};`
      )
  for (const [name, type] of Object.entries(design.typography)) {
    vars.push(
      `--type-${name}: ${type.fontWeight} ${type.fontSize}/${type.lineHeight} ${type.fontFamily};`
    )
    vars.push(`--line-height-${name}: ${type.lineHeight};`)
    vars.push(`--type-${name}-tracking: ${type.letterSpacing ?? 'normal'};`)
    vars.push(`--type-${name}-features: ${type.fontFeature ?? 'normal'};`)
  }
  for (const [component, props] of Object.entries(design.components))
    for (const [prop, value] of Object.entries(props))
      vars.push(
        `--${component}-${kebab(prop)}: ${resolve(design, value, `components.${component}.${prop}`)};`
      )
  // The sixteen families: a bright step that fills, and a dark step that carries the text.
  for (const [name] of Object.entries(design.colors))
    if (`${name}-ink` in design.colors) {
      const family = name.split('-').at(-1)!
      vars.push(`--family-${family}: var(--color-${name});`)
      vars.push(`--family-${family}-ink: var(--color-${name}-ink);`)
    }
  const css = `/* Generated from DESIGN.md by src/tokens/generate.ts. Do not edit. */\n:root {\n${vars.map((v) => `  ${v}`).join('\n')}\n}\n`
  const union = (type: string, names: string[]) =>
    `export const ${type[0]!.toLowerCase()}${type.slice(1)}s = [${names.map((n) => `'${n}'`).join(', ')}] as const\nexport type ${type} = (typeof ${type[0]!.toLowerCase()}${type.slice(1)}s)[number]\n`
  const ts =
    `// Generated from DESIGN.md by src/tokens/generate.ts. Do not edit.\n` +
    [
      union('Color', Object.keys(design.colors)),
      union('Type', Object.keys(design.typography)),
      union('Radius', Object.keys(design.rounded)),
      union('Space', Object.keys(design.spacing)),
      union('Shadow', Object.keys(design.shadows)),
      union('Border', Object.keys(design.borders)),
      union('Layout', Object.keys(design.layout)),
      union('Component', Object.keys(design.components)),
    ].join('')
  return { css, ts }
}

/** Writes both files beside this one; returns whether either changed. */
export function write(designPath: string, dir: string = import.meta.dirname): boolean {
  const { css, ts } = generate(readFileSync(designPath, 'utf8'))
  let changed = false
  for (const [name, text] of [
    ['tokens.css', css],
    ['tokens.ts', ts],
  ] as const) {
    const path = join(dir, name)
    let held = ''
    try {
      held = readFileSync(path, 'utf8')
    } catch {}
    if (held !== text) {
      writeFileSync(path, text)
      changed = true
    }
  }
  return changed
}
if (import.meta.main) write(join(import.meta.dirname, '../../../../DESIGN.md'))
