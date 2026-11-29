import { useParams, useSearch } from '@tanstack/react-router'
import { Page } from '../kit/Page.tsx'
import { Tabs } from '../kit/tabs.tsx'
import { grants } from '../definitions/access.ts'
import { policies } from '../definitions/policies.ts'
import { rowSecurity } from '../definitions/row-security.ts'
import { columns } from '../definitions/columns.ts'
import { constraints } from '../definitions/constraints.ts'
import { tables } from '../definitions/tables.ts'
import { objectGrants } from '../definitions/grants.ts'
import { links } from '../definitions/links.ts'
import { metadata } from '../definitions/metadata.ts'
import { routines, sequences, triggers, views } from '../definitions/objects.ts'
import { types } from '../definitions/types.ts'
import { schemaPrivileges, schemas } from '../definitions/schema.ts'
import { KindTable } from './Kind.tsx'

/**
 * The model: what a schema or a table holds, and what may be changed about it. Every kind
 * is the same surface — a table of them, and a form that says what it would do.
 */
export function Model() {
  const params = useParams({ strict: false }) as { schema?: string; table?: string }
  // The column the reader asked for, from the column's own menu in the grid.
  const search = useSearch({ strict: false }) as { column?: string }
  const schema = params.schema ?? ''
  const table = params.table
  const where = { schema, table }
  if (!table)
    return (
      <Page title={schema}>
        <Tabs
          tabs={[
            {
              said: 'Definition',
              body: <KindTable kind={schemas} where={{ schema, name: schema }} />,
            },
            { said: 'Tables', body: <KindTable kind={tables} where={where} /> },
            { said: 'Types', body: <KindTable kind={types} where={where} /> },
            { said: 'Views', body: <KindTable kind={views} where={where} /> },
            {
              said: 'Routines',
              body: <KindTable kind={routines} where={where} />,
            },
            {
              said: 'Sequences',
              body: <KindTable kind={sequences} where={where} />,
            },
            {
              said: 'Triggers',
              body: <KindTable kind={triggers} where={where} />,
            },
            {
              said: 'Privileges',
              body: <KindTable kind={schemaPrivileges} where={where} />,
            },
            {
              said: 'Object grants',
              body: <KindTable kind={objectGrants} where={where} />,
            },
            {
              said: 'Metadata',
              body: <KindTable kind={metadata} where={where} />,
            },
          ]}
        />
      </Page>
    )
  return (
    <Page title={table}>
      <Tabs
        tabs={[
          {
            said: 'Columns',
            body: <KindTable kind={columns} where={where} open={search.column} />,
          },
          {
            said: 'Constraints and indexes',
            body: <KindTable kind={constraints} where={where} />,
          },
          {
            said: 'Privileges',
            body: <KindTable kind={grants} where={where} />,
          },
          {
            said: 'Policies',
            body: <KindTable kind={policies} where={where} />,
          },
          {
            said: 'Row security',
            body: <KindTable kind={rowSecurity} where={where} />,
          },
          { said: 'Links', body: <KindTable kind={links} where={where} /> },
          { said: 'Metadata', body: <KindTable kind={metadata} where={where} /> },
          {
            said: 'Definition',
            body: <KindTable kind={tables} where={where} />,
          },
        ]}
      />
    </Page>
  )
}
