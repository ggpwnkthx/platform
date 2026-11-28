/** @jsxImportSource react */
import { Link } from '@tanstack/react-router'
import { Database } from 'lucide-react'
import type { ReactNode } from 'react'
import { useSession } from '../session/session.ts'
import { iconSize } from './icons.tsx'
import { ItemMark } from './marks.tsx'
import { Menu } from './menu.tsx'

/**
 * The frame every page is drawn in: the module bar, the navigation pane, the header, and the
 * page itself. The module bar is the only dark surface; everything else is on paper.
 *
 * The frame is the kit's: it is the only place that may draw an element, so the modules,
 * the pane and the header are drawn here and nowhere else.
 */
export interface Module {
  /** The word on the module's tile, for the eye and for the tooltip. */
  label: string
  /** Where it leads. */
  to: string
  /** The icon it carries. */
  icon: ReactNode
  /** Whether the address is inside it. */
  here?: boolean
}

export interface PaneItem {
  /** The name of the table, as the reader knows it. */
  label: string
  /** Where it leads. */
  to: string
  /** Whether the address is inside it. */
  here?: boolean
  /** The mark it carries, if the owner gave it one. */
  icon?: string
  /** The colour of its mark, if the owner gave it one. */
  color?: string
}

export function Shell(props: {
  modules: Module[]
  pane?: PaneItem[]
  children: ReactNode
  onSignOut(): void
}) {
  const { identity } = useSession()
  return (
    <div className="kit-shell">
      <nav className="kit-bar" aria-label="Modules">
        <span className="kit-bar__brand">
          <Database size={iconSize * 1.25} />
        </span>
        {props.modules.map((module) => (
          <Link
            key={module.label}
            to={module.to}
            className="kit-bar__tile"
            aria-label={module.label}
            aria-current={module.here ? 'page' : undefined}
            data-here={module.here || undefined}
          >
            <span className="kit-bar__icon">{module.icon}</span>
          </Link>
        ))}
        <Menu
          label={identity.username.slice(0, 2).toUpperCase()}
          items={[{ said: 'Sign out', onClick: props.onSignOut }]}
        />
      </nav>
      {props.pane ? (
        <nav className="kit-pane" aria-label="Schema">
          {props.pane.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="kit-pane__item"
              aria-current={item.here ? 'page' : undefined}
            >
              <ItemMark icon={item.icon} color={item.color} table />
              {item.label}
            </Link>
          ))}
        </nav>
      ) : null}
      <main className="kit-main">
        <div className="kit-page">{props.children}</div>
      </main>
    </div>
  )
}
