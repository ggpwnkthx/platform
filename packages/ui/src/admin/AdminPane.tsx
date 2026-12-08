import { Stack, Text } from '@mantine/core'
import { useLocation, useParams, useSearch } from '@tanstack/react-router'
import { nameOf, schemasOf } from '../app/names.ts'
import { useRead } from '../app/read.ts'
import { useSession } from '../session/session.ts'
import { PaneLinkTo } from '../ui/links.tsx'
import { Pane, paneLink, PaneSection } from '../ui/Pane.tsx'
import { mayAdjust } from '../workflow/build.ts'
import { partOf, type SchemaPart, schemaParts } from './schemaParts.tsx'

/** The administration's sections: the server, who may reach it, and what it is made of. */
export function AdminPane() {
  const signed = useSession()
  const { catalog, presentations } = signed
  const { schema } = useParams({ strict: false }) as { schema?: string }
  return (
    <Pane>
      <PaneSection title="Server">
        <PaneLinkTo to="/admin" label="Overview" activeOptions={paneLink.itself} />
        <PaneLinkTo to="/admin/sessions" label="Sessions" activeOptions={paneLink.under} />
        <PaneLinkTo to="/admin/storage" label="Storage" activeOptions={paneLink.under} />
        <PaneLinkTo to="/admin/extensions" label="Extensions" activeOptions={paneLink.under} />
        {/* What the workflow is short of is the administrator's work, and is listed for
            whoever may make something of it. */}
        {mayAdjust(signed) && (
          <PaneLinkTo to="/admin/workflow" label="Workflow" activeOptions={paneLink.itself} />
        )}
      </PaneSection>
      <PaneSection title="Access">
        <PaneLinkTo to="/admin/roles" label="Roles" activeOptions={paneLink.under} />
      </PaneSection>
      <PaneSection title="Schemas">
        {schemasOf(catalog).map((s) => (
          <Stack key={s.name} gap={2}>
            <PaneLinkTo
              to="/admin/schemas/$schema"
              params={{ schema: s.name }}
              label={nameOf(presentations, s.name)}
              activeOptions={paneLink.itself}
            />
            {s.name === schema && <SchemaParts schema={s.name} />}
          </Stack>
        ))}
      </PaneSection>
    </Pane>
  )
}

/**
 * What the open schema holds, set in under it: each part with what it holds of it, and the
 * diagram of its keys. The part is in the address (`?tab=`), so it is the reader's: a part
 * is current when the address names it, and the first when it names none.
 */
function SchemaParts({ schema }: { schema: string }) {
  const { tab } = useSearch({ strict: false }) as { tab?: string }
  const onDiagram = useLocation().pathname.endsWith('/diagram')
  const open = partOf(tab).value
  return (
    <Stack gap={2} pl="md">
      {schemaParts.map((p) => (
        <PartLink key={p.value} schema={schema} part={p} current={!onDiagram && p.value === open} />
      ))}
      <PaneLinkTo
        to="/admin/schemas/$schema/diagram"
        params={{ schema }}
        label="Diagram"
        activeOptions={paneLink.itself}
      />
    </Stack>
  )
}

function PartLink(props: { schema: string; part: SchemaPart; current: boolean }) {
  const { schema, part, current } = props
  const where = { schema }
  const rows = useRead(['part', part.value, where], (signed) => part.read(signed, where))
  return (
    <PaneLinkTo
      to="/admin/schemas/$schema"
      params={{ schema }}
      search={{ tab: part.value }}
      label={part.label}
      // The router says a part is current where the address is that part's and holds
      // nothing else. It says nothing where the address names no part, or a table is open
      // over one, so the pane says which is current itself: the two agree where both speak.
      activeOptions={{ exact: true, includeSearch: true }}
      active={current}
      aria-current={current ? 'page' : undefined}
      rightSection={
        <Text size="xs" c="dimmed">
          {rows.data?.length}
        </Text>
      }
    />
  )
}
