/**
 * Where a key's label goes on its route: the longest straight run of the route, and a place
 * on it that writes over no other label and lies over no card.
 */
import type { DiagramPoint } from './layout.ts'

/** A place on the drawing: the box a label takes, or the box a card takes. */
export interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** Two places on the drawing that share ground. */
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

/** The length of a key's run: the longer it is, the more room a label has on it. */
export const runLength = (run: { from: DiagramPoint; to: DiagramPoint } | null) =>
  run ? Math.hypot(run.to.x - run.from.x, run.to.y - run.from.y) : 0

/**
 * The longest straight run of a key's route: the label goes on it, for a run is the one
 * place a label has room. A short key needs no label — the card it leaves from holds the
 * column, and the arrow points at the one it reaches.
 */
export function runOf(points: DiagramPoint[]): { from: DiagramPoint; to: DiagramPoint } | null {
  const length = (from: DiagramPoint, to: DiagramPoint) => Math.hypot(to.x - from.x, to.y - from.y)
  const total = points.slice(1).reduce((sum, to, index) => sum + length(points[index]!, to), 0)
  if (total < 180) return null
  let run = { from: points[0]!, to: points[0]!, length: 0 }
  for (const [index, to] of points.slice(1).entries()) {
    const from = points[index]!
    const straight = length(from, to)
    if (straight > run.length) run = { from, to, length: straight }
  }
  return { from: run.from, to: run.to }
}

/**
 * Where a key's label goes: on the run, above it. The run is tried at a few places along it,
 * and the first one that writes over no other label and lies over no card is taken; where
 * there is none, the key is drawn without a label, for the card it leaves from holds the
 * column and the arrow points at the one it reaches.
 */
export function placeOf(
  run: { from: DiagramPoint; to: DiagramPoint },
  text: string,
  placed: Box[],
  cards: Box[]
): { x: number; y: number } | null {
  // The label's text is monospaced, so its width is the length of it.
  const w = text.length * 6.6 + 16
  for (const along of [0.22, 0.38, 0.54, 0.7, 0.86]) {
    const x = run.from.x + (run.to.x - run.from.x) * along
    const y = Math.min(run.from.y, run.to.y) - 12
    const box = { x: x - w / 2, y: y - 9, w, h: 18 }
    if (placed.some((other) => overlaps(box, other))) continue
    if (cards.some((card) => overlaps(box, card))) continue
    placed.push(box)
    return { x, y }
  }
  return null
}
