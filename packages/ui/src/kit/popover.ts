import { useRef, useState } from 'react'

/**
 * A popover: the browser's own, which is in the top layer, is dismissed by a click outside
 * it and by Escape, and gives the focus back to whatever opened it.
 *
 * Its own state is the truth: the browser says when it opens and when it closes, and nothing
 * else writes that down. A mirror of it in React state races with the browser's own events,
 * and the popover is left open.
 */
export interface Popover {
  /** The button that opens it, or the thing the popover stands under. */
  anchor: React.RefObject<HTMLElement | null>
  /** The popover itself. */
  popover: React.RefObject<HTMLDivElement | null>
  /** Whether it is open now, as the browser says. */
  open: boolean
  /** The browser's own word, as React hears it. */
  setOpen(open: boolean): void
  openIt(): void
  closeIt(): void
  /** Puts it where it belongs: under the control that opened it. */
  place(): void
}

export function usePopover(): Popover {
  const anchor = useRef<HTMLElement>(null)
  const popover = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  /**
   * Where it stands: under the control that opened it, or above it when there is no room
   * below. The CSS anchor API is Chromium's alone, so the place is measured and set here,
   * in the kit, which is the one place that may write a style.
   */
  const place = () => {
    const el = popover.current
    const from = anchor.current
    if (!el || !from) return
    const box = from.getBoundingClientRect()
    const height = el.getBoundingClientRect().height
    const below = box.bottom + height <= window.innerHeight
    el.style.setProperty(
      '--kit-anchor-top',
      `${below ? box.bottom : Math.max(0, box.top - height)}px`
    )
    el.style.setProperty('--kit-anchor-left', `${box.left}px`)
  }
  const openIt = () => {
    const el = popover.current
    if (!el) return
    el.showPopover()
    // The place is measured once the popover is open: before that it has no height.
    place()
  }
  const closeIt = () => {
    const el = popover.current
    if (el?.matches(':popover-open')) el.hidePopover()
  }
  return { anchor, popover, open, setOpen, openIt, closeIt, place }
}

/** The browser's own word for the popover's state, as React hears it. */
export const popoverState = (event: { newState: string }) => event.newState === 'open'
