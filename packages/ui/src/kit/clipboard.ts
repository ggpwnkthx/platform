/**
 * The clipboard: the cells of a range, copied as TSV and pasted back into one. The
 * clipboard is the browser's own, and this is the shape it carries: one line for each
 * row of the range, and one cell for each column of it.
 */
export interface Box {
  top: number
  bottom: number
  left: number
  right: number
}

/** The cells of a range, as the clipboard carries them: TSV, one line for each row. */
export const asTsv = (box: Box, read: (rowIdx: number, idx: number) => string) => {
  const lines: string[] = []
  for (let r = box.top; r <= box.bottom; r++) {
    const line: string[] = []
    for (let c = box.left; c <= box.right; c++) line.push(read(r, c).replace(/[\t\r\n]+/g, ' '))
    lines.push(line.join('\t'))
  }
  return lines.join('\n')
}

/**
 * The cells of a range, as the clipboard carries them, laid back into it: one value
 * fills the whole range, and a block is laid from the range's top-left corner.
 */
export const fromTsv = (
  box: Box,
  text: string,
  /** The last column the range may cover. */
  last: number
): { rowIdx: number; idx: number; text: string }[] => {
  const lines = text
    .replace(/\r?\n$/, '')
    .split(/\r?\n/)
    .map((line) => line.split('\t'))
  const one = lines.length === 1 && lines[0]!.length === 1
  const height = one ? box.bottom - box.top + 1 : lines.length
  const width = one ? box.right - box.left + 1 : Math.max(...lines.map((l) => l.length))
  const cells: { rowIdx: number; idx: number; text: string }[] = []
  for (let r = 0; r < height && box.top + r <= box.bottom; r++)
    for (let c = 0; c < width && box.left + c <= last; c++)
      cells.push({
        rowIdx: box.top + r,
        idx: box.left + c,
        text: one ? lines[0]![0]! : (lines[r]![c] ?? ''),
      })
  return cells
}

/** The range of a paste, after it: the block that was laid, and nothing else. */
export const after = (box: Box, height: number, width: number, first: number, last: number) => ({
  anchor: { rowIdx: box.top, idx: box.left },
  head: {
    rowIdx: Math.min(Math.max(box.top + height - 1, 0), box.bottom),
    idx: Math.min(Math.max(box.left + width - 1, first), last),
  },
})
