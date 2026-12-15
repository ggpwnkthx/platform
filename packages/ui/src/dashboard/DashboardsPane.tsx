import { useSession } from '../session/session.ts'
import { PaneLinkTo } from '../ui/links.tsx'
import { Pane, paneLink, PaneSection } from '../ui/Pane.tsx'
import { partsOf } from './model.ts'
import { useDashboards } from './read.ts'

/** The pane beside the dashboards: every dashboard the reader may see, under what it is to them. */
export function DashboardsPane() {
  const { identity } = useSession()
  const read = useDashboards()
  const parts = partsOf(read.data ?? [], identity.username)
  return (
    <Pane>
      <PaneSection title="Dashboards">
        <PaneLinkTo to="/dashboards" label="All" activeOptions={paneLink.itself} />
      </PaneSection>
      {parts.map((part) => (
        <PaneSection key={part.title} title={part.title}>
          {part.entries.map((entry) => (
            <PaneLinkTo
              key={entry.id}
              to="/dashboards/$id"
              params={{ id: entry.id }}
              label={entry.name}
              activeOptions={paneLink.itself}
            />
          ))}
        </PaneSection>
      ))}
    </Pane>
  )
}
