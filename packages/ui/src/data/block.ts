/**
 * The words pasted as a spreadsheet pastes them: lines of cells, a tab between the cells of
 * a line. A cell that holds a tab or a line break of its own is written between double
 * quotes, and a quote within it is doubled.
 */
export function block(text: string): string[][] {
  const rows: string[][] = [[]]
  let cell = ''
  let quoted = false
  let begun = false
  const end = () => {
    rows.at(-1)!.push(cell)
    cell = ''
    begun = false
  }
  for (let at = 0; at < text.length; at++) {
    const char = text[at]!
    if (quoted) {
      if (char !== '"') cell += char
      else if (text[at + 1] === '"') {
        // A quote written twice is one quote of the cell's own.
        cell += '"'
        at++
      } else quoted = false
    } else if (char === '"' && !begun) {
      quoted = true
      begun = true
    } else if (char === '\t') {
      end()
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[at + 1] === '\n') at++
      end()
      rows.push([])
    } else {
      cell += char
      begun = true
    }
  }
  end()
  // What a spreadsheet leaves after the last line break is not a line of its own.
  const last = rows.at(-1)!
  if (last.length === 1 && last[0] === '' && rows.length > 1) rows.pop()
  return rows
}
