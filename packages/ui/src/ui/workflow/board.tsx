import { ActionIcon, ScrollArea, Stack, Text, Title, UnstyledButton } from '@mantine/core'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { Mark } from './nodes.tsx'

/**
 * The board of the workflow page: what may be chosen on the left, the plan in the middle,
 * and the details of one step on the right. The three stand side by side, so that a step's
 * details are read beside the plan they are of, and the board is the height the page has
 * left under its own heading. Each column scrolls within itself: a long plan never pushes
 * the others away.
 */
export function Board(props: {
  /** What may be chosen: the pipelines and the handlers. Left out where there is none. */
  rail?: ReactNode
  /** What the plan is of: the pipeline's name, and what may be done to it. */
  head?: ReactNode
  /** The details of one step; the column is left out where none is open. */
  panel?: ReactNode
  /** What is said under the plan: the legend of what is drawn on it. */
  foot?: ReactNode
  children: ReactNode
}) {
  return (
    <div className={props.rail ? 'workflow-board' : 'workflow-board bare'}>
      {props.rail && (
        <nav className="workflow-rail" aria-label="Pipelines and handlers">
          <ScrollArea h="100%">{props.rail}</ScrollArea>
        </nav>
      )}
      <section className="workflow-steps" aria-label="The plan">
        {props.head && <div className="workflow-head">{props.head}</div>}
        <div className="workflow-canvas">{props.children}</div>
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

/** What may be made, as tiles to choose between. */
export const Tiles = ({ children }: { children: ReactNode }) => (
  <div className="workflow-tiles">{children}</div>
)

/** What a plan's steps are counted in: "1 step", "4 steps". */
export const steps = (count: number) => `${count} ${count === 1 ? 'step' : 'steps'}`

/**
 * One thing that may be made: its mark, its name, and what it makes, said in full, so that
 * the whole of it is the thing to click.
 */
export const Tile = (props: { kind: string; title: string; note: string; onClick: () => void }) => (
  <UnstyledButton className="workflow-tile" onClick={props.onClick}>
    <Mark kind={props.kind} />
    <Stack gap={2}>
      <Text size="sm" fw={600}>
        {props.title}
      </Text>
      <Text size="xs" c="dimmed">
        {props.note}
      </Text>
    </Stack>
  </UnstyledButton>
)
