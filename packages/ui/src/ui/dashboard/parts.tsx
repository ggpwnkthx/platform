import { Text, type TextProps } from '@mantine/core'
import type { ReactNode } from 'react'

/**
 * The parts of a dashboard's widgets that the theme's variables do not reach, as the board
 * is (`board.tsx`): a card's words keep the lines they were written with, and the line
 * behind a number is drawn by hand, as a chart's marks are.
 */

/** A card of words: its paragraphs keep the lines they were written with. */
export const NoteText = ({ children, ...props }: TextProps & { children?: ReactNode }) => (
  <Text className="note-text" {...props}>
    {children}
  </Text>
)

/** How tall and how wide the line behind a number is drawn, and how far it keeps from its edges. */
export const TALL = 32
export const WIDE = 120
export const EDGE = 2

/** The line behind a stat's number: as wide as its card, and as tall as its own box. */
export function Sparkline({ label, d, colour }: { label: string; d: string; colour: string }) {
  return (
    <svg
      role="img"
      aria-label={label}
      width="100%"
      height={TALL}
      viewBox={`0 0 ${WIDE} ${TALL}`}
      preserveAspectRatio="none"
      style={{ display: 'block' }}
    >
      <path d={d} fill="none" stroke={colour} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}
