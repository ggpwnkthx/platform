import { Page } from '../kit/Page.tsx'
import { Tabs } from '../kit/tabs.tsx'
import { Note } from '../kit/text.tsx'
import { databasePrivileges } from '../definitions/database.ts'
import { session } from '../session/session.ts'
import { DatabaseExtensions } from './DatabaseExtensions.tsx'
import { DatabaseSessions } from './DatabaseSessions.tsx'
import { DatabaseTables } from './DatabaseTables.tsx'
import { KindTable } from './Kind.tsx'

/**
 * The database as a whole: the sessions on it, the tables by size, and the extensions
 * that are installed. Each is read as PostgreSQL shows it to the caller, and each change
 * is shown before it runs.
 */
export function Database() {
  const { identity } = session.get()!
  return (
    <Page title="The database">
      <Note>
        {identity.username} on {identity.database}: PostgreSQL {identity.server_version}, platform{' '}
        {identity.platform_version ?? 'of an unknown version'}.{' '}
        {identity.is_operator ? 'An operator.' : 'Not an operator.'}
      </Note>
      <Tabs
        tabs={[
          { said: 'Sessions', body: <DatabaseSessions /> },
          { said: 'Tables, by size', body: <DatabaseTables /> },
          { said: 'Extensions', body: <DatabaseExtensions /> },
          {
            said: 'Privileges',
            body: <KindTable kind={databasePrivileges} where={{ schema: '' }} title="Privileges" />,
          },
        ]}
      />
    </Page>
  )
}
