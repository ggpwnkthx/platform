/**
 * The sign-in pages. A site customizes them with a folder laid out as this package's web/
 * (templates/, static/, themes/<name>/, robots.txt), whose files replace the built-in ones at
 * the same path. Templates are written in Go's template syntax, as Dex's were, so pages made
 * for Dex move over unchanged; this is the part of Go's html/template they use:
 *
 *   {{ .Field.Sub }} {{ $var.Field }} {{ "literal" }} {{ fn arg ... }} {{ x | fn arg }} ( ... )
 *   {{ if }} {{ else if }} {{ else }} {{ end }}   {{ range [$i,] [$v :=] }} {{ with }}
 *   {{ template "name" . }}   {{ $x := ... }}   {{/* comments * /}}   {{- trimming -}}
 *
 * with the page functions (issuer, logo, url, extra, lower), Go's (and, or, not, eq, ne, len,
 * index, print) and Sprig's most used (default, upper, title, trim). Every value written is
 * HTML-escaped; the pages put values in text and quoted attributes alone.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
import type { Config } from './config.ts'

type Pipe = { vars: string[]; declare: boolean; commands: Arg[][] }
type Arg =
  | { t: 'value'; v: unknown }
  | { t: 'field'; base: string; path: string[] }
  | { t: 'fn'; name: string }
  | { t: 'pipe'; pipe: Pipe }
type Node =
  | { t: 'text'; text: string }
  | { t: 'out'; pipe: Pipe }
  | { t: 'if'; arms: { pipe: Pipe; body: Node[] }[]; else?: Node[] }
  | { t: 'range' | 'with'; pipe: Pipe; body: Node[]; else?: Node[] }
  | { t: 'template'; name: string; pipe?: Pipe }

// biome-ignore lint/suspicious/noExplicitAny: a template passes a function whatever it holds
export type Funcs = Record<string, (...args: any[]) => unknown>

const space = /[ \t\r\n]/
const tokenPattern =
  /\s*(?:("(?:[^"\\]|\\.)*")|(`[^`]*`)|(:=|=|\||\(|\)|,)|(\$\w*(?:\.\w+)*)|((?:\.\w+)+|\.(?![\w.]))|(-?\d+(?:\.\d+)?)|([A-Za-z_]\w*))/y

/** Parses one template's source into its nodes. */
export function parse(source: string, file: string): Node[] {
  const fail = (message: string): never => {
    throw new Error(`${file}: ${message}`)
  }
  const root: Node[] = []
  const stack: { node?: Node; body: Node[] }[] = [{ body: root }]
  let i = 0
  let trimNext = false
  while (i < source.length) {
    const open = source.indexOf('{{', i)
    let text = source.slice(i, open < 0 ? undefined : open)
    if (trimNext) text = text.replace(/^[ \t\r\n]+/, '')
    let at = open + 2
    if (open >= 0 && source[at] === '-' && space.test(source[at + 1] ?? '')) {
      text = text.replace(/[ \t\r\n]+$/, '')
      at += 2
    }
    if (text) stack.at(-1)!.body.push({ t: 'text', text })
    if (open < 0) break
    // The action runs to the first }} outside a string or a comment.
    let end = at
    if (source.startsWith('/*', at)) {
      end = source.indexOf('*/', at + 2)
      if (end < 0) fail('unclosed comment')
      end += 2
      while (space.test(source[end] ?? '') || source[end] === '-') end++
      if (!source.startsWith('}}', end)) fail('a comment must end its action')
    } else {
      while (end < source.length && !source.startsWith('}}', end)) {
        const quote = source[end]
        if (quote === '"' || quote === '`') {
          end++
          while (end < source.length && source[end] !== quote)
            end += source[end] === '\\' && quote === '"' ? 2 : 1
        }
        end++
      }
      if (end >= source.length) fail('unclosed action')
    }
    let body = source.slice(at, end)
    trimNext = /[ \t\r\n]-$/.test(body)
    if (trimNext) body = body.slice(0, -2)
    i = end + 2
    if (body.trimStart().startsWith('/*')) {
      if (!body.trimEnd().endsWith('*/')) fail('unclosed comment')
      continue
    }

    const tokens = tokenize(body, fail)
    const top = stack.at(-1)!
    const word = tokens[0]
    const node = top.node
    if (word === 'if') {
      const n: Node = { t: 'if', arms: [{ pipe: pipe(tokens.slice(1), fail), body: [] }] }
      top.body.push(n)
      stack.push({ node: n, body: n.arms[0]!.body })
    } else if (word === 'range' || word === 'with') {
      const n: Node = { t: word, pipe: pipe(tokens.slice(1), fail), body: [] }
      top.body.push(n)
      stack.push({ node: n, body: n.body })
    } else if (word === 'else') {
      if (!node || node.t === 'text' || node.t === 'out' || node.t === 'template')
        fail('else outside if, range or with')
      const n = node as Extract<Node, { t: 'if' | 'range' | 'with' }>
      if (n.else) fail('else after else')
      if (tokens[1] === 'if' && n.t === 'if') {
        const arm = { pipe: pipe(tokens.slice(2), fail), body: [] }
        n.arms.push(arm)
        top.body = arm.body
      } else {
        if (tokens.length > 1) fail(`else ${tokens[1]} is not supported`)
        n.else = []
        top.body = n.else
      }
    } else if (word === 'end') {
      if (stack.length < 2) fail('end without if, range or with')
      stack.pop()
    } else if (word === 'template') {
      const name = tokens[1]
      if (typeof name !== 'object' || name.t !== 'value' || typeof name.v !== 'string')
        fail('template needs a quoted name')
      const rest = tokens.slice(2)
      top.body.push({
        t: 'template',
        name: (name as { v: string }).v,
        pipe: rest.length ? pipe(rest, fail) : undefined,
      })
    } else if (
      typeof word === 'string' &&
      ['define', 'block', 'break', 'continue'].includes(word)
    ) {
      fail(`${word} is not supported`)
    } else {
      top.body.push({ t: 'out', pipe: pipe(tokens, fail) })
    }
  }
  if (stack.length > 1) fail('missing end')
  return root
}

