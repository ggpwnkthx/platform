import { ActionIcon, ScrollArea, Stack, Text, Title } from '@mantine/core'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'

/**
 * The board of the workflow page: what may be chosen on the left, the steps in the middle,
 * and the details of one step on the right. The three stand side by side, so that a step's
 * details are read beside the steps they are of, and the board is the height the page has
 * left under its own heading and tabs — or under its bar, where it is drawn `beneath` one.
 * Each column scrolls within itself: a long flow never pushes the others away. A board
 * that holds a list rather than steps is `plain`: its middle column is the page's own.
 */
export function Board(props: {
  /** What may be chosen: the flows. Left out where there is nothing to choose between. */
  rail?: ReactNode
  /** What the steps are of: the flow's name, and what may be done to it. */
  head?: ReactNode
  /** The details of one step; the column is left out where none is open. */
  panel?: ReactNode
  /** What is said under the steps: the legend of the lines between them. */
  foot?: ReactNode
  /** A bar of the page's own stands above the board. */
  beneath?: boolean
  /** The middle column holds a list of the page's own, and not a canvas. */
  plain?: boolean
  children: ReactNode
}) {
  const classes = ['workflow-board', props.rail ? '' : 'bare', props.beneath ? 'beneath' : '']
    .filter(Boolean)
    .join(' ')
  return (
    <div className={classes}>
      {props.rail && (
        <nav className="workflow-rail" aria-label="Flows">
          <ScrollArea h="100%">{props.rail}</ScrollArea>
        </nav>
      )}
      <section
        className={props.plain ? 'workflow-steps plain' : 'workflow-steps'}
        aria-label="Steps"
      >
        {props.head && <div className="workflow-head">{props.head}</div>}
        {props.plain ? (
          <div className="workflow-list">{props.children}</div>
        ) : (
          <div className="workflow-canvas">{props.children}</div>
        )}
        {props.foot && <div className="workflow-foot">{props.foot}</div>}
      </section>
      {props.panel && (
        <aside className="workflow-detail" aria-label="Details">
          {props.panel}
        </aside>
      )}
    </div>
  )
}

/**
 * The details of one step, as the right-hand column of the board: what it is, and what may
 * be done to it, under a heading that stays while the rest scrolls.
 */
export function Detail(props: {
  title: ReactNode
  description?: ReactNode
  onClose: () => void
  children: ReactNode
}) {
  return (
    <>
      <div className="workflow-detail-head">
        <div className="workflow-detail-title">
          <Title order={2} size="h5">
            {props.title}
          </Title>
          {props.description && (
            <Text size="xs" c="dimmed">
              {props.description}
            </Text>
          )}
        </div>
        <ActionIcon variant="subtle" aria-label="Close details" onClick={props.onClose}>
          <X size={16} />
        </ActionIcon>
      </div>
      <ScrollArea className="workflow-detail-scroll">
        <Stack gap="lg" p="md">
          {props.children}
        </Stack>
      </ScrollArea>
    </>
  )
}

/** A part of the details, under its own heading. */
export const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <Stack gap="xs">
    <Title order={3} size="h6">
      {title}
    </Title>
    {children}
  </Stack>
)

/** What a flow's steps are counted in: "1 step", "4 steps". */
export const steps = (count: number) => `${count} ${count === 1 ? 'step' : 'steps'}`
