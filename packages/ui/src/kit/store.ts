import { useCallback, useMemo, useState } from 'react'

/**
 * What a form holds: one object, and the way it changes. A field is bound by its name, and
 * every change is a copy, so the statements a change asks for are read from one place.
 */
export function useStore<T extends Record<string, unknown>>(initial: T) {
  const [values, setValues] = useState<T>(initial)
  const set = useCallback((name: string, value: unknown) => {
    setValues((was) => ({ ...was, [name]: value }))
  }, [])
  const reset = useCallback((next: T) => setValues(next), [])
  return useMemo(() => ({ values, set, reset }), [values, set, reset])
}

/** The value a field holds, as the form's own words: nothing said is nothing held. */
export const held = (values: Record<string, unknown>, name: string) => values[name]
