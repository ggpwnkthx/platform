import { useEffect, useRef, useState } from 'react'

/** How long a widget waits for its turn after the one before it. */
const GAP = 60

/**
 * How many of a board's widgets may draw their contents yet.
 *
 * A dashboard of charts reads each of them and mounts each drawing. One at a time, the page
 * stays answerable while it does, and a reader who wants nothing but the first widget has
 * it at once. A reader who asks for no motion has them all at once.
 */
export function useReveal(count: number): number {
  const [shown, setShown] = useState(0)
  const started = useRef(0)
  useEffect(() => {
    if (count <= 0) return
    const still =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    if (still) {
      started.current = count
      setShown(count)
      return
    }
    if (started.current === 0) {
      started.current = 1
      setShown(1)
    }
    const timer = setInterval(() => {
      if (started.current >= count) {
        clearInterval(timer)
        return
      }
      started.current += 1
      setShown(started.current)
    }, GAP)
    return () => clearInterval(timer)
  }, [count])
  return Math.min(shown, count)
}
