/** @jsxImportSource react */
import { useEffect, useMemo, useRef } from 'react'

/**
 * A file to read: the browser's own picker, and the text of the file it chose. Nothing is
 * read until a file is chosen, and the file is read as text, in the page's own encoding.
 */
export function File(props: {
  label: string
  /** The kinds of file the picker offers, as the browser understands them. */
  accept?: string
  onRead(text: string): void
}) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <div className="kit-field">
      <span className="kit-field__label">{props.label}</span>
      <input
        ref={ref}
        type="file"
        accept={props.accept}
        className="kit-input"
        onChange={(event) => {
          const file = event.target.files?.[0]
          // The same file may be chosen again, so the picker's own value is cleared.
          event.target.value = ''
          if (file) void file.text().then(props.onRead)
        }}
      />
    </div>
  )
}

/**
 * A file to save: the browser's own download, with the bytes as they are. The file is
 * made here and nowhere else, and it is the reader's own.
 */
export function Download(props: {
  /** The name the file is saved under. */
  name: string
  /** What the file holds. */
  text: string
  /** What kind of file it is. */
  mime?: string
}) {
  const url = useMemo(
    () =>
      URL.createObjectURL(
        new Blob([props.text], { type: props.mime ?? 'text/plain;charset=utf-8' })
      ),
    [props.text, props.mime]
  )
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  return (
    <a className="kit-button kit-button--secondary" href={url} download={props.name}>
      Download
    </a>
  )
}