type Token = string | Arg
function tokenize(body: string, fail: (m: string) => never): Token[] {
  const tokens: Token[] = []
  tokenPattern.lastIndex = 0
  while (tokenPattern.lastIndex < body.length) {
    if (!body.slice(tokenPattern.lastIndex).trim()) break
    const m = tokenPattern.exec(body)
    if (!m) fail(`cannot read {{${body}}}`)
    const [, quoted, raw, punct, variable, field, number, word] = m!
    if (quoted !== undefined) tokens.push({ t: 'value', v: JSON.parse(quoted) })
    else if (raw !== undefined) tokens.push({ t: 'value', v: raw.slice(1, -1) })
    else if (punct !== undefined) tokens.push(punct)
    else if (variable !== undefined) {
      const [base, ...path] = variable.split('.')
      tokens.push({ t: 'field', base: base!, path })
    } else if (field !== undefined)
      tokens.push({ t: 'field', base: '.', path: field.split('.').slice(1).filter(Boolean) })
    else if (number !== undefined) tokens.push({ t: 'value', v: Number(number) })
    else if (word === 'true' || word === 'false') tokens.push({ t: 'value', v: word === 'true' })
    else if (word === 'nil') tokens.push({ t: 'value', v: null })
    else tokens.push(word!)
  }
  return tokens
}

