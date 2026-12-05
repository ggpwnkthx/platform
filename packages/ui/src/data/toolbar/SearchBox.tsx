import { TextInput } from '@mantine/core'
import { control } from '../../ui/controls.tsx'
import { useDebouncedCallback } from '@mantine/hooks'
import { useState } from 'react'

/** The words the list is searched for: written at once, asked for a moment later. */
export function SearchBox({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const [text, setText] = useState(value)
  const later = useDebouncedCallback(onChange, 350)
  return (
    <TextInput
      aria-label="Search"
      placeholder="Search…"
      {...control}
      w={220}
      value={text}
      onChange={(e) => {
        setText(e.currentTarget.value)
        later(e.currentTarget.value)
      }}
    />
  )
}
