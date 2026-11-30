import { Alert, Badge, Button, Code, Group, Stack, Text } from '@mantine/core'
import { type Result, script } from '@platform/core'
import { DataTable } from 'mantine-datatable'
import { useMemo, useState } from 'react'
import { useSession } from '../session/session.ts'
import { Page, Refusal } from '../ui/Page.tsx'
import { SqlEditor } from '../ui/SqlEditor.tsx'

type Answer = { results: Result[] } | { error: unknown } | null

/**
 * One script, as the reader, on a login of its own. PostgreSQL splits it into statements
 * and runs them as one transaction: a refusal undoes all of them.
 */
export function SqlPage() {
  const signed = useSession()
  const [text, setText] = useState('SELECT current_user, now();')
  const [answer, setAnswer] = useState<Answer>(null)
  const [busy, setBusy] = useState(false)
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
          ? await signed.db.own((db) => script(db, text), { atomic: true })
          : await signed.db.own(
              async (db) => [
                await db.query(
                  `EXPLAIN (${how === 'analyze' ? 'ANALYZE, ' : ''}FORMAT TEXT) ${body}`
                ),
              ],
              { undo: how === 'analyze' }
            )
      setAnswer({ results })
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
                <Badge variant="light">{result.command}</Badge>
                <Text size="sm" c="dimmed">
                  {result.fields.length
                    ? `${result.rows.length} rows`
                    : `${result.rowCount ?? 0} rows changed`}
                </Text>
              </Group>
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
                <DataTable
                  aria-label={`Rows of statement ${at + 1}`}
                  withTableBorder
                  striped
                  maxHeight={420}
                  records={result.rows.map((row, i) => ({ ...row, __row: i }))}
                  idAccessor="__row"
                  columns={result.fields.map((f) => ({
                    accessor: f.name,
                    title: f.name,
                    render: (row: Record<string, unknown>) => {
                      const v = row[f.name]
                      return v === null || v === undefined ? (
                        <Text span c="dimmed">
                          NULL
                        </Text>
                      ) : typeof v === 'object' ? (
                        JSON.stringify(v)
                      ) : (
                        String(v)
                      )
                    },
                  }))}
                />
              ) : null}
            </Stack>
          ))}
        </Stack>
      )}
    </Page>
  )
}
