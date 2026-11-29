import { useParams } from '@tanstack/react-router'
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
              body: (
                <KindTable kind={schemas} where={{ schema, name: schema }} title="Definition" />
              ),
            },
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
              said: 'Privileges',
              body: <KindTable kind={schemaPrivileges} where={where} title="Privileges" />,
            },
            {
              said: 'Object grants',
              body: <KindTable kind={objectGrants} where={where} title="Object grants" />,
            },
            {
              said: 'Metadata',
              body: <KindTable kind={metadata} where={where} title="Metadata" />,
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
          {
            said: 'Row security',
            body: <KindTable kind={rowSecurity} where={where} title="Row security" />,
          },
          { said: 'Links', body: <KindTable kind={links} where={where} title="Links" /> },
          { said: 'Metadata', body: <KindTable kind={metadata} where={where} title="Metadata" /> },
          {
            said: 'Definition',
            body: <KindTable kind={tables} where={where} title="Definition" />,
          },
        ]}
      />
    </Page>
  )
}
