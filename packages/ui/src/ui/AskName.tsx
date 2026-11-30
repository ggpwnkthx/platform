import { Button, Group, Popover, Stack, TextInput } from '@mantine/core'
import { useState } from 'react'

/** A button that asks for one name, then hands it on: a new schema, a new layout. */
export function AskName(props: {
  label: string
  field: string
  onName: (name: string) => void
  variant?: string
}) {
  const [opened, setOpened] = useState(false)
  const [name, setName] = useState('')
  return (
    <Popover opened={opened} onChange={setOpened} trapFocus position="bottom-end" withArrow>
      <Popover.Target>
        <Button size="xs" variant={props.variant ?? 'default'} onClick={() => setOpened((o) => !o)}>
          {props.label}
        </Button>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="xs">
          <TextInput
            label={props.field}
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            data-autofocus
          />
          <Group justify="flex-end">
            <Button
              size="xs"
              disabled={!name.trim()}
              onClick={() => {
                setOpened(false)
                props.onName(name.trim())
                setName('')
              }}
            >
              Next
            </Button>
          </Group>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}
