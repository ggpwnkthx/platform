import {
  ActionIcon,
  Alert,
  Button,
  Card,
  Collapse,
  Group,
  Menu,
  Portal,
  Progress as Meter,
  Stack,
  Text,
  ThemeIcon,
  UnstyledButton,
} from '@mantine/core'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Lightbulb,
  ListChecks,
  RotateCcw,
  X,
} from 'lucide-react'
import { type RefObject, useEffect, useRef, useState } from 'react'
import { type Aim, find, findAll } from './find.ts'
import { progress, useProgress } from './progress.ts'
import { Ring } from './Ring.tsx'
import { chapters, type Step } from './steps.tsx'
import { begin, type Moment, moment, useWatch } from './watch.ts'

/** Every step of the tour, in the order it is walked. */
const all = chapters.flatMap((chapter) => chapter.steps)
/** How long a step that has just been done stays on screen before the next one is shown. */
const pause = 1300
/** How long a step is shown before it may be found done: what was already so is not a doing. */
const settle = 700

const place = (id: string) => all.findIndex((step) => step.id === id)
const after = (id: string) => all[place(id) + 1]?.id ?? null
const before = (id: string) => all[place(id) - 1]?.id ?? null
const chapterOf = (step: Step) => chapters.find((chapter) => chapter.steps.includes(step))!
const doneIn = (chapter: { steps: Step[] }, done: string[]) =>
  chapter.steps.filter((step) => done.includes(step.id)).length

/**
 * The coach: a small panel at the side of the page that says what to do next, and a ring
 * around the thing to do it to. It is drawn over the interface and never over its meaning —
 * the reader's own clicks are what move the tour along.
 */
export function Coach() {
  const { done, at, open } = useProgress()
  useWatch()
  const step = all.find((one) => one.id === at) ?? null
  const key = open ? (step?.id ?? null) : null
  // A step begins when it is first drawn: what happened before it is not what it is done by.
  const begun = useRef<string | null>(null)
  if (begun.current !== key) {
    begun.current = key
    begin()
  }
  const now = moment()
  if (!open) return <Launcher count={done.length} />
  return (
    <Portal>
      <div className="coach" data-coach>
        {step ? (
          <>
            <Ring aim={step.aim} />
            <StepCard key={step.id} step={step} now={now} done={done} />
          </>
        ) : (
          <Cover done={done} />
        )}
      </div>
    </Portal>
  )
}

/** The coach, closed: a button in the corner that opens it again, and says how far it has gone. */
function Launcher({ count }: { count: number }) {
  const button = useRef<HTMLDivElement>(null)
  useSeat(button)
  return (
    <Portal>
      <div className="coach-launcher" data-coach ref={button}>
        <Button
          size="sm"
          variant="default"
          leftSection={<GraduationCap size={14} />}
          onClick={() => progress.set({ open: true })}
        >
          Tutorial · {count} of {all.length}
        </Button>
      </div>
    </Portal>
  )
}

/** What the coach says when the reader is on no step: before the tour, and after it. */
function Cover({ done }: { done: string[] }) {
  const started = done.length > 0
  const next = all.find((step) => !done.includes(step.id))?.id ?? all[0]!.id
  const card = useRef<HTMLDivElement>(null)
  useSeat(card)
  return (
    <Card
      ref={card}
      className="coach-card"
      withBorder
      shadow="md"
      padding="md"
      component="aside"
      aria-label="Tutorial"
    >
      <Stack gap="sm">
        <Head title={started ? 'The tour' : 'Learn the interface'} done={done} />
        <Text size="sm">
          {started
            ? `You have done ${done.length} of the ${all.length} steps. Open a chapter to go back over one, or start afresh.`
            : 'A guided tour of this interface in six short chapters: the data, finding rows, changing them, what you may see, the dashboards you build, and the model behind it. It takes about twenty minutes, and nothing you do in it leaves this browser.'}
        </Text>
        <Stack gap={2}>
          {chapters.map((chapter) => (
            <UnstyledButton
              key={chapter.id}
              className="coach-chapter"
              onClick={() => progress.set({ at: chapter.steps[0]!.id })}
            >
              <Group justify="space-between" wrap="nowrap" gap="xs">
                <Text size="sm" fw={500}>
                  {chapter.title}
                </Text>
                <Text size="xs" c="dimmed">
                  {doneIn(chapter, done)}/{chapter.steps.length}
                </Text>
              </Group>
              <Text size="xs" c="dimmed">
                {chapter.summary}
              </Text>
            </UnstyledButton>
          ))}
        </Stack>
        <Group justify="space-between" gap="xs">
          {started ? (
            <Button
              variant="default"
              size="xs"
              leftSection={<RotateCcw size={14} />}
              onClick={() => progress.reset()}
            >
              Start over
            </Button>
          ) : (
            <Text size="xs" c="dimmed">
              Kept in this browser alone.
            </Text>
          )}
          <Button
            size="xs"
            rightSection={<ChevronRight size={14} />}
            onClick={() => progress.set({ at: next })}
          >
            {started ? 'Go on' : 'Start'}
          </Button>
        </Group>
      </Stack>
    </Card>
  )
}

