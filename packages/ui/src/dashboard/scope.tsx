import { Button, Group, Select, Stack, Text } from '@mantine/core'
import type { Filter } from '@platform/core'
import { type ReactNode, createContext, useContext, useMemo, useState } from 'react'
import { nameOf } from '../app/names.ts'
import { useTable } from '../data/table.ts'
import { FilterButton } from '../data/toolbar/FilterButton.tsx'
import { useSession } from '../session/session.ts'
import { settings, useSetting } from '../session/settings.ts'
import { ToolButton } from '../ui/controls.tsx'
import { Sheet } from '../ui/Overlay.tsx'
import { Loaded } from '../ui/Page.tsx'
import { ownFields, type Relation, relationKey } from './model.ts'
import { keep, keptName, keptOf } from './options.ts'

/**
 * A reader's own scope over a dashboard: what narrows the rows of a relation every widget
 * of it is drawn from. A dashboard is drawn from what its widgets ask, and a reader often
 * wants to see one client's rows, or one month's, across all of them — without changing the
 * dashboard, which is its maker's. So a scope is the reader's own, kept with their settings
 * in the database beside the ways they draw its charts (`options.ts`), and laid over the
 * widgets of that relation: every group of it is asked with the widget's own filter.
 *
 * It asks the relation's own columns, as a widget's filter does, and it is read as the
 * reader: PostgreSQL answers with the rows their row security lets them see.
 */

const Scopes = createContext<Record<string, Filter>>({})

/** Lays a reader's scopes over the widgets drawn beneath it. */
export const ScopeProvider = ({
  scopes,
  children,
}: {
  scopes: Record<string, Filter>
  children: ReactNode
}) => <Scopes.Provider value={scopes}>{children}</Scopes.Provider>

/** What a reader has narrowed the rows of a relation to, where they have. */
export function useScope(relation: Relation | undefined): Filter | undefined {
  const scopes = useContext(Scopes)
  return relation ? scopes[relationKey(relation)] : undefined
}

/** The scopes a reader keeps of a dashboard, and the choosing of them. */
export function useScopes(dashboard: string | null) {
  const kept = useSetting(dashboard ? keptName(dashboard) : '')
  const scopes = useMemo(() => (dashboard ? (keptOf(kept).scopes ?? {}) : {}), [dashboard, kept])
  /** Narrows a relation, or narrows nothing where the filter holds no condition. */
  const choose = (relation: Relation, filter: Filter | undefined) => {
    if (!dashboard) return
    const all = keptOf(settings.get(keptName(dashboard)))
    const next = { ...all.scopes }
    if (filter?.groups.length) next[relationKey(relation)] = filter
    else delete next[relationKey(relation)]
    keep(dashboard, { ...all, scopes: Object.keys(next).length ? next : undefined })
  }
  /** Gives every scope of the dashboard up. */
  const clear = () => {
    if (!dashboard) return
    const all = keptOf(settings.get(keptName(dashboard)))
    keep(dashboard, { ...all, scopes: undefined })
  }
  return { scopes, choose, clear }
}

/** How many conditions a scope holds. */
export const conditionsOf = (filter: Filter | undefined): number =>
  (filter?.groups ?? []).reduce((n, group) => n + group.conditions.length, 0)

/**
 * The drawer a reader narrows a dashboard from: the relation to narrow, and the conditions
 * its rows are held to. What is chosen is in force at once — it is the reader's own, and
 * nothing of the dashboard is written.
 */
export function ScopeSheet({
  dashboard,
  relations,
  onClose,
}: {
  dashboard: string
  relations: readonly Relation[]
  onClose: () => void
}) {
  const { presentations } = useSession()
  const { scopes, choose } = useScopes(dashboard)
  const [picked, setPicked] = useState<string | null>(
    relations[0] ? relationKey(relations[0]) : null
  )
  const relation = relations.find((one) => relationKey(one) === picked)
  return (
    <Sheet
      title="Your filter"
      description="What narrows the rows every widget of one relation is drawn from. It is kept with your settings, and the dashboard is not changed."
      onClose={onClose}
      size="lg"
    >
      <Stack gap="sm">
        <Select
          label="Relation"
          allowDeselect={false}
          data={relations.map((one) => ({
            value: relationKey(one),
            label: nameOf(presentations, one.schema, one.table),
          }))}
          value={picked}
          onChange={setPicked}
        />
        {relation && (
          <Narrowing
            relation={relation}
            filter={scopes[relationKey(relation)]}
            onChange={(filter) => choose(relation, filter)}
          />
        )}
        <Group justify="flex-end">
          <Button onClick={onClose}>Done</Button>
        </Group>
      </Stack>
    </Sheet>
  )
}

/** The conditions the rows of one relation are held to, as the reader may ask of them. */
function Narrowing({
  relation,
  filter,
  onChange,
}: {
  relation: Relation
  filter: Filter | undefined
  onChange: (filter: Filter) => void
}) {
  const { catalog } = useSession()
  const read = useTable(relation.schema, relation.table)
  return (
    <Loaded query={read}>
      {(table) => (
        <Stack gap="xs">
          <FilterButton
            label="Narrow the rows"
            fields={ownFields(table, catalog)}
            filter={filter ?? { groups: [] }}
            onChange={onChange}
          />
          <Text size="xs" c="dimmed">
            Every widget drawn from this relation shows the rows that answer these conditions, as
            well as its own.
          </Text>
        </Stack>
      )}
    </Loaded>
  )
}

/** What a reader has narrowed a dashboard to, in a few words; nothing where they have narrowed nothing. */
export function scopeWords(
  scopes: Record<string, Filter>,
  relations: readonly Relation[],
  name: (relation: Relation) => string
): string {
  return relations
    .flatMap((relation) => {
      const count = conditionsOf(scopes[relationKey(relation)])
      return count ? [`${name(relation)} (${count})`] : []
    })
    .join(', ')
}

/** A reader's scopes, as the page says what is in force and offers to give it up. */
export function ScopeNote({
  scopes,
  relations,
  onClear,
}: {
  scopes: Record<string, Filter>
  relations: readonly Relation[]
  onClear: () => void
}) {
  const { presentations } = useSession()
  const words = scopeWords(scopes, relations, (one) => nameOf(presentations, one.schema, one.table))
  if (!words) return null
  return (
    <Text size="xs" c="dimmed" role="status">
      Narrowed by your own filter: {words}.{' '}
      <ToolButton variant="subtle" size="compact-xs" onClick={onClear}>
        Give it up
      </ToolButton>
    </Text>
  )
}
