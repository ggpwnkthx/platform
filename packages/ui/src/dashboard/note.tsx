import { Stack } from '@mantine/core'
import { nameOf } from '../app/names.ts'
import { useSession } from '../session/session.ts'
import { NoteText } from '../ui/dashboard/parts.tsx'
import { AnchorTo } from '../ui/links.tsx'
import type { Widget } from './model.ts'
import { useDashboard } from './read.ts'

/**
 * A card of words: what a dashboard says beside its numbers, and where it leads. A card of
 * words is drawn from no relation, so it is read by everyone the dashboard is shared with;
 * a link in it is another matter, and is shown only to those who may read what it leads to.
 */
export function Note({ widget }: { widget: Widget }) {
  const { presentations } = useSession()
  const paragraphs = (widget.body ?? '')
    .split(/\n{2,}/)
    .map((one) => one.trim())
    .filter(Boolean)
  const link = widget.link
  const relation = link?.relation
  return (
    <Stack gap="xs">
      {paragraphs.map((one, at) => (
        <NoteText key={at}>{one}</NoteText>
      ))}
      {relation && (
        <AnchorTo
          to="/data/$schema/$table"
          params={{ schema: relation.schema, table: relation.table }}
          size="sm"
        >
          {link?.label || nameOf(presentations, relation.schema, relation.table)}
        </AnchorTo>
      )}
      {link?.dashboard && <DashboardLink id={link.dashboard} label={link.label} />}
    </Stack>
  )
}

/** A link to another dashboard, drawn only for those who may read that one. */
function DashboardLink({ id, label }: { id: string; label?: string }) {
  const read = useDashboard(id)
  if (!read.data) return null
  return (
    <AnchorTo to="/dashboards/$id" params={{ id }} size="sm">
      {label || read.data.name}
    </AnchorTo>
  )
}