/** The coach's own head: what it is, the chapters, and the way out. */
function Head({ title, step, done }: { title: string; step?: Step; done: string[] }) {
  return (
    <Group justify="space-between" wrap="nowrap" gap="xs">
      <Group gap={6} wrap="nowrap">
        <ThemeIcon size="sm" variant="light">
          <GraduationCap size={14} />
        </ThemeIcon>
        <Text size="xs" c="dimmed" truncate>
          {title}
        </Text>
      </Group>
      <Group gap={2} wrap="nowrap">
        {step && (
          <Menu position="bottom-end" withinPortal>
            <Menu.Target>
              <ActionIcon aria-label="Chapters">
                <ListChecks size={14} />
              </ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Label>Chapters</Menu.Label>
              {chapters.map((chapter) => (
                <Menu.Item
                  key={chapter.id}
                  onClick={() => progress.set({ at: chapter.steps[0]!.id })}
                  rightSection={
                    <Text size="xs" c="dimmed">
                      {doneIn(chapter, done)}/{chapter.steps.length}
                    </Text>
                  }
                >
                  {chapter.title}
                </Menu.Item>
              ))}
              <Menu.Divider />
              <Menu.Item leftSection={<RotateCcw size={14} />} onClick={() => progress.reset()}>
                Start over
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        )}
        <ActionIcon aria-label="Close the tutorial" onClick={() => progress.set({ open: false })}>
          <X size={14} />
        </ActionIcon>
      </Group>
    </Group>
  )
}

/** One step: what to do, what to look at, and the way on. */
function StepCard({ step, now, done }: { step: Step; now: Moment; done: string[] }) {
  const chapter = chapterOf(step)
  const isDone = done.includes(step.id)
  const [hint, setHint] = useState(false)
  const [fresh, setFresh] = useState(false)
  const card = useRef<HTMLDivElement>(null)
  useSeat(card, step.aim)
  const aside = step.aside?.(now) ?? null
  const found = !step.aim || now.find(step.aim) !== null
  // A step is about a page as well as a thing: a reader who has come to it another way — by
  // the chapters, or by wandering — is told so, and Show me takes them there.
  const elsewhere = !!step.at && now.path !== step.at
  // What was already so when the step was shown is not something the reader has just done.
  const finished = !!step.done && !isDone && !aside && now.since > settle && step.done(now)

  useEffect(() => {
    if (!finished) return
    progress.set({ done: [...progress.get().done, step.id] })
    setFresh(true)
  }, [finished, step.id])

  useEffect(() => {
    if (!fresh) return
    const timer = setTimeout(() => progress.set({ at: after(step.id) }), pause)
    return () => clearTimeout(timer)
  }, [fresh, step.id])

  const goOn = (mark: boolean) =>
    progress.set({
      ...(mark ? { done: [...progress.get().done, step.id] } : {}),
      at: after(step.id),
    })

  return (
    <Card
      ref={card}
      className="coach-card"
      // What the card is showing, for a check that walks the tour.
      data-step={step.id}
      withBorder
      shadow="md"
      padding="md"
      component="aside"
      aria-label="Tutorial"
    >
      <Stack gap="sm">
        <Head
          step={step}
          done={done}
          title={`${chapter.title} · ${chapter.steps.indexOf(step) + 1} of ${chapter.steps.length}`}
        />
        <Meter value={(done.length / all.length) * 100} size="sm" aria-label="Steps done" />
        <Stack gap={6} aria-live="polite">
          <Group gap="xs" wrap="nowrap">
            <Text fw={600} size="sm">
              {step.title}
            </Text>
            {isDone && (
              <ThemeIcon size="xs" color="teal" variant="light" aria-label="Done">
                <Check size={12} />
              </ThemeIcon>
            )}
          </Group>
          <Text size="sm" component="div">
            {step.body}
          </Text>
        </Stack>
        {aside && (
          <Alert color="gray" p="xs">
            <Text size="xs">{aside}</Text>
          </Alert>
        )}
        {step.show && !found && (
          <Text size="xs" c="dimmed">
            That is not on this page: press <b>Show me</b> to be taken to it.
          </Text>
        )}
        {step.show && found && elsewhere && (
          <Text size="xs" c="dimmed">
            This step is about another page: press <b>Show me</b> to be taken there.
          </Text>
        )}
        {step.hint && (
          <>
            <Button
              variant="subtle"
              size="compact-xs"
              w="fit-content"
              leftSection={<Lightbulb size={12} />}
              aria-expanded={hint}
              onClick={() => setHint(!hint)}
            >
              {hint ? 'Hide the hint' : 'Hint'}
            </Button>
            <Collapse expanded={hint}>
              <Text size="xs" c="dimmed" component="div">
                {step.hint}
              </Text>
            </Collapse>
          </>
        )}
        <Group justify="space-between" gap="xs" wrap="nowrap">
          <Group gap="xs" wrap="nowrap">
            <Button
              variant="default"
              size="xs"
              leftSection={<ChevronLeft size={14} />}
              disabled={before(step.id) === null}
              onClick={() => progress.set({ at: before(step.id) })}
            >
              Back
            </Button>
            {step.show && (
              <Button variant={found ? 'light' : 'filled'} size="xs" onClick={step.show}>
                Show me
              </Button>
            )}
          </Group>
          {step.done && !isDone ? (
            <Button variant="subtle" size="xs" onClick={() => goOn(false)}>
              Skip
            </Button>
          ) : (
            <Button
              size="xs"
              rightSection={<ChevronRight size={14} />}
              onClick={() => goOn(!step.done)}
            >
              Next
            </Button>
          )}
        </Group>
      </Stack>
    </Card>
  )
}

