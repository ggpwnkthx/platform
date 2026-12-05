import { useNavigate, useSearch } from '@tanstack/react-router'
import { defaultGrants } from '../kinds/grants.ts'
import { KindTable } from '../kinds/KindTable.tsx'
import { memberships, roleReach, roles } from '../kinds/roles.ts'
import { useSession } from '../session/session.ts'
import { Layered } from '../ui/Layered.tsx'
import { Page } from '../ui/Page.tsx'

/**
 * The roles, and the one chosen of them over the list: what it holds, its members, its
 * default grants. The choice is in the address, so the back button puts the list back.
 */
export function RolesPage() {
  const { role } = useSearch({ from: '/admin/roles' })
  const navigate = useNavigate()
  const close = () =>
    void navigate({
      to: '/admin/roles',
      search: (prev) => ({ ...prev, role: undefined }),
      replace: true,
    })
  return (
    <Page title="Roles" description="Who may sign in, the groups they are in, and what each holds.">
      <KindTable kind={roles} where={{}} />
      {role && <RoleDrawer role={role} onClose={close} />}
    </Page>
  )
}

function RoleDrawer({ role, onClose }: { role: string; onClose: () => void }) {
  const info = useSession().catalog.roles.find((r) => r.name === role)
  const where = { role }
  return (
    <Layered
      title={role}
      onClose={onClose}
      description={
        info
          ? info.login
            ? 'A person: a role that signs in.'
            : 'A group: a role that holds rights for its members.'
          : 'A role you may not see.'
      }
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
  )
}
