import { ActionIcon, Button, Drawer, Group, Stack, Text, Title, Tooltip } from '@mantine/core'
import { describe } from '@platform/core'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { DataTable } from 'mantine-datatable'
import { useState } from 'react'
import { useRead } from '../app/read.ts'
import { propose, type Statements } from '../change/change.ts'
import { SchemaForm } from '../form/Form.tsx'
import { useSession } from '../session/session.ts'
import { Loaded } from '../ui/Page.tsx'
import type { Kind, Place } from './kind.ts'

/**
 * A kind, whole: the table of its rows, the action that makes one, the change and the
 * removal of each, and the form — every one of them a change shown as statements first.
 */
export function KindTable<Row, Form extends object>({
  kind,
  where,
}: {
  kind: Kind<Row, Form>
  where: Place
}) {
  const signed = useSession()
  const rows = useRead(['kind', kind.noun, where], (s) => kind.read(s.db, where, s))
  const [editing, setEditing] = useState<{ row?: Row } | null>(null)
  const may = kind.may ?? {}
  const actions = !!(kind.change || kind.remove)
  return (
    <Stack gap="xs">
      <Group justify="space-between" align="flex-end">
        <Stack gap={0}>
          <Title order={2} size="h4">
            {kind.title}
          </Title>
          {kind.note && (
            <Text size="sm" c="dimmed">
              {kind.note}
            </Text>
          )}
        </Stack>
        {kind.create && (may.create?.(where, signed) ?? true) && (
          <Button size="xs" leftSection={<Plus size={14} />} onClick={() => setEditing({})}>
            Add {kind.noun}
          </Button>
        )}
      </Group>
      <Loaded query={rows}>
        {(records) => (
          <DataTable<Row>
            aria-label={kind.title}
            withTableBorder
            striped
            highlightOnHover
            minHeight={records.length ? undefined : 120}
            noRecordsText={`No ${kind.noun} here`}
            records={records}
            idAccessor={(row) => kind.key(row)}
            columns={[
              ...kind.columns.map((column) => ({
                accessor: column.key,
                title: column.title,
                render: column.render,
              })),
              ...(actions
                ? [
                    {
                      accessor: '__actions',
                      title: '',
                      textAlign: 'right' as const,
                      render: (row: Row) => (
                        <Group gap={4} justify="flex-end" wrap="nowrap">
                          {kind.change && (may.change?.(row, signed) ?? true) && (
                            <Tooltip label={`Change ${kind.noun}`}>
                              <ActionIcon
                                variant="subtle"
                                aria-label={`Change ${kind.noun} ${kind.key(row)}`}
                                onClick={() => setEditing({ row })}
                              >
                                <Pencil size={14} />
                              </ActionIcon>
                            </Tooltip>
                          )}
                          {kind.remove && (may.remove?.(row, signed) ?? true) && (
                            <Tooltip label={`Remove ${kind.noun}`}>
                              <ActionIcon
                                variant="subtle"
                                color="red"
                                aria-label={`Remove ${kind.noun} ${kind.key(row)}`}
                                onClick={() =>
                                  propose({
                                    title: `Remove ${kind.noun} ${kind.key(row)}`,
                                    statements: kind.remove!(row, where),
                                    model: kind.model ?? true,
                                  })
                                }
                              >
                                <Trash2 size={14} />
                              </ActionIcon>
                            </Tooltip>
                          )}
                        </Group>
                      ),
                    },
                  ]
                : []),
            ]}
          />
        )}
      </Loaded>
      {editing && (
        <KindDrawer kind={kind} where={where} row={editing.row} onClose={() => setEditing(null)} />
      )}
    </Stack>
  )
}

function KindDrawer<Row, Form extends object>(props: {
  kind: Kind<Row, Form>
  where: Place
  row?: Row
  onClose: () => void
}) {
  const { kind, where, row } = props
  const signed = useSession()
  const [value, setValue] = useState<Form>(() => kind.draft?.(where, row) ?? ({} as Form))
  const form = kind.form?.(where, signed, row) ?? { schema: { type: 'object' } }
  let statements: Statements = []
  let problem: string | null = null
  try {
    statements = row
      ? (kind.change?.(value, row, where, signed) ?? [])
      : (kind.create?.(value, where, signed) ?? [])
  } catch (error) {
    problem = describe(error).title
  }
  const title = row ? `Change ${kind.noun} ${kind.key(row)}` : `Add ${kind.noun}`
  return (
    <Drawer opened onClose={props.onClose} title={title} position="right" size="lg">
      <Stack gap="md">
        <SchemaForm
          schema={form.schema}
          uiSchema={form.uiSchema}
          value={value}
          onChange={setValue}
        />
        {problem && (
          <Text size="sm" c="red" role="status">
            {problem}
          </Text>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={props.onClose}>
            Cancel
          </Button>
          <Button
            disabled={!!problem || !statements.length}
            onClick={() =>
              propose({ title, statements, model: kind.model ?? true, done: props.onClose })
            }
          >
            Review statements
          </Button>
        </Group>
      </Stack>
    </Drawer>
  )
}
