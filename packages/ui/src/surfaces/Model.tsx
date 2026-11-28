import { useParams } from '@tanstack/react-router'
import { Page } from '../kit/Page.tsx'
import { Tabs } from '../kit/tabs.tsx'
import { grants, policies } from '../definitions/access.ts'
import { columns } from '../definitions/columns.ts'
import { constraints } from '../definitions/constraints.ts'
import { tables, types } from '../definitions/kinds.ts'
import { objectGrants } from '../definitions/grants.ts'
import { routines, sequences, triggers, views } from '../definitions/objects.ts'
import { KindTable } from './Kind.tsx'

/**
 * The model: what a schema or a table holds, and what may be changed about it. Every kind
 * is the same surface — a table of them, and a form that says what it would do.
 */
export function Model() {
  const params = useParams({ strict: false }) as { schema?: string; table?: string }
  const schema = params.schema ?? ''
  const table = params.table
  const where = { schema, table }
  if (!table)
    return (
      <Page title={schema}>
        <Tabs
          tabs={[
            { said: 'Tables', body: <KindTable kind={tables} where={where} title="Tables" /> },
            { said: 'Types', body: <KindTable kind={types} where={where} title="Types" /> },
            { said: 'Views', body: <KindTable kind={views} where={where} title="Views" /> },
            {
              said: 'Routines',
              body: <KindTable kind={routines} where={where} title="Routines" />,
            },
            {
              said: 'Sequences',
              body: <KindTable kind={sequences} where={where} title="Sequences" />,
            },
            {
              said: 'Triggers',
              body: <KindTable kind={triggers} where={where} title="Triggers" />,
            },
            {
              said: 'Object grants',
              body: <KindTable kind={objectGrants} where={where} title="Object grants" />,
            },
          ]}
        />
      </Page>
    )
  return (
    <Page title={table}>
      <Tabs
        tabs={[
          { said: 'Columns', body: <KindTable kind={columns} where={where} title="Columns" /> },
          {
            said: 'Constraints and indexes',
            body: <KindTable kind={constraints} where={where} title="Constraints and indexes" />,
          },
          {
            said: 'Privileges',
            body: <KindTable kind={grants} where={where} title="Privileges" />,
          },
          {
            said: 'Policies',
            body: <KindTable kind={policies} where={where} title="Row policies" />,
          },
        ]}
      />
    </Page>
  )
}
