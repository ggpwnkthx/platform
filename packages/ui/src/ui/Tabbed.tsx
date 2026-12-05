import { Group, Tabs } from '@mantine/core'
import { useNavigate, useSearch } from '@tanstack/react-router'
import type { ReactNode } from 'react'

/** A page too long to read at once, in tabs. The tab is in the address: it is the reader's. */
export function Tabbed({
  tabs,
  fill,
  actions,
}: {
  tabs: { value: string; label: string; content: () => ReactNode }[]
  /** Takes the height its parent has left, and gives it to the open tab. */
  fill?: boolean
  /** What may be done on the page, at the end of the tabs' own row: it takes no row of its own. */
  actions?: ReactNode
}) {
  const search = useSearch({ strict: false }) as { tab?: string }
  const navigate = useNavigate()
  const tab = tabs.some((t) => t.value === search.tab) ? search.tab! : tabs[0]!.value
  return (
    <Tabs
      value={tab}
      keepMounted={false}
      className={fill ? 'tabs-fill' : undefined}
      onChange={(value) =>
        void navigate({
          to: '.',
          search: (prev: Record<string, unknown>) => ({ ...prev, tab: value ?? undefined }),
          replace: true,
        })
      }
    >
      {/* The tabs, and what may be done on the page beside them: the two share a row, and
          the tabs' own list holds nothing but tabs. */}
      <Group justify="space-between" align="flex-end" wrap="nowrap" mb="md">
        <Tabs.List>
          {tabs.map((t) => (
            <Tabs.Tab key={t.value} value={t.value}>
              {t.label}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {actions && <Group gap="xs">{actions}</Group>}
      </Group>
      {tabs.map((t) => (
        <Tabs.Panel key={t.value} value={t.value}>
          {t.content()}
        </Tabs.Panel>
      ))}
    </Tabs>
  )
}
