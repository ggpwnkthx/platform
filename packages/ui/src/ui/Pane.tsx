import { Box, NavLink, ScrollArea, Stack, Text } from '@mantine/core'
import { Eye } from 'lucide-react'
import type { ReactNode } from 'react'

/**
 * What every pane is made of, so the panes beside the rows and the administration look
 * alike: sections under small headings, one link to a row, and what belongs to a link set
 * in under it by the same step.
 */
export const PaneList = ({ children }: { children: ReactNode }) => (
  <ScrollArea h="100%">
    <Stack gap="md" p="sm">
      {children}
    </Stack>
  </ScrollArea>
)

/** A section of a pane: what it lists, under a heading small enough to stay out of the way. */
export const PaneSection = ({ title, children }: { title: string; children: ReactNode }) => (
  <Stack gap={2} component="section" aria-label={title}>
    <Text size="xs" fw={600} c="dimmed" tt="uppercase" px="sm" pb={4}>
      {title}
    </Text>
    {children}
  </Stack>
)

/**
 * The mark a view is listed by. It says nothing the heading above it has not said; it is
 * there so that a list scrolled past its heading still tells a view from a table.
 */
export const ViewMark = () => (
  <Box c="dimmed" display="flex" aria-hidden>
    <Eye size={14} />
  </Box>
)

/** Links that belong to the one above them: shown under it, set in. */
const PaneIndent = ({ children }: { children: ReactNode }) => (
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
