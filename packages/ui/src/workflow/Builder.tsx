import { Button, Stack, Text } from '@mantine/core'
import { describe } from '@platform/core'
import { useState } from 'react'
import { propose, type Statements } from '../change/change.ts'
import { SchemaForm } from '../form/Form.tsx'
import { DialogActions, Sheet } from '../ui/Overlay.tsx'
import {
  type Build,
  type BuildContext,
  type BuildRequest,
  builds,
  buildsAfter,
  type Offered,
} from './build.ts'

/**
 * The builder: what a workflow may be made of, the form that asks for one, and the
 * statements it comes to. Opened from a step of a flow it offers only what may follow that
 * step, each with the form already filled in from it; opened from New it offers everything.
 * It writes nothing itself: what it makes is a change like any other, shown as statements
 * and run as the reader.
 */
export function Builder(props: {
  request: BuildRequest
  context: BuildContext
  onClose: () => void
}) {
  const { after } = props.request
  const [chosen, setChosen] = useState<Offered | null>(
    props.request.build ? { build: props.request.build, draft: props.request.draft ?? {} } : null
  )
  // What is offered: what may follow this step, or everything the reader may make.
  const offered: Offered[] = after
    ? buildsAfter(after, props.context)
    : builds
        .filter((one) => one.may?.(props.context) !== false)
        .map((one) => ({ build: one, draft: {} }))
  const withheld = after ? [] : builds.filter((one) => one.may?.(props.context) === false)
  const title = after ? `Add after ${after.title}` : 'Add to the workflow'
  return (
    <Sheet
      title={chosen ? `New ${chosen.build.title.toLowerCase()}` : title}
      description={
        chosen
          ? chosen.build.note
          : after
            ? `What may follow ${after.detail} ${after.name}. You will see the SQL before anything runs.`
            : 'Choose what to add. You will see the SQL before anything runs.'
      }
      onClose={props.onClose}
      size="lg"
      zIndex={350}
    >
      {chosen ? (
        <BuildForm
          build={chosen.build}
          draft={chosen.draft}
          context={props.context}
          onBack={() => setChosen(null)}
          onClose={props.onClose}
        />
      ) : (
        <Stack gap="xs">
          {offered.map((one) => (
            // One row for each thing that may be made: its name, and what it makes, in the
            // button itself, so that the whole of it is the thing to click.
            <Button
              key={one.build.noun}
              variant="default"
              fullWidth
              h="auto"
              py="xs"
              onClick={() => setChosen(one)}
            >
              <Stack gap={2} align="flex-start">
                <Text size="sm" fw={600}>
                  {one.build.title}
                </Text>
                <Text size="xs" c="dimmed" fw={400}>
                  {one.build.note}
                </Text>
              </Stack>
            </Button>
          ))}
          {offered.length === 0 && (
            <Text size="sm" c="dimmed">
              Nothing may be added after {after?.title}.
            </Text>
          )}
          {withheld.length > 0 && (
            <Text size="sm" c="dimmed">
              Not available to you here: {withheld.map((one) => one.title.toLowerCase()).join(', ')}
              .
            </Text>
          )}
        </Stack>
      )}
    </Sheet>
  )
}

/** The form of one build, and the statements it comes to. */
function BuildForm(props: {
  build: Build
  draft?: Record<string, unknown>
  context: BuildContext
  onBack: () => void
  onClose: () => void
}) {
  const { build, context } = props
  const [value, setValue] = useState<Record<string, unknown>>({
    ...build.draft,
    ...props.draft,
  })
  const form = build.form(context)
  let statements: Statements = []
  let problem: string | null = null
  try {
    statements = build.statements(value, context)
  } catch (error) {
    problem = describe(error).title
  }
  return (
    <Stack gap="sm">
      <SchemaForm schema={form.schema} uiSchema={form.uiSchema} value={value} onChange={setValue} />
      {problem && (
        <Text size="sm" c="red" role="status">
          {problem}
        </Text>
      )}
      <DialogActions onClose={props.onClose}>
        <Button variant="subtle" onClick={props.onBack}>
          Back
        </Button>
        <Button
          disabled={!!problem || !statements.length}
          onClick={() =>
            propose({
              title: `New ${build.title.toLowerCase()}`,
              statements,
              model: build.model,
              done: props.onClose,
            })
          }
        >
          Review SQL
        </Button>
      </DialogActions>
    </Stack>
  )
}
