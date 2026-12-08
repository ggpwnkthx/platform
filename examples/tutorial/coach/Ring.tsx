import { useEffect, useRef } from 'react'
import { type Aim, find } from './find.ts'

/** What a ring is drawn around: a fixed gap, in pixels, between the thing and the ring. */
const gap = 6

/**
 * The ring around what a step points at. It is drawn over the page and lets everything
 * through — a pointer lands on what is under it — so that the reader can use the very thing
 * it marks. It follows the thing as the page scrolls, as a dialog opens over it, and as the
 * layout moves, because it is placed afresh on every frame from where the thing is.
 */
export function Ring({ aim }: { aim?: Aim }) {
  const node = useRef<HTMLDivElement>(null)
  const wanted = useRef(aim)
  wanted.current = aim
  // The aim is read from the ref on every frame, so the ring follows one step to the next
  // without being drawn again.
  useEffect(() => {
    const ring = node.current
    if (!ring) return
    let found: Element | null = null
    let asked = 0
    let frame = 0
    let sought: Aim | undefined
    const draw = (time: number) => {
      const aim = wanted.current
      // The thing is looked for again when the step points somewhere else, and now and then
      // besides: a frame is for placing the ring, and a thing that has gone is noticed
      // within a moment.
      if (!aim) found = null
      else if (aim !== sought || !found?.isConnected || time - asked > 250) {
        found = find(aim)
        sought = aim
        asked = time
      }
      const box = found?.getBoundingClientRect()
      if (box && box.width + box.height > 0) {
        ring.style.transform = `translate(${box.left - gap}px, ${box.top - gap}px)`
        ring.style.width = `${box.width + gap * 2}px`
        ring.style.height = `${box.height + gap * 2}px`
        ring.style.opacity = '1'
      } else {
        ring.style.opacity = '0'
      }
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [])
  return <div ref={node} className="coach-ring" aria-hidden />
}
