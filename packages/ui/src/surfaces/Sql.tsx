import { useState } from 'react'
import { textOf } from '../columns/values.ts'
import { useAsk } from '../data/sql.ts'
import { Button, Text } from '../kit/controls.tsx'
import { Check } from '../kit/check.tsx'
import { Grid } from '../kit/Grid.tsx'
import { Mono } from '../kit/marks.tsx'
import { Page } from '../kit/Page.tsx'
import { Refusal } from '../kit/said.tsx'
import { Note } from '../kit/text.tsx'
import { Block } from '../kit/values.tsx'

/**
 * The reader's own statement, run as the reader: PostgreSQL checks it as it checks every
 * other statement, and there is no sandbox. The statement is shown before it runs, because
 * the reader wrote it and can read it.
 */
export function Sql() {
  const [text, setText] = useState(
    "SELECT session_user, current_database() AS database, current_setting('server_version') AS server"
  )
  const [script, setScript] = useState(false)
  const asked = useAsk()
  const answer = asked.data
  const run = (explain?: 'plan' | 'analyze') => asked.mutate({ text, script, explain })
  return (
    <Page
      title="Ask the database"
      actions={
        <>
          <Button disabled={!text.trim() || script} onClick={() => run('plan')}>
            Explain
          </Button>
          <Button kind="primary" disabled={!text.trim()} onClick={() => run()}>
            Run
          </Button>
        </>
      }
    >
      <Text label="Statement" value={text} onChange={setText} rows={6} />
      <Check label="A script" value={script} onChange={(value) => setScript(value === true)} />
      <Note>
        One statement is run as you. A script is cut at its semicolons and run one statement at a
        time, in one transaction: if PostgreSQL refuses one, none of them is kept.
      </Note>
      <Refusal error={asked.error} />
      {answer ? (
        answer.plan ? (
          <Block>{answer.plan}</Block>
        ) : answer.rows.length ? (
          <Grid
            columns={answer.fields.map((name) => ({
              key: name,
              name,
              cell: (row: { at: number; row: Record<string, unknown> }) => (
                <Mono>{textOf(row.row[name])}</Mono>
              ),
            }))}
            rows={answer.rows.slice(0, 500).map((row, at) => ({ at, row }))}
            getKey={(row) => String(row.at)}
            gutter
          />
        ) : (
          <Note>
            {answer.command}: {answer.count} rows
            {answer.statements > 1 ? ` · ${answer.statements} statements` : ''}
          </Note>
        )
      ) : null}
      {answer?.notices.length ? <Note>{answer.notices.join(' · ')}</Note> : null}
    </Page>
  )
}
