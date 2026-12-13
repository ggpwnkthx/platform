import { Button, Menu, Stack, Text, TextInput } from '@mantine/core'
import { DangerIcon, ToolButton } from '../../ui/controls.tsx'
import { ident, type LayoutRow, layoutRemoveStatement, layoutStatement } from '@platform/core'
import { BookmarkPlus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { ListSearch } from '../../app/router.tsx'
import { propose } from '../../change/change.ts'
import { Dialog, DialogActions } from '../../ui/Overlay.tsx'
import type { Table } from '../table.ts'

/**
 * A table's saved layouts: each a row of platform.layouts, saved and removed as shown
 * statements. The list as it is now — its columns, filter, sort and grouping — is saved
 * under a name the reader gives it, from the same menu.
 */
export function LayoutsMenu(props: {
  t: Table
  layouts: LayoutRow[]
  search: ListSearch
  onApply: (layout: LayoutRow) => void
  me: string
}) {
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  const relation = ident(props.t.schema, props.t.table)
  const definition = {
    columns: props.search.view?.columns ?? [],
    filter: props.search.filter ?? { groups: [] },
    sort: props.search.sort ?? [],
    ...(props.search.group ? { group: { column: props.search.group } } : {}),
  }
  const save = () => {
    setNaming(false)
    propose({
      title: `Save layout ${name.trim()}`,
      statements: [
        layoutStatement(relation, {
          name: name.trim(),
          kind: props.search.kind ?? 'grid',
          definition,
        }),
      ],
    })
    setName('')
  }
  return (
    <>
      <Menu position="bottom-start">
        <Menu.Target>
          <ToolButton>Layouts{props.layouts.length ? ` (${props.layouts.length})` : ''}</ToolButton>
        </Menu.Target>
        <Menu.Dropdown>
          {props.layouts.length === 0 && <Menu.Label>No saved layout</Menu.Label>}
          {props.layouts.map((layout) => (
            <Menu.Item
              key={layout.id}
              onClick={() => props.onApply(layout)}
              rightSection={
                layout.created_by === props.me && (
                  <DangerIcon
                    size="xs"
                    aria-label={`Remove layout ${layout.name}`}
                    onClick={(e) => {
                      e.stopPropagation()
                      propose({
                        title: `Remove layout ${layout.name}`,
                        statements: [layoutRemoveStatement(layout.id, layout.version)],
                      })
                    }}
                  >
                    <Trash2 size={12} />
                  </DangerIcon>
                )
              }
            >
              {layout.name}{' '}
              <Text span size="xs" c="dimmed">
                {layout.shared_with ? `shared with ${layout.shared_with}` : 'yours'}
              </Text>
            </Menu.Item>
          ))}
          <Menu.Divider />
          <Menu.Item leftSection={<BookmarkPlus size={14} />} onClick={() => setNaming(true)}>
            Save this layout…
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>
      {naming && (
        <Dialog title="Save this layout" onClose={() => setNaming(false)}>
          <Stack gap="sm">
            <Text size="sm" c="dimmed">
              The columns, the filter, the order and the grouping of this list are saved under the
              name you give, as a layout you can come back to.
            </Text>
            <TextInput
              label="Layout name"
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
              data-autofocus
              onKeyDown={(event) => {
                if (event.key === 'Enter' && name.trim()) save()
              }}
            />
            <DialogActions onClose={() => setNaming(false)}>
              <Button disabled={!name.trim()} onClick={save}>
                Save
              </Button>
            </DialogActions>
          </Stack>
        </Dialog>
      )}
    </>
  )
}
