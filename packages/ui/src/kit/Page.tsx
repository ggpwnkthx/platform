/** @jsxImportSource react */
import type { ReactNode } from 'react'

/**
 * A page: what it is for doing, in its header, and what it holds. The one primary button
 * of a page is last; a section's own button is at the right of its heading.
 */
export function Page(props: {
  title: string
  /** What the page is for doing, at the right of the header. */
  actions?: ReactNode
  /** The controls of the list itself, under the header. */
  tools?: ReactNode
  children: ReactNode
}) {
  return (
    <>
      <div className="kit-heading">
        <h1 className="kit-title">{props.title}</h1>
        {props.actions ? <div className="kit-heading__actions">{props.actions}</div> : null}
      </div>
      {props.tools ? <div className="kit-tools">{props.tools}</div> : null}
      {props.children}
    </>
  )
}

/** The form of a thing: its fields, one above another, in a column of their own. */
export function Form(props: { children: ReactNode }) {
  return <div className="kit-form">{props.children}</div>
}

/** A thing and what is known of it, side by side: the form, and the aside that says of it. */
export function Split(props: { children: ReactNode }) {
  return <div className="kit-row">{props.children}</div>
}

/** The buttons under a thing: what may be done, and the one that is done last. */
export function Actions(props: { children: ReactNode }) {
  return <div className="kit-actions">{props.children}</div>
}

/** The aside of a page: what is known of the thing beside it, and nothing else. */
export function Aside(props: { label: string; children: ReactNode }) {
  return (
    <aside className="kit-aside" aria-label={props.label}>
      {props.children}
    </aside>
  )
}

/** A page section: a heading, a short note and a hairline above it; never a box. */
export function Section(props: {
  title: ReactNode
  note?: ReactNode
  /** What may be added here, at the heading's right. */
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="kit-section">
      <div className="kit-section__heading">
        <div>
          <h2 className="kit-section__title">{props.title}</h2>
          {props.note ? <p className="kit-section__note">{props.note}</p> : null}
        </div>
        {props.action}
      </div>
      {props.children}
    </section>
  )
}
