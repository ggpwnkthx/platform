import { Box, NavLink, ScrollArea, Stack, Text } from '@mantine/core'
import type { ReactNode } from 'react'

/**
 * What every pane is made of, so the panes beside the tables, the views and the
 * administration look alike: sections under small headings, one link to a row, and what
 * belongs to a link set in under it by the same step.
 */
export const PaneList = ({ children }: { children: ReactNode }) => (
  <ScrollArea h="100%">
    <Stack gap="md" p="sm">
      {children}
    </Stack>
  </ScrollArea>
)

export const PaneSection = ({ title, children }: { title: string; children: ReactNode }) => (
  <Stack gap={2} component="section" aria-label={title}>
    <Text size="xs" fw={700} c="dimmed" tt="uppercase" px="sm" pb={4}>
      {title}
    </Text>
    {children}
  </Stack>
)

/** Links that belong to the one above them: shown under it, set in. */
export const PaneIndent = ({ children }: { children: ReactNode }) => (
  <Stack gap={2} pl="md">
    {children}
  </Stack>
)

/** Links folded away under a label until asked for. */
export const PaneFold = (props: { label: string; opened: boolean; children: ReactNode }) => (
  <NavLink component="button" label={props.label} defaultOpened={props.opened} childrenOffset={0}>
    <Box pt={2}>
      <PaneIndent>{props.children}</PaneIndent>
    </Box>
  </NavLink>
)
