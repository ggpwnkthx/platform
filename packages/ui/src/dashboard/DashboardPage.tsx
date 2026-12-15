import { Alert, Text } from '@mantine/core'
import type { DashboardRow } from '@platform/core'
import { useParams } from '@tanstack/react-router'
import { useSession } from '../session/session.ts'
import { ToolButtonTo } from '../ui/links.tsx'
import { Board, BoardCell } from '../ui/dashboard/board.tsx'
import { Empty, Loaded, Page } from '../ui/Page.tsx'
import { readWidgets, spanOf } from './model.ts'
import { useDashboard } from './read.ts'
import { WidgetCard } from './widgets.tsx'

/**
 * A dashboard: what it is called, what it is for, and the widgets it is made of. One that
 * the reader may not see, or that is gone, is not told from the other.
 */
export function DashboardPage() {
  const { id } = useParams({ from: '/dashboards/$id' })
  const read = useDashboard(id)
  return (
    <Loaded query={read}>
      {(dashboard) =>
        dashboard ? (
          <Dashboard dashboard={dashboard} />
        ) : (
          <Page title="Dashboard">This dashboard is not here, or it is not yours to read.</Page>
        )
      }
    </Loaded>
  )
}

/** What the dashboard says of itself, and the widgets it is made of. */
function Dashboard({ dashboard }: { dashboard: DashboardRow }) {
  const { identity } = useSession()
  const drawn = readWidgets(dashboard.definition)
  // Its maker changes it, and an operator; PostgreSQL says so as well, when the change is run.
  const mayEdit = dashboard.created_by === identity.username || identity.is_operator
  return (
    <Page
      title={dashboard.name}
      description={dashboard.notes ?? undefined}
      actions={
        mayEdit && (
          <ToolButtonTo to="/dashboards/$id/edit" params={{ id: dashboard.id }}>
            Edit
          </ToolButtonTo>
        )
      }
      full
    >
      <Text size="xs" c="dimmed">
        Made by {dashboard.created_by}, shared with {dashboard.shared_with ?? 'nobody'}
      </Text>
      {drawn === null ? (
        <Alert color="red" title="This dashboard could not be read" role="alert">
          What it holds is not a list of widgets.
        </Alert>
      ) : drawn.length === 0 ? (
        <Empty>This dashboard has no widgets.</Empty>
      ) : (
        <Board>
          {drawn.map((one) => (
            <BoardCell key={one.key} span={one.widget ? spanOf(one.widget) : 12}>
              <WidgetCard drawn={one} />
            </BoardCell>
          ))}
        </Board>
      )}
    </Page>
  )
}
