import { List, Popover, Stack, Text, Title } from '@mantine/core'
import { HelpCircle } from 'lucide-react'
import { useState } from 'react'
import { useSaving } from '../session/settings.ts'
import { ToolButton } from '../ui/controls.tsx'
import { useEscapePopover } from '../ui/layers.ts'
import { AnchorTo } from '../ui/links.tsx'

/**
 * How the lists work, in the words a reader of spreadsheets would use for them: what a
 * click, a paste and a key do, where a change waits, and where the SQL is. It says what is
 * done, and leaves what each control is to the page it is on.
 */
export function Help() {
  const [opened, setOpened] = useState(false)
  const immediate = useSaving()
  useEscapePopover(opened, () => setOpened(false))
  return (
    <Popover opened={opened} onChange={setOpened} position="bottom-end" width={400} shadow="md">
      <Popover.Target>
        <ToolButton leftSection={<HelpCircle size={14} />} onClick={() => setOpened((o) => !o)}>
          Help
        </ToolButton>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="sm">
          <Title order={2} size="h5">
            Working a list
          </Title>
          <List size="sm" spacing={4}>
            <List.Item>
              <Text span fw={600}>
                Click a cell
              </Text>{' '}
              to write in it, where you may. Enter finishes it, Escape leaves it.
            </List.Item>
            <List.Item>
              The{' '}
              <Text span fw={600}>
                empty row at the end
              </Text>{' '}
              makes a new row.
            </List.Item>
            <List.Item>
              <Text span fw={600}>
                Paste
              </Text>{' '}
              a block copied from a spreadsheet: it spreads over the rows and columns it covers.
            </List.Item>
            <List.Item>
              <Text span fw={600}>
                Shift-click
              </Text>
              , or shift and the arrow keys, chooses cells. The bar under the grid sums them, and
              Delete empties them.
            </List.Item>
            <List.Item>
              <Text span fw={600}>
                Ctrl+Z
              </Text>{' '}
              takes a change back;{' '}
              <Text span fw={600}>
                Ctrl+Y
              </Text>{' '}
              makes it again.
            </List.Item>
            <List.Item>
              A{' '}
              <Text span fw={600}>
                column’s heading
              </Text>{' '}
              sorts by it, and holds a menu of what may be done to it.
            </List.Item>
            <List.Item>
              <Text span fw={600}>
                Ctrl+K
              </Text>{' '}
              finds a table, a page or a tool.
            </List.Item>
          </List>
          <Title order={2} size="h5">
            Saving
          </Title>
          <Text size="sm">
            {immediate
              ? 'A change is written as you make it, and may be taken back for a while afterwards. Removing rows still shows you what will run first.'
              : 'A change waits, marked in the grid, until you save it: you are shown what will change, in words and as SQL, and it runs when you say so. Changes on another table wait there, marked in the pane.'}
          </Text>
          <AnchorTo to="/settings" size="sm" onClick={() => setOpened(false)}>
            Choose how rows are saved
          </AnchorTo>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}
