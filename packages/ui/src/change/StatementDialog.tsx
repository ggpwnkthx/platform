import { Button, Code, Collapse, Group, List, ScrollArea, Stack, Table, Text } from '@mantine/core'
import { Code2 } from 'lucide-react'
import { useState } from 'react'
import { ToolButton } from '../ui/controls.tsx'
import { Dialog, DialogActions } from '../ui/Overlay.tsx'
import { Refusal } from '../ui/Page.tsx'
import { wordsOf } from '../ui/words.ts'
import { change, destructive, refusedAt, statementOf, usePending } from './change.ts'

/** A value as the statement's own words: nothing is a SQL NULL, not an empty cell. */
const shown = (value: unknown) => (value === null || value === undefined ? 'NULL' : wordsOf(value))

/**
 * How many statements a change shows before the rest are asked for: enough to see what runs,
 * and few enough to read. A file of a thousand rows comes to a thousand statements, and the
 * reader who wants to read one of them is not made to scroll past all the others.
 */
const SHOWN = 5

/** The one dialog every write passes through: what it does in words, the statements, and the answer. */
export function StatementDialog() {
  const pending = usePending()
  // Each change is drawn afresh: what was chosen of the last one is not the next one's.
  return <Change key={pending?.title} pending={pending} />
}

function Change({ pending }: { pending: ReturnType<typeof usePending> }) {
  const statements = (pending?.statements ?? []).map(statementOf)
  const said = pending?.said ?? []
  // The SQL is open where nothing is said of the change in words, and where the change takes
  // something away; elsewhere it is one click away, and stays as the reader last chose it
  // while this dialog is open.
  const [open, setOpen] = useState(pending?.showSql ?? false)
  // The rest of a long list of statements, when the reader asks for them.
  const [all, setAll] = useState(false)
  const refused = refusedAt(pending?.error)
  const named = refused === undefined ? undefined : pending?.name?.(refused)
  const sql = (
    <ScrollArea.Autosize mah="50vh">
      <Stack gap="xs">
        {(all ? statements : statements.slice(0, SHOWN)).map((one, at) => (
          <Stack gap={4} key={`${at}:${one.sql}`}>
            <Code block aria-label="Statement">
              {one.sql}
            </Code>
            {!!one.parameters?.length && (
              <Table withTableBorder fz="xs" aria-label="Values">
                <Table.Tbody>
                  {one.parameters.map((value, n) => (
                    <Table.Tr key={`${n}:${shown(value)}`}>
                      <Table.Td w={48}>${n + 1}</Table.Td>
                      <Table.Td ff="monospace">{shown(value)}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            )}
          </Stack>
        ))}
        {statements.length > SHOWN && !all && (
          <ToolButton onClick={() => setAll(true)}>
            Show all {statements.length.toLocaleString('en-US')} statements
          </ToolButton>
        )}
      </Stack>
    </ScrollArea.Autosize>
  )
  return (
    <Dialog opened={!!pending} title={pending?.title} onClose={change.cancel} zIndex={400}>
      <Stack gap="sm">
        <Text size="sm" c="dimmed">
          {statements.length === 1
            ? `This statement ${pending?.ran ? 'ran' : 'runs'}`
            : `These ${statements.length} statements ${pending?.ran ? 'ran' : 'run'}`}{' '}
          as you, in one transaction.
          {refused !== undefined &&
            ` The ${refused + 1}${
              statements.length > 1 ? ` of ${statements.length}` : ''
            } was refused${named ? ` (${named})` : ''}, and nothing was written.`}
        </Text>
        {said.length > 0 && (
          <List size="sm" spacing="xs" aria-label="What the change does">
            {said.map((line) => (
              <List.Item key={line}>{line}</List.Item>
            ))}
          </List>
        )}
        {said.length > 0 && !pending?.showSql ? (
          <>
            <Group>
              <ToolButton
                variant="subtle"
                leftSection={<Code2 size={14} />}
                aria-expanded={open}
                onClick={() => setOpen((o) => !o)}
              >
                {open ? 'Hide the SQL' : 'Show the SQL'}
              </ToolButton>
            </Group>
            <Collapse expanded={open}>{sql}</Collapse>
          </>
        ) : (
          sql
        )}
        {pending?.error ? <Refusal error={pending.error} /> : null}
        <DialogActions onClose={change.cancel} close={pending?.ran ? 'Close' : undefined}>
          {pending?.ran ? null : (
            <Button
              color={destructive(statements) ? 'red' : undefined}
              loading={pending?.running}
              onClick={() => void change.run()}
            >
              {pending?.verb ?? (said.length && !pending?.showSql ? 'Save' : 'Run')}
            </Button>
          )}
        </DialogActions>
      </Stack>
    </Dialog>
  )
}
