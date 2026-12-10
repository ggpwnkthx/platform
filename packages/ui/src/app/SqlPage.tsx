import { Alert, Anchor, Badge, Button, Code, Group, Stack, Text } from '@mantine/core'
import { answers, type Result } from '@platform/core'
import { Link } from '@tanstack/react-router'
import { memo, useMemo, useState } from 'react'
import { exportRows } from '../data/export.tsx'
import { type Signed, useSession } from '../session/session.ts'
import { useRowsHeld } from '../session/settings.ts'
import { Records } from '../data/Records.tsx'
import { ToolButton } from '../ui/controls.tsx'
import { Page, Refusal } from '../ui/Page.tsx'
import { SqlEditor } from '../ui/SqlEditor.tsx'

type Answer = { results: Result[]; text: string } | { error: unknown } | null

/**
 * One script, as the reader, on a login of its own. PostgreSQL splits it into statements
 * and runs them as one transaction: a refusal undoes all of them.
 *
 * An answer is held as far as the rows a list holds (the reader's setting). One statement
 * that reads is read through a cursor, so a longer answer is given as its first rows and the
 * rest are never sent; it was not run to its end, so the transaction is undone. Every row of
 * it goes to a file instead, read a batch at a time.
 */
export function SqlPage() {
  const signed = useSession()
  const [text, setText] = useState('SELECT current_user, now();')
  const [answer, setAnswer] = useState<Answer>(null)
  const [busy, setBusy] = useState(false)
  const held = useRowsHeld()
  // Completion knows the tables and columns the reader may reach.
  const schema = useMemo(() => {
    const out: Record<string, string[]> = {}
    for (const c of signed.catalog.columns) {
      const key = `${c.schema}.${c.table}`
      out[key] = [...(out[key] ?? []), c.name]
    }
    return out
  }, [signed.catalog])
  const go = async (how: 'run' | 'explain' | 'analyze') => {
    setBusy(true)
    try {
      const body = text.trim().replace(/;\s*$/, '')
      const results =
        how === 'run'
          ? await signed.db.own((db) => answers(db, text, held), {
              atomic: true,
              undo: (read) => read.some((result) => result.more),
            })
          : await signed.db.own(
              async (db) => [
                await db.query(
                  `EXPLAIN (${how === 'analyze' ? 'ANALYZE, ' : ''}FORMAT TEXT) ${body}`
                ),
              ],
              { undo: how === 'analyze' }
            )
      setAnswer({ results, text })
    } catch (error) {
      setAnswer({ error })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Page title="SQL" description="Runs as you, with your rights. Ctrl+Enter runs it.">
      <SqlEditor
        label="SQL"
        value={text}
        onChange={setText}
        onRun={() => void go('run')}
        schema={schema}
      />
      <Group gap="xs">
        <Button loading={busy} onClick={() => void go('run')}>
          Run
        </Button>
        <Button variant="default" disabled={busy} onClick={() => void go('explain')}>
          Explain
        </Button>
        <Button variant="default" disabled={busy} onClick={() => void go('analyze')}>
          Explain and measure
        </Button>
      </Group>
      {answer && 'error' in answer && <Refusal error={answer.error} />}
      {answer && 'results' in answer && (
        <Stack gap="lg">
          {answer.results.map((result, at) => (
            <Stack gap={6} key={`${at}:${result.command}`}>
              <Group gap="xs">
                <Badge>{result.command}</Badge>
                <Text size="sm" c="dimmed">
                  {!result.fields.length
                    ? `${result.rowCount ?? 0} rows changed`
                    : result.more
                      ? `The first ${result.rows.length.toLocaleString('en-US')} rows`
                      : `${result.rows.length.toLocaleString('en-US')} rows`}
                </Text>
              </Group>
              {result.more && <Longer signed={signed} text={answer.text} held={held} />}
              {(result.notices ?? []).map((n, i) => (
                <Alert
                  key={`${i}:${n.message}`}
                  color={n.severity === 'WARNING' ? 'orange' : 'gray'}
                  title={n.severity}
                >
                  {n.message}
                </Alert>
              ))}
              {result.fields.length === 1 && result.fields[0]!.name === 'QUERY PLAN' ? (
                <Code block>{result.rows.map((r) => String(r['QUERY PLAN'])).join('\n')}</Code>
              ) : result.fields.length > 0 ? (
                <Rows result={result} at={at} />
              ) : null}
            </Stack>
          ))}
        </Stack>
      )}
    </Page>
  )
}

/**
 * The rows of one answer, in a grid. They are numbered once, when the answer comes: the page
 * is drawn again at every letter typed above them, and the rows are the same rows.
 */
const Rows = memo(function Rows({ result, at }: { result: Result; at: number }) {
  const rows = useMemo(() => result.rows.map((row, i) => ({ ...row, __row: i })), [result.rows])
  const columns = useMemo(
    () =>
      [...new Set(result.fields.map((f) => f.name))].map((name) => ({ key: name, title: name })),
    [result.fields]
  )
  return (
    <Records<Record<string, unknown>>
      label={`Rows of statement ${at + 1}`}
      empty="No rows"
      nothing="NULL"
      rows={rows}
      rowKey={(row) => String(row.__row)}
      columns={columns}
    />
  )
})

/** What is said of an answer longer than a list holds, and the way to every row of it. */
function Longer({ signed, text, held }: { signed: Signed; text: string; held: number }) {
  return (
    <Alert color="orange" title="The answer is longer than a list holds" role="status">
      <Stack gap="xs" align="flex-start">
        <Text size="sm">
          These are its first {held.toLocaleString('en-US')} rows, and the search, the filter, the
          sort and the CSV of the rows below work on these alone. The statement was not read to its
          end, so it was undone: nothing it wrote was kept. Ask for fewer rows with a LIMIT or a
          narrower WHERE, export every row to a file, or raise the number a list holds in{' '}
          <Anchor component={Link} to="/settings" size="sm">
            your settings
          </Anchor>
          .
        </Text>
        <ToolButton onClick={() => void exportRows(signed, 'answer.csv', { sql: text })}>
          Export every row as CSV
        </ToolButton>
      </Stack>
    </Alert>
  )
}
