import {
  ActionIcon,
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
import { useBlocker, useLocation, useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { ArrowDown, ArrowUp, Copy, Minus, Plus, Settings, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { queries } from '../app/read.ts'
import { propose } from '../change/change.ts'
import { useSession } from '../session/session.ts'
import { DangerButton, ToolButton } from '../ui/controls.tsx'
import { ToolButtonTo } from '../ui/links.tsx'
import { ArrangeBoard, DragHandle, ResizeHandle } from '../ui/dashboard/arrange.tsx'
import { BoardCell } from '../ui/dashboard/board.tsx'
import { Dialog } from '../ui/Overlay.tsx'
import { Loaded, Page } from '../ui/Page.tsx'
import { forgetDraft, keepDraft, keptDraft } from './draft.ts'
import {
  blankDraft,
  blankWidget,
  copyOf,
  definitionOf,
  type Draft,
  type Drawn,
  draftOf,
  drawnOf,
  problemOf,
  problemOfWidget,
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
 *
 * The widgets are arranged by hand on the board (`ui/dashboard/arrange.tsx`): each is
 * dragged by its handle to another place and made wider or narrower by its edge, and what
 * is changed in the drawer of a widget's settings is drawn in its card as it is changed, so
 * that a widget is seen as it is made. What the drawer holds is not in the draft until it
 * is done, so closing the drawer by anything but Done asks what is to become of it.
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
  // Whether anything has been done to the draft. What is wrong with a draft, and what may
  // be thrown away, is said of one that has been begun — and not of one as it was found,
  // which a reader has not yet had the chance to make right.
  const begun = JSON.stringify(draft) !== JSON.stringify(before)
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
  // What is changed in the drawer of a widget's settings is the builder's own while it is
  // changed: the drawer is given it and gives it back. A widget that is not made yet is a
  // new one each time the drawer is opened for one.
  const [held, setHeld] = useState<Widget | null>(null)
  // Whether a change of address is one the builder means — the drawer is done, or its
  // widget is taken away — and is not to be asked about. A blocker is answered with what
  // the render that registered it holds, so this is read when it is asked, not rendered.
  const leaving = useRef(false)
  // The widget whose settings are open is named in the address, so that going back closes
  // them. The builder is drawn at two addresses, so the one it is at is the one it stays at.
  // Closing the drawer only changes the address: what it holds is let go of once the
  // address names no widget, or kept where it is asked for.
  const open = (widget?: string) => {
    if (widget === 'new') setHeld(blankWidget())
    else if (widget) setHeld(null)
    void navigate({ to: here, search: { ...search, widget }, replace: true })
  }
  const at = search.widget ? draft.widgets.findIndex((one) => one.widget?.id === search.widget) : -1
  const editing =
    search.widget === 'new'
      ? { at: draft.widgets.length, widget: null }
      : at >= 0
        ? { at, widget: draft.widgets[at]!.widget }
        : null
  // The address may name a widget that is not made yet without the builder having opened
  // it — a page loaded at it, or the back button. What was held is let go of once the
  // address names no widget, which is when the drawer is closed or what it held is thrown
  // away; and a change of address the builder meant is one again.
  useEffect(() => {
    if (!editing) {
      leaving.current = false
      if (held) setHeld(null)
    } else if (!editing.widget && !held) setHeld(blankWidget())
  }, [editing, held])
  // What the drawer changes: what the builder holds, where it is of the widget the address
  // names; otherwise what is saved.
  const working = !editing
    ? null
    : editing.widget
      ? held?.id === editing.widget.id
        ? held
        : editing.widget
      : held
  // What the drawer holds that the draft has not: what closing it by anything but Done
  // would lose. A widget that is not made yet is held as a blank one until it is changed,
  // and is what the drawer was opened with.
  const blank = useMemo(() => blankWidget(), [])
  const unsaved =
    !!working &&
    JSON.stringify(working) !== JSON.stringify(editing?.widget ?? { ...blank, id: working.id })
  // What is wrong with what the drawer holds, which is kept only when it is whole.
  const heldProblem = working ? problemOfWidget(working) : null
  // Leaving the drawer by any other way — Escape, its close button, the back button — asks
  // what is to become of what it holds, rather than losing it. The page's own unload is
  // not asked about: the browser keeps the draft, and what the drawer alone holds it does not.
  const blocker = useBlocker({
    withResolver: true,
    disabled: !unsaved,
    enableBeforeUnload: false,
    shouldBlockFn: useCallback(() => !leaving.current, []),
  })
  // What the board shows: each widget of the draft, and the one being made as it is made.
  const drawn: Drawn[] = draft.widgets.map((one) =>
    working && one.widget?.id === working.id
      ? { key: one.key, name: working.name, widget: working, raw: working }
      : one
  )
  if (working && !draft.widgets.some((one) => one.widget?.id === working.id))
    drawn.push(drawnOf(working, draft.widgets.length))
  // The widget that was taken out last may be put back, until the draft is saved or thrown
  // away: nothing of it is written, so nothing is lost but the making of it again.
  const [taken, setTaken] = useState<{ at: number; one: Drawn } | null>(null)
  const commit = (index: number, widget: Widget) =>
    setDraft((was) => ({
      ...was,
      widgets:
        index >= was.widgets.length
          ? [...was.widgets, drawnOf(widget, was.widgets.length)]
          : was.widgets.map((one, i) => (i === index ? drawnOf(widget, i) : one)),
    }))
  const removeAt = (index: number) => {
    const one = draft.widgets[index]
    if (!one) return
    setTaken({ at: index, one })
    setDraft((was) => ({ ...was, widgets: was.widgets.filter((_, i) => i !== index) }))
  }
  const putBack = () => {
    if (!taken) return
    setDraft((was) => {
      const widgets = [...was.widgets]
      widgets.splice(Math.min(taken.at, widgets.length), 0, taken.one)
      return { ...was, widgets }
    })
    setTaken(null)
  }
  // A widget is moved to another place among the widgets of the draft. The place a widget
  // is being made at is not one of them yet, and nothing is moved to it or from it.
  const moveTo = (from: number, to: number) =>
    setDraft((was) => {
      if (from < 0 || to < 0 || from >= was.widgets.length || to >= was.widgets.length) return was
      if (from === to) return was
      const widgets = [...was.widgets]
      widgets.splice(to, 0, ...widgets.splice(from, 1))
      return { ...was, widgets }
    })
  // How wide a widget is drawn is the widget's own here, and is saved with the dashboard.
  const widen = (index: number, span: number) =>
    setDraft((was) => {
      const one = was.widgets[index]?.widget
      if (!one) return was
      const next = Math.max(1, Math.min(12, span))
      return {
        ...was,
        widgets: was.widgets.map((other, i) =>
          i === index && other.widget
            ? { ...other, widget: { ...other.widget, span: next } }
            : other
        ),
      }
    })
  const rename = (index: number, name: string) =>
    setDraft((was) => ({
      ...was,
      widgets: was.widgets.map((one, i) =>
        i === index && one.widget ? { ...one, name, widget: { ...one.widget, name } } : one
      ),
    }))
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
          setTaken(null)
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
      done: () => {
        forgetDraft(saved.id)
        setTaken(null)
      },
    })
  }
  // What is saved is read again as the changes are given up: another session may have saved
  // the dashboard since, and what is built on is then what is saved now.
  const discard = () => {
    setDraft(before)
    setTaken(null)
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
          <ToolButton onClick={discard} disabled={!begun}>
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
        {begun && problem && (
          <Text size="sm" c="red" role="status">
            {problem}
          </Text>
        )}
        {taken && (
          <Alert color="blue" title={`The widget “${taken.one.name}” is taken out`} role="status">
            <Group gap="xs" align="center">
              <Text size="sm">Nothing is written until you save.</Text>
              <ToolButton onClick={putBack}>Put it back</ToolButton>
            </Group>
          </Alert>
        )}
        <Text size="xs" c="dimmed">
          {!begun || changes.length === 0
            ? 'Nothing to save.'
            : `${changes.length} ${changes.length === 1 ? 'change is' : 'changes are'} not saved.`}
        </Text>
        <ArrangeBoard
          cells={drawn.map((one) => ({
            key: one.key,
            span: one.widget ? spanOf(one.widget) : 12,
          }))}
          move={moveTo}
          span={widen}
          after={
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
          }
        >
          {(index) => {
            const one = drawn[index]!
            // The widget whose settings are open is changed in the drawer alone: its card
            // shows what the drawer holds, and offers nothing that would change it elsewhere.
            const making = working?.id === one.widget?.id
            // A widget that could not be read has no width of its own and no name to change:
            // it is moved and taken away, and nothing else.
            const canChange = !making && !!one.widget
            const span = one.widget ? spanOf(one.widget) : 12
            return (
              <WidgetCard
                drawn={one}
                dashboard={id}
                ready={making || index < shown}
                change={(options) =>
                  working && making ? setHeld({ ...working, options }) : draw(index, options)
                }
                rename={canChange ? (name) => rename(index, name) : undefined}
                handle={making ? undefined : <DragHandle cellKey={one.key} name={one.name} />}
                edge={canChange ? <ResizeHandle cellKey={one.key} name={one.name} /> : undefined}
                editing={
                  making ? undefined : (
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
                        onClick={() => moveTo(index, index - 1)}
                      >
                        Move earlier
                      </ToolButton>
                      <ToolButton
                        variant="subtle"
                        justify="flex-start"
                        leftSection={<ArrowDown size={12} />}
                        aria-label={`Move ${one.name} later`}
                        disabled={index === draft.widgets.length - 1}
                        onClick={() => moveTo(index, index + 1)}
                      >
                        Move later
                      </ToolButton>
                      {one.widget && (
                        <Group gap="xs" justify="space-between" wrap="nowrap">
                          <Text size="sm">Width</Text>
                          <Group gap={4} wrap="nowrap">
                            <ActionIcon
                              size="sm"
                              variant="default"
                              aria-label={`Make ${one.name} narrower`}
                              disabled={span <= 1}
                              onClick={(event) => {
                                // The panel stays open while the width is changed.
                                event.stopPropagation()
                                widen(index, span - 1)
                              }}
                            >
                              <Minus size={12} />
                            </ActionIcon>
                            <Text size="xs" w={56} ta="center">
                              {span} of 12
                            </Text>
                            <ActionIcon
                              size="sm"
                              variant="default"
                              aria-label={`Make ${one.name} wider`}
                              disabled={span >= 12}
                              onClick={(event) => {
                                event.stopPropagation()
                                widen(index, span + 1)
                              }}
                            >
                              <Plus size={12} />
                            </ActionIcon>
                          </Group>
                        </Group>
                      )}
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
                  )
                }
              />
            )
          }}
        </ArrangeBoard>
      </Stack>
      {editing && working && (
        <WidgetSheet
          key={`${editing.at}:${working.id}`}
          widget={working}
          making={!editing.widget}
          onChange={setHeld}
          onClose={() => open(undefined)}
          onDone={(widget) => {
            commit(editing.at, widget)
            leaving.current = true
            open(undefined)
          }}
          onRemove={
            editing.widget
              ? () => {
                  removeAt(editing.at)
                  leaving.current = true
                  open(undefined)
                }
              : undefined
          }
        />
      )}
      {blocker.status === 'blocked' && editing && working && (
        <Dialog
          title={
            editing.widget
              ? `Keep the changes to “${editing.widget.name}”?`
              : 'Keep the new widget?'
          }
          onClose={() => blocker.reset()}
          zIndex={400}
        >
          <Stack gap="md">
            <Text size="sm">
              {editing.widget
                ? 'The changes are not in the dashboard yet.'
                : 'The widget is not in the dashboard yet.'}
            </Text>
            {/* What is held is kept as it would be by Done, which asks for nothing wrong. */}
            {heldProblem && (
              <Text size="sm" c="red" role="status">
                {heldProblem}
              </Text>
            )}
            <Group justify="flex-end">
              <DangerButton onClick={() => blocker.proceed()}>Throw it away</DangerButton>
              <Button
                disabled={!!heldProblem}
                onClick={() => {
                  commit(editing.at, working)
                  blocker.proceed()
                }}
              >
                Keep it
              </Button>
            </Group>
          </Stack>
        </Dialog>
      )}
    </Page>
  )
}
