import { nameOf, schemasOf } from '../app/names.ts'
import { useSession } from '../session/session.ts'
import { PaneLinkTo } from '../ui/links.tsx'
import { Pane, paneLink, PaneSection } from '../ui/Pane.tsx'

/** The administration's sections: the server, who may reach it, and what it is made of. */
export function AdminPane() {
  const { catalog, presentations } = useSession()
  return (
    <Pane>
      <PaneSection title="Server">
        <PaneLinkTo to="/admin" label="Overview" activeOptions={paneLink.itself} />
        <PaneLinkTo to="/admin/sessions" label="Sessions" activeOptions={paneLink.under} />
        <PaneLinkTo to="/admin/storage" label="Storage" activeOptions={paneLink.under} />
        <PaneLinkTo to="/admin/extensions" label="Extensions" activeOptions={paneLink.under} />
      </PaneSection>
      <PaneSection title="Access">
        <PaneLinkTo to="/admin/roles" label="Roles" activeOptions={paneLink.under} />
      </PaneSection>
      <PaneSection title="Schemas">
        {schemasOf(catalog).map((s) => (
          <PaneLinkTo
            key={s.name}
            to="/admin/schemas/$schema"
            params={{ schema: s.name }}
            label={nameOf(presentations, s.name)}
            activeOptions={paneLink.itself}
          />
        ))}
      </PaneSection>
    </Pane>
  )
}
