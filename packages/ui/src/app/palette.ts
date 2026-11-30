import type { SpotlightActionData } from '@mantine/spotlight'
import { useRouter } from '@tanstack/react-router'
import { useSession } from '../session/session.ts'
import { nameOf, schemasOf } from './names.ts'

/** What the command palette finds: every table, its model, every role, every page. */
export function usePalette(): SpotlightActionData[] {
  const signed = useSession()
  const router = useRouter()
  const go = (to: string) => () => void router.history.push(to)
  const { catalog, presentations } = signed
  const tables = catalog.tables.filter((t) => t.schema !== 'platform')
  return [
    ...tables
      .filter((t) => t.can_select)
      .map((t) => ({
        id: `rows:${t.schema}.${t.name}`,
        label: nameOf(presentations, t.schema, t.name),
        description: `Rows of ${t.schema}.${t.name}`,
        onClick: go(`/data/${t.schema}/${t.name}`),
      })),
    ...tables.map((t) => ({
      id: `model:${t.schema}.${t.name}`,
      label: `${t.schema}.${t.name}`,
      description: 'Columns, keys, privileges and policies',
      onClick: go(`/schemas/${t.schema}/tables/${t.name}`),
    })),
    ...schemasOf(catalog).flatMap((s) => [
      {
        id: `schema:${s.name}`,
        label: `Schema ${s.name}`,
        description: 'Its tables, types, views and routines',
        onClick: go(`/schemas/${s.name}`),
      },
      {
        id: `diagram:${s.name}`,
        label: `Diagram of ${s.name}`,
        description: 'Its tables and the keys between them',
        onClick: go(`/schemas/${s.name}/diagram`),
      },
    ]),
    ...catalog.roles.map((r) => ({
      id: `role:${r.name}`,
      label: r.name,
      description: r.login ? 'A person' : 'A group',
      onClick: go(`/roles/${encodeURIComponent(r.name)}`),
    })),
    { id: 'sql', label: 'SQL', description: 'Run a statement as yourself', onClick: go('/sql') },
    {
      id: 'database',
      label: 'Database',
      description: 'Sessions, sizes, extensions',
      onClick: go('/database'),
    },
  ]
}
