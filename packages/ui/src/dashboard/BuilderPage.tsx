import {
  Alert,
  Button,
  Divider,
  Group,
  Paper,
  Select,
  Stack,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core'
import {
  dashboardRemoveStatement,
  dashboardStatement,
  dashboardUpdateStatement,
  type DashboardRow,
} from '@platform/core'
import { useLocation, useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { ArrowDown, ArrowUp, Copy, Plus, Settings, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { queries } from '../app/read.ts'
import { propose } from '../change/change.ts'
import { useSession } from '../session/session.ts'
import { DangerButton, ToolButton } from '../ui/controls.tsx'
import { ToolButtonTo } from '../ui/links.tsx'
import { Board, BoardCell } from '../ui/dashboard/board.tsx'
import { Loaded, Page } from '../ui/Page.tsx'
import { forgetDraft, keepDraft, keptDraft } from './draft.ts'
import {
  blankDraft,
  copyOf,
  definitionOf,
  type Draft,
  draftOf,
  drawnOf,
  problemOf,
  said,
  shareOptions,
  spanOf,
  type Widget,
} from './model.ts'
import { useDashboard } from './read.ts'
import { useReveal } from './reveal.ts'
import { WidgetCard } from './widgets.tsx'
import { WidgetSheet } from './WidgetSheet.tsx'

/** A dashboard that is not made yet: the builder starts from nothing. */
export function NewDashboardPage() {
  return <Builder saved={null} before={blankDraft()} />
}

/** A dashboard as it is saved, to be changed by the one who made it and by an operator. */
export function EditDashboardPage() {
  const { id } = useParams({ from: '/dashboards/$id/edit' })
  const read = useDashboard(id)
  const { identity } = useSession()
  return (
    <Loaded query={read}>
      {(dashboard) => {
        if (!dashboard)
          return (
            <Page title="Dashboard">This dashboard is not here, or it is not yours to read.</Page>
          )
        if (dashboard.created_by !== identity.username && !identity.is_operator)
          return <Page title={dashboard.name}>This dashboard is not yours to change.</Page>
        const before = draftOf(dashboard)
        if (!before)
          return (
            <Page title={dashboard.name}>
              What this dashboard holds is not a list of widgets, so it cannot be changed here.
            </Page>
          )
        // The builder is made from what was saved each time the dashboard is saved: a
        // change that ran is the one the next change is made on.
        return (
          <Builder key={`${dashboard.id}:${dashboard.version}`} saved={dashboard} before={before} />
        )
      }}
    </Loaded>
  )
}

/**
 * The builder: what a dashboard is called, whom it is shared with, and the widgets it is
 * made of, each drawn as it would be. Nothing here is written as it is made: the draft is
 * the builder's own until it is saved, and saving is a change like any other — said in
 * words, shown as the statement it is, and run as the reader. The browser keeps the draft
 * beside the dashboard meanwhile, so that a page closed mid-way does not lose it.
 */
function Builder({ saved, before }: { saved: DashboardRow | null; before: Draft }) {
  const { identity, catalog } = useSession()
  const navigate = useNavigate()
  const here = useLocation().pathname
  const search = useSearch({ strict: false }) as { widget?: string }
  const id = saved?.id ?? null
  const base = saved?.version ?? null
  // What the browser kept of an earlier sitting, where it was made from what is saved now.
  const [kept] = useState(() => keptDraft(id, base))
  const [draft, setDraft] = useState<Draft>(() => kept ?? before)
  const changes = said(saved ? before : null, draft)
  const problem = problemOf(draft)
  const shown = useReveal(draft.widgets.length)
  // What was written to the browser's storage last, so that a render is not a write.
  const written = useRef<string | null>(null)
  useEffect(() => {
    const text = JSON.stringify(draft)
    if (text === JSON.stringify(before)) {
      if (written.current !== null) {
        written.current = null
        forgetDraft(id)
      }
      return
    }
    if (written.current === text) return
    written.current = text
    keepDraft(id, base, draft)
  }, [id, base, draft, before])
  // The widget whose settings are open is named in the address, so that going back closes
  // them. The builder is drawn at two addresses, so the one it is at is the one it stays at.
  const open = (widget?: string) =>
    void navigate({ to: here, search: { ...search, widget }, replace: true })
  const at = search.widget ? draft.widgets.findIndex((one) => one.widget?.id === search.widget) : -1
  const editing =
    search.widget === 'new'
      ? { at: draft.widgets.length, widget: null }
      : at >= 0
        ? { at, widget: draft.widgets[at]!.widget }
        : null
  const commit = (index: number, widget: Widget) =>
    setDraft((was) => ({
      ...was,
      widgets:
        index >= was.widgets.length
          ? [...was.widgets, drawnOf(widget, was.widgets.length)]
          : was.widgets.map((one, i) => (i === index ? drawnOf(widget, i) : one)),
    }))
  const removeAt = (index: number) =>
    setDraft((was) => ({ ...was, widgets: was.widgets.filter((_, i) => i !== index) }))
  const move = (index: number, by: number) =>
    setDraft((was) => {
      const to = index + by
      if (to < 0 || to >= was.widgets.length) return was
      const widgets = [...was.widgets]
      widgets.splice(to, 0, ...widgets.splice(index, 1))
      return { ...was, widgets }
    })
  // A second widget of the same kind, beside the first.
  const duplicate = (index: number) =>
    setDraft((was) => {
      const one = was.widgets[index]?.widget
      if (!one) return was
      const widgets = [...was.widgets]
      widgets.splice(index + 1, 0, drawnOf(copyOf(one), index + 1))
      return { ...was, widgets }
    })
  // How a widget is drawn is the widget's own here, and is saved with the dashboard.
  const draw = (index: number, options: Widget['options']) =>
    setDraft((was) => ({
      ...was,
      widgets: was.widgets.map((one, i) =>
        i === index && one.widget ? { ...one, widget: { ...one.widget, options } } : one
      ),
    }))
  const save = () => {
    const name = draft.name.trim()
    const next = {
      name,
      notes: draft.notes.trim() || null,
      shared_with: draft.shared_with,
      definition: definitionOf(draft),
    }
    if (!saved) {
      propose({
        title: `Make dashboard ${name}`,
        statements: [dashboardStatement(next)],
        said: changes,
        verb: 'Make',
        done: (results) => {
          forgetDraft(null)
          const made = results[0]?.rows[0]?.id
          if (made)
            void navigate({
              to: '/dashboards/$id/edit',
              params: { id: String(made) },
              search: {},
              replace: true,
            })
        },
      })
      return
    }
    propose({
      title: `Save dashboard ${name}`,
      statements: [
        { ...dashboardUpdateStatement(saved.id, saved.version, next), changesARow: true },
      ],
      said: changes,
      done: () => forgetDraft(saved.id),
    })
  }
  // What is saved is read again as the changes are given up: another session may have saved
  // the dashboard since, and what is built on is then what is saved now.
  const discard = () => {
    setDraft(before)
    void queries.invalidateQueries()
  }
  const remove = () => {
    if (!saved) return
    propose({
      title: `Remove dashboard ${saved.name}`,
      statements: [{ ...dashboardRemoveStatement(saved.id, saved.version), changesARow: true }],
      verb: 'Remove',
      done: () => {
        forgetDraft(saved.id)
        void navigate({ to: '/dashboards' })
      },
    })
  }
  return (
    <Page
      title={saved ? `Edit ${saved.name}` : 'New dashboard'}
      description="Nothing is written until you save it, and you will see the SQL before it runs."
      actions={
        <Group gap="xs">
          {saved && (
            <ToolButtonTo to="/dashboards/$id" params={{ id: saved.id }}>
              View
            </ToolButtonTo>
          )}
          {saved && <DangerButton onClick={remove}>Remove</DangerButton>}
          <ToolButton onClick={discard} disabled={changes.length === 0}>
            Discard changes
          </ToolButton>
          <ToolButton variant="filled" onClick={save} disabled={changes.length === 0 || !!problem}>
            Save
          </ToolButton>
        </Group>
      }
      full
    >
      <Stack gap="md">
        {kept && (
          <Alert color="blue" title="Your unsaved changes are here" role="status">
            What you had not saved when you last left this page is restored. Save it, or discard it.
          </Alert>
        )}
        <Paper withBorder p="md" maw={640}>
          <Stack gap="sm">
            <TextInput
              label="Name"
              required
              data-autofocus={!saved || undefined}
              value={draft.name}
              onChange={(event) => {
                // The value is read here, in the event: an updater is run later, when the
                // event's currentTarget is gone.
                const name = event.currentTarget.value
                setDraft((was) => ({ ...was, name }))
              }}
            />
            <Textarea
              label="Notes"
              description="What the dashboard is for, in your words."
              autosize
              minRows={2}
              value={draft.notes}
              onChange={(event) => {
                const notes = event.currentTarget.value
                setDraft((was) => ({ ...was, notes }))
              }}
            />
            <Select
              label="Shared with"
              description="Who may read it besides you. It is shown only to those who may read every column it names."
              allowDeselect={false}
              data={shareOptions(
                catalog.roles,
                identity.username,
                identity.is_operator,
                draft.shared_with
              )}
              value={draft.shared_with ?? ''}
              onChange={(next) => setDraft((was) => ({ ...was, shared_with: next || null }))}
            />
          </Stack>
        </Paper>
        {problem && (
          <Text size="sm" c="red" role="status">
            {problem}
          </Text>
        )}
        <Text size="xs" c="dimmed">
          {changes.length === 0
            ? 'Nothing to save.'
            : `${changes.length} ${changes.length === 1 ? 'change is' : 'changes are'} not saved.`}
        </Text>
        <Board>
          {draft.widgets.map((one, index) => (
            <BoardCell key={one.key} span={one.widget ? spanOf(one.widget) : 12}>
              <WidgetCard
                drawn={one}
                dashboard={id}
                ready={index < shown}
                change={(options) => draw(index, options)}
                editing={
                  <>
                    <Divider />
                    <Text size="xs" c="dimmed">
                      Change it
                    </Text>
                    {/* A widget that could not be read cannot be changed, only taken away. */}
                    {one.widget && (
                      <ToolButton
                        variant="subtle"
                        justify="flex-start"
                        leftSection={<Settings size={12} />}
                        aria-label={`Change ${one.name}`}
                        onClick={() => open(one.widget!.id)}
                      >
                        Settings
                      </ToolButton>
                    )}
                    {one.widget && (
                      <ToolButton
                        variant="subtle"
                        justify="flex-start"
                        leftSection={<Copy size={12} />}
                        aria-label={`Duplicate ${one.name}`}
                        onClick={() => duplicate(index)}
                      >
                        Duplicate
                      </ToolButton>
                    )}
                    <ToolButton
                      variant="subtle"
                      justify="flex-start"
                      leftSection={<ArrowUp size={12} />}
                      aria-label={`Move ${one.name} earlier`}
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                    >
                      Move earlier
                    </ToolButton>
                    <ToolButton
                      variant="subtle"
                      justify="flex-start"
                      leftSection={<ArrowDown size={12} />}
                      aria-label={`Move ${one.name} later`}
                      disabled={index === draft.widgets.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      Move later
                    </ToolButton>
                    <DangerButton
                      variant="subtle"
                      justify="flex-start"
                      leftSection={<Trash2 size={12} />}
                      aria-label={`Remove ${one.name}`}
                      onClick={() => removeAt(index)}
                    >
                      Remove
                    </DangerButton>
                  </>
                }
              />
            </BoardCell>
          ))}
          <BoardCell span={4}>
            <Button
              variant="default"
              h="100%"
              leftSection={<Plus size={14} />}
              onClick={() => open('new')}
            >
              Add widget
            </Button>
          </BoardCell>
        </Board>
      </Stack>
      {editing && (
        <WidgetSheet
          key={`${editing.at}:${editing.widget?.id ?? 'new'}`}
          widget={editing.widget}
          onClose={() => open(undefined)}
          onDone={(widget) => {
            commit(editing.at, widget)
            open(undefined)
          }}
          onRemove={
            editing.widget
              ? () => {
                  removeAt(editing.at)
                  open(undefined)
                }
              : undefined
          }
        />
      )}
    </Page>
  )
}
