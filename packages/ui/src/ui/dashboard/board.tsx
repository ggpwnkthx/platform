import type { CSSProperties, ReactNode } from 'react'

/**
 * The board a dashboard's widgets stand on: twelve columns, and a widget across as many of
 * them as it asks for. Mantine's own Grid writes its columns into a `<style>`, which the
 * site's policy refuses, so the board is the few rules in the theme's stylesheet
 * (`dashboard-board`), and a place on it says how wide it is through a variable the rules
 * read. Where there is little room every place takes the whole width.
 */
export const Board = ({ children }: { children: ReactNode }) => (
  <div className="dashboard-board">{children}</div>
)

/** A place on the board, as many of the twelve columns wide as it is given. */
export const BoardCell = ({ span, children }: { span: number; children: ReactNode }) => (
  <div className="dashboard-cell" style={{ '--dashboard-span': span } as CSSProperties}>
    {children}
  </div>
)
