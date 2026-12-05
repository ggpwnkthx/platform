import { Box, Group, NavLink, ScrollArea, Stack, Text } from '@mantine/core'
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

/** A section of a pane: what it lists, and how many there are of it. */
export const PaneSection = ({
  title,
  count,
  children,
}: {
  title: string
  count?: number
  children: ReactNode
}) => (
  <Stack gap={2} component="section" aria-label={title}>
    <Group justify="space-between" wrap="nowrap" px="sm" pb={4}>
      <Text size="xs" fw={700} c="dimmed" tt="uppercase">
        {title}
      </Text>
      {count !== undefined && (
        <Text size="xs" c="dimmed">
          {count}
        </Text>
      )}
    </Group>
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
