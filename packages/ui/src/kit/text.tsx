/** @jsxImportSource react */
import type { ReactNode } from 'react'
import type { Sealed } from './sealed.ts'

/** A line of text: a note, a count, a saying. */
export function Note(props: Sealed & { children: ReactNode }) {
  return <p className="kit-note">{props.children}</p>
}

/** Things one above another, with the space the design says between them. */
export function Stack(props: Sealed & { children: ReactNode }) {
  return <div className="kit-stack">{props.children}</div>
}

/** The fields of a form, one above another: the row around each is the kit's. */
export function Inputs(props: { fields: { key: string; input: ReactNode }[] }) {
  return (
    <div className="kit-inputs">
      {props.fields.map((field) => (
        <div key={field.key} className="kit-inputs__field">
          {field.input}
        </div>
      ))}
    </div>
  )
}

/** A line of text that is the page's own: its title, and what it says. */
export function Lead(props: Sealed & { children: ReactNode }) {
  return <p className="kit-lead">{props.children}</p>
}
