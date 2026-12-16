import { Alert, Group, Text } from '@mantine/core'
import { dashboardStatement, type DashboardRow } from '@platform/core'
import { useNavigate, useParams } from '@tanstack/react-router'
import { propose } from '../change/change.ts'
import { useSession } from '../session/session.ts'
import { ToolButton } from '../ui/controls.tsx'
import { ToolButtonTo } from '../ui/links.tsx'
import { Board, BoardCell } from '../ui/dashboard/board.tsx'
import { Empty, Loaded, Page } from '../ui/Page.tsx'
import { readWidgets, spanOf } from './model.ts'
import { useReveal } from './reveal.ts'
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
  const navigate = useNavigate()
  const drawn = readWidgets(dashboard.definition)
  // The widgets draw themselves one at a time, so that a dashboard of charts stays answerable.
  const shown = useReveal(drawn?.length ?? 0)
  // Its maker changes it, and an operator; PostgreSQL says so as well, when the change is run.
  const mayEdit = dashboard.created_by === identity.username || identity.is_operator
  // A copy is the reader's own: it is made as a shown statement, shared with nobody until
  // they say otherwise, and they are taken to the builder of it.
  const copy = () =>
    propose({
      title: `Copy dashboard ${dashboard.name}`,
      statements: [
        dashboardStatement({
          name: `${dashboard.name} (copy)`,
          notes: dashboard.notes,
          shared_with: null,
          definition: dashboard.definition,
        }),
      ],
      said: [`A dashboard named ${dashboard.name} (copy) is made, shared with nobody.`],
      verb: 'Make',
      done: (results) => {
        const made = results[0]?.rows[0]?.id
        if (made) void navigate({ to: '/dashboards/$id/edit', params: { id: String(made) } })
      },
    })
  return (
    <Page
      title={dashboard.name}
      description={dashboard.notes ?? undefined}
      actions={
        <Group gap="xs">
          <ToolButton onClick={copy}>Copy</ToolButton>
          {mayEdit && (
            <ToolButtonTo to="/dashboards/$id/edit" params={{ id: dashboard.id }}>
              Edit
            </ToolButtonTo>
          )}
        </Group>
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
          {drawn.map((one, at) => (
            <BoardCell key={one.key} span={one.widget ? spanOf(one.widget) : 12}>
              <WidgetCard drawn={one} dashboard={dashboard.id} ready={at < shown} />
            </BoardCell>
          ))}
        </Board>
      )}
    </Page>
  )
}
