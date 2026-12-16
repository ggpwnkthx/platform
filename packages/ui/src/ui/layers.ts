import { useWindowEvent } from '@mantine/hooks'
import { useEffect, useRef } from 'react'

/** The dialogs open over the page, the last on top. */
const open: object[] = []

/**
 * Which was on top when a key went down. Heard before any dialog's own listener, since this
 * one is added when the module loads, before anything is drawn: a dialog that closes on
 * Escape closes at once, and a drawer under it would otherwise find itself on top.
 */
const topWhenPressed = new WeakMap<KeyboardEvent, object | undefined>()
if (typeof window !== 'undefined')
  window.addEventListener('keydown', (event) => topWhenPressed.set(event, open.at(-1)), {
    capture: true,
  })

/**
 * Counts a dialog among those open while it is, and says whether it was on top when a key
 * went down. A drawer that closes on Escape asks it, so Escape closes only what is on top,
 * whatever a dialog's fading in or out leaves on the page meanwhile.
 */
export function useLayer(opened: boolean) {
  const me = useRef({})
  useEffect(() => {
    if (!opened) return
    const token = me.current
    open.push(token)
    return () => {
      open.splice(open.indexOf(token), 1)
    }
  }, [opened])
  return (event: KeyboardEvent) =>
    (topWhenPressed.has(event) ? topWhenPressed.get(event) : open.at(-1)) === me.current
}

/**
 * Escape closes a popover that is open, wherever the focus is. A popover hears Escape only
 * from inside itself, and what it holds may take the focus away — a button that is no
 * longer drawn leaves it nowhere — so that Escape would otherwise do nothing. A popover
 * counts among the layers while it is open, so that Escape closes it and not the drawer it
 * was opened from.
 */
export function useEscapePopover(opened: boolean, onClose: () => void) {
  const onTop = useLayer(opened)
  useWindowEvent('keydown', (event) => {
    if (opened && event.key === 'Escape' && !event.isComposing && onTop(event)) onClose()
  })
}

/**
 * Escape closes this dialog, and only when it is on top: a form or a statement opened from
 * a drawer closes alone, and the drawer under it stays. Every dialog of the interface asks
 * it and turns Mantine's own Escape off, so that none closes by a rule of its own. It is
 * heard first, as a tooltip on the focused button keeps Escape to itself.
 */
export function useEscapeTop(onClose: () => void, opened = true) {
  const onTop = useLayer(opened)
  useWindowEvent(
    'keydown',
    (event) => {
      if (event.key === 'Escape' && !event.isComposing && onTop(event)) onClose()
    },
    { capture: true }
  )
}