/** Where the card may sit, in the order they are tried: the first that the thing it points at is not under. */
const seats = [
  'middle-right',
  'middle-left',
  'bottom-left',
  'bottom-right',
  'top-right',
  'top-left',
] as const
/** The space between the card and the edge of the page: the theme's own, as the stylesheet has it. */
const margin = 16

/**
 * What the card is kept off: the thing the step points at, and whatever dialog is open — the
 * coach is drawn over the interface's dialogs, so that it is never hidden by one, and it
 * must not hide one either.
 */
function inTheWay(aim: Aim | undefined): DOMRect[] {
  const aimed = aim ? find(aim)?.getBoundingClientRect() : undefined
  // A dialog that is closing, or was never shown, is not in the way: only one that is drawn.
  const dialogs = findAll({ role: 'dialog' }).map((el) => el.getBoundingClientRect())
  return [...(aimed ? [aimed] : []), ...dialogs].filter((box) => box.width + box.height > 0)
}

/**
 * Keeps the card off what is in its way, and inside the page rather than over the pane
 * beside it. A step may point at a control in the corner the card would sit in — the bar
 * under a list, say — and the reader has to be able to press it; and the pane's own links
 * are how they move about, so the card is never drawn over them. It sits at the side of the
 * page by default, where a page's own buttons — at its foot, under its form — are not, and
 * it goes back there as soon as nothing is in its way.
 */
function useSeat(card: RefObject<HTMLDivElement | null>, aim?: Aim) {
  const wanted = useRef(aim)
  wanted.current = aim
  useEffect(() => {
    let frame = 0
    let asked = 0
    const seat = (time: number) => {
      const node = card.current
      if (node && time - asked > 200) {
        asked = time
        const there = inTheWay(wanted.current)
        const box = node.getBoundingClientRect()
        const page = document.querySelector('main')?.getBoundingClientRect()
        const area =
          page && page.width > 0
            ? { left: page.left, right: page.right, top: page.top, bottom: page.bottom }
            : { left: 0, right: window.innerWidth, top: 0, bottom: window.innerHeight }
        const at = (place: (typeof seats)[number]) => ({
          x: place.endsWith('right') ? area.right - margin - box.width : area.left + margin,
          y: place.startsWith('bottom')
            ? area.bottom - margin - box.height
            : place.startsWith('top')
              ? area.top + margin
              : area.top + (area.bottom - area.top - box.height) / 2,
        })
        // How much of what is in the way a seat would cover: none where it is free, and a
        // measure by which to choose where nothing is.
        const covered = (place: (typeof seats)[number]) => {
          const { x, y } = at(place)
          return there.reduce((sum, one) => {
            const across = Math.min(one.right, x + box.width) - Math.max(one.left, x)
            const down = Math.min(one.bottom, y + box.height) - Math.max(one.top, y)
            return sum + (across > 0 && down > 0 ? across * down : 0)
          }, 0)
        }
        const free = (place: (typeof seats)[number]) => covered(place) === 0
        // The seat the card would rather have, of those free; where none is, the one that covers
        // least. It is chosen afresh on every look: a seat it was pushed to when something was in
        // its way is given up as soon as that is gone, and it does not linger over a page it has
        // moved away from.
        const place =
          seats.find(free) ??
          seats.reduce((best, one) => (covered(one) < covered(best) ? one : best))
        const { x, y } = at(place)
        node.style.left = `${Math.max(0, x)}px`
        node.style.top = `${Math.max(0, y)}px`
        // The stylesheet seats the card from the bottom edge, for its first frame alone.
        node.style.bottom = 'auto'
      }
      frame = requestAnimationFrame(seat)
    }
    frame = requestAnimationFrame(seat)
    return () => cancelAnimationFrame(frame)
  }, [card])
}
