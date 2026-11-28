import { useParams } from '@tanstack/react-router'
import { Page } from '../kit/Page.tsx'
import { Tabs } from '../kit/tabs.tsx'
import { defaultGrants } from '../definitions/grants.ts'
import { memberships, roles } from '../definitions/roles.ts'
import { KindTable } from './Kind.tsx'

/** The roles, and the members of one of them. */
export function Roles() {
  const { role } = useParams({ strict: false }) as { role?: string }
  if (role)
    return (
      <Page title={role}>
        <Tabs
          tabs={[
            {
              said: 'Members',
              body: (
                <KindTable kind={memberships} where={{ schema: '', name: role }} title="Members" />
              ),
            },
            {
              said: 'Default grants',
              body: (
                <KindTable
                  kind={defaultGrants}
                  where={{ schema: '', name: role }}
                  title="Default grants"
                />
              ),
            },
          ]}
        />
      </Page>
    )
  return (
    <Page title="Roles">
      <KindTable kind={roles} where={{ schema: '' }} title="Roles" />
    </Page>
  )
}
