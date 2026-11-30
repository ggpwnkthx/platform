/** @jsxImportSource react */

/**
 * The revisions of a row: what was done to it, by whom, when, and what each change
 * changed — the column, what it was, and what it became.
 */
export function Revisions(props: {
  revisions: {
    at: string
    who: string
    what: string
    changes: { column: string; before: string; after: string }[]
  }[]
}) {
  if (!props.revisions.length) return null
  return (
    <div className="kit-revisions">
      <p className="kit-note">Revisions</p>
      {props.revisions.map((revision) => (
        <div key={`${revision.at}-${revision.what}`} className="kit-revision">
          <p className="kit-note">
            {revision.what} · {revision.who} · {revision.at}
          </p>
          {revision.changes.map((change) => (
            <p key={change.column} className="kit-revision__change">
              <span className="kit-revision__column">{change.column}</span>
              <span className="kit-revision__before">{change.before}</span>
              <span aria-hidden="true"> → </span>
              <span className="kit-revision__after">{change.after}</span>
            </p>
          ))}
        </div>
      ))}
    </div>
  )
}
