/** @jsxImportSource react */
import { Check } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { type Fault, pieces } from './diff.ts'

/** Where a statement stands: shown, running as the reader, committed, or refused. */
export type Standing = 'shown' | 'running' | 'ran' | 'refused'
const said: Record<Exclude<Standing, 'shown'>, string> = {
  running: 'Running as you…',
  ran: 'Ran as you, committed',
  refused: 'Refused, nothing changed',
}

/**
 * The SQL a change runs, shown before the button that runs it. As the form changes, the words
 * it just wrote light up and settle; when PostgreSQL refuses, the statement and the word it
 * points at are marked where they stand.
 */
export function Statement(props: {
  sql: string[]
  /** The values each statement holds, listed under it: $1 = 'Live: …'. */
  values?: readonly (readonly unknown[])[]
  caption?: string
  standing?: Standing
  fault?: Fault | null
}) {
  const { sql, fault } = props
  const standing = props.standing ?? 'shown'
  const key = sql.join('\0')
  const seen = useRef({ key, last: [] as string[], sql })
  if (seen.current.key !== key) seen.current = { key, last: seen.current.sql, sql }
  const last = fault ? sql : seen.current.last
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key is the statement's content.
  const drawn = useMemo(() => pieces(last, sql, fault), [key, fault?.statement, fault?.position])
  const pre = useRef<HTMLPreElement>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: lights what this change wrote, once.
  useLayoutEffect(() => {
    for (const lit of pre.current?.querySelectorAll<HTMLElement>('[data-fresh]') ?? [])
      lit.animate(
        [
          {
            backgroundColor: 'var(--color-orange-wash-deep)',
            color: 'var(--color-studio-orange-ink)',
          },
          {
            backgroundColor: 'var(--color-orange-wash)',
            color: 'var(--color-studio-orange-ink)',
            offset: 0.35,
          },
          { backgroundColor: 'transparent', color: 'var(--color-ink-raised)' },
        ],
        { duration: 240, easing: 'ease-out' }
      )
  }, [key])
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new mark is looked for once drawn.
  useLayoutEffect(() => {
    pre.current
      ?.querySelector('[data-fault]')
      ?.scrollIntoView({ block: 'nearest', behavior: 'auto' })
  }, [drawn])
  if (!sql.length) return null
  return (
    <figure className="kit-statement" data-statement data-standing={standing}>
      <figcaption className="kit-statement__caption" aria-live="polite">
        {standing === 'ran' ? <Ticked /> : null}
        <span>
          {standing === 'shown'
            ? (props.caption ?? 'Runs as you, in one transaction')
            : said[standing]}
        </span>
      </figcaption>
      {sql.map((_, at) => {
        const own = drawn.filter((piece) => piece.statement === at)
        const values = props.values?.[at] ?? []
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: a statement's place is its identity.
          <div key={`${at}:${String(sql[at])}`} className="kit-statement__one">
            <pre className="kit-statement__code" ref={at === 0 ? pre : undefined}>
              {own.map((piece, i) => (
                <span
                  // biome-ignore lint/suspicious/noArrayIndexKey: a run's place is its identity.
                  key={i}
                  data-fresh={piece.fresh || undefined}
                  data-fault={piece.fault || undefined}
                  data-refused={(piece.refused && !piece.fault) || undefined}
                >
                  {piece.text}
                </span>
              ))}
            </pre>
            {values.length ? (
              <ol className="kit-statement__values">
                {values.map((value, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: a value's place is its identity.
                  <li key={`${i}:${String(value)}`}>
                    <span className="kit-statement__placeholder">${i + 1}</span>
                    <span className="kit-statement__value">{shown(value)}</span>
                  </li>
                ))}
              </ol>
            ) : null}
          </div>
        )
      })}
    </figure>
  )
}

/** A value as the statement lists it: a word in quotes, a number as itself, nothing said as null. */
const shown = (value: unknown) => {
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'string') return `'${value.replaceAll("'", "''")}'`
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

/** The tick of a committed change, drawn once along its stroke. */
const Ticked = () => (
  <Check size={16} strokeWidth={2.5} aria-hidden className="kit-statement__tick" />
)
