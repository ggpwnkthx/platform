import { DangerButton } from '../ui/controls.tsx'
import { dropSchemaStatement, schemaStatement } from '@platform/core'
import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { nameOf } from '../app/names.ts'
import { propose } from '../change/change.ts'
import { objectGrants, schemaGrants } from '../kinds/grants.ts'
import { KindTable } from '../kinds/KindTable.tsx'
import { routines, sequences, types, views } from '../kinds/objects.ts'
import { tables } from '../kinds/tables.ts'
import { triggers } from '../kinds/triggers.ts'
import { useSession } from '../session/session.ts'
import { AskName } from '../ui/AskName.tsx'
import { ToolButtonTo } from '../ui/links.tsx'
import { Page } from '../ui/Page.tsx'
import { Tabbed } from '../ui/Tabbed.tsx'
import { TableDrawer } from './TableDrawer.tsx'

/** A schema: what it holds, and who may reach it; a table chosen in it over the list. */
export function SchemaPage() {
  const { schema } = useParams({ from: '/admin/schemas/$schema' })
  const { table, part } = useSearch({ from: '/admin/schemas/$schema' })
  const navigate = useNavigate()
  const close = () =>
    void navigate({
      to: '/admin/schemas/$schema',
      params: { schema },
      search: (prev) => ({ ...prev, table: undefined, part: undefined }),
      replace: true,
    })
  const signed = useSession()
  const info = signed.catalog.schemas.find((s) => s.name === schema)
  const where = { schema }
  return (
    <Page full quiet title={nameOf(signed.presentations, schema)}>
      <Tabbed
        fill
        actions={
          <>
            <ToolButtonTo to="/admin/schemas/$schema/diagram" params={{ schema }}>
              Diagram
            </ToolButtonTo>
            {signed.identity.can_create_schema && (
              <AskName
                label="New schema"
                field="The new schema’s name"
                onName={(name) =>
                  propose({
                    title: `Make schema ${name}`,
                    statements: [schemaStatement(name)],
                    model: true,
                  })
                }
              />
            )}
            {info?.can_alter && (
              <DangerButton
                size="xs"
                onClick={() =>
                  propose({
                    title: `Remove schema ${schema}`,
                    statements: [dropSchemaStatement(schema)],
                    model: true,
                  })
                }
              >
                Remove schema
              </DangerButton>
            )}
          </>
        }
        tabs={[
          {
            value: 'tables',
            label: 'Tables',
            content: () => <KindTable kind={tables} where={where} fill quiet />,
          },
          {
            value: 'types',
            label: 'Types',
            content: () => <KindTable kind={types} where={where} fill quiet />,
          },
          {
            value: 'views',
            label: 'Views',
            content: () => <KindTable kind={views} where={where} fill quiet />,
          },
          {
            value: 'routines',
            label: 'Routines',
            content: () => <KindTable kind={routines} where={where} fill quiet />,
          },
          {
            value: 'sequences',
            label: 'Sequences',
            content: () => <KindTable kind={sequences} where={where} fill quiet />,
          },
          {
            value: 'triggers',
            label: 'Triggers',
            content: () => <KindTable kind={triggers} where={where} fill quiet />,
          },
          {
            value: 'privileges',
            label: 'Privileges',
            content: () => <KindTable kind={schemaGrants} where={where} fill quiet />,
          },
          {
            value: 'grants',
            label: 'Other grants',
            content: () => <KindTable kind={objectGrants} where={where} fill quiet />,
          },
        ]}
      />
      {table && <TableDrawer schema={schema} table={table} part={part} onClose={close} />}
    </Page>
  )
}
