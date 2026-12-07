import { Button, Stack, Text } from '@mantine/core'
import { describe } from '@platform/core'
import { useState } from 'react'
import { propose, type Statements } from '../change/change.ts'
import { SchemaForm } from '../form/Form.tsx'
import { DialogActions, Sheet } from '../ui/Overlay.tsx'
import { type Build, type BuildContext, type BuildRequest, builds } from './build.ts'

/**
 * The builder: what a workflow may be made of, the form that asks for one, and the
 * statements it comes to. It writes nothing itself: what it makes is a change like any
 * other, shown as statements and run as the reader.
 */
export function Builder(props: {
  request: BuildRequest
  context: BuildContext
  onClose: () => void
}) {
  const [chosen, setChosen] = useState<Build | null>(props.request.build ?? null)
  const offered = builds.filter((one) => one.may?.(props.context) !== false)
  const withheld = builds.filter((one) => one.may?.(props.context) === false)
  return (
    <Sheet
      title={chosen ? `Build ${chosen.noun}` : 'Build a workflow'}
      description={
        chosen
          ? chosen.note
          : 'What a workflow is made of, as far as this database lets you make it.'
      }
      onClose={props.onClose}
      size="lg"
      zIndex={350}
    >
      {chosen ? (
        <BuildForm
          build={chosen}
          draft={props.request.draft}
          context={props.context}
          onBack={() => setChosen(null)}
          onClose={props.onClose}
        />
      ) : (
        <Stack gap="md">
          {offered.map((one) => (
            <Stack key={one.noun} gap={2}>
              <Button variant="default" onClick={() => setChosen(one)}>
                {one.title}
              </Button>
              <Text size="sm" c="dimmed">
                {one.note}
              </Text>
            </Stack>
          ))}
          {withheld.length > 0 && (
            <Text size="sm" c="dimmed">
              Not offered here: {withheld.map((one) => one.noun).join(', ')}. PostgreSQL gives you
              nothing to make one with.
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
          Something else
        </Button>
        <Button
          disabled={!!problem || !statements.length}
          onClick={() =>
            propose({
              title: `Build ${build.noun}`,
              statements,
              model: build.model,
              done: props.onClose,
            })
          }
        >
          Review statements
        </Button>
      </DialogActions>
    </Stack>
  )
}
