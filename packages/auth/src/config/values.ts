/**
 * The small readers the configuration is parsed with: every one of them says what it
 * expected, so a configuration that is wrong says where it is wrong.
 */

/** A Go duration, such as 1h, 5m or 1h30m, in seconds. */
export function duration(value: unknown, name: string): number {
  const text = `${value}`
  const units: Record<string, number> = { h: 3600, m: 60, s: 1, ms: 0.001 }
  let rest = text
  let total = 0
  while (rest) {
    const match = /^(\d+(?:\.\d+)?)(ms|h|m|s)/.exec(rest)
    if (!match) throw new Error(`${name}: ${text} is not a duration such as 1h or 5m.`)
    total += Number(match[1]) * units[match[2]!]!
    rest = rest.slice(match[0].length)
  }
  if (!(total > 0)) throw new Error(`${name}: ${text} is not a duration such as 1h or 5m.`)
  return total
}

/** $NAME and ${NAME} in every string, in the storage and connector settings. */
export function expandEnv(value: unknown): unknown {
  if (typeof value === 'string')
    return value.replace(
      /\$(?:\{(\w+)\}|(\w+))/g,
      (_, a: string, b: string) => process.env[a ?? b] ?? ''
    )
  if (Array.isArray(value)) return value.map(expandEnv)
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, expandEnv(v)]))
  return value
}

/** One of the values allowed, or what is wrong with the one given. */
export function oneOf<T extends string>(value: unknown, name: string, allowed: readonly T[]): T {
  const text = `${value}`
  if (!(allowed as readonly string[]).includes(text))
    throw new Error(`${name}: ${text} is not supported.`)
  return text as T
}

export function object(value: unknown, name: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error(`${name} must be a mapping.`)
  return value as Record<string, unknown>
}
export function list(value: unknown, name: string): unknown[] {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) throw new Error(`${name} must be a list.`)
  return value
}
export function strings(value: unknown, name: string): string[] {
  const items = list(value, name)
  if (items.some((item) => typeof item !== 'string')) throw new Error(`${name} must list strings.`)
  return items as string[]
}
export function string(value: unknown, name: string): string {
  if (typeof value !== 'string' || !value) throw new Error(`${name} is required.`)
  return value
}
export function optional(value: unknown): string | undefined {
  return value === undefined || value === null || value === '' ? undefined : `${value}`
}