function pipe(tokens: Token[], fail: (m: string) => never): Pipe {
  const vars: string[] = []
  let declare = false
  const assign = tokens.findIndex((t) => t === ':=' || t === '=')
  if (
    assign > 0 &&
    tokens
      .slice(0, assign)
      .every((t, i) =>
        i % 2
          ? t === ','
          : typeof t === 'object' && t.t === 'field' && t.base.startsWith('$') && !t.path.length
      )
  ) {
    for (let i = 0; i < assign; i += 2) vars.push((tokens[i] as { base: string }).base)
    declare = tokens[assign] === ':='
    tokens = tokens.slice(assign + 1)
  }
  const commands: Arg[][] = [[]]
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!
    if (token === '|') commands.push([])
    else if (token === '(') {
      let depth = 1
      let j = i + 1
      for (; j < tokens.length && depth; j++)
        depth += tokens[j] === '(' ? 1 : tokens[j] === ')' ? -1 : 0
      if (depth) fail('unclosed (')
      commands.at(-1)!.push({ t: 'pipe', pipe: pipe(tokens.slice(i + 1, j - 1), fail) })
      i = j - 1
    } else if (typeof token === 'string') {
      if (!/^[A-Za-z_]\w*$/.test(token)) fail(`unexpected ${token}`)
      commands.at(-1)!.push({ t: 'fn', name: token })
    } else commands.at(-1)!.push(token)
  }
  if (commands.some((c) => !c.length)) fail('empty command')
  return { vars, declare, commands }
}

class Scope {
  private vars = new Map<string, unknown>()
  constructor(private parent?: Scope) {}
  get(name: string): unknown {
    if (this.vars.has(name)) return this.vars.get(name)
    if (this.parent) return this.parent.get(name)
    throw new Error(`undefined variable ${name}`)
  }
  declare(name: string, value: unknown) {
    this.vars.set(name, value)
  }
  assign(name: string, value: unknown) {
    if (this.vars.has(name) || !this.parent) this.vars.set(name, value)
    else this.parent.assign(name, value)
  }
}

export const truthy = (v: unknown) =>
  !(v === undefined || v === null || v === false || v === 0 || v === '') &&
  !(Array.isArray(v) && !v.length) &&
  !(typeof v === 'object' && !Array.isArray(v) && !Object.keys(v as object).length)

export const escapeHTML = (v: unknown) =>
  v === undefined || v === null
    ? ''
    : `${v}`.replace(
        /[&<>"'\0]/g,
        (c) =>
          ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&#34;', "'": '&#39;', '\0': '�' })[c]!
      )

const builtins: Funcs = {
  not: (v) => !truthy(v),
  eq: (a, ...rest) => rest.some((b) => a === b),
  ne: (a, b) => a !== b,
  len: (v) =>
    v == null ? 0 : typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).length : v.length,
  index: (v, ...keys) => keys.reduce((o, k) => (o == null ? undefined : o[k]), v),
  print: (...args) => args.map((a) => a ?? '').join(''),
  lower: (s) => `${s ?? ''}`.toLowerCase(),
  upper: (s) => `${s ?? ''}`.toUpperCase(),
  title: (s) => `${s ?? ''}`.replace(/\b\w/g, (c) => c.toUpperCase()),
  trim: (s) => `${s ?? ''}`.trim(),
  default: (fallback, ...given) => (given.length && truthy(given[0]) ? given[0] : fallback),
}

/** A set of templates that may call one another by file name. */
export class Templates {
  private readonly funcs: Funcs
  constructor(
    private readonly sources: Map<string, Node[]>,
    funcs: Funcs
  ) {
    this.funcs = { ...builtins, ...funcs }
  }

  static parse(files: Record<string, string>, funcs: Funcs) {
    return new Templates(
      new Map(Object.entries(files).map(([name, src]) => [name, parse(src, name)])),
      funcs
    )
  }

  has(name: string) {
    return this.sources.has(name)
  }

  /** What the templates call that does not exist: templates by name, and functions. */
  missing(): string[] {
    const found: string[] = []
    const pipe = (p: Pipe) => {
      for (const arg of p.commands.flat()) {
        if (arg.t === 'fn' && !this.funcs[arg.name] && arg.name !== 'and' && arg.name !== 'or')
          found.push(`function ${arg.name}`)
        if (arg.t === 'pipe') pipe(arg.pipe)
      }
    }
    const walk = (nodes: Node[]) => {
      for (const n of nodes) {
        if (n.t === 'template' && !this.sources.has(n.name)) found.push(n.name)
        if (n.t === 'out' || n.t === 'range' || n.t === 'with' || (n.t === 'template' && n.pipe))
          pipe(n.pipe!)
        if (n.t === 'if') for (const arm of n.arms) pipe(arm.pipe)
        if (n.t === 'if') for (const arm of n.arms) walk(arm.body)
        if (n.t === 'range' || n.t === 'with') walk(n.body)
        if ((n.t === 'if' || n.t === 'range' || n.t === 'with') && n.else) walk(n.else)
      }
    }
    for (const nodes of this.sources.values()) walk(nodes)
    return found
  }

