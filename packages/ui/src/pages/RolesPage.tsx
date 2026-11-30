import { useParams } from '@tanstack/react-router'
import { defaultGrants, memberships, roleReach, roles } from '../kinds/access.ts'
import { KindTable } from '../kinds/KindTable.tsx'
import { useSession } from '../session/session.ts'
import { Page } from '../ui/Page.tsx'
import { Tabbed } from '../ui/Tabbed.tsx'

export function RolesPage() {
  return (
    <Page
      title="Roles"
      description="The people who sign in and the groups that hold what they may do."
    >
      <KindTable kind={roles} where={{}} />
    </Page>
  )
}

export function RolePage() {
  const { role } = useParams({ from: '/roles/$role' })
  const info = useSession().catalog.roles.find((r) => r.name === role)
  const where = { role }
  return (
    <Page
      title={role}
      description={
        info
          ? info.login
            ? 'A person: a role that signs in.'
            : 'A group: a role that holds rights for its members.'
          : 'A role you may not see.'
      }
    >
      <Tabbed
        tabs={[
          {
            value: 'holds',
            label: 'What it holds',
            content: () => <KindTable kind={roleReach} where={where} />,
          },
          {
            value: 'members',
            label: 'Members',
            content: () => <KindTable kind={memberships} where={where} />,
          },
          {
            value: 'defaults',
            label: 'Default grants',
            content: () => <KindTable kind={defaultGrants} where={where} />,
          },
        ]}
      />
    </Page>
  )
}
