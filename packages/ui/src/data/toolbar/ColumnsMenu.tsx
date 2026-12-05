import { Button, Checkbox, Group, Menu } from '@mantine/core'
import { Columns3 } from 'lucide-react'
import type { Arranged } from '../../ui/arrange.ts'
import type { Field } from '../records.ts'

/** Which columns the list shows, and which of them stay when it is scrolled across. */
export function ColumnsMenu({
  fields,
  arranged,
  onChange,
}: {
  fields: Field[]
  arranged: Arranged[]
  onChange: (next: Arranged[]) => void
}) {
  const hidden = arranged.filter((a) => a.hidden).length
  return (
    <Menu closeOnItemClick={false} position="bottom-start">
      <Menu.Target>
        <Button size="xs" variant="default" leftSection={<Columns3 size={14} />}>
          Columns {hidden ? `(${arranged.length - hidden} of ${arranged.length})` : ''}
        </Button>
      </Menu.Target>
      <Menu.Dropdown mah={420}>
        {arranged.map((a) => (
          <Menu.Item key={a.column}>
            <Group gap="xs" justify="space-between" wrap="nowrap">
              <Checkbox
                size="xs"
                label={fields.find((c) => c.name === a.column)?.label ?? a.column}
                checked={!a.hidden}
                onChange={(e) =>
                  onChange(
                    arranged.map((x) =>
                      x.column === a.column ? { ...x, hidden: !e.currentTarget.checked } : x
                    )
                  )
                }
              />
              <Checkbox
                size="xs"
                aria-label={`Pin ${a.column}`}
                label="pin"
                checked={!!a.frozen}
                onChange={(e) =>
                  onChange(
                    arranged.map((x) =>
                      x.column === a.column ? { ...x, frozen: e.currentTarget.checked } : x
                    )
                  )
                }
              />
            </Group>
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  )
}