  render(name: string, data: unknown): string {
    const out: string[] = []
    this.call(name, data, out, 0)
    return out.join('')
  }

  private call(name: string, data: unknown, out: string[], depth: number) {
    const nodes = this.sources.get(name)
    if (!nodes) throw new Error(`no template ${name}`)
    if (depth > 20) throw new Error(`template ${name} calls itself`)
    const scope = new Scope()
    scope.declare('$', data)
    this.exec(nodes, data, scope, out, depth)
  }

  private exec(nodes: Node[], dot: unknown, scope: Scope, out: string[], depth: number) {
    for (const n of nodes) {
      if (n.t === 'text') out.push(n.text)
      else if (n.t === 'out') {
        const v = this.pipe(n.pipe, dot, scope)
        if (!n.pipe.vars.length) out.push(escapeHTML(v))
      } else if (n.t === 'template') {
        this.call(n.name, n.pipe ? this.pipe(n.pipe, dot, scope) : undefined, out, depth + 1)
      } else if (n.t === 'if') {
        const inner = new Scope(scope)
        const arm = n.arms.find((a) => truthy(this.pipe(a.pipe, dot, inner)))
        if (arm) this.exec(arm.body, dot, inner, out, depth)
        else if (n.else) this.exec(n.else, dot, inner, out, depth)
      } else if (n.t === 'with') {
        const inner = new Scope(scope)
        const v = this.pipe(n.pipe, dot, inner)
        if (truthy(v)) this.exec(n.body, v, inner, out, depth)
        else if (n.else) this.exec(n.else, dot, inner, out, depth)
      } else {
        const v = this.pipe({ ...n.pipe, vars: [] }, dot, scope)
        const entries: [unknown, unknown][] = Array.isArray(v)
          ? v.map((e, i) => [i, e])
          : v && typeof v === 'object'
            ? Object.keys(v)
                .sort()
                .map((k) => [k, (v as Record<string, unknown>)[k]])
            : typeof v === 'number'
              ? Array.from({ length: v }, (_, i) => [i, i])
              : []
        for (const [key, element] of entries) {
          const inner = new Scope(scope)
          const vars = n.pipe.vars
          if (vars.length === 1) inner.declare(vars[0]!, element)
          if (vars.length === 2) {
            inner.declare(vars[0]!, key)
            inner.declare(vars[1]!, element)
          }
          this.exec(n.body, element, inner, out, depth)
        }
        if (!entries.length && n.else) this.exec(n.else, dot, scope, out, depth)
      }
    }
  }

  private pipe(p: Pipe, dot: unknown, scope: Scope): unknown {
    let value: unknown
    p.commands.forEach((command, i) => {
      value = this.command(command, dot, scope, i > 0, value)
    })
    for (const name of p.vars) p.declare ? scope.declare(name, value) : scope.assign(name, value)
    return value
  }

  private command(
    command: Arg[],
    dot: unknown,
    scope: Scope,
    piped: boolean,
    input: unknown
  ): unknown {
    const [head, ...rest] = command as [Arg, ...Arg[]]
    if (head.t !== 'fn') {
      if (rest.length || piped) throw new Error('only a function takes arguments')
      return this.arg(head, dot, scope)
    }
    const args = rest.map((a) => () => this.arg(a, dot, scope))
    if (piped) args.push(() => input)
    if (head.name === 'and' || head.name === 'or') {
      let v: unknown
      for (const arg of args) {
        v = arg()
        if (truthy(v) === (head.name === 'or')) return v
      }
      return v
    }
    const fn = this.funcs[head.name]
    if (!fn) throw new Error(`function ${head.name} not defined`)
    return fn(...args.map((a) => a()))
  }

