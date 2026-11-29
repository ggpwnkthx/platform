import { type LayoutRow, layoutChangeStatement } from '@platform/core'
import { Change } from '../kit/Change.tsx'
import { choices, inputOf } from '../definitions/fields.tsx'
import { session } from '../session/session.ts'

/**
 * Sharing a layout: what it is called, and who may see it. The layout is written under the
 * version the reader saw, and the statement is shown before it runs.
 */
export function ShareLayout(props: { layout: LayoutRow; onClose(): void }) {
  const { layout } = props
  return (
    <Change
      title={`Share “${layout.name}”`}
      open
      onClose={props.onClose}
      defaults={{
        name: layout.name,
        kind: layout.kind,
        shared_with: layout.shared_with ?? '',
      }}
      fields={[
        { name: 'name', label: 'Name', kind: 'text' },
        {
          name: 'kind',
          label: 'Kind',
          kind: 'choice',
          choices: choices('grid', 'gallery', 'kanban', 'form'),
        },
        {
          name: 'shared_with',
          label: 'Shared with',
          kind: 'text',
          note: 'A role, or public for everyone. Empty keeps it yours.',
        },
      ]}
      input={inputOf}
      statements={(form) => [
        layoutChangeStatement(
          layout.id,
          {
            name: String(form.name ?? ''),
            kind: String(form.kind ?? 'grid'),
            shared_with: String(form.shared_with ?? '').trim() || null,
            definition: layout.definition,
          },
          layout.version
        ),
      ]}
      // The statement stays in view, so the reader sees what ran; the pane is read again.
      onRan={() => void session.refresh()}
    />
  )
}
