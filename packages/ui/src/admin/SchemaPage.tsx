import { dropSchemaStatement, schemaStatement } from '@platform/core'
import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { nameOf } from '../app/names.ts'
import { propose } from '../change/change.ts'
import { useSession } from '../session/session.ts'
import { AskName } from '../ui/AskName.tsx'
import { DangerButton } from '../ui/controls.tsx'
import { Page } from '../ui/Page.tsx'
import { partOf } from './schemaParts.tsx'
import { TableDrawer } from './TableDrawer.tsx'

/**
 * A schema: what it holds, and who may reach it; a table chosen in it over the list. Which
 * part of it is open is in the address (`?tab=`), and the pane lists the parts beside the
 * page; the page draws the one open, and what may be done to the schema beside it.
 */
export function SchemaPage() {
  const { schema } = useParams({ from: '/admin/schemas/$schema' })
  const { table, part, tab } = useSearch({ from: '/admin/schemas/$schema' })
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
      {partOf(tab).draw(
        where,
        <>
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
      )}
      {table && <TableDrawer schema={schema} table={table} part={part} onClose={close} />}
    </Page>
  )
}