  private arg(a: Arg, dot: unknown, scope: Scope): unknown {
    if (a.t === 'value') return a.v
    if (a.t === 'pipe') return this.pipe(a.pipe, dot, scope)
    if (a.t === 'fn') return this.command([a], dot, scope, false, undefined)
    const base = a.base === '.' ? dot : scope.get(a.base)
    return a.path.reduce<unknown>(
      (v, k) => (v == null ? undefined : (v as Record<string, unknown>)[k]),
      base
    )
  }
}

const builtinWeb = join(import.meta.dir, '..', 'web')

/** The pages and their files: the site's folder over the built-in one. */
export class Web {
  private constructor(
    private readonly config: Config,
    private readonly templates: Templates
  ) {}

  static load(config: Config): Web {
    if (config.frontend.dir && !isDir(config.frontend.dir))
      throw new Error(`frontend.dir: ${config.frontend.dir} is not a folder.`)
    const roots = [builtinWeb, ...(config.frontend.dir ? [config.frontend.dir] : [])]
    const files: Record<string, string> = {}
    for (const root of roots) {
      const dir = join(root, 'templates')
      if (!isDir(dir)) continue
      for (const name of readdirSync(dir))
        if (name.endsWith('.html')) files[name] = readFileSync(join(dir, name), 'utf8')
    }
    const { frontend, basePath } = config
    const templates = Templates.parse(files, {
      issuer: () => frontend.issuer,
      logo: () => frontend.logoURL,
      url: (_reqPath: string, asset: string) =>
        /^([a-z][a-z0-9+.-]*:|\/)/i.test(`${asset}`) ? asset : `${basePath}/${asset}`,
      extra: (key: string) => frontend.extra[key] ?? '',
    })
    const missing = templates.missing()
    if (missing.length)
      throw new Error(`The pages call what does not exist: ${missing.join(', ')}.`)
    if (frontend.themeDir && !isDir(frontend.themeDir))
      throw new Error(`frontend.themeDir: ${frontend.themeDir} is not a folder.`)
    if (!frontend.themeDir && !roots.some((root) => isDir(join(root, 'themes', frontend.theme))))
      throw new Error(`frontend.theme: there is no themes/${frontend.theme} folder.`)
    return new Web(config, templates)
  }

  page(name: string, data: Record<string, unknown>, status = 200): Response {
    return new Response(this.templates.render(name, data), {
      status,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Frame-Options': 'DENY',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      },
    })
  }

  /**
   * A file under static/, theme/ (the configured theme's folder: `frontend.themeDir`, or
   * themes/<theme> of the site's folder or the built-in one) or robots.txt.
   */
  file(path: string): Response | null {
    // Decoded before it is split, so an encoded slash (%2F) is a slash like any other, and
    // checked as such: no empty, hidden or parent segment, no backslash, no NUL.
    let segments: string[]
    try {
      segments = decodeURIComponent(path).split('/')
    } catch {
      return null
    }
    if (segments.some((s) => !s || s.startsWith('.') || /[\\\0]/.test(s))) return null
    const { dir, theme, themeDir } = this.config.frontend
    let roots = [dir, builtinWeb]
    if (segments[0] === 'theme' && themeDir) {
      roots = [themeDir]
      segments = segments.slice(1)
    } else if (segments[0] === 'theme') segments = ['themes', theme, ...segments.slice(1)]
    else if (segments[0] !== 'static' && path !== 'robots.txt') return null
    for (const root of roots) {
      if (!root) continue
      const file = join(root, ...segments)
      // And whatever the segments are, the file is under the folder it is served from.
      if (!file.startsWith(join(root, sep))) continue
      if (isFile(file))
        return new Response(Bun.file(file), {
          headers: { 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' },
        })
    }
    return null
  }
}

const stat = (path: string) => {
  try {
    return statSync(path)
  } catch {
    return null
  }
}
const isDir = (path: string) => stat(path)?.isDirectory() ?? false
const isFile = (path: string) => stat(path)?.isFile() ?? false
