/** @jsxImportSource react */
import { Link } from '@tanstack/react-router'
import { Database, Menu as MenuIcon } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useSession } from '../session/session.ts'
import { iconSize } from './icons.tsx'
import { ItemMark } from './marks.tsx'
import { Menu } from './menu.tsx'
import { Button } from './controls.tsx'
import { Drawer } from './dialog.tsx'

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
  /** The layouts saved under it, and who may see them. */
  layouts?: {
    id: string
    name: string
    to: string
    search?: Record<string, unknown>
    scope: string
  }[]
}

export function Shell(props: {
  modules: Module[]
  pane?: PaneItem[]
  children: ReactNode
  onSignOut(): void
  /** Asked for when a reader wants to share a layout, or to take it back. */
  onShareLayout?(id: string): void
  /** Asked for when a reader wants a saved layout taken away. */
  onRemoveLayout?(id: string): void
}) {
  const { identity } = useSession()
  // On a narrow screen the pane is behind the menu button of the module bar.
  const [pane, setPane] = useState(false)
  const items = props.pane ?? []
  return (
    <div className="kit-shell">
      <nav className="kit-bar" aria-label="Modules">
        <span className="kit-bar__brand">
          <Database size={iconSize * 1.25} />
        </span>
        {items.length ? (
          <button
            type="button"
            className="kit-bar__menu"
            aria-label="The schema"
            onClick={() => setPane(true)}
          >
            <MenuIcon size={iconSize} />
          </button>
        ) : null}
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
      {items.length ? (
        <nav className="kit-pane" aria-label="Schema">
          {items.map((item) => (
            <div key={item.to} className="kit-pane__group">
              <Link
                to={item.to}
                className="kit-pane__item"
                aria-current={item.here ? 'page' : undefined}
              >
                <ItemMark icon={item.icon} color={item.color} table />
                {item.label}
              </Link>
              {item.layouts?.map((layout) => (
                <div key={layout.id} className="kit-pane__layoutrow">
                  <a href={`#${layout.to}`} className="kit-pane__layout">
                    {layout.name}
                    <span className="kit-pane__scope">{layout.scope}</span>
                  </a>
                  <Button onClick={() => props.onShareLayout?.(layout.id)}>Share</Button>
                  <Button onClick={() => props.onRemoveLayout?.(layout.id)}>Remove</Button>
                </div>
              ))}
            </div>
          ))}
        </nav>
      ) : null}
      <main className="kit-main">
        <div className="kit-page">{props.children}</div>
      </main>
      {pane ? (
        <Drawer title="The schema" open onClose={() => setPane(false)}>
          <nav className="kit-pane" aria-label="Schema">
            {items.map((item) => (
              <div key={item.to} className="kit-pane__group">
                <Link
                  to={item.to}
                  className="kit-pane__item"
                  aria-current={item.here ? 'page' : undefined}
                >
                  <ItemMark icon={item.icon} color={item.color} table />
                  {item.label}
                </Link>
              </div>
            ))}
          </nav>
        </Drawer>
      ) : null}
    </div>
  )
}
