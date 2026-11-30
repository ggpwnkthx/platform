import { Tabs } from '@mantine/core'
import { useNavigate, useSearch } from '@tanstack/react-router'
import type { ReactNode } from 'react'

/** A page too long to read at once, in tabs. The tab is in the address: it is the reader's. */
export function Tabbed({
  tabs,
}: {
  tabs: { value: string; label: string; content: () => ReactNode }[]
}) {
  const search = useSearch({ strict: false }) as { tab?: string }
  const navigate = useNavigate()
  const tab = tabs.some((t) => t.value === search.tab) ? search.tab! : tabs[0]!.value
  return (
    <Tabs
      value={tab}
      keepMounted={false}
      onChange={(value) =>
        void navigate({
          to: '.',
          search: (prev: Record<string, unknown>) => ({ ...prev, tab: value ?? undefined }),
          replace: true,
        })
      }
    >
      <Tabs.List mb="md">
        {tabs.map((t) => (
          <Tabs.Tab key={t.value} value={t.value}>
            {t.label}
          </Tabs.Tab>
        ))}
      </Tabs.List>
      {tabs.map((t) => (
        <Tabs.Panel key={t.value} value={t.value}>
          {t.content()}
        </Tabs.Panel>
      ))}
    </Tabs>
  )
}
