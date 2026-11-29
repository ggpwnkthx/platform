import { layoutStatement } from '@platform/core'
import { Change } from '../kit/Change.tsx'
import { choices, inputOf } from '../definitions/fields.tsx'
import type { View } from '../data/view.ts'
import { session } from '../session/session.ts'

/**
 * Saving a layout: a name, a kind, and who may see it. Nothing is autosaved — the
 * statement is shown, and what runs is what is shown.
 */
export function SaveLayout(props: {
  relation: string
  view: View
  /** The kind of view the rows are shown in now. */
  kind?: string
  onClose(): void
}) {
  return (
    <Change
      title="Save this layout"
      open
      onClose={props.onClose}
      defaults={{ name: '', kind: props.kind ?? 'grid', shared_with: '' }}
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
        layoutStatement(props.relation, {
          name: String(form.name ?? ''),
          kind: String(form.kind ?? 'grid'),
          shared_with: String(form.shared_with ?? '').trim() || null,
          definition: props.view,
        }),
      ]}
      // The statement stays in view, so the reader sees what ran; the pane is read again.
      onRan={() => void session.refresh()}
    />
  )
}
