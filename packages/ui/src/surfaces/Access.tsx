/** @jsxImportSource react */
import { useParams } from '@tanstack/react-router'
import { Page } from '../kit/Page.tsx'
import { memberships, roles } from '../definitions/roles.ts'
import { KindTable } from './Kind.tsx'

/** The roles, and the members of one of them. */
export function Roles() {
  const { role } = useParams({ strict: false }) as { role?: string }
  if (role)
    return (
      <Page title={role}>
        <KindTable kind={memberships} where={{ schema: '', name: role }} title="Members" />
      </Page>
    )
  return (
    <Page title="Roles">
      <KindTable kind={roles} where={{ schema: '' }} title="Roles" />
    </Page>
  )
}
