/** @jsxImportSource react */
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { Button } from './controls.tsx'
import type { Sealed } from './sealed.ts'

/**
 * A dialog: the browser's own, so it is modal, it holds the focus, and Escape closes it.
 * What it says is a title, what it holds, and the two buttons: the one that runs, and the
 * one that does not.
 */
export function Dialog(
  props: Sealed & {
    title: string
    open: boolean
    onClose(): void
    children?: ReactNode
    run?: string
    onRun?: () => void
    kind?: 'primary' | 'danger'
  }
) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (props.open && !el.open) el.showModal()
    if (!props.open && el.open) el.close()
  }, [props.open])
  return (
    <dialog ref={ref} className="kit-dialog" aria-label={props.title} onClose={props.onClose}>
      <h2 className="kit-dialog__title">{props.title}</h2>
      <div className="kit-dialog__body">{props.children}</div>
      <div className="kit-dialog__actions">
        <Button onClick={props.onClose}>Cancel</Button>
        {props.run ? (
          <Button kind={props.kind ?? 'primary'} onClick={props.onRun}>
            {props.run}
          </Button>
        ) : null}
      </div>
    </dialog>
  )
}

/** A drawer: a dialog that stands at the side of the page, over it. */
export function Drawer(
  props: Sealed & {
    title: string
    open: boolean
    onClose(): void
    children?: ReactNode
  }
) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (props.open && !el.open) el.showModal()
    if (!props.open && el.open) el.close()
  }, [props.open])
  return (
    <dialog
      ref={ref}
      className="kit-dialog kit-drawer"
      aria-label={props.title}
      onClose={props.onClose}
    >
      <h2 className="kit-dialog__title">{props.title}</h2>
      <div className="kit-dialog__body">{props.children}</div>
      <div className="kit-dialog__actions">
        <Button onClick={props.onClose}>Close</Button>
      </div>
    </dialog>
  )
}
