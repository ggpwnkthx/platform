import {
  ActionIcon,
  Button,
  Group,
  Stack,
  Text,
  Title,
  Tooltip,
  VisuallyHidden,
} from '@mantine/core'
import { describe } from '@platform/core'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useNavigate } from '@tanstack/react-router'
import { type ReactNode, useState } from 'react'
import { useRead } from '../app/read.ts'
import { propose, type Statements } from '../change/change.ts'
import { Records } from '../data/Records.tsx'
import { SchemaForm } from '../form/Form.tsx'
import { useSession } from '../session/session.ts'
import { AnchorTo } from '../ui/links.tsx'
import { DangerIcon, ToolButton } from '../ui/controls.tsx'
import { DialogActions, Sheet } from '../ui/Overlay.tsx'
import { Loaded } from '../ui/Page.tsx'
import type { Kind, Place } from './kind.ts'

/**
 * A kind, whole: the table of its rows, the action that makes one, the change and the
 * removal of each, and the form — every one of them a change shown as statements first.
 */
export function KindTable<Row, Form extends object>({
  kind,
  where,
  fill,
  quiet,
  beside,
}: {
  kind: Kind<Row, Form>
  where: Place
  /** Takes the height its parent has left: the only list on its page. */
  fill?: boolean
  /** The pane beside it already says what it is: its heading takes no room. */
  quiet?: boolean
  /** What may be done on the page the list is on, beside what the list is. */
  beside?: ReactNode
}) {
  const signed = useSession()
  const rows = useRead(['kind', kind.noun, where], (s) => kind.read(s.db, where, s))
  const [editing, setEditing] = useState<{ row?: Row } | null>(null)
  const navigate = useNavigate()
  const open = kind.open
  const may = kind.may ?? {}
  const actions = !!(kind.change || kind.remove)
  return (
    <Stack gap="xs" flex={fill ? 1 : undefined} mih={fill ? 0 : undefined}>
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="md">
        <Stack gap={0} flex={1} miw={0}>
          {quiet ? (
            <VisuallyHidden>
              <Title order={2} size="h4">
                {kind.title}
              </Title>
            </VisuallyHidden>
          ) : (
            <Title order={2} size="h4">
              {kind.title}
            </Title>
          )}
          {kind.note && (
            <Text size="sm" c="dimmed">
              {kind.note}
            </Text>
          )}
        </Stack>
        {beside && (
          <Group gap="xs" wrap="nowrap">
            {beside}
          </Group>
        )}
      </Group>
      <Loaded query={rows}>
        {(records) => (
          <Records<Row>
            label={kind.title}
            remember={kind.noun}
            fill={fill}
            empty={`No ${kind.noun} here`}
            rows={records}
            rowKey={(row) => kind.key(row)}
            columns={kind.columns}
            // The first cell of a row with a page is a real link: it is reached by the
            // keyboard and opened in a new tab like any other.
            first={
              open
                ? (row, content) => (
                    <AnchorTo {...open(row)} size="sm">
                      {content}
                    </AnchorTo>
                  )
                : undefined
            }
            onOpen={open ? (row) => void navigate(open(row)) : undefined}
            tools={
              kind.create &&
              (may.create?.(where, signed) ?? true) && (
                <ToolButton
                  variant="filled"
                  leftSection={<Plus size={14} />}
                  onClick={() => setEditing({})}
                >
                  Add {kind.noun}
                </ToolButton>
              )
            }
            actions={
              actions
                ? {
                    width: 76,
                    render: (row) => (
                      <Group gap={4} wrap="nowrap" h="100%" align="center">
                        {kind.change && (may.change?.(row, signed) ?? true) && (
                          <Tooltip label={`Change ${kind.noun}`}>
                            <ActionIcon
                              size="sm"
                              aria-label={`Change ${kind.noun} ${kind.key(row)}`}
                              onClick={() => setEditing({ row })}
                            >
                              <Pencil size={14} />
                            </ActionIcon>
                          </Tooltip>
                        )}
                        {kind.remove && (may.remove?.(row, signed) ?? true) && (
                          <Tooltip label={`Remove ${kind.noun}`}>
                            <DangerIcon
                              size="sm"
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
                            </DangerIcon>
                          </Tooltip>
                        )}
                      </Group>
                    ),
                  }
                : undefined
            }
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
    <Sheet title={title} onClose={props.onClose} size="lg">
      <SchemaForm schema={form.schema} uiSchema={form.uiSchema} value={value} onChange={setValue} />
      {problem && (
        <Text size="sm" c="red" role="status">
          {problem}
        </Text>
      )}
      <DialogActions onClose={props.onClose}>
        <Button
          disabled={!!problem || !statements.length}
          onClick={() =>
            propose({ title, statements, model: kind.model ?? true, done: props.onClose })
          }
        >
          Review statements
        </Button>
      </DialogActions>
    </Sheet>
  )
}
