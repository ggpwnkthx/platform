import type { ReactNode } from 'react'

/** The frame of every page: the header, the pane, the page. The only layout written by hand. */
export const Frame = (props: { header: ReactNode; pane: ReactNode; children: ReactNode }) => (
  <div className="frame">
    <header>{props.header}</header>
    <nav aria-label="Pane">{props.pane}</nav>
    <main>{props.children}</main>
  </div>
)

/** A region that fills what is left of its parent: the grid and the diagram live in one. */
export const Fill = ({ children, label }: { children: ReactNode; label?: string }) => (
  <section className="fill" aria-label={label}>
    {children}
  </section>
)
export const DiagramArea = ({ children }: { children: ReactNode }) => (
  <div className="diagram">{children}</div>
)
