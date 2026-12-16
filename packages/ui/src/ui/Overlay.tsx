import { Box, Button, Drawer, Group, Modal, Stack, Tabs, Text } from '@mantine/core'
import type { ReactNode } from 'react'
import { useEscapeTop } from './layers.ts'

/**
 * A drawer over a list, for the one thing chosen in it: a role, a table, a row of a kind.
 * What is chosen is in the address, so the back button puts the list back. It says what it
 * is (its title), what it is for (its description) and what may be done with it (its
 * actions), and holds either tabs of its own or what it is given. Its own tabs are only the
 * drawer's; a page's own parts are in the address, and are listed by the pane beside it.
 */
export function Sheet(props: {
  title: string
  description?: ReactNode
  /** What may be done with it, beside what it is. */
  actions?: ReactNode
  onClose: () => void
  tabs?: { value: string; label: string; content: () => ReactNode }[]
  tab?: string
  size?: 'lg' | 'xl'
  /** Above what it may be opened from: a node's dialog is below a drawer opened from it. */
  zIndex?: number
  /**
   * What stands at the foot of the drawer, beside what scrolls: what is done with a form. A
   * drawer that has one is laid out around it; one without is as it was, and scrolls whole.
   */
  footer?: ReactNode
  children?: ReactNode
}) {
  useEscapeTop(props.onClose)
  const tabs = props.tabs ?? []
  const first = tabs.some((t) => t.value === props.tab) ? props.tab : tabs[0]?.value
  const contents = (
    <>
      {(props.description || props.actions) && (
        <Group justify="space-between" align="flex-start" wrap="nowrap">
          {props.description ? (
            <Text c="dimmed" size="sm">
              {props.description}
            </Text>
          ) : (
            <Box />
          )}
          {props.actions}
        </Group>
      )}
      {tabs.length > 0 ? (
        <Tabs defaultValue={first} keepMounted={false} className="tabs-fill">
          <Tabs.List mb="md">
            {tabs.map((t) => (
              <Tabs.Tab key={t.value} value={t.value}>
                {t.label}
              </Tabs.Tab>
            ))}
          </Tabs.List>
          {tabs.map((t) => (
            <Tabs.Panel key={t.value} value={t.value}>
              {t.content()}
            </Tabs.Panel>
          ))}
        </Tabs>
      ) : (
        props.children
      )}
    </>
  )
  return (
    <Drawer
      opened
      onClose={props.onClose}
      closeOnEscape={false}
      title={props.title}
      position="right"
      size={props.size ?? 'xl'}
      zIndex={props.zIndex}
      // A drawer with a foot holds what scrolls between its head and its foot, so that what
      // is done with a form is not scrolled to on a window that shows little of it. Only a
      // drawer that asks for one is laid out so: the rest keep the layout they are drawn in,
      // where a grid takes the width it is given and the drawer scrolls as a whole.
      styles={
        props.footer
          ? {
              content: { display: 'flex', flexDirection: 'column', overflow: 'hidden' },
              body: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 },
            }
          : undefined
      }
    >
      {props.footer ? (
        <>
          <Stack gap="md" flex={1} mih={0} pb="md" style={{ overflowY: 'auto' }}>
            {contents}
          </Stack>
          <Box pt="md" style={{ borderTop: '1px solid var(--platform-border)' }}>
            {props.footer}
          </Box>
        </>
      ) : (
        <Stack gap="md" h="100%">
          {contents}
        </Stack>
      )}
    </Drawer>
  )
}

/**
 * A dialog over everything, for the one thing that has to be answered before the page is
 * used again: the statements a write runs. It sits above the drawers, which may open it.
 */
export function Dialog(props: {
  title: ReactNode
  onClose: () => void
  /** Whether it is open: the one dialog of the interface is drawn whether it has anything to show or not. */
  opened?: boolean
  /** Above what it may be opened from: a drawer's own dialogs are below it. */
  zIndex?: number
  children: ReactNode
}) {
  useEscapeTop(props.onClose, props.opened ?? true)
  return (
    <Modal
      opened={props.opened ?? true}
      onClose={props.onClose}
      closeOnEscape={false}
      title={props.title}
      size="xl"
      zIndex={props.zIndex}
    >
      {props.children}
    </Modal>
  )
}

/**
 * A dialog over everything, for one thing shown as large as the page: a widget of a
 * dashboard at full screen. Escape closes it as it closes any dialog.
 */
export function Fullscreen(props: { title: ReactNode; onClose: () => void; children: ReactNode }) {
  useEscapeTop(props.onClose)
  return (
    <Modal opened onClose={props.onClose} closeOnEscape={false} title={props.title} fullScreen>
      {props.children}
    </Modal>
  )
}

/** The buttons at the foot of a dialog: the way out of it, and what is done in it. */
export const DialogActions = ({
  onClose,
  close,
  children,
}: {
  onClose: () => void
  /** What the way out says, where it leads nowhere: a dialog that shows what has run. */
  close?: string
  children: ReactNode
}) => (
  <Group justify="flex-end">
    <Button variant="default" onClick={onClose}>
      {close ?? 'Cancel'}
    </Button>
    {children}
  </Group>
)
