import type { CSSProperties, ReactNode } from 'react'

/**
 * The board a dashboard's widgets stand on: twelve columns, and a widget across as many of
 * them as it asks for. Mantine's own Grid writes its columns into a `<style>`, which the
 * site's policy refuses, so the board is the few rules in the theme's stylesheet
 * (`dashboard-board`), and a place on it says how wide it is through variables the rules
 * read.
 *
 * Where there is less room a place narrows before it takes the whole width: on a narrow
 * window half the board at most, so that two widgets still stand side by side, and on a
 * phone the whole of it.
 */
export const Board = ({ children }: { children: ReactNode }) => (
  <div className="dashboard-board">{children}</div>
)

/** A place on the board, as many of the twelve columns wide as it is given. */
export const BoardCell = ({ span, children }: { span: number; children: ReactNode }) => (
  <div
    className="dashboard-cell"
    style={
      {
        '--dashboard-span': span,
        '--dashboard-span-narrow': Math.min(span, 6),
      } as CSSProperties
    }
  >
    {children}
  </div>
)
