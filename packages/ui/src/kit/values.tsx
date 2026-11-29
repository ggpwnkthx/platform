/** @jsxImportSource react */
import type { ReactNode } from 'react'
import { textOf } from '../columns/values.ts'
import { Mono } from './marks.tsx'

/** How a value is drawn: clipped, in the database's face, as a document, as a paragraph. */
export const Clipped = ({ text, length = 60 }: { text: string; length?: number }) => (
  <span title={text}>{text.length > length ? `${text.slice(0, length)}…` : text}</span>
)

/** A listed value's tone follows what the word means, not its place in the list. */
const meanings: [RegExp, 'green' | 'red' | 'amber' | 'blue' | 'plain'][] = [
  [
    /^(published|active|paid|done|won|approved|complete|completed|customer|closed[ _-]won)$/,
    'green',
  ],
  [
    /^(lost|rejected|closed|blocked|cancelled|canceled|failed|archived|churned|retraction|closed[ _-]lost)$/,
    'red',
  ],
  [/^(review|negotiat\w*|partner|in[ _-]progress|qualified|proposal|material)$/, 'amber'],
  [/^(draft|new|pending|lead|prospect|open|minor)$/, 'plain'],
]
export function Choice({ value }: { value: unknown }) {
  const word = textOf(value).toLowerCase()
  const found = meanings.find(([pattern]) => pattern.test(word))
  return (
    <span className="kit-tag" data-tone={found ? found[1] : 'blue'}>
      {textOf(value)}
    </span>
  )
}
export const Document = ({ value }: { value: unknown }) => (
  <pre className="kit-document">{JSON.stringify(value, null, 2)}</pre>
)
/** A block of text as it is written: a statement, a plan, a script. */
export const Block = ({ children }: { children: ReactNode }) => (
  <pre className="kit-document">{children}</pre>
)
export const Paragraph = ({ value }: { value: unknown }) => (
  <span className="kit-paragraph">{textOf(value)}</span>
)
export { Mono }
