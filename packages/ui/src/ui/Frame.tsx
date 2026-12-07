import type { ReactNode } from 'react'

/**
 * The frame of every page: the header, the pane, the page. The only layout written by hand.
 * A page with nothing to list beside it has no pane, and the page takes its width; the
 * pane it is given is a `Pane`, which is the frame's own element.
 */
export const Frame = (props: { header: ReactNode; pane?: ReactNode; children: ReactNode }) => (
  <div className={props.pane ? 'frame' : 'frame bare'}>
    <header>{props.header}</header>
    {props.pane}
    <main>{props.children}</main>
  </div>
)

/** A region that fills what is left of its parent: the grid and the diagram live in one. */
export const Fill = ({ children, label }: { children: ReactNode; label?: string }) => (
  <section className="fill" aria-label={label}>
    {children}
  </section>
)
/** The board a diagram is drawn on. `beneath` a page's own heading, tabs and bar, it takes what they leave. */
export const DiagramArea = ({ children, beneath }: { children: ReactNode; beneath?: boolean }) => (
  <div className={beneath ? 'diagram beneath' : 'diagram'}>{children}</div>
)
/** Cards, as many to a row as fit: a responsive grid without the style element Mantine's would add. */
export const Tiles = ({ children }: { children: ReactNode }) => (
  <div className="tiles">{children}</div>
)
