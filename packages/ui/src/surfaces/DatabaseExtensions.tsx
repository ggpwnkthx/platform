import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import {
  createExtensionStatement,
  dropExtensionStatement,
  type ExtensionInfo,
  updateExtensionStatement,
} from '@platform/core'
import { choices, inputOf } from '../definitions/fields.tsx'
import { Change } from '../kit/Change.tsx'
import { Grid } from '../kit/Grid.tsx'
import { Note } from '../kit/text.tsx'
import { session } from '../session/session.ts'

/**
 * The extensions of the database: the ones installed, and the ones the server could
 * install. An extension is the server's own, and it is installed as the reader: what it
 * makes goes with it, and PostgreSQL refuses while anything uses it.
 */
export function DatabaseExtensions() {
  const { db, identity } = session.get()!
  const rows = useQuery({
    queryKey: ['extensions', session.age()],
    queryFn: async () =>
      (await db.query<ExtensionInfo>('SELECT * FROM platform.catalog_extensions ORDER BY 1')).rows,
  })
  const [acting, setActing] = useState<ExtensionInfo | null>(null)
  const may = identity.can_create_schema || identity.is_operator
  return (
    <>
      <Note>
        The extensions installed on this database, and the ones the server could install. A trusted
        extension may be installed by a role with CREATE on the database; any other needs a
        superuser.
      </Note>
      <Grid
        columns={[
          { key: 'name', name: 'Extension', cell: (row: ExtensionInfo) => row.name },
          {
            key: 'installed',
            name: 'Installed',
            cell: (row: ExtensionInfo) =>
              row.installed
                ? `${row.installed} in ${row.schema ?? 'its own schema'}`
                : `${row.available} offered`,
          },
          {
            key: 'available',
            name: 'Available',
            cell: (row: ExtensionInfo) => row.available,
          },
        ]}
        rows={rows.data ?? []}
        getKey={(row) => row.name}
        onOpen={may ? (row) => setActing(row) : undefined}
      />
      {acting ? (
        <Change
          title="The extension"
          open
          onClose={() => setActing(null)}
          fields={
            acting.installed
              ? [
                  {
                    name: 'action',
                    label: 'What to do',
                    kind: 'choice',
                    choices:
                      acting.installed === acting.available
                        ? choices('Remove')
                        : choices('Update', 'Remove'),
                  },
                ]
              : [{ name: 'schema', label: 'Schema (empty: the extension’s own)', kind: 'text' }]
          }
          defaults={acting.installed ? { action: 'Remove' } : { schema: '' }}
          input={inputOf}
          statements={(form) => {
            if (!acting.installed)
              return [createExtensionStatement(acting.name, String(form.schema ?? '') || null)]
            if (String(form.action) === 'Update') return [updateExtensionStatement(acting.name)]
            return [dropExtensionStatement(acting.name)]
          }}
          onRan={() => void rows.refetch()}
        />
      ) : null}
    </>
  )
}
