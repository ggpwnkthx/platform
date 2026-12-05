import { ActionIcon, Button, Group, Menu, Text } from '@mantine/core'
import { ident, type LayoutRow, layoutRemoveStatement, layoutStatement } from '@platform/core'
import { Trash2 } from 'lucide-react'
import type { ListSearch } from '../../app/router.tsx'
import { propose } from '../../change/change.ts'
import { AskName } from '../../ui/AskName.tsx'
import type { Table } from '../table.ts'

/** A table's saved layouts: each a row of platform.layouts, saved and removed as shown statements. */
export function LayoutsMenu(props: {
  t: Table
  layouts: LayoutRow[]
  search: ListSearch
  onApply: (layout: LayoutRow) => void
  me: string
}) {
  const relation = ident(props.t.schema, props.t.table)
  const definition = {
    columns: props.search.view?.columns ?? [],
    filter: props.search.filter ?? { groups: [] },
    sort: props.search.sort ?? [],
    ...(props.search.group ? { group: { column: props.search.group } } : {}),
  }
  return (
    <Group gap={4}>
      <Menu position="bottom-start">
        <Menu.Target>
          <Button size="xs" variant="default">
            Layouts{props.layouts.length ? ` (${props.layouts.length})` : ''}
          </Button>
        </Menu.Target>
        <Menu.Dropdown>
          {props.layouts.length === 0 && <Menu.Label>No saved layout</Menu.Label>}
          {props.layouts.map((layout) => (
            <Menu.Item
              key={layout.id}
              onClick={() => props.onApply(layout)}
              rightSection={
                layout.created_by === props.me && (
                  <ActionIcon
                    size="xs"
                    variant="subtle"
                    color="red"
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
                  </ActionIcon>
                )
              }
            >
              {layout.name}{' '}
              <Text span size="xs" c="dimmed">
                {layout.shared_with ? `shared with ${layout.shared_with}` : 'yours'}
              </Text>
            </Menu.Item>
          ))}
        </Menu.Dropdown>
      </Menu>
      <AskName
        label="Save layout"
        field="Layout name"
        onName={(name) =>
          propose({
            title: `Save layout ${name}`,
            statements: [
              layoutStatement(relation, { name, kind: props.search.kind ?? 'grid', definition }),
            ],
          })
        }
      />
    </Group>
  )
}
