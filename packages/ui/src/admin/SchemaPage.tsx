import { Button } from '@mantine/core'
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
import { ButtonTo } from '../ui/links.tsx'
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
    <Page
      full
      title={nameOf(signed.presentations, schema)}
      description={`Schema ${schema}, owned by ${info?.owner ?? 'a role you may not see'}.`}
      actions={
        <>
          <ButtonTo
            to="/admin/schemas/$schema/diagram"
            params={{ schema }}
            variant="default"
            size="xs"
          >
            Diagram
          </ButtonTo>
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
            <Button
              size="xs"
              color="red"
              variant="light"
              onClick={() =>
                propose({
                  title: `Remove schema ${schema}`,
                  statements: [dropSchemaStatement(schema)],
                  model: true,
                })
              }
            >
              Remove schema
            </Button>
          )}
        </>
      }
    >
      <Tabbed
        fill
        tabs={[
          {
            value: 'tables',
            label: 'Tables',
            content: () => <KindTable kind={tables} where={where} fill />,
          },
          {
            value: 'types',
            label: 'Types',
            content: () => <KindTable kind={types} where={where} fill />,
          },
          {
            value: 'views',
            label: 'Views',
            content: () => <KindTable kind={views} where={where} fill />,
          },
          {
            value: 'routines',
            label: 'Routines',
            content: () => <KindTable kind={routines} where={where} fill />,
          },
          {
            value: 'sequences',
            label: 'Sequences',
            content: () => <KindTable kind={sequences} where={where} fill />,
          },
          {
            value: 'triggers',
            label: 'Triggers',
            content: () => <KindTable kind={triggers} where={where} fill />,
          },
          {
            value: 'privileges',
            label: 'Privileges',
            content: () => <KindTable kind={schemaGrants} where={where} fill />,
          },
          {
            value: 'grants',
            label: 'Other grants',
            content: () => <KindTable kind={objectGrants} where={where} fill />,
          },
        ]}
      />
      {table && <TableDrawer schema={schema} table={table} part={part} onClose={close} />}
    </Page>
  )
}
