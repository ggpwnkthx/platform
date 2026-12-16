import { TextInput, Title, UnstyledButton } from '@mantine/core'
import { Pencil } from 'lucide-react'
import { useState } from 'react'

/**
 * What a widget is called. Where it may be changed (`rename`), the name is a button that
 * opens an input in its place: Enter or leaving the input keeps what was written, Escape
 * leaves it as it was, and a name of nothing is not kept — a widget is named.
 *
 * It is drawn here, and not in the dashboard's own code, for the pencil that shows beside
 * the name is a rule of the theme's stylesheet (`dashboard-name-pencil`).
 */
export function WidgetName({ name, rename }: { name: string; rename?: (name: string) => void }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(name)
  if (!rename)
    return (
      <Title order={2} size="h4">
        {name}
      </Title>
    )
  const keep = () => {
    setEditing(false)
    const next = draft.trim()
    if (next && next !== name) rename(next)
    else setDraft(name)
  }
  if (editing)
    return (
      <TextInput
        autoFocus
        size="xs"
        aria-label={`The name of ${name}`}
        value={draft}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={keep}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            keep()
          }
          if (event.key === 'Escape') {
            event.preventDefault()
            setDraft(name)
            setEditing(false)
          }
        }}
      />
    )
  return (
    <Title order={2} size="h4" miw={0}>
      <UnstyledButton
        className="dashboard-name"
        aria-label={`Rename ${name}`}
        onClick={() => {
          setDraft(name)
          setEditing(true)
        }}
      >
        {name}
        <Pencil className="dashboard-name-pencil" size={12} aria-hidden />
      </UnstyledButton>
    </Title>
  )
}
