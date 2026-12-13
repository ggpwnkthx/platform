import { TextInput } from '@mantine/core'
import { control } from '../../ui/controls.tsx'
import { useDebouncedCallback } from '@mantine/hooks'
import { useEffect, useState } from 'react'

/**
 * The words the list is searched for: written at once, asked for a moment later. The box
 * says what it looks in, for a search of a table looks in some of its columns and not others.
 */
export function SearchBox({
  value,
  onChange,
  hint,
}: {
  value: string
  onChange: (value: string) => void
  hint?: string
}) {
  const [text, setText] = useState(value)
  const later = useDebouncedCallback(onChange, 350)
  // What is searched for may change elsewhere — a layout, the address — and comes back here.
  useEffect(() => setText(value), [value])
  return (
    <TextInput
      aria-label="Search"
      placeholder={hint ? `Search ${hint}` : 'Search…'}
      {...control}
      w={200}
      value={text}
      onChange={(e) => {
        setText(e.currentTarget.value)
        later(e.currentTarget.value)
      }}
    />
  )
}
