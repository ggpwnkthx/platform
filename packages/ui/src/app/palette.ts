import type { SpotlightActionData } from '@mantine/spotlight'
import { useRouter } from '@tanstack/react-router'
import { useDashboards } from '../dashboard/read.ts'
import { useSession } from '../session/session.ts'
import { listedAsView, nameOf, schemasOf } from './names.ts'

/** What the command palette finds: every table, its model, every role, every dashboard, every page. */
export function usePalette(): SpotlightActionData[] {
  const signed = useSession()
  const router = useRouter()
  const go = (to: string) => () => void router.history.push(to)
  const { catalog, presentations } = signed
  const tables = catalog.tables.filter((t) => t.schema !== 'platform')
  const dashboards = useDashboards()
  return [
    ...tables
      .filter((t) => t.can_select)
      .map((t) => ({
        id: `rows:${t.schema}.${t.name}`,
        label: nameOf(presentations, t.schema, t.name),
        description: `Rows of ${t.schema}.${t.name}${listedAsView(catalog, t) ? ' · a view' : ''}`,
        onClick: go(`/data/${t.schema}/${t.name}`),
      })),
    ...tables.map((t) => ({
      id: `model:${t.schema}.${t.name}`,
      label: `${t.schema}.${t.name}`,
      description: 'Columns, keys, privileges and policies',
      onClick: go(`/admin/schemas/${t.schema}?table=${encodeURIComponent(t.name)}`),
    })),
    ...schemasOf(catalog).flatMap((s) => [
      {
        id: `schema:${s.name}`,
        label: `Schema ${s.name}`,
        description: 'Its tables, types, views and routines',
        onClick: go(`/admin/schemas/${s.name}`),
      },
      {
        id: `diagram:${s.name}`,
        label: `Diagram of ${s.name}`,
        description: 'Its tables and the keys between them',
        onClick: go(`/admin/schemas/${s.name}/diagram`),
      },
    ]),
    ...catalog.roles.map((r) => ({
      id: `role:${r.name}`,
      label: r.name,
      description: r.login ? 'A person' : 'A group',
      onClick: go(`/admin/roles?role=${encodeURIComponent(r.name)}`),
    })),
    ...(dashboards.data ?? []).map((entry) => ({
      id: `dashboard:${entry.id}`,
      label: entry.name,
      description: `Dashboard of ${entry.created_by}`,
      onClick: go(`/dashboards/${entry.id}`),
    })),
    {
      id: 'workflow',
      label: 'Workflow',
      description: 'The pipelines handed to processes outside the database',
      onClick: go('/workflow'),
    },
    {
      id: 'dashboards',
      label: 'Dashboards',
      description: 'The pages you have built, and those shared with you',
      onClick: go('/dashboards'),
    },
    { id: 'sql', label: 'SQL', description: 'Run a statement as yourself', onClick: go('/sql') },
    {
      id: 'settings',
      label: 'Settings',
      description: 'What you have chosen for yourself',
      onClick: go('/settings'),
    },
    ...[
      ['admin', 'Admin', 'Who you are, on which server, and what it holds', '/admin'],
      ['sessions', 'Sessions', 'Who is connected and what they run', '/admin/sessions'],
      ['roles', 'Roles', 'People, groups and what they hold', '/admin/roles'],
      ['storage', 'Storage', 'Table sizes, dead rows and upkeep', '/admin/storage'],
      ['extensions', 'Extensions', 'What the server offers', '/admin/extensions'],
    ].map(([id, label, description, to]) => ({
      id: `admin:${id}`,
      label: label!,
      description,
      onClick: go(to!),
    })),
  ]
}
