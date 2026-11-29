/** @jsxImportSource react */
import type { Hold } from '@platform/core'
import { Globe, User, Users } from 'lucide-react'
import { type ReactNode, useEffect, useRef } from 'react'
import { ItemIcon, iconSize } from './icons.tsx'
import { familyOf } from './palette.ts'

export { ItemIcon, iconSize, isIcon, itemIcons } from './icons.tsx'

/**
 * The signatures of the studio, drawn one way everywhere: the mark of an item, the mark of
 * a privilege, the name of a role. A colour is never written here: the family a colour
 * belongs to is named, and the kit's stylesheet draws it.
 */

/**
 * A colour of its own: the family the colour belongs to, and the two steps of that family.
 * The kit is the one place that may write a style, and a colour is always a token's value.
 */
function useFamily(family: string | null) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (!family) return
    el.style.setProperty('--mark-fill', `var(--family-${family})`)
    el.style.setProperty('--mark-ink', `var(--family-${family}-ink)`)
  }, [family])
  return ref
}

/** An item's mark: a rounded tile of its own colour carrying its own icon, and nothing more. */
export function ItemMark(props: { icon?: string | null; color?: string | null; table?: boolean }) {
  const family = familyOf(props.color)
  const ref = useFamily(family)
  return (
    <span ref={ref} className="kit-mark" data-family={family ?? undefined}>
      <ItemIcon name={props.icon} size={iconSize} table={props.table} />
    </span>
  )
}

/** A thing in a colour of its own: the family it belongs to, and the words on it. */
export function Mark(props: { children: ReactNode; color?: string | null }) {
  const family = familyOf(props.color)
  const ref = useFamily(family)
  return (
    <span ref={ref} className="kit-tag kit-mark" data-family={family ?? undefined}>
      {props.children}
    </span>
  )
}

const holds = {
  all: 'held on the whole table',
  some: 'held on some columns',
  none: 'not held',
}
/** A privilege's tip: how much of it is held. */
const tipOf = (name: string, hold: Hold, count?: string) => {
  const [some, of] = count?.split('/') ?? []
  const held = hold === 'some' && some ? `held on ${some} of ${of} columns` : holds[hold]
  return `${name}: ${held}`
}

/**
 * A privilege: PostgreSQL's own name beside a full, half or empty mark. It describes; it
 * does not edit.
 */
export function Privilege(props: { name: string; held: Hold | boolean; count?: string }) {
  const hold = props.held === true ? 'all' : props.held === false ? 'none' : props.held
  return (
    <span className="kit-privilege" data-held={hold} title={tipOf(props.name, hold, props.count)}>
      <i className="kit-privilege__mark" aria-hidden />
      {props.name}
      {props.count && hold === 'some' ? ` ${props.count}` : null}
    </span>
  )
}

export const PrivilegeLegend = () => (
  <span className="kit-privileges">
    <Privilege name="whole table" held="all" />
    <Privilege name="some columns" held="some" />
    <Privilege name="not held" held="none" />
  </span>
)

/** A role, drawn the same wherever access is read: a person, a group or everyone, and its name. */
export function RoleName({ name, group }: { name: string; group?: boolean }) {
  const Icon = name.toLowerCase() === 'public' ? Globe : group ? Users : User
  return (
    <span className="kit-role">
      <Icon size={iconSize} />
      {name}
    </span>
  )
}

/** Words the database owns, in the database's own face. */
export const Mono = ({ children, title }: { children: ReactNode; title?: string }) => (
  <span className="kit-mono" title={title}>
    {children}
  </span>
)

/**
 * A pill that says one thing and may be taken away: a condition of a filter, a group that
 * is open. The button is the pill's own, and says what it does.
 */
export function Pill(props: {
  children: ReactNode
  /** What the pill says about itself. */
  title?: string
  /** Takes the pill away. */
  onRemove?(): void
}) {
  return (
    <span className="kit-pill" title={props.title}>
      {props.children}
      {props.onRemove ? (
        <button
          type="button"
          className="kit-pill__remove"
          aria-label="Take it away"
          onClick={props.onRemove}
        >
          ×
        </button>
      ) : null}
    </span>
  )
}

/** A small pill that says one thing about a row. */
export function Tag(props: {
  children: ReactNode
  color?: 'primary' | 'info' | 'success' | 'warning' | 'error' | 'default'
}) {
  const tone = {
    primary: 'orange',
    info: 'blue',
    success: 'green',
    warning: 'amber',
    error: 'red',
    default: 'plain',
  }[props.color ?? 'default']
  return (
    <span className="kit-tag" data-tone={props.color === 'default' ? 'plain' : tone}>
      {props.children}
    </span>
  )
}
