import { Drawer, Group, Stack, Tabs, Text } from '@mantine/core'
import { useWindowEvent } from '@mantine/hooks'
import type { ReactNode } from 'react'
import { useLayer } from './layers.ts'

/**
 * A drawer over a list, for the one thing chosen in it: a role, a table. What is chosen is in
 * the address, so the back button puts the list back. Its own tabs are only the drawer's.
 */
export function Layered(props: {
  title: string
  description: ReactNode
  /** What may be done with it, beside what it is. */
  actions?: ReactNode
  onClose: () => void
  tabs: { value: string; label: string; content: () => ReactNode }[]
  tab?: string
}) {
  const onTop = useLayer(true)
  // Escape closes only what is on top: a form or a statement opened from the drawer closes
  // alone. It is heard first, as a tooltip on the focused button keeps Escape to itself.
  useWindowEvent(
    'keydown',
    (event) => {
      if (event.key === 'Escape' && !event.isComposing && onTop(event)) props.onClose()
    },
    { capture: true }
  )
  const first = props.tabs.some((t) => t.value === props.tab) ? props.tab : props.tabs[0]?.value
  return (
    <Drawer
      opened
      onClose={props.onClose}
      closeOnEscape={false}
      title={props.title}
      position="right"
      size="xl"
    >
      <Stack gap="md">
        <Group justify="space-between" align="flex-start" wrap="nowrap">
          <Text c="dimmed" size="sm">
            {props.description}
          </Text>
          {props.actions}
        </Group>
        <Tabs defaultValue={first} keepMounted={false}>
          <Tabs.List mb="md">
            {props.tabs.map((t) => (
              <Tabs.Tab key={t.value} value={t.value}>
                {t.label}
              </Tabs.Tab>
            ))}
          </Tabs.List>
          {props.tabs.map((t) => (
            <Tabs.Panel key={t.value} value={t.value}>
              {t.content()}
            </Tabs.Panel>
          ))}
        </Tabs>
      </Stack>
    </Drawer>
  )
}
