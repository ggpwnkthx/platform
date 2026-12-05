import { Box, NavLink, ScrollArea, Stack, Text } from '@mantine/core'
import { Eye, Table2 } from 'lucide-react'
import type { ReactNode } from 'react'

/**
 * The pane beside a page: the control at its head, which stays, and what is listed under
 * it, which scrolls. It is the frame's own element, so the panes beside the rows and beside
 * the administration are one thing drawn twice: parts under small headings that stay at the
 * top of the scroll, a link to a row in each, and what belongs to a link set in under it by
 * the same step.
 */
export const Pane = ({ head, children }: { head?: ReactNode; children: ReactNode }) => (
  <nav aria-label="Pane">
    {head && <div className="pane-head">{head}</div>}
    <ScrollArea className="pane-scroll">
      <Stack gap="sm" p="sm">
        {children}
      </Stack>
    </ScrollArea>
  </nav>
)

/**
 * A part of a pane: what it lists, under a heading small enough to stay out of the way. The
 * heading stays at the top of the scroll while its own part goes under it, so that a long
 * list says which part it is in.
 */
export const PaneSection = ({ title, children }: { title: string; children: ReactNode }) => (
  <Stack gap={2} component="section" aria-label={title}>
    <Text className="pane-heading" size="xs" fw={600} c="dimmed" tt="uppercase" px="sm" pb={4}>
      {title}
    </Text>
    {children}
  </Stack>
)

/**
 * What a pane's link is current on: the address it names and those under it, whatever
 * search they carry, so that a list, a filtered list and a row of it all keep it lit; and
 * `itself`, for a link with addresses of its own under it. Every link of every pane is
 * given one of the two, so that no pane says it in its own words.
 */
export const paneLink = {
  under: { includeSearch: false },
  itself: { exact: true, includeSearch: false },
}

/**
 * Links folded away under a label until asked for: shown under it, set in. The label is
 * dimmed, for it is a fold and not one of the rows beside it.
 */
export const PaneFold = (props: { label: string; opened: boolean; children: ReactNode }) => (
  <NavLink
    component="button"
    className="pane-link"
    label={props.label}
    defaultOpened={props.opened}
    childrenOffset={0}
    c="dimmed"
  >
    <Stack gap={2} pl="md" pt={2}>
      {props.children}
    </Stack>
  </NavLink>
)

/** The mark beside a pane's link: quiet, for the heading above it says what the link is. */
const Mark = ({ children }: { children: ReactNode }) => (
  <Box c="dimmed" display="flex" aria-hidden>
    {children}
  </Box>
)

/** The mark of a table, and of a view: told apart in the same place on every row. */
export const TableMark = () => (
  <Mark>
    <Table2 size={14} />
  </Mark>
)
export const ViewMark = () => (
  <Mark>
    <Eye size={14} />
  </Mark>
)
